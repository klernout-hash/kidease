import { adSlotAllowed, childDataPolicyFor } from "./jurisdictions/child-data.ts";

/**
 * FEATURE_SPONSORED_LISTINGS — paid promotion (subscription add-on) is not live yet.
 * Default OFF: no public page shows "Sponsored" / "Commandité".
 * Turn on later with VITE_FEATURE_SPONSORED_LISTINGS=true at build time.
 */
export function sponsoredListingsEnabled(value?: string): boolean {
  return String(value ?? "").trim().toLowerCase() === "true";
}

/**
 * Paid pins sort first only when the same build flag that shows the Sponsored
 * label is on. Default off. This is not a subscription switch and this helper
 * does not turn it on.
 */
export function sponsoredPinsFirst(env?: Record<string, string | undefined>): boolean {
  const source = env ?? (typeof process !== "undefined" && process.env ? process.env : {});
  return sponsoredListingsEnabled(source.VITE_FEATURE_SPONSORED_LISTINGS);
}

export const FEATURE_SPONSORED_LISTINGS = sponsoredListingsEnabled(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_FEATURE_SPONSORED_LISTINGS,
);

/**
 * One sponsored or paid slot. Off unless the build flag is on AND the country's
 * children's-data rules allow it (India: never next to child data).
 */
export function sponsoredSlotAllowed(input: {
  country?: string | null;
  nearChildData: boolean;
  env?: Record<string, string | undefined>;
}): boolean {
  if (!sponsoredPinsFirst(input.env)) return false;
  return adSlotAllowed(childDataPolicyFor(input.country), { nearChildData: input.nearChildData });
}
