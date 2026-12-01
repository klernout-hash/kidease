import { isKidEaseOperatorEmail } from "./admin-email.ts";
import { stripLocalePrefix, verify2faPagePath } from "./locale-path.ts";
import { nativeAdminNotePathFor, nativeShellHidesAdminNow } from "./native-admin.ts";
import { isSafeInternalPath } from "./safe-internal-path.ts";
import type { ViewAsPublic } from "./view-as-public.ts";

export type AppRole = "admin" | "support_lead" | "support" | "provider" | "parent" | "government";
export type DeskKey = "admin" | "support" | "provider" | "parent";

export const DESK_PATH: Record<DeskKey, "/admin" | "/support" | "/provider" | "/parent"> = {
  admin: "/admin",
  support: "/support",
  provider: "/provider",
  parent: "/parent",
};

export const DESK_LABEL: Record<DeskKey, string> = {
  admin: "Admin",
  support: "Support",
  provider: "Daycare",
  parent: "Parent",
};

/** Public deep-link aliases for `?desk=`. Provider tabs (listings, money, …) are not desks. */
export const DESK_QUERY_ALIASES: Record<string, DeskKey> = {
  parent: "parent",
  director: "provider",
  staff: "provider",
  centre: "provider",
  center: "provider",
  daycare: "provider",
  provider: "provider",
  admin: "admin",
  support: "support",
};

export const PROVIDER_TAB_KEYS = [
  "today",
  "requests",
  "money",
  "listings",
  "tours",
  "licence",
  "license",
  "contract",
  "promote",
  "employees",
  "screening",
  "staff",
  "stories",
  "sites",
] as const;

export const STICKY_DESK_KEY = "kidease-desk";
/** One-shot: home already sent this tab to a desk. Cleared on sign-out. */
export const DESK_LANDED_KEY = "kidease-desk-landed";
/** One-shot: skip desk bounce / login auto-continue after sign-out. */
export const JUST_SIGNED_OUT_KEY = "kidease-just-signed-out";
export const REMEMBERED_ROLE_KEY = "kidease-role";

const PATH_DESK: Array<[string, DeskKey]> = [
  ["/admin", "admin"],
  ["/support", "support"],
  ["/provider", "provider"],
  ["/parent", "parent"],
];

/** Shared account / inbox / menu — do not rewrite the sticky desk from these. */
export function isDeskNeutralPath(pathname: string): boolean {
  return deskFromPathname(pathname) === null;
}

/** Highlight the last desk on shared pages so Account/Messages keep Daycare context. */
export function highlightDesk(
  pathname: string,
  sticky?: DeskKey | null,
  queryDesk?: DeskKey | null,
): DeskKey | null {
  return deskFromPathname(pathname) ?? queryDesk ?? sticky ?? null;
}

/** sessionStorage first (this tab), then localStorage (other tabs / refresh). */
export function stickyFromStores(sessionValue: string | null, localValue: string | null): DeskKey | null {
  return parseDeskQuery(sessionValue) ?? parseDeskQuery(localValue);
}

/**
 * Where a signed-in role would open a desk. The Home route does not call this
 * after session restore. An opened `/` or `/fr` stays there. Sign-in still
 * uses resolvePostLoginPath and destinationAfterSignIn, which treat `/` as
 * "no next" and send the person to their own desk.
 * Sticky desk wins so a parent choice is not dumped back to Admin.
 */
export function homeLandPath(input: {
  role?: AppRole | null;
  desks?: DeskKey[] | null;
  sticky?: DeskKey | null;
  remembered?: "parent" | "provider" | null;
  /** Native shell: do not send an admin account to /admin on launch. */
  hideStaffWebOnly?: boolean;
}): "/admin" | "/support" | "/provider" | "/gov" | null {
  if (input.remembered === "parent") return null;
  if (input.remembered === "provider") {
    return input.sticky === "parent" ? null : "/provider";
  }
  const desks = input.desks?.length ? input.desks : input.role ? desksFor({ role: input.role }) : null;
  const sticky = input.sticky;
  if (sticky && (!desks || desks.includes(sticky))) {
    if (sticky === "admin") return input.hideStaffWebOnly ? null : "/admin";
    if (sticky === "support") return "/support";
    if (sticky === "provider") return "/provider";
    return null;
  }
  if (!input.role) return null;
  if (input.role === "government") return "/gov";
  if (input.role === "admin") return input.hideStaffWebOnly ? null : "/admin";
  if (input.role === "provider") return "/provider";
  if (input.role === "support" || input.role === "support_lead") return "/support";
  return null;
}

/**
 * Keep a neutral shell on `/` until we know the signed-in person should stay
 * on discovery. Prevents the provider launch flash: Explore content under the
 * Today tab, then a jump to the daycare desk.
 * Signed-out visitors are never held. Parent Explore (`null` land path) is never held.
 */
export function shouldHoldHomeDiscovery(input: {
  guestView?: boolean;
  landed?: boolean;
  justSignedOut?: boolean;
  pending?: boolean;
  signedIn?: boolean;
  role?: AppRole | null;
  sticky?: DeskKey | null;
  remembered?: "parent" | "provider" | null;
  hideStaffWebOnly?: boolean;
}): boolean {
  if (input.guestView || input.landed || input.justSignedOut) return false;
  if (input.remembered === "parent" || input.sticky === "parent") return false;
  // Signed in, role not back yet: keep the neutral shell. Discovery under Today
  // is the provider launch flash.
  if (input.signedIn && input.role == null) return true;
  const dest = homeLandPath({
    role: input.role,
    sticky: input.sticky,
    remembered: input.remembered,
    hideStaffWebOnly: input.hideStaffWebOnly,
  });
  if (!dest) return false;
  if (!input.signedIn && !input.pending) return false;
  return true;
}

/** Non-secret flag so the next cold start can hide discovery before role fetch. */
export const SESSION_HINT_KEY = "kidease-session-hint";

export function markSessionHint(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearSessionHint(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    /* ignore */
  }
}

/** Shared Account settings — keep `?desk=` so the pill stays on the current desk. */
export function accountSearch(
  desk?: DeskKey | null,
  centreRole?: "owner" | "manager" | "staff" | "read_only" | null,
): {
  tab: "profile";
  desk?: "parent" | "director" | "staff" | "admin" | "support";
} {
  return desk ? { tab: "profile", desk: deskQueryForViewer(desk, centreRole) } : { tab: "profile" };
}

/** Keep `staff` in the account URL. Other aliases still become director, parent, admin, or support. */
export function accountDeskParam(
  raw: string | null | undefined,
): "parent" | "director" | "staff" | "admin" | "support" | undefined {
  const value = (raw || "").trim().toLowerCase();
  if (value === "staff") return "staff";
  const desk = parseDeskQuery(value);
  return desk ? deskQueryValue(desk) : undefined;
}

export function parseDeskQuery(raw: string | null | undefined): DeskKey | null {
  const v = (raw || "").trim().toLowerCase();
  return DESK_QUERY_ALIASES[v] ?? null;
}

export function isProviderTabKey(raw: string | null | undefined): boolean {
  const v = (raw || "").trim().toLowerCase();
  return (PROVIDER_TAB_KEYS as readonly string[]).includes(v);
}

/** Canonical `?desk=` value for a role desk (director, not provider). */
export function deskQueryValue(desk: DeskKey): "parent" | "director" | "admin" | "support" {
  if (desk === "provider") return "director";
  return desk;
}

/** Staff and read-only links say staff, not director. Both still open the daycare desk. */
export function deskQueryForViewer(
  desk: DeskKey,
  centreRole?: "owner" | "manager" | "staff" | "read_only" | null,
): "parent" | "director" | "staff" | "admin" | "support" {
  if (desk === "provider" && (centreRole === "staff" || centreRole === "read_only")) return "staff";
  return deskQueryValue(desk);
}

export function loginRoleFromDesk(desk: DeskKey): "parent" | "provider" | "admin" {
  if (desk === "admin") return "admin";
  if (desk === "provider") return "provider";
  return "parent";
}

/** Admin / support desks fail closed when 2FA status cannot be read. */
export function staffTwoFactorRequired(next: string): boolean {
  const path = (next.split("?")[0] || next).trim();
  return (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/admin-") ||
    path === "/support" ||
    path.startsWith("/support/")
  );
}

export type TwoFactorGateState = "ok" | "need";

/**
 * Desk 2FA: staff fail closed. Parent / provider 2FA is optional — treating
 * `verified: false` as `need` sends them to /verify-2fa, which fail-opens
 * back to the desk without a cookie and flash-loops.
 */
export function twoFactorGateState(verified: boolean, next: string): TwoFactorGateState {
  return !verified && staffTwoFactorRequired(next) ? "need" : "ok";
}

/** Login funnel: only staff desks open /verify-2fa. Public/home and parent/provider do not. */
export function shouldOpenTwoFactorForDest(dest: string, verified: boolean): boolean {
  const kind = postLoginDestKind(dest);
  if (kind === "public" || kind === "home") return false;
  return twoFactorGateState(verified, dest) === "need";
}

/**
 * One hop of the desk ↔ /verify-2fa machine. Parent/provider skip or
 * start/status failure must land on the desk and stay there while unverified.
 */
export function nextTwoFactorNav(input: {
  at: string;
  dest: string;
  verified: boolean;
  /** Status/start failed or skip — leave() without writing the device cookie. */
  leftWithoutCookie?: boolean;
}): string {
  const dest = sanitizePostLoginNext(input.dest) ?? DESK_PATH.parent;
  const at = pathnameOfDest(input.at) || input.at;
  if (at === "/verify-2fa") {
    if (input.verified) return dest;
    if (input.leftWithoutCookie) return staffTwoFactorRequired(dest) ? "/verify-2fa" : dest;
    return "/verify-2fa";
  }
  if (twoFactorGateState(input.verified, at) === "need") return twoFactorPageUrl(dest);
  return at;
}

export function deskFromPathname(pathname: string): DeskKey | null {
  const path = stripLocalePrefix(pathname);
  for (const [prefix, desk] of PATH_DESK) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return desk;
  }
  return null;
}

export function pickLandingDesk(desks: DeskKey[], preferred?: DeskKey | null): DeskKey {
  if (preferred && desks.includes(preferred)) return preferred;
  return primaryDesk(desks);
}

/** Auth pages that must never be a post-login `next` (they loop the funnel). */
export const AUTH_LOOP_PATHS = ["/login", "/verify-2fa", "/forgot-password", "/reset-password"] as const;

export function pathnameOfDest(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!isSafeInternalPath(trimmed)) return "";
  return trimmed.split("?")[0] || "";
}

/**
 * Paths Cloudflare Access may wall (staff only). Parent / Daycare / login
 * must never be treated as Access destinations. See docs/cloudflare.md.
 */
export function isCloudflareAccessPath(raw: string): boolean {
  const path = pathnameOfDest(raw);
  if (!path) return false;
  return (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/admin-") ||
    path === "/support" ||
    path.startsWith("/support/")
  );
}

function familyLoginDesk(input: {
  desk?: DeskKey | null;
  role?: "parent" | "provider" | "admin" | "government" | null;
}): "parent" | "provider" | null {
  if (input.role === "parent" || input.desk === "parent") return "parent";
  if (input.role === "provider" || input.desk === "provider") return "provider";
  return null;
}

export function isAuthLoopPath(raw: string): boolean {
  const path = stripLocalePrefix(pathnameOfDest(raw));
  if (!path) return false;
  return AUTH_LOOP_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/**
 * Unwrap `?next=` on auth pages, drop anything that is not a strict
 * same-site path (see safe-internal-path.ts), oversized or loop targets,
 * and treat `/` as "no next" so desk resolution can run.
 */
export function sanitizePostLoginNext(raw?: string | null, depth = 0): string | null {
  if (depth > 4) return null;
  const trimmed = (raw || "").trim();
  if (trimmed.length > 512 || !isSafeInternalPath(trimmed)) return null;
  const q = trimmed.indexOf("?");
  const pathOnly = (q === -1 ? trimmed : trimmed.slice(0, q)).replace(/\/+$/, "") || "/";
  const query = q === -1 ? "" : trimmed.slice(q);
  if (!pathOnly.startsWith("/") || pathOnly.startsWith("//") || pathOnly === "/") return null;
  if (isAuthLoopPath(pathOnly)) {
    if (q === -1) return null;
    const nested = new URLSearchParams(trimmed.slice(q + 1)).get("next");
    return nested ? sanitizePostLoginNext(nested, depth + 1) : null;
  }
  return `${pathOnly}${query}`;
}

export type PostLoginDestKind = "desk" | "public" | "home" | "auth";

export function postLoginDestKind(raw: string): PostLoginDestKind {
  const path = pathnameOfDest(raw) || "/";
  if (isAuthLoopPath(path)) return "auth";
  if (path === "/") return "home";
  if (deskFromPathname(path)) return "desk";
  return "public";
}

/** Safe path label for analytics — never a raw query string or listing slug. */
export function funnelDestPath(raw: string): string {
  const path = pathnameOfDest(raw) || "/";
  const desk = deskFromPathname(path);
  if (desk) return DESK_PATH[desk];
  if (
    path === "/" ||
    path === "/search" ||
    path === "/account" ||
    path === "/inbox" ||
    path === "/delete-account" ||
    path === "/unsubscribe"
  ) {
    return path;
  }
  if (path.startsWith("/daycare/")) return "/daycare";
  if (path === "/invite" || path.startsWith("/invite/")) return "/invite";
  if (isAuthLoopPath(path)) return path;
  return "/other";
}

/**
 * Where login should send the browser after a successful password/social
 * sign-in. An explicit `next` (Parent pill, /parent gate, deep link) always
 * wins — including for admin — so Kyle can open Parent desk on the same
 * session. `?desk=` / `?role=parent` also prefer that desk over primaryDesk
 * (admin), which would otherwise dump them on /admin or /provider.
 * Parent / Daycare login never lands on a Cloudflare Access path, even if
 * sticky desk or leftover `next` is /admin or /support.
 * Auth-loop `next` values and `/` fall through to desk resolution so a
 * successful sign-in is not scored as a home bounce.
 */
export function resolvePostLoginPath(input: {
  next?: string | null;
  desk?: DeskKey | null;
  role?: "parent" | "provider" | "admin" | "government" | null;
  desks?: DeskKey[] | null;
  sticky?: DeskKey | null;
}): string {
  if (input.role === "government") {
    const next = sanitizePostLoginNext(input.next);
    if (next && (next === "/gov" || next.startsWith("/gov/") || next === "/fr/gov" || next.startsWith("/fr/gov/"))) {
      return next;
    }
    return "/gov";
  }
  const familyDesk = familyLoginDesk(input);
  const next = sanitizePostLoginNext(input.next);
  if (next) {
    if (familyDesk && isCloudflareAccessPath(next)) return familyDesk === "parent" ? "/" : DESK_PATH[familyDesk];
    return next;
  }
  const fromRole: DeskKey | null =
    input.role === "parent" ? "parent" : input.role === "provider" ? "provider" : input.role === "admin" ? "admin" : null;
  let preferred = input.desk ?? fromRole ?? input.sticky ?? null;
  if (familyDesk && (preferred === "admin" || preferred === "support")) {
    preferred = familyDesk;
  }
  const desk = input.desks?.length ? pickLandingDesk(input.desks, preferred) : preferred;
  // A parent with no explicit desk or deep link opens Explore. desk=parent and next=/parent still open the family desk.
  if (desk === "parent" && input.desk !== "parent") return "/";
  if (desk) return DESK_PATH[desk];
  return DESK_PATH.parent;
}

/** The email-code page for this destination. A French sign-in (or a /fr destination) keeps /fr/verify-2fa. */
export function twoFactorPageUrl(dest: string, locale?: "en" | "fr" | null): string {
  const next = sanitizePostLoginNext(dest) ?? DESK_PATH.parent;
  return `${verify2faPagePath(locale, next)}?next=${encodeURIComponent(next)}`;
}

export function loginErrorCallbackUrl(search: {
  next?: string;
  role?: string;
  desk?: string;
  intent?: string;
  /** French sign-in stays on /fr/login so intent, next, and 2FA survive. */
  loginPath?: "/login" | "/fr/login";
}): string {
  const params = new URLSearchParams();
  if (search.intent === "in" || search.intent === "up" || search.intent === "admin") {
    params.set("intent", search.intent);
  }
  if (search.role === "parent" || search.role === "provider" || search.role === "admin") {
    params.set("role", search.role);
  }
  if (search.desk) params.set("desk", search.desk);
  const next = sanitizePostLoginNext(search.next);
  if (next) params.set("next", next);
  const base = search.loginPath === "/fr/login" ? "/fr/login" : "/login";
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * Admin / operator login: email + password first (Titan mailbox), not Google.
 * Matches role=admin, desk=admin, intent=admin, and next=/admin*.
 * Parent / Daycare desks stay on the social-first login.
 */
export function isAdminLoginIntent(search: {
  role?: string | null;
  desk?: string | null;
  intent?: string | null;
  next?: string | null;
}): boolean {
  const role = (search.role || "").trim().toLowerCase();
  if (role === "parent" || role === "provider") return false;
  const desk = parseDeskQuery(search.desk);
  if (desk === "parent" || desk === "provider") return false;
  if (role === "admin") return true;
  if ((search.intent || "").trim().toLowerCase() === "admin") return true;
  if (desk === "admin") return true;
  const next = sanitizePostLoginNext(search.next);
  if (!next) return false;
  const path = pathnameOfDest(next);
  return path === "/admin" || path.startsWith("/admin/") || path.startsWith("/admin-");
}

export function readStickyDesk(): DeskKey | null {
  if (typeof window === "undefined") return null;
  try {
    return stickyFromStores(
      window.sessionStorage.getItem(STICKY_DESK_KEY),
      window.localStorage.getItem(STICKY_DESK_KEY),
    );
  } catch {
    return null;
  }
}

export function writeStickyDesk(desk: DeskKey): void {
  if (typeof window === "undefined") return;
  const value = deskQueryValue(desk);
  try {
    window.sessionStorage.setItem(STICKY_DESK_KEY, value);
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.setItem(STICKY_DESK_KEY, value);
  } catch {
    /* ignore */
  }
}

/**
 * Full document navigation to the Admin desk. SPA Link hops skip Cloudflare
 * Access on `/admin` and can bounce via beforeLoad without painting the desk.
 */
export function openAdminDesk(): void {
  if (typeof window !== "undefined" && nativeShellHidesAdminNow()) {
    window.location.assign(nativeAdminNotePathFor(window.location.pathname));
    return;
  }
  writeStickyDesk("admin");
  if (typeof window === "undefined") return;
  window.location.assign(DESK_PATH.admin);
}

export function clearStickyDesk(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STICKY_DESK_KEY);
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.removeItem(STICKY_DESK_KEY);
  } catch {
    /* ignore */
  }
}

export function clearDeskLanded(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DESK_LANDED_KEY);
  } catch {
    /* ignore */
  }
}

export function markJustSignedOut(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(JUST_SIGNED_OUT_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** True once after sign-out so home/login do not bounce back into a desk. */
export function consumeJustSignedOut(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const flagged = window.sessionStorage.getItem(JUST_SIGNED_OUT_KEY) === "1";
    if (flagged) window.sessionStorage.removeItem(JUST_SIGNED_OUT_KEY);
    return flagged;
  } catch {
    return false;
  }
}

export function rememberRoleChoice(role: "parent" | "provider"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REMEMBERED_ROLE_KEY, role);
  } catch {
    /* ignore */
  }
}

export function forgetRememberedRole(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(REMEMBERED_ROLE_KEY);
  } catch {
    /* ignore */
  }
}

export function readRememberedRole(): "parent" | "provider" | null {
  if (typeof window === "undefined") return null;
  try {
    const role = window.localStorage.getItem(REMEMBERED_ROLE_KEY);
    return role === "parent" || role === "provider" ? role : null;
  } catch {
    return null;
  }
}

export const ROLE_RANK: Record<AppRole, number> = {
  government: -1,
  parent: 0,
  provider: 1,
  support: 2,
  support_lead: 3,
  admin: 4,
};

export function parseAppRole(raw: string | null | undefined): AppRole {
  const v = (raw || "").trim().toLowerCase();
  if (v === "admin") return "admin";
  if (v === "government") return "government";
  if (v === "support_lead") return "support_lead";
  if (v === "support") return "support";
  if (v === "provider") return "provider";
  return "parent";
}

export function isStaffRole(role: AppRole | string | null | undefined): boolean {
  const r = parseAppRole(role);
  return r === "admin" || r === "support" || r === "support_lead";
}

export function primaryDesk(desks: DeskKey[]): DeskKey {
  if (desks.includes("admin")) return "admin";
  if (desks.includes("support")) return "support";
  if (desks.includes("provider")) return "provider";
  return "parent";
}

export function landingPath(desks: DeskKey[]): "/admin" | "/support" | "/provider" | "/parent" | "/" {
  const desk = primaryDesk(desks);
  if (desk === "parent") return "/";
  return DESK_PATH[desk];
}

/**
 * Desks the signed-in user may open.
 * One account per role (Kyle, Nov 28): only Admin can open both Parent and
 * Daycare. A daycare account (provider role, or owns / works at a centre)
 * gets the Daycare desk only and never a Parent desk to switch to.
 * `profiles.role` is a single stored primary — never put role on the
 * Better Auth session/JWT. DeskSwitcher is navigation-only and Admin-only.
 */
export function desksFor(input: {
  role: AppRole;
  ownsCentre?: boolean;
}): DeskKey[] {
  if (input.role === "government") return [];
  if (input.role === "admin") return ["admin", "support", "provider", "parent"];
  if (input.role === "support" || input.role === "support_lead") return ["support"];
  if (input.role === "provider" || input.ownsCentre) return ["provider"];
  return ["parent"];
}

/**
 * Admin pill + /admin — profiles.role = admin AND (when email is known)
 * the session mailbox is kyle@kidease.ca. Role-only callers (unit tests)
 * still pass without an email; chrome must pass session email.
 */
export function canSeeAdminDesk(
  role: AppRole | string | null | undefined,
  email?: string | null,
) {
  if (parseAppRole(role) !== "admin") return false;
  if (email === undefined) return true;
  return isKidEaseOperatorEmail(email);
}

/**
 * Fail closed: Admin requires profiles.role = admin and kyle@ when email
 * is known. A missing role or a stale desk list must never unlock /admin.
 */
export function canVisitDesk(
  desks: DeskKey[],
  desk: DeskKey,
  role?: AppRole | null,
  email?: string | null,
) {
  if (desk === "admin") return desks.includes("admin") && canSeeAdminDesk(role, email);
  return desks.includes(desk);
}

/**
 * Account page desk. A parent account does not keep an Admin sidebar from a
 * stale desk, and an Admin label is not shown unless this session can open Admin.
 */
export function accountDeskFor(input: {
  asked: DeskKey | null;
  sticky: DeskKey | null;
  session: { desks: DeskKey[]; role?: AppRole | null; email?: string | null } | null;
  ready: boolean;
}): DeskKey | null {
  const session = input.session;
  const can = (desk: DeskKey) =>
    Boolean(session && canVisitDesk(session.desks, desk, session.role, session.email));
  if (!session || !input.ready) return null;
  if (input.asked && can(input.asked)) return input.asked;
  const sticky = sanitizeStickyDesk(input.sticky, session.desks, session.role, session.email);
  if (sticky) return sticky;
  if (session.role === "parent" && can("parent")) return "parent";
  if (session.desks.length === 1 && can(session.desks[0]!)) return session.desks[0]!;
  return null;
}

/** Drop a persisted desk the current session is not allowed to open. */
export function sanitizeStickyDesk(
  sticky: DeskKey | null | undefined,
  desks: DeskKey[],
  role?: AppRole | null,
  email?: string | null,
): DeskKey | null {
  if (!sticky) return null;
  return canVisitDesk(desks, sticky, role, email) ? sticky : null;
}

/**
 * Header pills — only desks this session is allowed to open.
 * Admin: kyle@kidease.ca + profiles.role = admin. Parent/Daycare-only never
 * see Admin, even if a stale desk list included it.
 * Parent: a parent or admin. A daycare account never gets Parent
 * (one account per role). The operator admin sees Parent, then Daycare,
 * then Admin.
 */
export function headerDesks(
  desks: DeskKey[],
  role?: AppRole | null,
  email?: string | null,
): DeskKey[] {
  const visible = desks.filter((desk) => canVisitDesk(desks, desk, role, email));
  const gated = visible.filter((desk) => {
    if (desk === "admin") return canSeeAdminDesk(role, email);
    if (desk === "parent" && role != null) {
      const stored = parseAppRole(role);
      if (stored === "admin") return true;
      if (stored === "parent") return !desks.includes("provider");
      return false;
    }
    return true;
  });
  if (gated.includes("admin")) {
    return (["parent", "provider", "admin"] as const).filter((d) => gated.includes(d));
  }
  return gated;
}

/**
 * Parent | Daycare | Admin switcher. Admin only (profiles.role = admin, and
 * kyle@kidease.ca when the mailbox is known). Kyle's rule: one account per
 * role, so owners, staff, parents, gov and support never see a switch-desk
 * entry in the sidebar, drawer/Menu, account pill or bottom tabs.
 */
export function showDeskSwitcher(
  desks?: DeskKey[] | null,
  role?: AppRole | null,
  email?: string | null,
) {
  if (!role) return false;
  const list = headerDesks(desks ?? [], role, email);
  if (list.length < 2) return false;
  if (parseAppRole(role) !== "admin") return false;
  return canSeeAdminDesk(role, email) && list.includes("admin");
}

export type SessionDesks = {
  role: AppRole;
  desks: DeskKey[];
  /** Session mailbox — required to show Admin chrome (kyle@kidease.ca only). */
  email?: string | null;
  home: "/admin" | "/support" | "/provider" | "/parent" | "/gov" | "/";
  unread: number;
  /** Parent / family inbox unread (conversation.user_id = session). */
  unreadFamily?: number;
  /** Centre inbox unread (director / staff threads). */
  unreadCentre?: number;
  /** In-app notification unread. Fail closed: 0 when the query errors. */
  notificationUnread: number;
  stripeLive: boolean;
  ledgerLabel: string;
  /** Subscription tab on the centre desk (live for directors; admin always). */
  providerSubscriptions: boolean;
  /** Parent/director Upgrade · Subscribe chrome. Default off. */
  showPayCtas: boolean;
  /** Paid plans. Default off during the free founding period. */
  subscriptionsEnabled?: boolean;
  /** Owner chrome (Money / claim / invite). False only for staff-only employees. */
  centreOwner?: boolean;
  /** Highest centre role. Read-only cannot write. Staff and managers cannot open money or contracts. */
  centreRole?: "owner" | "manager" | "staff" | "read_only" | null;
  /** This user owns a centre (provider_daycares). Not the same as centreOwner. */
  ownsCentre?: boolean;
  /** Owns a centre or is an active centre member. */
  centreLinked?: boolean;
  /** What a staff login may open. Empty for an owner, who sees the full desk. */
  centreGrants?: import("./staff-permissions.ts").StaffGrants | null;
  /** True when this person may invite Staff and Lead. */
  centreCanInvite?: boolean;
  /** Province learning pack nav. Off unless FEATURE_CURRICULUM_PACK is on. */
  curriculumPack?: boolean;
  /** Co-parent invite. Off unless FEATURE_COPARENT_LINK or FEATURE_COPARENT_EMAIL is on. */
  coparentLink?: boolean;
  coparentEmail?: boolean;
  /** Staff hours. Off unless FEATURE_STAFF_TIMESHEETS is on. */
  staffTimesheets?: boolean;
  /** Pay day. Off unless FEATURE_PROVIDER_PAYROLL is on. */
  providerPayroll?: boolean;
  /** Books. Off unless FEATURE_PROVIDER_BOOKS is on. */
  providerBooks?: boolean;
  /** Centre tool ids that are on. Each tool flag defaults off. */
  centreTools?: string[];
  /** Document vault nav. Off unless FEATURE_FAMILY_VAULT is on. */
  familyVault?: boolean;
  /** Care tools nav. Off unless one of the care flags is on. */
  careDesk?: boolean;
  /** Tour calendar nav. Off unless FEATURE_TOUR_CALENDAR is on. */
  tourCalendar?: boolean;
  /** Listing editor and day calendar. Off unless FEATURE_HOST_LISTING is on. */
  hostListing?: boolean;
  /** Insights nav. Off unless FEATURE_PROVIDER_INSIGHTS is on. */
  providerInsights?: boolean;
  topRated?: boolean;
  /** Family steps. Off unless FEATURE_CENTRE_LEAD_TRACKER is on. */
  leadTracker?: boolean;
  /** Live support inbox. Off unless FEATURE_LIVE_SUPPORT_CHAT is on. */
  liveSupport?: boolean;
  /** Shared menu badges. One payload so every desk shows the same numbers. */
  attention?: import("@/lib/attention").AttentionCounts;
  /** ISO time the 30-day restore window ends. Null when the account is active. */
  restoreUntil?: string | null;
  /**
   * Set while an operator is viewing this session's desks.
   * The role and desk list are the other person's, not the operator's.
   */
  viewAs?: ViewAsPublic | null;
};

/**
 * Never demote staff when a page or claim writes provider/parent.
 * Never elevate parent/provider to admin or support via setRole — only
 * resolveAdminAccess (kyle@kidease.ca only) grants Admin.
 */
export function nextStoredRole(current: AppRole | string | null | undefined, requested: AppRole): AppRole {
  const cur = parseAppRole(current);
  if (cur === "admin") return "admin";
  if (cur === "government") return "government";
  if (cur === "support_lead") return "support_lead";
  if (cur === "support") return "support";
  if (requested === "admin" || requested === "support" || requested === "support_lead") return cur;
  return requested;
}
