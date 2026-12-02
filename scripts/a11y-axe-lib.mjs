/** Pages the axe check opens, in English and French. */
export const AXE_PAGES = Object.freeze([
  { id: "home", path: "/" },
  { id: "home-fr", path: "/fr" },
  { id: "login", path: "/login" },
  { id: "login-fr", path: "/fr/login" },
  { id: "signup", path: "/signup" },
  { id: "signup-fr", path: "/fr/signup" },
  { id: "account", path: "/account" },
  { id: "account-fr", path: "/fr/account" },
  { id: "provider", path: "/provider" },
  { id: "provider-fr", path: "/fr/provider" },
  { id: "parent", path: "/parent" },
  { id: "parent-fr", path: "/fr/parent" },
]);

/**
 * Main screens of the six desks, signed in with the loopback role fixtures
 * (POST /api/e2e-seed, E2E_ROLE_FIXTURE=1, 127.0.0.1 only). `role: null` is a guest.
 */
export const AXE_DESK_ROLES = Object.freeze(["guest", "parent", "provider", "staff", "admin", "government"]);

export const AXE_DESK_PAGES = Object.freeze([
  { id: "guest-search", role: "guest", path: "/search" },
  { id: "guest-search-fr", role: "guest", path: "/fr/search" },
  { id: "parent-desk", role: "parent", path: "/parent" },
  { id: "parent-desk-fr", role: "parent", path: "/fr/parent" },
  { id: "parent-inbox", role: "parent", path: "/inbox" },
  { id: "daycare-today", role: "provider", path: "/provider?desk=today" },
  { id: "daycare-today-fr", role: "provider", path: "/fr/provider?desk=today" },
  { id: "daycare-listings", role: "provider", path: "/provider?desk=listings" },
  { id: "daycare-inbox", role: "provider", path: "/inbox?view=centre" },
  { id: "staff-desk", role: "staff", path: "/provider" },
  { id: "staff-desk-fr", role: "staff", path: "/fr/provider" },
  { id: "admin-queue", role: "admin", path: "/admin?tab=queue" },
  { id: "gov-desk", role: "government", path: "/gov" },
  { id: "gov-desk-fr", role: "government", path: "/fr/gov" },
]);

/** The seed endpoint only ever runs on a loopback preview. */
export function loopbackOrigin(origin) {
  try {
    const host = new URL(origin).hostname;
    return host === "127.0.0.1" || host === "localhost";
  } catch {
    return false;
  }
}

export const AXE_BLOCKING_IMPACTS = Object.freeze(["serious", "critical"]);

export function blockingViolations(violations) {
  return (violations || []).filter((item) => AXE_BLOCKING_IMPACTS.includes(item?.impact));
}

export function listingPathFromHref(href) {
  if (!href) return null;
  const path = href.startsWith("http") ? new URL(href).pathname : href.split(/[?#]/)[0];
  const bare = path.replace(/^\/fr(?=\/)/, "");
  if (!bare.startsWith("/daycare/") || bare.startsWith("/daycare/city")) return null;
  return path;
}
