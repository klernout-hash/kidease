/**
 * Home address redaction. No database and no session.
 * The offset stays here so a public page cannot reverse the circle.
 */

import {
  approximateDistanceKm,
  homeAddressIsPublic,
  isHomeDaycare,
  postalFsa,
  publicHomeCity,
  publicHomePlace,
  type HomeSignals,
} from "./home-address-privacy.ts";
import type { MapCluster, MapPin, MapViewData } from "./map-cluster.ts";
import { nodeBuiltin } from "./node-builtin.ts";

const EARTH_M = 6_371_000;

export type HomeViewer = {
  userId: string | null;
  revealAll: boolean;
  revealIds: Set<string>;
};

export const GUEST_HOME_VIEWER: HomeViewer = {
  userId: null,
  revealAll: false,
  revealIds: new Set(),
};

type HomeRecord = HomeSignals & {
  id: string;
  lat: number;
  lng: number;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  postalCode?: string | null;
  postal_code?: string | null;
  neighbourhood?: string | null;
  googlePlaceId?: string | null;
  description?: string | null;
  descriptionFr?: string | null;
  tagline?: string | null;
  taglineFr?: string | null;
  promoText?: string | null;
  valuesNote?: string | null;
  hours?: string | null;
  hoursFr?: string | null;
  distanceKm?: number;
  addressProtected?: boolean;
  mapRadiusM?: number | null;
  addressPlace?: string | null;
  distanceApproximate?: boolean;
  [key: string]: unknown;
};

const TEXT_KEYS = [
  "description",
  "descriptionFr",
  "tagline",
  "taglineFr",
  "promoText",
  "valuesNote",
  "hours",
  "hoursFr",
] as const;

function roundCoord(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

type CryptoBuiltin = typeof import("node:crypto");

let offsetKey: Buffer | null = null;

function serverCrypto(): CryptoBuiltin {
  const crypto = nodeBuiltin("node:crypto") as unknown as CryptoBuiltin | null;
  if (!crypto) throw new Error("Home map offsets run on the server.");
  return crypto;
}

/**
 * Server-only key for the home pin offset. Anyone holding it can walk a public
 * pin back to the door, so it must never reach the client bundle or the repo.
 * Vercel deploys refuse to run without a stable key: a per-instance key would
 * publish several different points for one home, and their average is the door.
 */
function homeOffsetKey(): Buffer {
  if (offsetKey) return offsetKey;
  const crypto = serverCrypto();
  const env = globalThis.process?.env ?? {};
  const dedicated = String(env.HOME_MAP_OFFSET_KEY || "").trim();
  const auth = String(env.BETTER_AUTH_SECRET || "").trim();
  if (dedicated) {
    offsetKey = Buffer.from(dedicated, "utf8");
  } else if (auth) {
    offsetKey = crypto.createHmac("sha256", auth).update("kidease-home-map-offset:v1").digest();
  } else if (env.VERCEL) {
    throw new Error(
      "Set HOME_MAP_OFFSET_KEY or BETTER_AUTH_SECRET before showing home daycare pins.",
    );
  } else {
    offsetKey = crypto.randomBytes(32);
  }
  return offsetKey;
}

function homeOffsetParams(id: string): { radiusM: number; fraction: number; bearing: number } {
  const digest = serverCrypto()
    .createHmac("sha256", homeOffsetKey())
    .update(`ke-home-offset:${id}`)
    .digest();
  return {
    radiusM: 500 + (digest.readUInt32BE(0) % 501),
    fraction: 0.35 + (digest.readUInt32BE(4) % 26) / 100,
    bearing: ((digest.readUInt32BE(8) % 3600) / 10) * (Math.PI / 180),
  };
}

/**
 * Stable point 35–60% of the way from the door to the edge of a 500–1000 m
 * circle. The same listing id always lands on the same point for one key.
 */
export function approximateHomePoint(
  id: string,
  lat: number,
  lng: number,
): { lat: number; lng: number; radiusM: number } {
  const { radiusM, fraction, bearing } = homeOffsetParams(id);
  const offsetM = Math.round(radiusM * fraction);
  const latR = (lat * Math.PI) / 180;
  const lngR = (lng * Math.PI) / 180;
  const ang = offsetM / EARTH_M;
  const lat2 = Math.asin(
    Math.sin(latR) * Math.cos(ang) + Math.cos(latR) * Math.sin(ang) * Math.cos(bearing),
  );
  const lng2 =
    lngR +
    Math.atan2(
      Math.sin(bearing) * Math.sin(ang) * Math.cos(latR),
      Math.cos(ang) - Math.sin(latR) * Math.sin(lat2),
    );
  return {
    lat: roundCoord((lat2 * 180) / Math.PI),
    lng: roundCoord((((lng2 * 180) / Math.PI + 540) % 360) - 180),
    radiusM,
  };
}

/**
 * The point search measures a listing from. A home daycare whose street is not public is
 * measured from the same approximate point its map pin shows, so distances and the radius
 * filter cannot be used to walk back to the door by searching from several places.
 * Everyone else is measured from the point as stored.
 */
export function homeSearchPoint(
  row: HomeSignals & { id?: string | null; lat?: number | null; lng?: number | null },
): { lat: number; lng: number; approximate: boolean } {
  const lat = Number(row.lat);
  const lng = Number(row.lng);
  const id = String(row.id || "");
  const protectedHome = (isHomeDaycare(row) || row.protectedHome === true) && !homeAddressIsPublic(row);
  if (!protectedHome || !id || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return { lat, lng, approximate: false };
  }
  const approx = approximateHomePoint(id, lat, lng);
  return { lat: approx.lat, lng: approx.lng, approximate: true };
}

/** A protected home's search point is at most 600 m from its door; widen candidate queries by this. */
export const HOME_SEARCH_WIDEN_KM = 1;

export function circleBounds(lat: number, lng: number, radiusM: number) {
  const dLat = radiusM / 111_320;
  const cos = Math.cos((lat * Math.PI) / 180);
  const dLng = radiusM / (111_320 * (Math.abs(cos) < 0.2 ? 0.2 : Math.abs(cos)));
  return {
    minLat: lat - dLat,
    maxLat: lat + dLat,
    minLng: lng - dLng,
    maxLng: lng + dLng,
  };
}

function postalOf(row: HomeRecord): string {
  return String(row.postalCode || row.postal_code || "");
}

function scrubText(value: string, secrets: string[]): string {
  let next = value;
  for (const secret of secrets) {
    const token = secret.trim();
    if (token.length < 4) continue;
    next = next.split(token).join(" ");
  }
  return next
    .replace(/\bat\s*,/gi, "in")
    .replace(/\bau\s*,/gi, "à")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/\s+\./g, ".")
    .trim();
}

function secretTokens(address: string, postal: string): string[] {
  const compact = postal.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const spaced = compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : "";
  return [address, postal, compact, spaced].filter((token) => token.trim().length >= 4);
}

export function viewerSeesHome(
  viewer: HomeViewer,
  row: HomeSignals & { id?: string | null },
): boolean {
  const home = isHomeDaycare(row) || row.protectedHome === true;
  if (!home) return true;
  if (homeAddressIsPublic(row)) return true;
  if (viewer.revealAll) return true;
  const id = String(row.id || "");
  return Boolean(id) && viewer.revealIds.has(id);
}

export function protectHomeRecord<T extends HomeRecord>(row: T, seeExact: boolean): T {
  if (!isHomeDaycare(row) || seeExact) {
    return { ...row, addressProtected: false, mapRadiusM: null, distanceApproximate: false };
  }
  const address = String(row.address || "");
  const postal = postalOf(row);
  const approx = approximateHomePoint(row.id, Number(row.lat), Number(row.lng));
  const tokens = secretTokens(address, postal);
  const next = { ...row };
  next.address = "";
  next.postalCode = postalFsa(postal);
  if ("postal_code" in next) next.postal_code = next.postalCode;
  next.lat = approx.lat;
  next.lng = approx.lng;
  next.addressProtected = true;
  // The street sometimes sits in the city field too: a home never shows it.
  if (typeof row.city === "string") next.city = publicHomeCity(row.city);
  next.mapRadiusM = approx.radiusM;
  next.addressPlace = publicHomePlace({
    city: row.city,
    neighbourhood: row.neighbourhood,
    postalCode: postal,
  });
  next.distanceApproximate = true;
  next.googlePlaceId = null;
  if (typeof next.distanceKm === "number") {
    next.distanceKm = approximateDistanceKm(next.distanceKm);
  }
  for (const key of TEXT_KEYS) {
    const value = next[key];
    if (typeof value === "string" && value) next[key] = scrubText(value, tokens);
  }
  return next;
}

function isRecord(value: unknown): value is HomeRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as HomeRecord;
  return (
    typeof row.id === "string" &&
    row.id.length > 0 &&
    typeof row.lat === "number" &&
    typeof row.lng === "number"
  );
}

function collectSecrets(
  value: unknown,
  viewer: HomeViewer,
  out: Array<{ address: string; postal: string; lat: number; lng: number }>,
) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectSecrets(item, viewer, out);
    return;
  }
  if (isRecord(value) && isHomeDaycare(value) && !viewerSeesHome(viewer, value)) {
    out.push({
      address: String(value.address || ""),
      postal: postalOf(value),
      lat: Number(value.lat),
      lng: Number(value.lng),
    });
  }
  for (const item of Object.values(value)) collectSecrets(item, viewer, out);
}

function coordsMatch(lat: number, lng: number, secret: { lat: number; lng: number }): boolean {
  return Math.abs(lat - secret.lat) < 1e-4 && Math.abs(lng - secret.lng) < 1e-4;
}

function scrubNode(
  value: unknown,
  secrets: Array<{ address: string; postal: string; lat: number; lng: number }>,
): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) scrubNode(item, secrets);
    return;
  }
  const row = value as Record<string, unknown>;
  if (typeof row.lat === "number" && typeof row.lng === "number") {
    const hit = secrets.find((secret) => coordsMatch(row.lat as number, row.lng as number, secret));
    if (hit && typeof row.id === "string") {
      const approx = approximateHomePoint(row.id, hit.lat, hit.lng);
      row.lat = approx.lat;
      row.lng = approx.lng;
      if (typeof row.address === "string") row.address = "";
      if (typeof row.postalCode === "string") row.postalCode = postalFsa(hit.postal);
      row.mapRadiusM = approx.radiusM;
      row.addressProtected = true;
    }
  }
  for (const [key, item] of Object.entries(row)) {
    if (typeof item === "string") {
      const tokens = secrets.flatMap((secret) => secretTokens(secret.address, secret.postal));
      const next = scrubText(item, tokens);
      if (next !== item) row[key] = next;
    } else {
      scrubNode(item, secrets);
    }
  }
}

/** Clone a public payload and strip home streets and exact coordinates. */
export function sealHomeRecords<T>(value: T, viewer: HomeViewer = GUEST_HOME_VIEWER): T {
  const secrets: Array<{ address: string; postal: string; lat: number; lng: number }> = [];
  collectSecrets(value, viewer, secrets);
  let clone = structuredClone(value) as T;
  if (isRecord(clone) && isHomeDaycare(clone) && !viewerSeesHome(viewer, clone)) {
    clone = protectHomeRecord(clone, false) as T;
  }
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        if (isRecord(node[i]) && isHomeDaycare(node[i]) && !viewerSeesHome(viewer, node[i])) {
          node[i] = protectHomeRecord(node[i], false);
        } else {
          walk(node[i]);
        }
      }
      return;
    }
    const row = node as Record<string, unknown>;
    for (const key of Object.keys(row)) {
      const child = row[key];
      if (isRecord(child) && isHomeDaycare(child) && !viewerSeesHome(viewer, child)) {
        row[key] = protectHomeRecord(child, false);
      } else {
        walk(child);
      }
    }
  };
  walk(clone);
  if (secrets.length) scrubNode(clone, secrets);
  return clone;
}

export function presentPin(pin: MapPin, viewer: HomeViewer): MapPin {
  const {
    protectedHome: _home,
    showPublicAddress,
    facilityType: _type,
    amenities: _amenities,
    ...rest
  } = pin;
  const home = Boolean(pin.protectedHome) || isHomeDaycare(pin);
  if (!home || viewerSeesHome(viewer, { ...pin, showPublicAddress })) {
    return { ...rest, radiusM: undefined };
  }
  const approx = approximateHomePoint(pin.id, pin.lat, pin.lng);
  return {
    ...rest,
    lat: approx.lat,
    lng: approx.lng,
    address: "",
    postalCode: postalFsa(pin.postalCode),
    radiusM: approx.radiusM,
  };
}

export function presentMapView(view: MapViewData, viewer: HomeViewer): MapViewData {
  if (view.mode === "pins") {
    return { ...view, pins: view.pins.map((pin) => presentPin(pin, viewer)) };
  }
  return {
    ...view,
    clusters: view.clusters.map((cluster) => presentCluster(cluster, viewer)),
  };
}

function presentCluster(cluster: MapCluster, viewer: HomeViewer): MapCluster {
  if (!cluster.pin || cluster.count !== 1) {
    if (!cluster.pin) return cluster;
    return { ...cluster, pin: presentPin(cluster.pin, viewer) };
  }
  const pin = presentPin(cluster.pin, viewer);
  if (!pin.radiusM) return { ...cluster, pin };
  return {
    ...cluster,
    lat: pin.lat,
    lng: pin.lng,
    ...circleBounds(pin.lat, pin.lng, pin.radiusM),
    pin,
  };
}
