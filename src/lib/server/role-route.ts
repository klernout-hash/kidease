import { createServerFn } from "@tanstack/react-start";
import { notFound, redirect } from "@tanstack/react-router";
import { sessionBearerMiddleware } from "@/lib/auth/middleware";
import { backgroundCheckGuideEnabled, govPortalFooterEnabled, staffJobBoardEnabled, subscriptionsEnabled } from "@/lib/features";
import { requestHasSessionMaterial } from "@/lib/anonymous-request";
import { e2eChromeFromRequest } from "@/lib/e2e-role-cookie";
import { isKidEaseOperatorEmail } from "@/lib/admin-email";
import { isFrPath } from "@/lib/locale-path";
import { guardPrivatePath, navRoleForSession, type ChromeRole } from "@/lib/role-access";
import { SQL_SETTLE_MS, withTimeout } from "@/lib/timeout";

/**
 * One role + plan lookup per request.
 *
 * Before this PR, a signed-in page ran resolveSessionDesks once (~12 SQL:
 * profile insert, role, admin lookup, centre ownership, three inbox counts,
 * notification count, user lookup). This PR briefly repeated that lookup
 * from every chrome component (6–7 times per page).
 *
 * Now the root guard loads this payload once and shares it. The query is
 * session + one profiles statement (role, plan, centre link, slugs). It does
 * not insert a profile and does not count unread messages. Desk pages still
 * call getMyDesks, with the three inbox counts collapsed into one query.
 * A public signed-in page is about 2 database calls. A desk page is about 9,
 * down from about 12 before this PR and far below the 6–7 full copies.
 */

export type RoleChromePayload = {
  signedIn: boolean;
  role: "parent" | "provider" | "admin" | "support" | "government" | null;
  /** FEATURE_GOV_PORTAL. Default false. The desk stays off. Public pages do not link to it. */
  govPortalLink: boolean;
  /** FEATURE_STAFF_JOB_BOARD. Default false. Footer links only (never the header menu or drawer). */
  staffJobsLink?: boolean; // Older route fallbacks omit this flag; omitted means off.
  /** FEATURE_BG_CHECK_GUIDE. Default false. Footer link to the public guide. */
  bgCheckGuide: boolean;
  paid: boolean;
  planLabel: string | null;
  renewsOn: string | null;
  ownedSlugs: string[];
  /** Loopback dev cookie only. Production builds never set this. */
  e2e: boolean;
  /** Auth or the role query failed. Do not redirect this visitor to /login. */
  degraded: boolean;
  /** SUBSCRIPTIONS_ENABLED. Server-evaluated. Default false. */
  subscriptionsEnabled: boolean;
  /**
   * A KidEase operator or a daycare account asked to see the public site as a
   * signed-out visitor. The session cookie stays. Private desks ignore this flag.
   */
  guestView?: boolean;
  /** Who is looking: decides the banner's "Back to …" button. */
  guestViewKind?: "operator" | "daycare";
  /**
   * The signed-in account itself (the same fields /api/auth/get-session gives
   * the browser), so the first server render already knows who is signed in
   * and can paint the desk. Never a token. Null for guests, degraded and
   * guest-view requests.
   */
  sessionUser?: SsrSessionUser | null;
};

export type SsrSessionUser = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  emailVerified: boolean;
};

const EMPTY: RoleChromePayload = {
  signedIn: false,
  role: null,
  paid: false,
  planLabel: null,
  renewsOn: null,
  ownedSlugs: [],
  e2e: false,
  degraded: false,
  subscriptionsEnabled: false,
  govPortalLink: false,
  staffJobsLink: false,
  bgCheckGuide: false,
};

const DEGRADED: RoleChromePayload = {
  signedIn: true,
  role: null,
  paid: false,
  planLabel: null,
  renewsOn: null,
  ownedSlugs: [],
  e2e: false,
  degraded: true,
  subscriptionsEnabled: false,
  govPortalLink: false,
  staffJobsLink: false,
  bgCheckGuide: false,
};

const chromeByRequest = new WeakMap<Request, Promise<RoleChromePayload>>();

function bearerFrom(req: Request | null, explicit?: string): string | undefined {
  const direct = String(explicit || "").trim();
  if (direct) return direct;
  const header = req?.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)/i);
  return match?.[1];
}

function flag(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

function slugList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item || "")).filter(Boolean);
  if (typeof value !== "string") return nullList(value);
  const trimmed = value.trim().replace(/^\{|\}$/g, "");
  if (!trimmed) return [];
  return trimmed
    .split(",")
    .map((item) => item.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function nullList(value: unknown): string[] {
  return value == null ? [] : [];
}

function storedNavRole(role: string | null, ownsCentre: boolean, activeMember: boolean): ChromeRole {
  return navRoleForSession({ role, ownsCentre, activeMember });
}

async function queryRoleRow(userId: string) {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{
    role: string | null;
    plus_status: string | null;
    plus_plan: string | null;
    plus_current_period_end: string | Date | null;
    stripe_subscription_status: string | null;
    selected_plan: string | null;
    stripe_current_period_end: string | Date | null;
    owns_centre: boolean | null;
    active_member: boolean | null;
    slugs: unknown;
  }>`
    select
      p.role,
      p.plus_status,
      p.plus_plan,
      p.plus_current_period_end,
      p.stripe_subscription_status,
      p.selected_plan,
      p.stripe_current_period_end,
      exists (select 1 from provider_daycares pd where pd.user_id = p.user_id) as owns_centre,
      exists (
        select 1 from centre_members m
        where m.user_id = p.user_id and m.status = 'active'
      ) as active_member,
      (
        select coalesce(array_agg(d.slug), '{}')
        from daycares d
        where exists (
          select 1 from provider_daycares pd
          where pd.user_id = p.user_id and pd.daycare_id = d.id
        )
        or exists (
          select 1 from centre_members m
          where m.user_id = p.user_id and m.daycare_id = d.id and m.status = 'active'
        )
      ) as slugs
    from profiles p
    where p.user_id = ${userId}
    limit 1
  `;
  return rows[0] ?? null;
}

/** Public profile of the signed-in account. Only these five fields; never the token or session id. */
export function ssrSessionUser(session: {
  id: string;
  email: string | null;
  name?: string | null;
  image?: string | null;
  emailVerified?: boolean;
}): SsrSessionUser {
  return {
    id: session.id,
    name: session.name ?? null,
    email: session.email ?? null,
    image: session.image ?? null,
    emailVerified: session.emailVerified === true,
  };
}

async function computeRoleChrome(bearer: string | undefined, req: Request | null): Promise<RoleChromePayload> {
  const host = req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  const cookie = req?.headers.get("cookie") || "";
  const fixtureEnabled =
    process.env.E2E_ROLE_FIXTURE === "1" &&
    (await import("@/lib/server/e2e-fixture.server")).e2eLoopbackFixtureRequest(req);
  const fixture = e2eChromeFromRequest({
    fixtureEnabled,
    host,
    cookie,
    productionBuild: import.meta.env.PROD,
  });
  const plansOn = subscriptionsEnabled();
  const govPortalLink = govPortalFooterEnabled();
  const staffJobsLink = staffJobBoardEnabled();
  const bgCheckGuide = backgroundCheckGuideEnabled();
  if (fixture) return { ...fixture, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide };

  if (!requestHasSessionMaterial(cookie, bearerFrom(req, bearer) || req?.headers.get("authorization"))) {
    return { ...EMPTY, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide };
  }

  const { getVerifiedAuthSession } = await import("@/lib/auth/verify.server");
  let user: { id: string; email?: string | null } | null = null;
  let sessionUser: SsrSessionUser | null = null;
  try {
    // Same steps as getSessionUser (session, then the view-as aware effective
    // user for the role), plus the raw account's public profile for the
    // first render. One session lookup.
    const resolved = await withTimeout(
      (async () => {
        const session = await getVerifiedAuthSession(bearerFrom(req, bearer));
        if (!session) return null;
        const { effectiveSessionUser } = await import("@/lib/server/view-as");
        return { user: await effectiveSessionUser(session), sessionUser: ssrSessionUser(session) };
      })(),
      SQL_SETTLE_MS,
      "role-chrome-auth",
    );
    user = resolved?.user ?? null;
    sessionUser = resolved?.sessionUser ?? null;
  } catch {
    return { ...DEGRADED, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide };
  }
  if (!user) return { ...EMPTY, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide };

  const { guestViewApplies, requestPathname } = await import("@/lib/guest-view");
  if (
    guestViewApplies({
      cookie,
      email: user.email,
      pathname: requestPathname(req?.url),
    })
  ) {
    return { ...EMPTY, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide, guestView: true, guestViewKind: "operator" };
  }

  try {
    const row = await withTimeout(queryRoleRow(user.id), SQL_SETTLE_MS, "role-chrome-sql");
    const { subscriptionAccessOpen } = await import("@/lib/subscription-lifecycle");
    const ownsCentre = flag(row?.owns_centre);
    const activeMember = flag(row?.active_member);
    const storedRole = row?.role === "admin" && !isKidEaseOperatorEmail(user.email) ? "parent" : row?.role;
    const nav = storedNavRole(storedRole ?? "parent", ownsCentre, activeMember);
    const role =
      nav === "admin" || nav === "support" || nav === "provider" || nav === "parent" || nav === "government"
        ? nav
        : "parent";
    const iso = (value: string | Date | null | undefined) => {
      if (!value) return null;
      const date = value instanceof Date ? value : new Date(value);
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    };
    let paid = false;
    let planLabel: string | null = null;
    let renewsOn: string | null = null;
    if ((role === "parent" || role === "admin") && subscriptionAccessOpen(row?.plus_status)) {
      const plan = String(row?.plus_plan || "");
      if (plan && plan !== "free") {
        paid = true;
        planLabel = plan === "alerts" ? "Parent Alerts" : "Parent Plus";
        renewsOn = iso(row?.plus_current_period_end);
      }
    }
    if ((role === "provider" || role === "admin") && subscriptionAccessOpen(row?.stripe_subscription_status)) {
      paid = true;
      planLabel = row?.selected_plan === "network" ? "Network" : "Pro";
      renewsOn = iso(row?.stripe_current_period_end);
    }
    const ownedSlugs = role === "provider" || role === "admin" ? slugList(row?.slugs) : [];
    // A daycare account can also see the public pages as a family would (3 Dec 2026).
    if (
      role === "provider" &&
      guestViewApplies({ cookie, email: user.email, pathname: requestPathname(req?.url), role, ownsCentre })
    ) {
      return { ...EMPTY, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide, guestView: true, guestViewKind: "daycare" };
    }
    return {
      signedIn: true,
      role,
      paid,
      planLabel,
      renewsOn,
      ownedSlugs,
      e2e: false,
      degraded: false,
      subscriptionsEnabled: plansOn,
      govPortalLink,
      staffJobsLink,
      bgCheckGuide,
      sessionUser,
    };
  } catch {
    return { ...DEGRADED, subscriptionsEnabled: plansOn, govPortalLink, staffJobsLink, bgCheckGuide };
  }
}

async function loadRoleChrome(bearer?: string): Promise<RoleChromePayload> {
  const { getRequest } = await import("@tanstack/react-start/server");
  const req = getRequest() ?? null;
  if (!req) return computeRoleChrome(bearer, null);
  const hit = chromeByRequest.get(req);
  if (hit) return hit;
  const pending = computeRoleChrome(bearer, req);
  chromeByRequest.set(req, pending);
  return pending;
}

/** Role for a raw request, used by the /admissions bounce before the router. */
export function roleChromeForRequest(request: Request): Promise<RoleChromePayload> {
  return computeRoleChrome(undefined, request);
}

export const getRoleChrome = createServerFn({ method: "GET" })
  .middleware([sessionBearerMiddleware])
  .handler(async ({ context }) => loadRoleChrome(context.bearerToken));

export async function beforeLoadPrivate(pathname: string, chrome?: RoleChromePayload | null) {
  const row = chrome ?? (await getRoleChrome());
  const decision = guardPrivatePath({
    pathname,
    signedIn: row.signedIn,
    role: row.role,
    degraded: row.degraded,
  });
  if (decision.kind === "signin") {
    throw redirect({
      to: isFrPath(pathname) ? "/fr/login" : "/login",
      search: { intent: "in" as const, next: decision.next },
      // Replace the protected entry so Back / swipe-back never re-enters the gate (KE-04).
      replace: true,
    });
  }
  if (decision.kind === "home") {
    throw redirect({ href: decision.to });
  }
  if (decision.kind === "not_found") throw notFound();
}
