/**
 * The three extra rows on the home page (Kyle, 2 Dec 2026): Infant care, Verified
 * centres, New on KidEase. Each row shows only when real listings back it, and it is
 * built from facts already on the card. Nothing here is estimated.
 */

import { showLicenceVerifiedBadge } from "./license-status.ts";
import { spotAgeForMonths } from "./standard-age-groups.ts";

/** A row never holds more than this many cards. Matches the other home rows. */
export const HOME_ROW_CAP = 18;
/** "New on KidEase" means the centre joined within this many days. */
export const NEW_ON_KIDEASE_DAYS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

export type HomeRowListing = {
  id: string;
  agesKnown?: boolean | null;
  ageMinMonths?: number | null;
  live?: boolean | null;
  claimedAt?: string | null;
  licenseStatus?: string | null;
  registryMatchState?: string | null;
  licenseVerificationSource?: string | null;
  licenseVerifiedAt?: unknown;
};

function cap<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
    if (out.length >= HOME_ROW_CAP) break;
  }
  return out;
}

/** Centres whose confirmed ages start in the infant group. An unconfirmed age range never counts. */
export function infantCareRows<T extends HomeRowListing>(rows: readonly T[]): T[] {
  return cap(
    rows.filter(
      (row) =>
        row.agesKnown === true &&
        typeof row.ageMinMonths === "number" &&
        Number.isFinite(row.ageMinMonths) &&
        spotAgeForMonths(row.ageMinMonths) === "infant",
    ),
  );
}

/** Centres whose licence document KidEase has checked and approved. Same test as the Licence verified badge. */
export function verifiedCentreRows<T extends HomeRowListing>(rows: readonly T[]): T[] {
  return cap(rows.filter((row) => showLicenceVerifiedBadge(row)));
}

/** Live centres that joined KidEase in the last 60 days, newest first. */
export function newOnKidEaseRows<T extends HomeRowListing>(rows: readonly T[], now = Date.now()): T[] {
  const cutoff = now - NEW_ON_KIDEASE_DAYS * DAY_MS;
  const joined = (row: T) => (row.claimedAt ? Date.parse(row.claimedAt) : Number.NaN);
  return cap(
    rows
      .filter((row) => {
        const at = joined(row);
        return row.live === true && Number.isFinite(at) && at >= cutoff && at <= now;
      })
      .sort((a, b) => joined(b) - joined(a)),
  );
}
