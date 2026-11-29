/**
 * N-47: one navigation pattern per form factor, the same for every role.
 *
 * - Phone and tablet portrait: bottom tabs only.
 * - Tablet landscape (iPad 1180x820, Fire 1920x1200) and desktop: one sticky sidebar.
 * - Wide foldables: the same tabs in a leading rail.
 *
 * Windows desktop also uses the sidebar when its window is portrait.
 * Keep in step with the `ke-side`
 * variant (and the bar rule) in src/styles.css and the channel rule in public/channel-boot.js.
 */
export const SIDE_NAV_MIN_WIDTH = 1024;

export const SIDE_NAV_QUERY = `(min-width: ${SIDE_NAV_MIN_WIDTH}px) and (aspect-ratio > 1/1)`;

export type NavFormFactor = "tabs" | "rail" | "side";

/** A portrait or square window keeps the bottom tabs. */
export function navFormFactor(width: number, height: number, microsoftStore = false): NavFormFactor {
  if (width >= SIDE_NAV_MIN_WIDTH && (microsoftStore || width > height)) return "side";
  if (width >= 900 && width < SIDE_NAV_MIN_WIDTH && height > 0 && width / height >= 6 / 5) return "rail";
  return "tabs";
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
