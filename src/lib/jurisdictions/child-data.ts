/**
 * Children's-data rules per country, as one policy object that analytics,
 * session replay and ad/paid-slot code paths read. Pure.
 *
 * Canada: today's behaviour (coarse child-count buckets allowed, no ads near
 * child data). India (DPDP s. 9): no analytics on child records, no tracking or
 * behavioural monitoring on screens with child data, no ads near child data,
 * no targeted ads directed at children.
 */
import { DEFAULT_COUNTRY, countryCode, getJurisdiction } from "./registry.ts";
import type { CountryCode, CountryJurisdiction } from "./types.ts";

export type ChildDataPolicy = {
  country: CountryCode;
  /** Any analytics event derived from a child record. */
  analyticsOnChildRecords: boolean;
  /** Coarse "0 / 1-5 / 6+" child counts on otherwise non-child events. */
  coarseChildBuckets: boolean;
  /** Session replay, heatmaps or behavioural tracking on child-data screens. */
  trackingOnChildSurfaces: boolean;
  /** Any ad, sponsored or paid slot on or next to child data. */
  adSlotsNearChildData: boolean;
  targetedAdsToChildren: boolean;
  consentMechanism: CountryJurisdiction["childData"]["consentMechanism"];
};

/** Events whose only source is a child record (ages, enrolment of a named child). */
export const CHILD_RECORD_EVENTS: ReadonlySet<string> = new Set([
  "multi_child_search_run",
  "enrolment_requested",
  "booking_created",
]);

const CHILD_KEY = /child|kid|infant|toddler|age_months|birth|allerg|enrol/i;

export function childDataPolicy(jurisdiction: CountryJurisdiction | CountryCode | null | undefined): ChildDataPolicy {
  const j =
    typeof jurisdiction === "string"
      ? getJurisdiction(jurisdiction)
      : (jurisdiction ?? getJurisdiction(DEFAULT_COUNTRY));
  const c = j.childData;
  const analytics = c.childRecordAnalytics !== "off";
  return {
    country: j.code,
    analyticsOnChildRecords: analytics,
    coarseChildBuckets: analytics,
    trackingOnChildSurfaces: c.trackingOnChildSurfaces,
    adSlotsNearChildData: c.adsNearChildData,
    targetedAdsToChildren: c.targetedAdsToChildren,
    consentMechanism: c.consentMechanism,
  };
}

/** Country code (any case) or null -> policy. Unknown -> Canada. */
export function childDataPolicyFor(country?: string | null): ChildDataPolicy {
  return childDataPolicy(countryCode(country) ?? DEFAULT_COUNTRY);
}

/**
 * Apply the policy to one analytics event. Returns null to drop the event.
 * Canada: returns the same properties object untouched.
 */
export function applyChildAnalyticsPolicy<T extends Record<string, unknown>>(
  policy: ChildDataPolicy,
  event: string,
  properties: T,
): T | null {
  if (policy.analyticsOnChildRecords && policy.coarseChildBuckets) return properties;
  if (!policy.analyticsOnChildRecords && CHILD_RECORD_EVENTS.has(event)) return null;
  if (policy.coarseChildBuckets) return properties;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(properties)) {
    if (!CHILD_KEY.test(k)) out[k] = v;
  }
  return out as T;
}

/** Sponsored or paid slot. `nearChildData` = the page shows a child record. */
export function adSlotAllowed(policy: ChildDataPolicy, input: { nearChildData: boolean; audienceIsChild?: boolean }): boolean {
  if (input.audienceIsChild && !policy.targetedAdsToChildren) return false;
  if (input.nearChildData && !policy.adSlotsNearChildData) return false;
  return true;
}

/** Session replay or behavioural tracking on this screen. */
export function trackingAllowedOnSurface(policy: ChildDataPolicy, input: { childSurface: boolean }): boolean {
  if (input.childSurface && !policy.trackingOnChildSurfaces) return false;
  return true;
}
