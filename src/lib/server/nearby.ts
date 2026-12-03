import { dbSource, getSql, type Sql } from "@/lib/db";
import { catalogNearFromJsonResult, type CatalogDaycare } from "@/lib/catalog";
import { catalogSourceFromEnv } from "@/lib/catalog-source";
import { commuteMidpoint, commuteQueryRadiusKm, isAlongCommute } from "@/lib/commute-route";
import { isPublicListing } from "@/lib/listing-visibility";
import { clampRadiusKm, distanceKm, MAX_SEARCH_RADIUS_KM } from "@/lib/proximity";
import { isNeonCatalogPreferred, queryNeonNearbyResult, queryNeonNearbyDualResult } from "./catalog-neon";
import { upsertDaycare } from "./seed";
import { HOME_SEARCH_WIDEN_KM, homeSearchPoint } from "@/lib/home-address-seal";
import { isDoorPin } from "@/lib/card-distance";
import { haversineKm } from "@/lib/geo";
import { searchEvidence, withSearchRows, type SearchBatch, type SearchReadOptions } from "@/lib/search-evidence";

export type NearbyListing = CatalogDaycare & { distanceKm?: number };

/** Re-exported for tests that read this file for ST_DWithin. */
export { NEON_NEAR_SQL as NEARBY_SQL, NEON_DUAL_NEAR_SQL as NEARBY_DUAL_SQL, POSTGIS_READY_SQL } from "./catalog-neon";

async function importCatalogSlice(sql: Sql, rows: CatalogDaycare[]) {
  const chunk = 24;
  for (let i = 0; i < rows.length; i += chunk) {
    await Promise.all(
      rows.slice(i, i + chunk).map((d) => upsertDaycare(sql, d, { availability: false }).catch(() => undefined)),
    );
  }
}

/**
 * Nearby licensed centres. Prefers Neon PostGIS ST_DWithin.
 * When Neon holds a national catalogue, empty geography is trusted — JSON is
 * not loaded. JSON is only the empty-table / unavailable fallback.
 */
export async function nearbyListings(
  origin: { lat: number; lng: number },
  radiusKm: number,
  limit = 400,
): Promise<NearbyListing[]> {
  return (await nearbyListingsResult(origin, radiusKm, limit)).rows;
}

/** Same nearby rows, with retrieval coverage preserved before downstream filters. */
async function nearbyListingsResultRaw(
  origin: { lat: number; lng: number },
  radiusKm: number,
  limit = 400,
  opts?: SearchReadOptions,
): Promise<SearchBatch<NearbyListing>> {
  let primaryUnavailable = false;
  if (dbSource === "neon" && catalogSourceFromEnv() !== "json") {
    try {
      const sql = await Promise.race([
        getSql(),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("nearby-sql-timeout")), 6000);
        }),
      ]);
      const geo = await queryNeonNearbyResult(origin, radiusKm, sql, limit, opts);
      if (geo) {
        if (geo.rows.length > 0) return withSearchRows(geo, geo.rows.filter(isPublicListing));
        if (await isNeonCatalogPreferred(sql, opts)) return geo;
        const fallback = await catalogNearFromJsonResult(origin, radiusKm, opts);
        if (fallback.rows.length > 0) {
          void importCatalogSlice(sql, fallback.rows).catch(() => undefined);
        }
        return snapshotFallback(withSearchRows(fallback, fallback.rows.filter(isPublicListing)), false);
      }
      primaryUnavailable = true;
    } catch {
      primaryUnavailable = true;
      /* fall through to catalogue */
    }
  }
  const fallback = await catalogNearFromJsonResult(origin, radiusKm, opts);
  return primaryUnavailable ? snapshotFallback(fallback, true) : fallback;
}

function snapshotFallback<T>(batch: SearchBatch<T>, unavailable: boolean): SearchBatch<T> {
  return {
    rows: batch.rows,
    evidence: searchEvidence({
      ...batch.evidence,
      status: "unverified",
      reasons: [...batch.evidence.reasons, "source-fallback", ...(unavailable ? ["source-unavailable" as const] : [])],
      retryable: unavailable || batch.evidence.retryable,
    }),
  };
}

async function catalogIntersectFromJsonResult(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
  opts?: SearchReadOptions,
): Promise<SearchBatch<NearbyListing>> {
  const radius = clampRadiusKm(radiusKm);
  const batch = await catalogNearFromJsonResult(originA, radius, opts);
  return withSearchRows(batch, batch.rows.filter((d) => distanceKm(originB, { lat: d.lat, lng: d.lng }) <= radius));
}

/**
 * Centres inside both radii (intersection). Same Neon / JSON fallback as nearbyListings.
 * Single-anchor callers must keep using nearbyListings.
 */
export async function nearbyListingsDual(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
): Promise<NearbyListing[]> {
  return (await nearbyListingsDualResult(originA, originB, radiusKm)).rows;
}

async function nearbyListingsDualResultRaw(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
  opts?: SearchReadOptions,
): Promise<SearchBatch<NearbyListing>> {
  let primaryUnavailable = false;
  if (dbSource === "neon" && catalogSourceFromEnv() !== "json") {
    try {
      const sql = await Promise.race([
        getSql(),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("nearby-sql-timeout")), 6000);
        }),
      ]);
      const geo = await queryNeonNearbyDualResult(originA, originB, radiusKm, sql, opts);
      if (geo) {
        if (geo.rows.length > 0) return withSearchRows(geo, geo.rows.filter(isPublicListing));
        if (await isNeonCatalogPreferred(sql, opts)) return geo;
        const fallback = await catalogIntersectFromJsonResult(originA, originB, radiusKm, opts);
        if (fallback.rows.length > 0) {
          void importCatalogSlice(sql, fallback.rows).catch(() => undefined);
        }
        return snapshotFallback(withSearchRows(fallback, fallback.rows.filter(isPublicListing)), false);
      }
      primaryUnavailable = true;
    } catch {
      primaryUnavailable = true;
      /* fall through to catalogue */
    }
  }
  const fallback = await catalogIntersectFromJsonResult(originA, originB, radiusKm, opts);
  return primaryUnavailable ? snapshotFallback(fallback, true) : fallback;
}

/**
 * Public listings within 8 km of the straight line between home and work.
 * Union these with nearbyListingsDual. Do not replace the two-circle search.
 */
export async function nearbyListingsAlong(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
): Promise<NearbyListing[]> {
  return (await nearbyListingsAlongResult(originA, originB, radiusKm)).rows;
}

export async function nearbyListingsAlongResult(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
  opts?: SearchReadOptions,
): Promise<SearchBatch<NearbyListing>> {
  const mid = commuteMidpoint(originA, originB);
  const reach = commuteQueryRadiusKm(originA, originB, radiusKm);
  const batch = await nearbyListingsResult(mid, reach, 800, opts);
  return withSearchRows(batch, batch.rows.filter((row) => isAlongCommute(originA, originB, searchPointOf(row))));
}

/**
 * Where search measures a row from. A home daycare whose street is protected is measured
 * from its map pin's approximate point, so which homes fall inside a radius cannot be used
 * to walk back to the door. Rows that are not a real door (city-centre stand-ins) keep theirs.
 */
export function searchPointOf(row: NearbyListing): { lat: number; lng: number } {
  if (!isDoorPin(row.lat, row.lng)) return { lat: row.lat, lng: row.lng };
  const point = homeSearchPoint(row);
  return { lat: point.lat, lng: point.lng };
}

/** Rows whose search point is inside every circle. The database query ran on stored points. */
export function keepBySearchPoint(
  rows: readonly NearbyListing[],
  origins: readonly { lat: number; lng: number }[],
  radiusKm: number,
): NearbyListing[] {
  // The candidate query cannot widen past the largest radius, so the last kilometre of
  // the largest search is left out for everyone rather than decided by real doors.
  const radius = Math.min(clampRadiusKm(radiusKm), MAX_SEARCH_RADIUS_KM - HOME_SEARCH_WIDEN_KM);
  const kept: NearbyListing[] = [];
  for (const row of rows) {
    const point = searchPointOf(row);
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      kept.push(row);
      continue;
    }
    if (!origins.every((origin) => haversineKm(origin, point) <= radius)) continue;
    const moved = point.lat !== row.lat || point.lng !== row.lng;
    // The query's own distance was measured to the door: replace it for a protected home.
    kept.push(moved && origins[0] ? { ...row, distanceKm: Math.round(haversineKm(origins[0], point) * 10) / 10 } : row);
  }
  return kept;
}

/**
 * Nearby licensed centres. The candidate query is widened by the most a protected home's
 * search point can move (HOME_SEARCH_WIDEN_KM), then every row is kept or dropped by its
 * search point, so the result is exactly the rows whose search point is inside the radius.
 */
export async function nearbyListingsResult(
  origin: { lat: number; lng: number },
  radiusKm: number,
  limit = 400,
  opts?: SearchReadOptions,
): Promise<SearchBatch<NearbyListing>> {
  const radius = clampRadiusKm(radiusKm);
  const batch = await nearbyListingsResultRaw(origin, radius + HOME_SEARCH_WIDEN_KM, limit, opts);
  return withSearchRows(batch, keepBySearchPoint(batch.rows, [origin], radius));
}

export async function nearbyListingsDualResult(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
  opts?: SearchReadOptions,
): Promise<SearchBatch<NearbyListing>> {
  const radius = clampRadiusKm(radiusKm);
  const batch = await nearbyListingsDualResultRaw(originA, originB, radius + HOME_SEARCH_WIDEN_KM, opts);
  return withSearchRows(batch, keepBySearchPoint(batch.rows, [originA, originB], radius));
}
