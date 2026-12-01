/**
 * Saved-search params and alert filter matching.
 * Origin lat/lng must come from a real search origin — never invent coordinates.
 */

import { confirmedFeeProgramBadge } from "@/lib/fee-program";
import { hasAmenity, opensEarly, staysLate } from "@/lib/licensing";
import { standardGroupsForRange } from "@/lib/standard-age-groups";
import { vacancyFreshness, vacancyTimestamp } from "@/lib/listing-readiness";
import { clampRadiusKm } from "@/lib/proximity";
import { isClaimVerified } from "@/lib/trust";

export const SAVED_SEARCH_APPLY_KEY = "kidease-apply-saved-search";
export const MAX_SAVED_SEARCHES = 12;
export const MAX_SEARCH_NAME = 80;

export const AGE_BANDS = ["any", "infant", "toddler", "preschool", "school-age"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export const AVAIL_FILTERS = ["any", "open", "waitlist", "unknown"] as const;
export type AvailFilter = (typeof AVAIL_FILTERS)[number];

export const ALERT_KINDS = ["new_centre", "vacancy_reconfirmed", "waitlist_pulse", "request_reply", "area_waitlist"] as const;
export type SearchAlertKind = (typeof ALERT_KINDS)[number];

/** Listing-side filters from search (includes PR #59 honesty chips when present). */
export type SavedSearchFilters = {
  avail: AvailFilter;
  liveOnly: boolean;
  ten: boolean;
  meals: boolean;
  outdoor: boolean;
  inclusive: boolean;
  extended: boolean;
  infantOnly: boolean;
  catchmentOnly: boolean;
  confirmedOnly: boolean;
  readyOnly: boolean;
  claimVerifiedOnly: boolean;
  /** Parent need-by date (YYYY-MM-DD). Alerts wait while this is more than 90 days out. */
  startDate: string | null;
};

export const EMPTY_SEARCH_FILTERS: SavedSearchFilters = {
  avail: "any",
  liveOnly: false,
  ten: false,
  meals: false,
  outdoor: false,
  inclusive: false,
  extended: false,
  infantOnly: false,
  catchmentOnly: false,
  confirmedOnly: false,
  readyOnly: false,
  claimVerifiedOnly: false,
  startDate: null,
};

export type SavedSearch = {
  id: string;
  name: string;
  centerLat: number;
  centerLng: number;
  centerLabel: string;
  radiusKm: number;
  ageBand: AgeBand;
  filters: SavedSearchFilters;
  alertsEnabled: boolean;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SearchAlertPrefs = {
  emailEnabled: boolean;
  inAppEnabled: boolean;
  smsEnabled: boolean;
  emailCommercial: boolean;
  updatedAt: string | null;
  /** Honest: email alerts only leave the box when Resend or SendGrid is configured. */
  emailConfigured: boolean;
  /** Honest: texts only leave Twilio when FEATURE_SMS is armed and credentials exist. */
  smsChannelLive: boolean;
};

export type SearchAlertNotice = {
  id: string;
  savedSearchId: string | null;
  daycareId: string | null;
  kind: SearchAlertKind;
  title: string;
  body: string;
  linkPath: string | null;
  readAt: string | null;
  createdAt: string;
};

export type SearchAlertCandidate = {
  daycareId: string;
  slug: string;
  name: string;
  city: string;
  kind: SearchAlertKind;
  distanceKm: number;
  lastVacancyUpdatedAt: string | null;
  createdAt: string | null;
};

/** Reject missing / non-finite / out-of-range coordinates. Never substitute a city default. */
export function isValidSearchOrigin(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function isAgeBand(raw: unknown): raw is AgeBand {
  return AGE_BANDS.includes(raw as AgeBand);
}

export function isAvailFilter(raw: unknown): raw is AvailFilter {
  return AVAIL_FILTERS.includes(raw as AvailFilter);
}

function flag(value: unknown) {
  return value === true || value === 1 || value === "1";
}

export function parseStartDate(value: unknown): string | null {
  const raw = value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const ts = Date.parse(`${raw}T12:00:00Z`);
  return Number.isFinite(ts) ? raw : null;
}

export function parseSavedSearchFilters(raw: unknown): SavedSearchFilters {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    avail: isAvailFilter(src.avail) ? src.avail : "any",
    liveOnly: flag(src.liveOnly),
    ten: flag(src.ten),
    meals: flag(src.meals),
    outdoor: flag(src.outdoor),
    inclusive: flag(src.inclusive),
    extended: flag(src.extended),
    infantOnly: flag(src.infantOnly),
    catchmentOnly: flag(src.catchmentOnly),
    confirmedOnly: flag(src.confirmedOnly),
    readyOnly: flag(src.readyOnly),
    claimVerifiedOnly: flag(src.claimVerifiedOnly),
    startDate: parseStartDate(src.startDate),
  };
}

export function cleanSearchName(raw: unknown) {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SEARCH_NAME);
}

export function defaultSearchName(label: string, radiusKm: number, ageBand: AgeBand) {
  const place = (label || "").split(",")[0]?.trim() || "Saved search";
  const age = ageBand === "any" ? "" : ` · ${ageBand}`;
  return cleanSearchName(`${place} · ${clampRadiusKm(radiusKm)} km${age}`) || "Saved search";
}

export function matchesAgeBand(
  ageBand: AgeBand,
  row: { agesKnown?: boolean; ageMinMonths: number; ageMaxMonths: number },
) {
  if (ageBand === "any") return true;
  // Unknown ages never match a specific band — including school-age.
  if (row.agesKnown !== true) return false;
  return standardGroupsForRange(row.ageMinMonths, row.ageMaxMonths).includes(ageBand);
}

export type FilterableListing = {
  live?: boolean;
  availabilityKnown?: boolean;
  spotsTotal?: number;
  spotsInfant?: number;
  spotsToddler?: number;
  spotsPreschool?: number;
  amenities?: string;
  hours?: string;
  agesKnown?: boolean;
  ageMinMonths: number;
  ageMaxMonths: number;
  inCatchment?: boolean;
  lastVacancyUpdatedAt?: string | null;
  spotsUpdatedAt?: string | null;
  detailsReady?: boolean;
  claimStatus?: string | null;
  claimed?: boolean;
  claimedAt?: string | null;
  province?: string;
  city?: string | null;
  name?: string | null;
  facilityType?: string | null;
  feeProgram?: string | null;
};

function spotsTotalOf(row: FilterableListing) {
  if (typeof row.spotsTotal === "number") return row.spotsTotal;
  return (row.spotsInfant ?? 0) + (row.spotsToddler ?? 0) + (row.spotsPreschool ?? 0);
}

/** Same chip rules as /search, including PR #59 honesty filters. */
export function listingMatchesSavedFilters(row: FilterableListing, filters: SavedSearchFilters) {
  if (filters.liveOnly && !row.live) return false;
  const spots = spotsTotalOf(row);
  const amenities = row.amenities || "";
  const hours = row.hours || "";
  const known = row.availabilityKnown === true || Boolean(vacancyTimestamp(row));
  const liveFresh =
    Boolean(row.live) && vacancyFreshness(vacancyTimestamp(row)).kind === "fresh";
  if (filters.avail === "open" && !(liveFresh && spots > 0)) return false;
  if (filters.avail === "waitlist" && !(liveFresh && spots <= 0)) return false;
  if (filters.avail === "unknown" && known) return false;
  if (filters.ten && !confirmedFeeProgramBadge(row)) return false;
  if (filters.meals && !hasAmenity(amenities, "meals")) return false;
  if (filters.outdoor && !hasAmenity(amenities, "outdoor") && !hasAmenity(amenities, "yard")) return false;
  if (filters.inclusive && !hasAmenity(amenities, "inclusive")) return false;
  if (filters.extended && !staysLate(hours, amenities) && !opensEarly(hours)) return false;
  if (filters.infantOnly && !(row.agesKnown === true && row.ageMinMonths <= 18)) return false;
  if (filters.catchmentOnly && !row.inCatchment) return false;
  if (filters.confirmedOnly && vacancyFreshness(vacancyTimestamp(row)).kind !== "fresh") return false;
  if (filters.readyOnly && row.detailsReady !== true) return false;
  if (filters.claimVerifiedOnly && !isClaimVerified(row)) return false;
  return true;
}

export function listingMatchesSavedSearch(
  row: FilterableListing,
  search: { ageBand: AgeBand; filters: SavedSearchFilters },
) {
  return matchesAgeBand(search.ageBand, row) && listingMatchesSavedFilters(row, search.filters);
}

/** Listing filters a person picks on purpose. Location, commute and age are not filters. */
export type PickedListingFilters = Pick<
  SavedSearchFilters,
  | "avail"
  | "ten"
  | "meals"
  | "outdoor"
  | "inclusive"
  | "extended"
  | "infantOnly"
  | "catchmentOnly"
  | "confirmedOnly"
  | "readyOnly"
  | "claimVerifiedOnly"
>;

const PICKED_FLAGS = [
  "ten",
  "meals",
  "outdoor",
  "inclusive",
  "extended",
  "infantOnly",
  "catchmentOnly",
  "confirmedOnly",
  "readyOnly",
  "claimVerifiedOnly",
] as const;

/** Shared by the saved-search badge and the search Filters button. */
export function pickedFilterCount(filters: Partial<PickedListingFilters>): number {
  let n = filters.avail && filters.avail !== "any" ? 1 : 0;
  for (const key of PICKED_FLAGS) if (filters[key]) n += 1;
  return n;
}

export function activeFilterCount(filters: SavedSearchFilters, ageBand: AgeBand) {
  let n = ageBand !== "any" ? 1 : 0;
  n += pickedFilterCount(filters);
  if (filters.liveOnly) n += 1;
  if (filters.startDate) n += 1;
  return n;
}

/** One removable chip per active filter on /search. */
export type ActiveSearchFilter =
  | { kind: "avail"; value: string }
  | { kind: "flag"; key: Exclude<(typeof PICKED_FLAGS)[number], "inclusive"> }
  | { kind: "favorites" }
  | { kind: "careType"; value: string }
  | { kind: "facility" }
  | { kind: "pioneer"; key: "cwelcc" | "meals" | "subsidy" }
  /** "Inclusive / special needs", "Inclusive" and "Extra support" are one need. */
  | { kind: "support" }
  | { kind: "spoken"; code: string }
  | { kind: "diet"; key: string }
  | { kind: "licence"; value: string }
  /** One licence or program category from `?tags=`. */
  | { kind: "tag"; value: string };

export type SearchSheetFilterInput = {
  filters: Partial<PickedListingFilters>;
  favoritesOnly?: boolean;
  /** Care type from `?care=`. */
  careType?: string | null;
  /** A facility category named in `?cat=` (home, nursery, before-after). Not from `?age=`. */
  urlFacilityCategory?: boolean;
  /** Pioneer filter params in the URL. */
  pioneer?: { cwelcc?: unknown; inclusive?: unknown; meals?: unknown; subsidy?: unknown; spoken?: unknown };
  /** Diet / support keys from `?diet=`. */
  careKeys?: readonly string[];
  /** Licence bucket from `?licence=`. */
  licence?: string | null;
  /** Licence and program categories from `?tags=`. */
  tags?: readonly string[];
};

/**
 * Active filters picked for this search (sheet chips and filter params in the
 * URL). A saved work address (commute anchor) and a category worked out from
 * the age rail are not filters: the anchor shows as its own chip.
 */
export function searchActiveFilters(input: SearchSheetFilterInput): ActiveSearchFilter[] {
  const out: ActiveSearchFilter[] = [];
  const f = input.filters;
  const pioneer = input.pioneer ?? {};
  const care = [...new Set(input.careKeys ?? [])];
  if (f.avail && f.avail !== "any") out.push({ kind: "avail", value: f.avail });
  for (const key of PICKED_FLAGS) {
    if (key === "inclusive" || !f[key]) continue;
    out.push({ kind: "flag", key });
  }
  if (input.favoritesOnly) out.push({ kind: "favorites" });
  if (input.careType && input.careType !== "any") out.push({ kind: "careType", value: input.careType });
  if (input.urlFacilityCategory) out.push({ kind: "facility" });
  for (const key of ["cwelcc", "meals", "subsidy"] as const) if (pioneer[key]) out.push({ kind: "pioneer", key });
  if (f.inclusive || pioneer.inclusive || care.includes("special-needs")) out.push({ kind: "support" });
  for (const code of String(pioneer.spoken || "").split(",").map((part) => part.trim()).filter(Boolean)) {
    out.push({ kind: "spoken", code });
  }
  for (const key of care) if (key !== "special-needs") out.push({ kind: "diet", key });
  if (input.licence) out.push({ kind: "licence", value: input.licence });
  for (const value of [...new Set(input.tags ?? [])]) out.push({ kind: "tag", value });
  return out;
}

/** The "Filters · N" badge on /search. Always equals the number of active filter chips. */
export function searchSheetFilterCount(input: SearchSheetFilterInput): number {
  return searchActiveFilters(input).length;
}

export function stashSavedSearchToApply(search: SavedSearch) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SAVED_SEARCH_APPLY_KEY, JSON.stringify(search));
  } catch {
    /* ignore */
  }
}

export function takeSavedSearchToApply(): SavedSearch | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SAVED_SEARCH_APPLY_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(SAVED_SEARCH_APPLY_KEY);
    const parsed = JSON.parse(raw) as SavedSearch;
    if (!isValidSearchOrigin(parsed.centerLat, parsed.centerLng)) return null;
    return {
      ...parsed,
      filters: parseSavedSearchFilters(parsed.filters),
      ageBand: isAgeBand(parsed.ageBand) ? parsed.ageBand : "any",
      radiusKm: clampRadiusKm(parsed.radiusKm),
    };
  } catch {
    return null;
  }
}
