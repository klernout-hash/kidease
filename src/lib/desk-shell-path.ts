/**
 * Routes that are a KidEase desk. They always use the shared app shell.
 * A wide browser does not switch them back to the public website chrome.
 * Marketing pages (about, legal, how-it-works, plans) are not desks.
 */

const DESK_PREFIXES = [
  "/search",
  "/daycare",
  "/parent",
  "/provider",
  "/inbox",
  "/saved",
  "/menu",
  "/account",
  "/admin",
  "/gov",
  "/claim",
  "/for-daycares",
  "/help",
  "/login",
  "/signup",
  "/support",
  "/notifications",
  "/call",
  "/video",
  "/verify-2fa",
  "/logout",
] as const;

export function bareDeskPath(pathname: string): string {
  let path = pathname.split("?")[0]?.split("#")[0] ?? "/";
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (path === "/fr") return "/";
  if (path.startsWith("/fr/")) return path.slice(3);
  return path || "/";
}

/** Guest, parent, daycare, staff, admin, and government routes. */
export function isDeskShellPath(pathname: string | null | undefined): boolean {
  const bare = bareDeskPath(pathname || "/");
  if (bare === "/") return true;
  return DESK_PREFIXES.some((prefix) => bare === prefix || bare.startsWith(`${prefix}/`) || bare.startsWith(`${prefix}-`));
}
