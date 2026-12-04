/**
 * Turn the rows we already store into the facts the badge ladder reads.
 * Pure, so the server module and the tests share one rule.
 *
 * Sources (real rows only, last 12 months):
 * - Rating and reviews: published or approved reviews written by a signed-in parent.
 * - Replies: each time a parent writes after a provider turn (or opens a thread), did a
 *   provider reply within 24 hours? A message younger than 24 hours with no reply yet is
 *   not counted either way.
 * - Spots: the latest of last_vacancy_updated_at and spots_updated_at on the listing.
 * - Licence: verified (license_status "matched") and not expired, suspended or revoked.
 * - Screening: screening_on_file on the listing.
 * - Safety: a safety report about the centre that an admin reviewed (not dismissed) in the
 *   last 12 months counts as upheld. Reports about a single review do not count.
 * - Staff certificates: not tracked yet. Centres enter certificates themselves and we cannot
 *   tell whether every staff member is covered, so Gold Star and up cannot be earned yet.
 */

import type { BadgeFact, BadgeInput } from "./badge-tiers.ts";
import { licenceCompliance } from "./licence-compliance.ts";

/** Facts KidEase does not track yet. Each one blocks the tiers that need it. */
export const BADGE_UNTRACKED_FACTS: readonly BadgeFact[] = ["certificates"];

export type BadgeFactRow = {
  reviewCount: number;
  ratingAvg: number | null;
  /** Parent turns old enough to judge (24 hours or answered). */
  repliesAsked: number;
  repliesWithin24h: number;
  spotsConfirmedAt: string | Date | null;
  licenseStatus: string | null;
  licenseExpiry: string | Date | null;
  screeningOnFile: boolean | null;
  upheldSafetyReports: number;
};

function time(value: string | Date | null): number | null {
  if (value == null) return null;
  const at = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

function isoDate(value: string | Date | null): string | null {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/** Licence valid: verified against the registry, and not expired, suspended or revoked. */
export function badgeLicenceValid(status: string | null, expiry: string | Date | null, now: number): boolean {
  const clean = String(status ?? "").trim().toLowerCase();
  if (clean !== "matched") return false;
  return !licenceCompliance({ licenseStatus: clean, licenseExpiry: isoDate(expiry) }, new Date(now)).offLive;
}

export function badgeInputFromRow(row: BadgeFactRow | null | undefined, now: number): BadgeInput {
  const asked = Number(row?.repliesAsked ?? 0);
  const answered = Number(row?.repliesWithin24h ?? 0);
  const rating = row?.ratingAvg == null ? null : Number(row.ratingAvg);
  return {
    now,
    rating12mo: rating == null || Number.isNaN(rating) ? null : Math.round(rating * 100) / 100,
    reviewCount12mo: Number(row?.reviewCount ?? 0),
    licencesValid: row ? badgeLicenceValid(row.licenseStatus, row.licenseExpiry, now) : false,
    certificatesValid: false,
    screeningsValid: row?.screeningOnFile === true,
    repliesWithin24hPct: asked > 0 ? Math.round((Math.min(answered, asked) / asked) * 100) : null,
    spotsConfirmedAt: row ? time(row.spotsConfirmedAt) : null,
    // Unknown counts as a report: a missing row must not pass the safety gate.
    upheldSafetyReports12mo: row ? Number(row.upheldSafetyReports ?? 0) : 1,
    untracked: BADGE_UNTRACKED_FACTS,
  };
}

/** True on the 1st of the month in Winnipeg, the monthly evaluation day. */
export function isMonthlyBadgeCheck(now: number): boolean {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Winnipeg", day: "numeric" }).format(new Date(now));
  return day === "1";
}
