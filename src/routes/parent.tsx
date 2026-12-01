import { createFileRoute, Navigate, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { frParentAliasHref, parentRequestsAliasHref } from "@/lib/locale-search";
import { ParentCentreToolsPanel } from "@/components/parent-centre-tools";
import { useEffect, type ReactNode } from "react";
import { beforeLoadPrivate } from "@/lib/server/role-route";
import { privateReturnPath } from "@/lib/role-access";
import { lazy, Suspense } from "react";
import { Shell } from "@/components/shell";
import { DeskShell } from "@/components/desk-shell";
import { FamilyVaultPanel } from "@/components/family-vault";
import { ParentStoriesDesk } from "@/components/learning-stories-desk";
import { TourCalendarPage } from "@/components/tour-calendar-page";
import { CurriculumParentDesk } from "@/components/curriculum-pack";
import { DeskSkeleton } from "@/components/page-skeleton";
import { SupportPreviewBanner } from "@/components/support-preview-banner";
import { useRoleChrome } from "@/components/role-chrome";
import { RedirectToSignIn, TwoFactorGate } from "@/lib/auth/gates";
import { LoginFunnelDeskLand } from "@/lib/auth/login-funnel";
import { useCurrentUserState, useLocallySignedOut } from "@/lib/auth/use-current-user";
import { useSessionDesks } from "@/components/desk-switcher";
import { canBuyDaycareUpgrade, canBuyParentUpgrade } from "@/lib/upgrade-role";
import { parseShareToken } from "@/lib/parent-tracker";
import { parentUrlTab } from "@/lib/parent-tab";
import { canUseOperatorTools } from "@/lib/operator-tools";
import { parentDeskPath, parentNavSearch, providerDeskPath } from "@/lib/desk-nav";
import { canVisitDesk } from "@/lib/desks";
import { stripLocalePrefix } from "@/lib/locale-path";
import { getFamily } from "@/lib/server/family";
import { useCopy } from "@/lib/use-copy";
import { useNativeHidesAdmin } from "@/lib/use-native-shell";
import { LOADER_SETTLE_MS, withTimeout } from "@/lib/timeout";

const ParentDesk = lazy(() =>
  import("@/components/parent-desk").then((m) => ({ default: m.ParentDesk })),
);

function ParentMenuFrame({ active, children }: { active: string; children: ReactNode }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <DeskShell
      desk="parent"
      active={active}
      headingMode="aside"
      onSelect={(id) => {
        void navigate({ to: parentDeskPath(pathname), search: parentNavSearch(id) });
      }}
    >
      {children}
    </DeskShell>
  );
}

function isParentSignupPath(pathname: string) {
  const path = stripLocalePrefix(pathname).replace(/\/$/, "") || "/";
  return path === "/parent/signup";
}

export function parentBeforeLoad({
  context,
  location,
}: {
  context: { roleChrome?: Parameters<typeof beforeLoadPrivate>[1] };
  location: { pathname: string; href?: string; searchStr?: string };
}) {
  if (isParentSignupPath(location.pathname)) return;
  const requestsAlias = parentRequestsAliasHref(location.pathname);
  if (requestsAlias) throw redirect({ href: requestsAlias, replace: true });
  const frAlias = frParentAliasHref(location.pathname, location.searchStr);
  if (frAlias) throw redirect({ href: frAlias, replace: true });
  return beforeLoadPrivate(privateReturnPath(location), context.roleChrome);
}

export function parentHead({ matches }: { matches: Array<{ pathname: string }> }) {
  if (matches.some((item) => isParentSignupPath(item.pathname))) return { meta: [] };
  return {
    meta: [
      { title: matches.some((item) => item.pathname.startsWith("/fr")) ? "Espace parent · KidEase" : "Parent home · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}

type ParentFamily = Awaited<ReturnType<typeof getFamily>>;

/**
 * Bills, tours and requests for the first server render only, so the home
 * paints complete instead of growing as each list arrives (CLS). Each read
 * is the same auth-checked server function the desk calls; any failure just
 * leaves the desk to load it in the browser as before.
 */
async function parentExtrasForFirstPaint() {
  if (typeof window !== "undefined") return null;
  const [{ listParentBills }, { listTourRequests }, { listLeadRequests }] = await Promise.all([
    import("@/lib/server/billing"),
    import("@/lib/server/tours"),
    import("@/lib/server/lead-requests"),
  ]);
  const [bills, tours, leads] = await Promise.all([
    withTimeout(listParentBills(), LOADER_SETTLE_MS, "parent-ssr-bills"),
    withTimeout(listTourRequests({ data: { desk: "parent" } }), LOADER_SETTLE_MS, "parent-ssr-tours"),
    withTimeout(listLeadRequests({ data: { desk: "parent" } }), LOADER_SETTLE_MS, "parent-ssr-leads"),
  ]);
  return {
    bills: Array.isArray(bills?.bills) ? bills.bills : [],
    tours: Array.isArray(tours) ? tours : [],
    leads: Array.isArray(leads) ? leads : [],
  };
}

/**
 * Runs in the server render for the signed-in visitor only (beforeLoad has
 * already sent guests to sign-in and other desks home). Every read is the
 * visitor's own, through the same auth-checked server functions; the desk
 * uses the data only when its viewer id matches the signed-in account.
 */
export async function parentLoader() {
  const extras = parentExtrasForFirstPaint().catch(() => null);
  try {
    const family = await withTimeout(getFamily(), LOADER_SETTLE_MS, "parent-loader-timeout");
    return {
      viewerId: family.viewerId,
      saved: Array.isArray(family?.saved) ? family.saved : [],
      shortlistShared: Boolean(family?.shortlistShared),
      family: family as ParentFamily | null,
      extras: family.viewerId ? await extras : null,
    };
  } catch {
    return { viewerId: null, saved: [], shortlistShared: false, family: null as ParentFamily | null, extras: null };
  }
}

export function parentValidateSearch(s: Record<string, unknown>) {
  const out: {
    tab?: "explore" | "saved" | "enrolled" | "requests" | "profile" | "payments" | "subscription" | "alerts" | "children" | "care" | "waitlists" | "stories" | "learning" | "family" | "tours" | "documents" | "centre";
    invite?: string;
    preview?: "support";
    plus?: "success" | "cancel";
    plan?: "plus" | "alerts";
    interval?: "month" | "year";
    session?: string;
    billing?: "return";
    share?: string;
    child?: string;
    focus?: "name" | "birthdate" | "health" | "emergency" | "pickup" | "immunization" | "doctor" | "address";
  } = {};
  const tab = parentUrlTab(s.tab);
  if (tab) out.tab = tab;
  if (s.preview === "support") out.preview = "support";
  if (s.plus === "success" || s.plus === "cancel") out.plus = s.plus;
  if (s.plan === "plus" || s.plan === "alerts") out.plan = s.plan;
  if (s.interval === "month" || s.interval === "year") out.interval = s.interval;
  if (typeof s.session === "string" && /^cs_[A-Za-z0-9_]+$/.test(s.session)) out.session = s.session;
  if (s.billing === "return") out.billing = "return";
  const share = parseShareToken(s.share);
  if (share) out.share = share;
  if (typeof s.child === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(s.child)) out.child = s.child;
  if (
    s.focus === "name" ||
    s.focus === "birthdate" ||
    s.focus === "health" ||
    s.focus === "emergency" ||
    s.focus === "pickup" ||
    s.focus === "immunization" ||
    s.focus === "doctor" ||
    s.focus === "address"
  ) {
    out.focus = s.focus;
  }
  if (typeof s.invite === "string" && /^[A-Za-z0-9_-]{20,80}$/.test(s.invite)) {
    out.invite = s.invite;
    out.tab = "family";
  }
  return out;
}

export type ParentSearch = ReturnType<typeof parentValidateSearch>;
export type ParentLoaded = Awaited<ReturnType<typeof parentLoader>>;

export function ParentDeskPage({ search, loaded }: { search: ParentSearch; loaded: ParentLoaded }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user, isPending } = useCurrentUserState();
  const locallyOut = useLocallySignedOut();
  const chrome = useRoleChrome();
  const { session, ready } = useSessionDesks();
  const hideAdmin = useNativeHidesAdmin();
  const bare = stripLocalePrefix(pathname);
  const parentPath = parentDeskPath(pathname);
  if (
    bare === "/parent/spot-offers" ||
    bare.startsWith("/parent/spot-offers/") ||
    bare === "/parent/daily-feed" ||
    bare.startsWith("/parent/daily-feed/") ||
    isParentSignupPath(pathname)
  ) {
    return <Outlet />;
  }
  const upgradeSurface = search.tab === "subscription" || search.plus === "success" || search.plus === "cancel" || search.billing === "return";
  const initialTab =
    search.tab === "saved"
      ? "saved"
      : search.tab === "enrolled" || search.tab === "requests"
        ? "bookings"
        : search.tab === "subscription" || search.plus === "success" || search.plus === "cancel" || search.billing === "return"
          ? "subscription"
          : search.tab === "payments"
            ? "payments"
            : search.tab === "alerts"
              ? "alerts"
              : search.tab === "explore"
                ? "explore"
                : search.tab === "children"
                  ? "children"
                  : search.tab === "care"
                    ? "care"
                    : search.tab === "waitlists"
                      ? "waitlists"
                      : search.tab === "family"
                        ? "family"
                        : "explore";

  if (locallyOut) {
    return (
      <Shell>
        <DeskSkeleton />
      </Shell>
    );
  }
  if (isPending || chrome.pending || (user && upgradeSurface && !ready)) {
    return (
      <Shell>
        <DeskSkeleton />
      </Shell>
    );
  }
  if (!user && (chrome.pending || chrome.signedIn)) {
    return (
      <Shell>
        <DeskSkeleton />
      </Shell>
    );
  }
  if (!user) return <RedirectToSignIn />;
  // One account per role: a daycare account has no Parent desk. Send it to
  // its own desk instead of offering a switch.
  if (ready && session && session.home === "/provider" && !canVisitDesk(session.desks, "parent", session.role, session.email)) {
    return <Navigate to={providerDeskPath(pathname)} search={{ desk: "today" }} replace />;
  }
  if (search.tab === "tours" || search.tab === "centre" || search.tab === "documents" || search.tab === "stories" || search.tab === "learning") {
    const active = search.tab === "tours" ? "tour-calendar" : search.tab === "centre" ? "centre-tools" : search.tab === "learning" ? "learning" : search.tab;
    return (
      <TwoFactorGate next={parentPath} pending={<Shell><DeskSkeleton /></Shell>}>
        <ParentMenuFrame active={active}>
          <main className="mx-auto w-full max-w-3xl px-4 py-8 pb-[env(safe-area-inset-bottom)]">
            {search.tab === "tours" ? <TourCalendarPage audience="parent" /> : null}
            {search.tab === "centre" ? <ParentCentreToolsPanel /> : null}
            {search.tab === "documents" ? (
              <>
                <h1 className="font-display text-3xl">{t("familyDocsTitle")}</h1>
                <p className="mt-3 text-base">{t("familyDocsLead")}</p>
                <FamilyVaultPanel signedIn showHeading={false} />
              </>
            ) : null}
            {search.tab === "stories" ? <ParentStoriesDesk /> : null}
            {search.tab === "learning" ? <CurriculumParentDesk /> : null}
          </main>
        </ParentMenuFrame>
      </TwoFactorGate>
    );
  }
  if (upgradeSurface && ready && !session) {
    return (
      <Shell>
        <main className="mx-auto max-w-lg px-4 py-16 text-center">
          <h1 className="font-display text-3xl">{t("accountUnconfirmedTitle")}</h1>
          <p className="mt-3 text-muted">{t("accountUnconfirmedBody")}</p>
        </main>
      </Shell>
    );
  }
  if (upgradeSurface && session && session.subscriptionsEnabled !== true) {
    const buyer = {
      role: session.role,
      ownsCentre: session.ownsCentre,
      linkedToCentre: session.centreLinked,
    };
    if (canBuyParentUpgrade(buyer)) return <Navigate to={parentPath} search={{ tab: "explore" }} />;
    if (canBuyDaycareUpgrade(buyer)) return <Navigate to="/provider" search={{ desk: "today" }} />;
    if (session.home === "/admin") return hideAdmin ? <Navigate to={parentPath} search={{ tab: "explore" }} /> : <Navigate to="/admin" />;
    if (session.home === "/support") return <Navigate to="/support" />;
    return <Navigate to={parentPath} search={{ tab: "explore" }} />;
  }
  if (
    upgradeSurface &&
    session &&
    !canBuyParentUpgrade({
      role: session.role,
      ownsCentre: session.ownsCentre,
      linkedToCentre: session.centreLinked,
    })
  ) {
    const daycare = canBuyDaycareUpgrade({
      role: session.role,
      ownsCentre: session.ownsCentre,
      linkedToCentre: session.centreLinked,
    });
    if (daycare) return <Navigate to="/provider" search={{ desk: "today" }} />;
    if (session.home === "/admin") return hideAdmin ? <Navigate to={parentPath} search={{ tab: "explore" }} /> : <Navigate to="/admin" />;
    if (session.home === "/support") return <Navigate to="/support" />;
  }

  return (
    <TwoFactorGate
      next={parentPath}
      pending={
        <Shell>
          <DeskSkeleton />
        </Shell>
      }
    >
      <LoginFunnelDeskLand desk="parent" />
      {search.preview === "support" && canUseOperatorTools(session?.email) ? <SupportPreviewBanner /> : null}
      <Suspense fallback={<DeskSkeleton />}>
        <ParentDesk
          key={user.id}
          initialTab={initialTab}
          plusReturn={search.plus ?? null}
          upgradeSearch={{
            plus: search.plus,
            plan: search.plan,
            interval: search.interval,
            session: search.session,
          }}
          billingReturn={search.billing === "return"}
          shareToken={search.share ?? null}
          initialSaved={loaded.viewerId === user.id ? loaded.saved : []}
          initialShared={loaded.viewerId === user.id && loaded.shortlistShared}
          initialFamily={loaded.viewerId === user.id ? loaded.family : null}
          initialExtras={loaded.viewerId === user.id ? loaded.extras : null}
          initialChild={search.child ?? null}
          initialFocus={search.focus ?? null}
          familyInvite={search.invite ?? null}
        />
      </Suspense>
    </TwoFactorGate>
  );
}

export const Route = createFileRoute("/parent")({
  beforeLoad: parentBeforeLoad,
  head: parentHead,
  loader: parentLoader,
  validateSearch: parentValidateSearch,
  component: ParentPage,
});

function ParentPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (!tab || parentUrlTab(tab)) return;
    void navigate({ search: { ...search, tab: undefined }, replace: true });
  }, [navigate, search]);
  return <ParentDeskPage search={search} loaded={Route.useLoaderData()} />;
}
