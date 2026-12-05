import { CITY_SEARCH_KEY_EXPR, cityDirectoryMatchSql, citySearchKeyEnabled } from "@/lib/city-search-key";
import { displayCityName } from "@/lib/city-display";
import { dbSource, getSql, type Sql } from "@/lib/db";
import type { CatalogDaycare } from "@/lib/catalog";
import {
  catalogSourceFromEnv,
  describeCatalogRuntime,
  neonCatalogMinCount,
  preferNeonCatalog,
  type CatalogRuntime,
} from "@/lib/catalog-source";
import { foundingBadgeEnabled } from "@/lib/features";
import { foundingMemberVisible } from "@/lib/founding-period";
import { splitPhotoList } from "@/lib/listing-photo";
import { clampRadiusKm } from "@/lib/proximity";
import { resolveFoundCatalogRow, suppressedCatalogKey, type SuppressedCatalogKeys } from "@/lib/catalog-fallback";
import { hiddenReviewPlaceFromRow } from "@/lib/hidden-review";
import {
  isPublicListing,
  LISTING_SUPPRESSION_REASON_SQL,
  listingVisibilityOf,
  PUBLIC_LISTING_SQL,
  SUPPRESSED_CATALOG_SQL,
} from "@/lib/listing-visibility";
import { correctCentreNameTypos, listingSlugLookupKeys, normalizeListingSlug } from "@/lib/listing-slug";
import { listingCultureFrom } from "@/lib/listing-culture";
import { agesKnownFromConfirmedFlag } from "@/lib/standard-age-groups";
import { normalizeLicenseStatus, normalizeMatchState } from "@/lib/trust";
import { searchEvidence, type SearchBatch, type SearchReadOptions } from "@/lib/search-evidence";
import {
  LISTING_DISTANCE_KM_SQL,
  LISTING_WITHIN_RADIUS_B_SQL,
  LISTING_WITHIN_RADIUS_SQL,
} from "./listing-geo-sql";

export type CatalogDbRow = {
  id: string;
  slug: string;
  name: string;
  name_fr: string | null;
  tagline: string | null;
  tagline_fr: string | null;
  description: string | null;
  description_fr: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  postal_code: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  hours: string | null;
  hours_fr: string | null;
  age_min_months: number | null;
  age_max_months: number | null;
  ages_confirmed?: number | boolean | null;
  ages_source?: string | null;
  ages_source_url?: string | null;
  infant_monthly: number | null;
  toddler_monthly: number | null;
  preschool_monthly: number | null;
  part_time_monthly: number | null;
  fee_program?: string | null;
  fact_source?: string | null;
  fee_confidence?: string | null;
  spots_infant: number | null;
  spots_toddler: number | null;
  spots_preschool: number | null;
  waitlist: number | null;
  rating_x10: number | null;
  review_count: number | null;
  license_number: string | null;
  license_status?: string | null;
  /** Detail rows only (CATALOG_SELECT). The listing page uses it to hide a lapsed licence. */
  license_expiry?: string | Date | null;
  registry_match_state?: string | null;
  license_verification_source?: string | null;
  languages: string | null;
  staff_languages?: unknown;
  cultural_programs?: unknown;
  cultural_team_note?: string | null;
  amenities: string | null;
  photos: string | null;
  claimed_at: string | null;
  founding_member?: boolean | number | null;
  claim_status?: string | null;
  staff_screening_attested?: number | boolean | null;
  screening_on_file?: number | boolean | null;
  listing_active?: number | boolean | null;
  visibility: string | null;
  is_test: number | boolean | null;
  is_demo?: number | boolean | string | null;
  google_place_id?: string | null;
  contact_email?: string | null;
  website?: string | null;
  merged_into?: string | null;
  import_fault?: string | null;
  suppression_reason?: string | null;
  distance_km?: number | null;
};

export const CATALOG_SELECT = `
id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
address, city, province, postal_code, lat, lng, phone, hours, hours_fr,
age_min_months, age_max_months, ages_confirmed, ages_source, ages_source_url, infant_monthly, toddler_monthly,
preschool_monthly, part_time_monthly, fee_program, fact_source, fee_confidence, spots_infant, spots_toddler,
spots_preschool, waitlist, rating_x10, review_count, license_number,
license_status, license_expiry::text as license_expiry, registry_match_state, license_verification_source,
languages, staff_languages, cultural_programs, cultural_team_note,
amenities, photos, claimed_at, founding_member, claim_status, listing_active, staff_screening_attested, screening_on_file, visibility, is_test, is_demo,
google_place_id, contact_email, website, merged_into, import_fault,
${LISTING_SUPPRESSION_REASON_SQL} as suppression_reason
`;

/**
 * Search, map-adjacent lists, and city hubs. Same card fields as CATALOG_SELECT
 * without the long copy columns (descriptions, taglines, French hours, phone,
 * email, website). Listing pages still load CATALOG_SELECT for one slug.
 */
export const CATALOG_LIST_SELECT = `
id, slug, name, name_fr,
address, city, province, postal_code, lat, lng, hours,
age_min_months, age_max_months, ages_confirmed, ages_source, ages_source_url, infant_monthly, toddler_monthly,
preschool_monthly, part_time_monthly, fee_program, fact_source, fee_confidence, spots_infant, spots_toddler,
spots_preschool, waitlist, rating_x10, review_count, license_number,
license_status, registry_match_state, license_verification_source,
languages, staff_languages, cultural_programs,
amenities, photos, claimed_at, founding_member, claim_status, listing_active, staff_screening_attested, screening_on_file, visibility, is_test, is_demo,
google_place_id, merged_into, import_fault
`;

export const PUBLIC_CATALOG_COUNT_SQL = `
select count(*)::int as n
from daycares
where ${PUBLIC_LISTING_SQL}
`;

/** Same folding as normalizeCityKey for hub city names (Montréal → montreal). */
export const DIRECTORY_CITY_KEY_SQL = CITY_SEARCH_KEY_EXPR;

const DIRECTORY_PUBLIC_SQL = `
${PUBLIC_LISTING_SQL}
and lower(btrim(coalesce(slug, ''))) not in ('', 'null', 'undefined')
and length(btrim(coalesce(name, ''))) > 0
`;

export const DIRECTORY_GROUP_SQL = `
select city, province, count(distinct lower(btrim(slug)))::int as n
from daycares
where ${DIRECTORY_PUBLIC_SQL}
group by city, province
`;

export async function queryNeonDirectoryGroups(): Promise<
  Array<{ city: string | null; province: string | null; n: number }> | null
> {
  if (dbSource !== "neon") return null;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "directory-count-timeout")]);
    const rows = await sql.query<{ city: string | null; province: string | null; n: number }>(DIRECTORY_GROUP_SQL);
    return rows;
  } catch {
    return null;
  }
}

export async function queryNeonCityHubListings(
  province: string,
  cityKeys: readonly string[],
): Promise<CatalogDaycare[] | null> {
  return (await queryNeonCityHubListingsResult(province, cityKeys))?.rows ?? null;
}

export async function queryNeonCityHubListingsResult(
  province: string,
  cityKeys: readonly string[],
  opts?: SearchReadOptions,
): Promise<SearchBatch<CatalogDaycare> | null> {
  if (dbSource !== "neon") return null;
  const keys = [...new Set(cityKeys.map((key) => key.trim()).filter(Boolean))];
  if (!keys.length) return { rows: [], evidence: searchEvidence({ status: "complete", source: "primary" }) };
  const cacheKey = `${province.toUpperCase()}:${keys.slice().sort().join("|")}`;
  const cachedHub = opts?.refresh ? undefined : readTimed(cityHubCache, cacheKey, LIST_TTL_MS);
  if (cachedHub) return cachedHub;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "directory-list-timeout")]);
    const rows = await sql.query<CatalogDbRow>(
      `select ${CATALOG_LIST_SELECT}
       from daycares
       where ${DIRECTORY_PUBLIC_SQL}
         and upper(btrim(coalesce(province, ''))) = $1
         and ${cityDirectoryMatchSql(citySearchKeyEnabled())} = any($2::text[])
       order by name
       limit ${CITY_TYPE_LIST_CAP}`,
      [province.toUpperCase(), keys],
    );
    const listed = rows.filter(catalogRowRenderable).map(catalogRowToListing).filter(isPublicListing);
    return rememberTimed(cityHubCache, cacheKey, { rows: listed, evidence: candidateEvidence(rows.length, CITY_TYPE_LIST_CAP) });
  } catch {
    return null;
  }
}

export const POSTGIS_READY_SQL = `
select exists (
  select 1 from pg_extension where extname = 'postgis'
) and exists (
  select 1 from information_schema.columns
  where table_name = 'daycares' and column_name = 'location'
) as ok
`;

/**
 * lng, lat, radius_meters — ST_MakePoint is (lng, lat).
 * The 400-row cap is the search list only. A city search can be larger
 * (Winnipeg's 25 km catalogue is). The map uses map-pins.ts and does not
 * apply this limit.
 */
/** Typed city menus need the whole radius, not only the nearest mixed 400. */
export const CITY_TYPE_LIST_CAP = 2500;

export const NEON_NEAR_SQL = `
select ${CATALOG_LIST_SELECT},
  ${LISTING_DISTANCE_KM_SQL} as distance_km
from daycares
where ${PUBLIC_LISTING_SQL}
  and ${LISTING_WITHIN_RADIUS_SQL}
order by distance_km
limit 400
`;

export function neonNearSql(limit = 400): string {
  const cap = Math.min(CITY_TYPE_LIST_CAP, Math.max(1, Math.floor(limit)));
  if (cap === 400) return NEON_NEAR_SQL;
  return NEON_NEAR_SQL.replace("limit 400", `limit ${cap}`);
}

/** lngA, latA, radius_meters, lngB, latB — intersection of two ST_DWithin circles. */
export const NEON_DUAL_NEAR_SQL = `
select ${CATALOG_LIST_SELECT},
  ${LISTING_DISTANCE_KM_SQL} as distance_km
from daycares
where ${PUBLIC_LISTING_SQL}
  and ${LISTING_WITHIN_RADIUS_SQL}
  and ${LISTING_WITHIN_RADIUS_B_SQL}
order by distance_km
limit 400
`;

const COUNT_TTL_MS = 30_000;
const SUPPRESSED_TTL_MS = 60_000;
/** Repeat search and listing-nearby reads of the same area. */
const LIST_TTL_MS = 3 * 60 * 1000;
const SLUG_TTL_MS = 5 * 60 * 1000;
const NAME_TTL_MS = 10 * 60 * 1000;
const LIST_CACHE_MAX = 48;

type Timed<T> = { at: number; value: T };

let countCache: { at: number; n: number } | null = null;
let neonAllCache: SearchBatch<CatalogDaycare> | null = null;
let suppressedCache: { at: number; keys: SuppressedCatalogKeys } | null = null;
const nearbyCache = new Map<string, Timed<SearchBatch<CatalogDaycare & { distanceKm?: number }>>>();
const cityHubCache = new Map<string, Timed<SearchBatch<CatalogDaycare>>>();
const slugCache = new Map<string, Timed<CatalogDaycare>>();
let nameIndexCache: Timed<SearchBatch<PublicNameIndexRow>> | null = null;

export type PublicNameIndexRow = {
  id: string;
  slug: string;
  name: string;
  name_fr: string | null;
};

function readTimed<T>(map: Map<string, Timed<T>>, key: string, ttl: number): T | undefined {
  const hit = map.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > ttl) {
    map.delete(key);
    return undefined;
  }
  return hit.value;
}

function rememberTimed<T>(map: Map<string, Timed<T>>, key: string, value: T, max = LIST_CACHE_MAX): T {
  map.set(key, { at: Date.now(), value });
  if (map.size > max) {
    const oldest = map.keys().next().value;
    if (typeof oldest === "string") map.delete(oldest);
  }
  return value;
}

/** A raw limit can hide matches even when hydration later removes some rows. */
function candidateEvidence(rawCount: number, limit: number) {
  return searchEvidence({
    status: rawCount >= limit ? "partial" : "complete",
    source: "primary",
    reasons: rawCount >= limit ? ["candidate-limit"] : [],
    retryable: false,
  });
}

export function resetNeonCatalogCache() {
  countCache = null;
  neonAllCache = null;
  suppressedCache = null;
  nearbyCache.clear();
  cityHubCache.clear();
  slugCache.clear();
  nameIndexCache = null;
}

/**
 * Ids and slugs the database has marked hidden, inactive, admin-only, or
 * retired. Null means the database did not answer — callers keep the bundle.
 */
export async function loadSuppressedCatalogKeys(opts?: SearchReadOptions): Promise<SuppressedCatalogKeys | null> {
  if (typeof window !== "undefined") return null;
  const now = Date.now();
  if (!opts?.refresh && suppressedCache && now - suppressedCache.at < SUPPRESSED_TTL_MS) return suppressedCache.keys;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(4000, "suppressed-catalog-timeout")]);
    const rows = await sql.query<{ id: string | null; slug: string | null }>(
      `select id, slug from daycares where ${SUPPRESSED_CATALOG_SQL}
       union all
       select listing_id as id, null as slug from listing_suppression where lifted_at is null`,
    );
    const ids = new Set<string>();
    const slugs = new Set<string>();
    for (const row of rows) {
      const id = String(row.id || "").trim();
      const slug = suppressedCatalogKey(row.slug);
      if (id) ids.add(id);
      if (slug) slugs.add(slug);
    }
    const keys = { ids, slugs };
    suppressedCache = { at: now, keys };
    return keys;
  } catch {
    return null;
  }
}

export function catalogRowRenderable(row: Pick<CatalogDbRow, "id" | "slug">): boolean {
  return Boolean(String(row.id || "").trim() && String(row.slug || "").trim());
}

export function catalogRowToListing(row: CatalogDbRow): CatalogDaycare {
  const photos = splitPhotoList(row.photos);
  const id = String(row.id || "").trim();
  const rawSlug = String(row.slug || "").trim();
  const slug = normalizeListingSlug(rawSlug) || rawSlug || id;
  const name = correctCentreNameTypos(String(row.name || "").trim()) || slug || id || "Licensed centre";
  const isDemo = row.is_demo === true || row.is_demo === 1 || row.is_demo === "1";
  const visibility = listingVisibilityOf({
    id,
    slug,
    name,
    licenseNumber: row.license_number,
    address: row.address,
    visibility: row.visibility,
    isTest: row.is_test,
    isDemo,
  });
  return {
    id,
    slug,
    name,
    nameFr: correctCentreNameTypos(row.name_fr || "") || name,
    tagline: row.tagline || "",
    taglineFr: row.tagline_fr || "",
    description: row.description || "",
    descriptionFr: row.description_fr || "",
    address: row.address || "",
    city: displayCityName(row.city),
    province: row.province || "",
    postalCode: row.postal_code || "",
    lat: Number(row.lat),
    lng: Number(row.lng),
    phone: row.phone || "",
    hours: row.hours || "",
    hoursFr: row.hours_fr || "",
    ageMinMonths: Number(row.age_min_months) || 0,
    ageMaxMonths: Number(row.age_max_months) || 0,
    agesKnown: agesKnownFromConfirmedFlag(row.ages_confirmed),
    agesSource: row.ages_source?.trim() || null,
    agesSourceUrl: row.ages_source_url?.trim() || null,
    infantMonthly: row.infant_monthly,
    toddlerMonthly: row.toddler_monthly,
    preschoolMonthly: row.preschool_monthly,
    partTimeMonthly: row.part_time_monthly,
    feeProgram: row.fee_program || null,
    factSource: row.fact_source || null,
    feeConfidence: row.fee_confidence === "centre" || row.fee_confidence === "estimate" ? row.fee_confidence : null,
    spotsInfant: Number(row.spots_infant) || 0,
    spotsToddler: Number(row.spots_toddler) || 0,
    spotsPreschool: Number(row.spots_preschool) || 0,
    waitlist: Number(row.waitlist) || 0,
    ratingX10: Number(row.rating_x10) || 0,
    reviewCount: Number(row.review_count) || 0,
    licenseNumber: row.license_number || row.id,
    licenseStatus: normalizeLicenseStatus(row.license_status),
    // Left out when there is no date, so list cards do not grow.
    ...(row.license_expiry ? { licenseExpiry: String(row.license_expiry).slice(0, 10) } : {}),
    registryMatchState: normalizeMatchState(row.registry_match_state),
    licenseVerificationSource: row.license_verification_source || null,
    languages: row.languages || "en",
    ...listingCultureFrom(row),
    amenities: row.amenities || "licensed",
    photos,
    reviews: [],
    googlePlaceId: row.google_place_id ?? null,
    feeConfirmed: Boolean(row.claimed_at),
    claimed: Boolean(row.claimed_at),
    claimedAt: row.claimed_at ? String(row.claimed_at) : null,
    foundingMember: foundingMemberVisible({
      id,
      foundingMember: row.founding_member,
      badgeEnabled: foundingBadgeEnabled(),
    }),
    claimStatus: row.claim_status ?? null,
    staffScreeningAttested: row.staff_screening_attested === 1 || row.staff_screening_attested === true,
    screeningOnFile: row.screening_on_file === 1 || row.screening_on_file === true,
    listingActive:
      row.listing_active === 0 || row.listing_active === false || String(row.listing_active) === "0"
        ? false
        : true,
    visibility,
    isTest: row.is_test === 1 || row.is_test === true || visibility === "admin_only",
    isDemo,
    contactEmail: row.contact_email || "",
    website: row.website || "",
    mergedInto: row.merged_into || null,
    importFault: row.import_fault || null,
    suppressionReason: row.suppression_reason || null,
  };
}

function rejectAfter(ms: number, message: string) {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(message)), ms);
  });
}

export async function postgisReady(sql: Sql): Promise<boolean> {
  try {
    const rows = await sql.query<{ ok: boolean }>(POSTGIS_READY_SQL);
    return Boolean(rows[0]?.ok);
  } catch {
    return false;
  }
}

export async function countPublicDaycares(sql: Sql, opts?: SearchReadOptions): Promise<number> {
  const now = Date.now();
  if (!opts?.refresh && countCache && now - countCache.at < COUNT_TTL_MS) return countCache.n;
  const rows = await sql.query<{ n: number }>(PUBLIC_CATALOG_COUNT_SQL);
  const n = Number(rows[0]?.n) || 0;
  countCache = { at: now, n };
  return n;
}

export async function isNeonCatalogPreferred(sql?: Sql, opts?: SearchReadOptions): Promise<boolean> {
  if (dbSource !== "neon") return false;
  try {
    const client = sql ?? (await Promise.race([getSql(), rejectAfter(4000, "catalog-count-timeout")]));
    const publicCount = await countPublicDaycares(client, opts);
    return preferNeonCatalog({
      source: catalogSourceFromEnv(),
      neonAvailable: true,
      publicCount,
      minCount: neonCatalogMinCount(),
    });
  } catch {
    return false;
  }
}

export async function loadNeonCatalogIfPreferred(): Promise<CatalogDaycare[] | null> {
  return (await queryNeonCatalogAllResult())?.rows ?? null;
}

export async function queryNeonCatalogAllResult(opts?: SearchReadOptions): Promise<SearchBatch<CatalogDaycare> | null> {
  if (dbSource !== "neon") return null;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "catalog-sql-timeout")]);
    if (!(await isNeonCatalogPreferred(sql, opts))) return null;
    if (!opts?.refresh && neonAllCache) return neonAllCache;
    // Full table, including admin-only QA fixtures. Public surfaces must use
    // getPublicCatalog / nearby SQL — never this list unfiltered.
    const rows = await sql.query<CatalogDbRow>(`select ${CATALOG_SELECT} from daycares`);
    neonAllCache = {
      rows: rows.filter(catalogRowRenderable).filter((row) => !(row.merged_into || "").trim() && !(row.import_fault || "").trim()).map(catalogRowToListing),
      evidence: searchEvidence({ status: "complete", source: "primary" }),
    };
    return neonAllCache;
  } catch {
    return null;
  }
}

type SlugHop = {
  id: string;
  mergedInto?: string | null;
  importFault?: string | null;
  row: CatalogDbRow;
};

function slugHop(row: CatalogDbRow): SlugHop {
  return {
    id: row.id,
    mergedInto: row.merged_into,
    importFault: row.import_fault,
    row,
  };
}

/**
 * The database row for this slug, including a hidden or retired row.
 * Returns null only when the database has no row or did not answer.
 * A hidden import fault used to return null, and the bundled copy was served.
 * Merged rows resolve to the keeper so the listing route can 301.
 */
export async function neonCatalogBySlug(slug: string): Promise<CatalogDaycare | null> {
  const keys = listingSlugLookupKeys(slug);
  if (keys.length === 0) return null;
  if (typeof window !== "undefined") return null;
  for (const key of keys) {
    const cached = readTimed(slugCache, key, SLUG_TTL_MS);
    if (cached) return cached;
  }
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "catalog-sql-timeout")]);
    const rows = await sql.query<CatalogDbRow>(
      `select ${CATALOG_SELECT} from daycares where slug = any($1::text[]) limit 5`,
      [keys],
    );
    const exact = rows.find((row) => row.slug === slug) ?? rows[0];
    if (!exact || !catalogRowRenderable(exact)) return null;
    const hops = new Map<string, SlugHop>([[exact.id, slugHop(exact)]]);
    let cursor = exact;
    for (let hop = 0; hop < 4 && (cursor.merged_into || "").trim(); hop += 1) {
      const nextId = String(cursor.merged_into).trim();
      if (hops.has(nextId)) break;
      const nextRows = await sql.query<CatalogDbRow>(
        `select ${CATALOG_SELECT} from daycares where id = $1 limit 1`,
        [nextId],
      );
      if (!nextRows[0]) break;
      hops.set(nextRows[0].id, slugHop(nextRows[0]));
      cursor = nextRows[0];
    }
    const chosen = resolveFoundCatalogRow(hops.get(exact.id) ?? slugHop(exact), (id) => hops.get(id));
    const listing = catalogRowToListing(chosen.row);
    for (const key of keys) rememberTimed(slugCache, key, listing, 200);
    return listing;
  } catch {
    return null;
  }
}

/**
 * A listing hidden as a duplicate (listing_suppression reason `duplicate_of:<kept id>`,
 * migration 0239) answers with the kept listing's slug, so its old URL can 301 there
 * instead of 404. Only when the kept listing is public and not hidden itself. Read-only.
 */
export async function neonSuppressedDuplicateKeeper(slug: string): Promise<string | null> {
  const keys = listingSlugLookupKeys(slug);
  if (keys.length === 0) return null;
  try {
    const { PUBLIC_LISTING_SQL } = await import("@/lib/listing-visibility");
    const sql = await Promise.race([getSql(), rejectAfter(6000, "catalog-sql-timeout")]);
    const rows = await sql.query<{ slug: string; keeper: string | null }>(
      `select d.slug, k.slug as keeper
         from daycares d
         join listing_suppression s on s.listing_id = d.id and s.lifted_at is null and s.reason like 'duplicate_of:%'
         join daycares k on lower(k.id) = lower(substr(s.reason, length('duplicate_of:') + 1))
        where d.slug = any($1::text[])
          and k.id <> d.id
          and exists (select 1 from daycares pub where pub.id = k.id and ${PUBLIC_LISTING_SQL})
          and not exists (select 1 from listing_suppression ks where ks.listing_id = k.id and ks.lifted_at is null)
        limit 5`,
      [keys],
    );
    const exact = rows.find((row) => row.slug === slug) ?? rows[0];
    const keeper = String(exact?.keeper ?? "").trim();
    return keeper && keeper.toLowerCase() !== slug.trim().toLowerCase() ? keeper : null;
  } catch {
    return null;
  }
}

/**
 * Slug of a hidden possible-second-site row. Does not follow merged_into.
 * A PEI name fault and a merged duplicate return null here.
 */
export async function neonHiddenReviewPlace(slug: string): Promise<{ city: string; province: string } | null> {
  const keys = listingSlugLookupKeys(slug);
  if (keys.length === 0) return null;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "catalog-sql-timeout")]);
    const rows = await sql.query<{
      slug: string;
      city: string | null;
      province: string | null;
      merged_into: string | null;
      import_fault: string | null;
    }>(
      `select slug, city, province, merged_into, import_fault
         from daycares
        where slug = any($1::text[])
        limit 5`,
      [keys],
    );
    const exact = rows.find((row) => row.slug === slug) ?? rows[0];
    if (!exact) return null;
    return hiddenReviewPlaceFromRow({
      city: exact.city,
      province: exact.province,
      mergedInto: exact.merged_into,
      importFault: exact.import_fault,
    });
  } catch {
    return null;
  }
}

/** Any database row for this id, including hidden and retired. Null when it is absent or the database did not answer. */
export async function neonCatalogById(id: string): Promise<CatalogDaycare | null> {
  const wanted = String(id || "").trim();
  if (!wanted || typeof window !== "undefined") return null;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "catalog-sql-timeout")]);
    const rows = await sql.query<CatalogDbRow>(
      `select ${CATALOG_SELECT} from daycares where id = $1 limit 1`,
      [wanted],
    );
    const row = rows[0];
    if (!row || !catalogRowRenderable(row)) return null;
    return catalogRowToListing(row);
  } catch {
    return null;
  }
}

/** Every matching database row, including hidden and retired. Null when the database did not answer. */
export async function neonCatalogByIds(ids: string[]): Promise<CatalogDaycare[] | null> {
  return (await neonCatalogByIdsResult(ids))?.rows ?? null;
}

export async function neonCatalogByIdsResult(ids: string[], _opts?: SearchReadOptions): Promise<SearchBatch<CatalogDaycare> | null> {
  if (typeof window !== "undefined") return null;
  const wanted = ids.filter(Boolean);
  if (wanted.length === 0) return { rows: [], evidence: searchEvidence({ status: "complete", source: "primary" }) };
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "catalog-sql-timeout")]);
    const rows = await sql.query<CatalogDbRow>(
      `select ${CATALOG_SELECT} from daycares where id = any($1::text[])`,
      [wanted],
    );
    return { rows: rows.filter(catalogRowRenderable).map(catalogRowToListing), evidence: searchEvidence({ status: "complete", source: "primary" }) };
  } catch {
    return null;
  }
}

export async function queryNeonNearby(
  origin: { lat: number; lng: number },
  radiusKm: number,
  sql?: Sql,
  limit = 400,
): Promise<(CatalogDaycare & { distanceKm?: number })[] | null> {
  return (await queryNeonNearbyResult(origin, radiusKm, sql, limit))?.rows ?? null;
}

export async function queryNeonNearbyResult(
  origin: { lat: number; lng: number },
  radiusKm: number,
  sql?: Sql,
  limit = 400,
  opts?: SearchReadOptions,
): Promise<SearchBatch<CatalogDaycare & { distanceKm?: number }> | null> {
  if (dbSource !== "neon") return null;
  const radius = clampRadiusKm(radiusKm);
  const cap = Math.min(CITY_TYPE_LIST_CAP, Math.max(1, Math.floor(limit)));
  const cacheKey = JSON.stringify(["nearby", origin.lat, origin.lng, radius, cap]);
  const cached = opts?.refresh ? undefined : readTimed(nearbyCache, cacheKey, LIST_TTL_MS);
  if (cached) return cached;
  try {
    const client = sql ?? (await Promise.race([getSql(), rejectAfter(6000, "nearby-sql-timeout")]));
    if (!(await postgisReady(client))) return null;
    const meters = radius * 1000;
    const rows = await Promise.race([
      client.query<CatalogDbRow>(neonNearSql(limit), [origin.lng, origin.lat, meters]),
      rejectAfter(6000, "nearby-dwithin-timeout"),
    ]);
    const listed = rows
      .filter(catalogRowRenderable)
      .map((row) => ({
        ...catalogRowToListing(row),
        distanceKm: Math.round(Number(row.distance_km) * 10) / 10,
      }))
      .filter(isPublicListing);
    return rememberTimed(nearbyCache, cacheKey, { rows: listed, evidence: candidateEvidence(rows.length, cap) });
  } catch {
    return null;
  }
}

export async function nearbyFromNeonIfPreferred(
  origin: { lat: number; lng: number },
  radiusKm: number,
): Promise<(CatalogDaycare & { distanceKm?: number })[] | null> {
  if (!(await isNeonCatalogPreferred())) return null;
  return queryNeonNearby(origin, radiusKm);
}

export async function readCatalogHealth(): Promise<CatalogRuntime> {
  const source = catalogSourceFromEnv();
  const minCount = neonCatalogMinCount();
  if (dbSource !== "neon") {
    return describeCatalogRuntime({ source, neonAvailable: false, publicCount: 0, minCount });
  }
  try {
    const sql = await Promise.race([getSql(), rejectAfter(4000, "catalog-health-timeout")]);
    const publicCount = await countPublicDaycares(sql);
    return describeCatalogRuntime({ source, neonAvailable: true, publicCount, minCount });
  } catch {
    return describeCatalogRuntime({ source, neonAvailable: false, publicCount: 0, minCount });
  }
}

export async function queryNeonNearbyDual(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
  sql?: Sql,
): Promise<(CatalogDaycare & { distanceKm?: number })[] | null> {
  return (await queryNeonNearbyDualResult(originA, originB, radiusKm, sql))?.rows ?? null;
}

export async function queryNeonNearbyDualResult(
  originA: { lat: number; lng: number },
  originB: { lat: number; lng: number },
  radiusKm: number,
  sql?: Sql,
  opts?: SearchReadOptions,
): Promise<SearchBatch<CatalogDaycare & { distanceKm?: number }> | null> {
  if (dbSource !== "neon") return null;
  const radius = clampRadiusKm(radiusKm);
  const cacheKey = JSON.stringify(["dual", originA.lat, originA.lng, originB.lat, originB.lng, radius, 400]);
  const cached = opts?.refresh ? undefined : readTimed(nearbyCache, cacheKey, LIST_TTL_MS);
  if (cached) return cached;
  try {
    const client = sql ?? (await Promise.race([getSql(), rejectAfter(6000, "nearby-sql-timeout")]));
    if (!(await postgisReady(client))) return null;
    const meters = radius * 1000;
    const rows = await Promise.race([
      client.query<CatalogDbRow>(NEON_DUAL_NEAR_SQL, [originA.lng, originA.lat, meters, originB.lng, originB.lat]),
      rejectAfter(6000, "nearby-dual-dwithin-timeout"),
    ]);
    const listed = rows
      .filter(catalogRowRenderable)
      .map((row) => ({
        ...catalogRowToListing(row),
        distanceKm: Math.round(Number(row.distance_km) * 10) / 10,
      }))
      .filter(isPublicListing);
    return rememberTimed(nearbyCache, cacheKey, { rows: listed, evidence: candidateEvidence(rows.length, 400) });
  } catch {
    return null;
  }
}

/** Names only, cached. Name search fuzzy-matches this, then loads list rows for hits. */
export async function queryNeonPublicNameIndex(): Promise<PublicNameIndexRow[] | null> {
  return (await queryNeonPublicNameIndexResult())?.rows ?? null;
}

export async function queryNeonPublicNameIndexResult(opts?: SearchReadOptions): Promise<SearchBatch<PublicNameIndexRow> | null> {
  if (dbSource !== "neon") return null;
  if (!opts?.refresh && nameIndexCache && Date.now() - nameIndexCache.at < NAME_TTL_MS) return nameIndexCache.value;
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "name-index-timeout")]);
    const rows = await sql.query<PublicNameIndexRow>(
      `select id, slug, name, name_fr
         from daycares
        where ${PUBLIC_LISTING_SQL}`,
    );
    const batch = { rows, evidence: searchEvidence({ status: "complete", source: "primary" }) };
    nameIndexCache = { at: Date.now(), value: batch };
    return batch;
  } catch {
    return null;
  }
}

/** List columns for a name-search hit set. Null when the database did not answer. */
export async function queryNeonListingsByIds(ids: string[]): Promise<CatalogDaycare[] | null> {
  return (await queryNeonListingsByIdsResult(ids))?.rows ?? null;
}

export async function queryNeonListingsByIdsResult(ids: string[], _opts?: SearchReadOptions): Promise<SearchBatch<CatalogDaycare> | null> {
  if (dbSource !== "neon") return null;
  const wanted = [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
  if (!wanted.length) return { rows: [], evidence: searchEvidence({ status: "complete", source: "primary" }) };
  try {
    const sql = await Promise.race([getSql(), rejectAfter(6000, "name-rows-timeout")]);
    const rows = await sql.query<CatalogDbRow>(
      `select ${CATALOG_LIST_SELECT} from daycares where id = any($1::text[])`,
      [wanted],
    );
    const byId = new Map(
      rows.filter(catalogRowRenderable).map((row) => [row.id, catalogRowToListing(row)] as const),
    );
    return {
      rows: wanted.map((id) => byId.get(id)).filter((row): row is CatalogDaycare => Boolean(row) && isPublicListing(row)),
      evidence: searchEvidence({ status: "complete", source: "primary" }),
    };
  } catch {
    return null;
  }
}
