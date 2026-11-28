/**
 * N-47: one navigation pattern per form factor, the same for every role.
 *
 * - Phone and tablet portrait: bottom tabs only.
 * - Tablet landscape (iPad 1180x820, Fire 1920x1200) and desktop: one sticky sidebar.
 *
 * Width and shape only, never device. Keep in step with the `ke-side`
 * variant (and the bar rule) in src/styles.css and the channel rule in public/channel-boot.js.
 */
export const SIDE_NAV_MIN_WIDTH = 1024;

export const SIDE_NAV_QUERY = `(min-width: ${SIDE_NAV_MIN_WIDTH}px) and (min-aspect-ratio: 6/5)`;

/** Wider than tall by at least 6:5, the same shape rule the app look already used. */
export const SIDE_NAV_MIN_RATIO = 6 / 5;

export type NavFormFactor = "tabs" | "side";

/** A portrait or near-square window (split view, inner foldable display) keeps the tabs. */
export function navFormFactor(width: number, height: number): NavFormFactor {
  return width >= SIDE_NAV_MIN_WIDTH && height > 0 && width / height >= SIDE_NAV_MIN_RATIO ? "side" : "tabs";
}

/**
 * Desk items the role's primary entries already show at the top of the sidebar.
 * The desk part of the sidebar skips them so nothing is listed twice.
 */
export function sidebarSkipIds(
  desk: "admin" | "support" | "daycare" | "parent",
  opts: { hostListing?: boolean } = {},
): ReadonlySet<string> {
  if (desk === "daycare") return new Set(["today", "listings", "messages", opts.hostListing ? "calendar" : "tours"]);
  if (desk === "parent") return new Set(["saved", "bookings", "messages", "search"]);
  if (desk === "admin") return new Set(["queue", "verify", "mail", "support"]);
  return new Set(["inbox"]);
}
