/**
 * The three extra rows on the home page (Kyle, 2 Dec 2026): Infant care, Verified
 * centres, New on KidEase. Each row shows only when real listings back it, and it is
 * built from facts already on the card. Nothing here is estimated.
 */

import { listingSubsidy } from "./fee-program.ts";
import { showLicenceVerifiedBadge } from "./license-status.ts";
import { spotAgeForMonths, standardGroupsForRange } from "./standard-age-groups.ts";

/** A row never holds more than this many cards. Matches the other home rows. */
export const HOME_ROW_CAP = 18;
/** "New on KidEase" means the centre joined within this many days. */
export const NEW_ON_KIDEASE_DAYS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

export type HomeRowListing = {
  id: string;
  agesKnown?: boolean | null;
  ageMinMonths?: number | null;
  ageMaxMonths?: number | null;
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

/**
 * More rows (Kyle, 3 Dec 2026: "10 rows on every device", each backed by real centres).
 * The rules below use only facts already on the card. A row with no centres is not shown.
 */

/** "Closest to you": centres with a known distance, nearest first. Skips the ids already leading the open-spots row. */
export function closestRows<T extends { id: string; distanceKm?: number | null }>(
  rows: readonly T[],
  skip: Iterable<string> = [],
): T[] {
  const skipped = new Set(skip);
  return cap(
    rows
      .filter((row) => !skipped.has(row.id) && typeof row.distanceKm === "number" && Number.isFinite(row.distanceKm) && row.distanceKm >= 0)
      .slice()
      .sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number)),
  );
}

export type FeeRowInput = { id: string; province?: string | null; feeProgram?: string | null; facilityType?: string | null; name?: string | null };

/**
 * "CA$10 a day near you": only centres whose confirmed fee program is the CA$10 a day program (the green fee pill).
 * In the Northwest Territories and Yukon the program is a reduced fee, never "$10 a day": those centres form a
 * "Reduced fees near you" row instead, and only when there is no CA$10 row.
 */
export function feeProgramRows<T extends FeeRowInput>(
  rows: readonly T[],
  subsidyOf: (row: T) => { subsidy_type: string } | null = (row) => listingSubsidy(row as never),
): { kind: "ten" | "reduced"; rows: T[] } {
  const ten: T[] = [];
  const north: T[] = [];
  for (const row of rows) {
    const type = subsidyOf(row)?.subsidy_type;
    if (type === "ten" || type === "ten_max") ten.push(row);
    else if (type === "reduced" && /^(NT|YT)$/i.test(String(row.province || "").trim())) north.push(row);
  }
  if (ten.length) return { kind: "ten", rows: cap(ten) };
  return { kind: "reduced", rows: cap(north) };
}

/** Centres whose confirmed age range includes the group. An unconfirmed range never counts. */
export function ageGroupRows<T extends HomeRowListing>(rows: readonly T[], group: "toddler" | "preschool"): T[] {
  return cap(
    rows.filter(
      (row) => row.agesKnown === true && standardGroupsForRange(row.ageMinMonths, row.ageMaxMonths).includes(group),
    ),
  );
}

/**
 * Two rows side by side never open with the same three centres. When they would, the next row's
 * opening centres move to its end; nothing is removed and nothing is added.
 */
export function offsetSameLead<T extends { id: string }>(previous: readonly T[], next: readonly T[], lead = 3): T[] {
  if (previous.length < lead || next.length <= lead) return next.slice();
  const a = previous.slice(0, lead).map((row) => row.id).join("|");
  const b = next.slice(0, lead).map((row) => row.id).join("|");
  if (a !== b) return next.slice();
  return [...next.slice(lead), ...next.slice(0, lead)];
}
