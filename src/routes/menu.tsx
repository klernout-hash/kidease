import { createFileRoute, useLoaderData, useRouterState, useSearch } from "@tanstack/react-router";
import { Suspense } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { EmptyState } from "@/components/empty-state";
import { ShellLite } from "@/components/shell-lite";
import { AppMenuScreen } from "@/components/app-menu-screen";
import { BlockedListScreen } from "@/components/blocked-list";
import { NotificationSettingsScreen } from "@/components/notification-settings-screen";
import { useAirbnbUi } from "@/lib/use-airbnb-ui";
import { EarningsDetailsScreen } from "@/components/earnings-details";
import { EarningsListScreen } from "@/components/earnings-list";
import { EarningsPayoutsScreen } from "@/components/earnings-payouts";
import { EarningsStatementScreen, EarningsStatementsScreen } from "@/components/earnings-statement";
import { HostEarningsScreen } from "@/components/host-earnings-screen";
import { ParentPaymentsScreen } from "@/components/parent-payments";
import { HostInsightsScreen } from "@/components/host-insights-screen";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import type { MenuGroupId } from "@/lib/app-menu";
import type { EarnBill, EarningsResult } from "@/lib/earnings-desk";
import type { HostEarnings, HostInsights } from "@/lib/host-desk";
import { loadEarningsDesk, loadParentPayments } from "@/lib/server/earnings-desk";
import { loadHostEarnings, loadHostInsights } from "@/lib/server/host-desk";
import { connectPaymentsPublic, listCentreIdsForPayouts } from "@/lib/server/connect-payments";
import type { ConnectPublicState } from "@/lib/connect-payments";
import { PAINT_BUDGET_MS, withPaintBudget } from "@/lib/timeout";

const MenuDeskTools = lazyNamed(() => import("@/components/menu-desk-tools"), "MenuDeskTools");
const AirbnbAccount = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbAccount");
const AirbnbLanguage = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbLanguage");
const AirbnbAlerts = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbAlerts");

const SECTIONS = ["resources", "guides", "help", "legal"] as const;

type MenuScreen = "earnings" | "insights" | "payments" | "blocked" | "notifications" | "account" | "language";
type EarningsView = "payouts" | "details" | "upcoming" | "paid" | "statement";

const VIEWS: EarningsView[] = ["payouts", "details", "upcoming", "paid", "statement"];

type PaymentsResult = { ok: true; bills: EarnBill[]; maskedEmail: string | null } | { ok: false };

type MenuLoader = {
  earnings: HostEarnings | null;
  insights: HostInsights | null;
  desk: EarningsResult | null;
  payments: PaymentsResult | null;
  connect: ConnectPublicState | null;
  centres: { id: string; name: string }[];
  signedOut?: boolean;
};

function menuGuest(context: { roleChrome?: { role?: string | null } | null } | undefined): boolean {
  const role = context?.roleChrome?.role;
  return !role || role === "guest";
}

const GUEST_MENU: MenuLoader = {
  earnings: null,
  insights: null,
  desk: null,
  payments: null,
  connect: null,
  centres: [],
  signedOut: true,
};

export function menuValidateSearch(
  s: Record<string, unknown>,
): { section?: MenuGroupId; screen?: MenuScreen; view?: EarningsView; period?: string; bill?: string } {
    const section = SECTIONS.includes(s.section as MenuGroupId) ? (s.section as MenuGroupId) : undefined;
    const screen = s.screen === "earnings" || s.screen === "insights" || s.screen === "payments" || s.screen === "blocked" || s.screen === "notifications" || s.screen === "account" || s.screen === "language" ? s.screen : undefined;
    const view = VIEWS.includes(s.view as EarningsView) ? (s.view as EarningsView) : undefined;
    const period = typeof s.period === "string" && /^\d{4}-\d{2}$/.test(s.period) ? s.period : undefined;
    const bill = typeof s.bill === "string" && s.bill.trim() && s.bill.length <= 80 ? s.bill.trim() : undefined;
  return { section, screen, view, period, bill };
}

export async function menuLoader({
  deps,
  context,
}: {
  deps: { screen?: MenuScreen };
  context: { roleChrome?: { role?: string | null; ownedSlugs?: string[] } };
}): Promise<MenuLoader> {
    if (menuGuest(context) && (deps.screen === "earnings" || deps.screen === "insights" || deps.screen === "payments")) {
      return GUEST_MENU;
    }
    if (deps.screen === "earnings") {
      try {
        const connect = await connectPaymentsPublic();
        const centres = connect.ready ? await listCentreIdsForPayouts().catch(() => null) : null;
        return {
          earnings: null,
          insights: null,
          desk: await loadEarningsDesk(),
          payments: null,
          connect,
          centres: centres && centres.enabled ? centres.centres : [],
        };
      } catch {
        return { earnings: null, insights: null, desk: { ok: false }, payments: null, connect: null, centres: [] };
      }
    }
    if (deps.screen === "payments") {
      try {
        return { earnings: null, insights: null, desk: null, payments: await loadParentPayments(), connect: null, centres: [] };
      } catch {
        return { earnings: null, insights: null, desk: null, payments: { ok: false }, connect: null, centres: [] };
      }
    }
    if (deps.screen === "insights") {
      try {
        return { earnings: null, insights: await loadHostInsights(), desk: null, payments: null, connect: null, centres: [] };
      } catch {
        return {
          earnings: null,
          insights: {
            ok: false,
            listingRatingX10: null,
            listingReviewCount: null,
            parentRatingX10: null,
            parentReviewCount: null,
            reviews: [],
            viewCount: null,
            requestCount: null,
            tourCount: null,
          },
          desk: null,
          payments: null,
          connect: null, centres: [],
        };
      }
    }
    const chrome = context.roleChrome;
    const owns = (chrome?.ownedSlugs?.length ?? 0) > 0;
    const host = chrome?.role === "provider" || owns;
    if (!host) return { earnings: null, insights: null, desk: null, payments: null, connect: null, centres: [] };
    // Dec 5 E2E: the daycare menu on a tablet stayed blank ~7 s. The menu waited for
    // earnings and insights (two SQL-heavy reads) before it drew anything. The cards
    // fetch for themselves when they are not seeded, so a menu opened in the app
    // draws at once, and the first server page only waits a short paint budget.
    if (typeof window !== "undefined") {
      return { earnings: null, insights: null, desk: null, payments: null, connect: null, centres: [] };
    }
    const seeded = await withPaintBudget(
      Promise.all([
        owns ? loadHostEarnings().catch(() => null) : Promise.resolve(null),
        loadHostInsights().catch(() => null),
      ]),
      PAINT_BUDGET_MS,
    );
    // All or nothing: one seeded card would stop the cards fetching the other.
    const [earnings, insights] = seeded.ready && seeded.value ? seeded.value : [null, null];
    return { earnings, insights, desk: null, payments: null, connect: null, centres: [] };
}

export function menuHead({ matches }: { matches?: Array<{ pathname: string }> } = {}) {
  const french = (matches ?? []).some((item) => item.pathname.startsWith("/fr"));
  return {
    meta: [
      { title: "Menu · KidEase" },
      {
        name: "description",
        content: french ? "Compte, aide et le reste de KidEase." : "Account, help, and the rest of KidEase.",
      },
    ],
  };
}

export const Route = createFileRoute("/menu")({
  validateSearch: menuValidateSearch,
  loaderDeps: ({ search }) => ({ screen: search.screen }),
  loader: menuLoader,
  head: menuHead,
  component: MenuPage,
});

export function MenuPage() {
  const { section, screen, view, bill, period } = useSearch({ strict: false }) as ReturnType<typeof menuValidateSearch>;
  const { earnings, insights, desk, payments, connect, centres, signedOut } = useLoaderData({ strict: false }) as MenuLoader;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const airbnb = useAirbnbUi();
  if (signedOut && (screen === "insights" || screen === "earnings" || screen === "payments")) {
    const french = pathname.startsWith("/fr");
    const next = `${pathname}?screen=${screen}`;
    const login = `${french ? "/fr/login" : "/login"}?intent=in&next=${encodeURIComponent(next)}`;
    return (
      <ShellLite appTabs>
        <main className="ke-gutter mx-auto w-full max-w-lg pb-5 pt-10">
          <EmptyState
            title={french ? "Connectez-vous pour voir ceci" : "Sign in to see this"}
            body={
              french
                ? "Ces pages sont pour un compte KidEase. Connectez-vous, puis revenez ici."
                : "This page is for a KidEase account. Sign in, then come back here."
            }
            action={french ? "Connexion" : "Sign in"}
            actionTo={login}
          />
        </main>
      </ShellLite>
    );
  }
  if ((screen === "account" || screen === "language") && airbnb) {
    return (
      <ShellLite appTabs>
        <Suspense fallback={null}>
          {screen === "language" ? <AirbnbLanguage /> : <AirbnbAccount />}
        </Suspense>
      </ShellLite>
    );
  }
  if (screen === "earnings" && view === "payouts") {
    return (
      <ShellLite appTabs>
        <EarningsPayoutsScreen desk={desk} connect={connect} centres={centres} />
      </ShellLite>
    );
  }
  if (screen === "earnings" && view === "details") {
    return (
      <ShellLite appTabs>
        <EarningsDetailsScreen desk={desk} />
      </ShellLite>
    );
  }
  if (screen === "earnings" && view === "statement" && !period) {
    return (
      <ShellLite appTabs>
        <EarningsStatementsScreen desk={desk} />
      </ShellLite>
    );
  }
  if (screen === "earnings" && view === "statement") {
    return (
      <ShellLite appTabs>
        <EarningsStatementScreen desk={desk} period={period} />
      </ShellLite>
    );
  }
  if (screen === "payments") {
    return (
      <ShellLite appTabs>
        <ParentPaymentsScreen data={payments} billId={bill} />
      </ShellLite>
    );
  }
  if (screen === "earnings" && (view === "upcoming" || view === "paid")) {
    return (
      <ShellLite appTabs>
        <EarningsListScreen desk={desk} kind={view} billId={bill} period={period} />
      </ShellLite>
    );
  }
  if (screen === "earnings") {
    return (
      <ShellLite appTabs>
        <HostEarningsScreen initial={desk} />
      </ShellLite>
    );
  }
  if (screen === "blocked") {
    return (
      <ShellLite appTabs>
        <BlockedListScreen />
      </ShellLite>
    );
  }
  if (screen === "notifications") {
    return (
      <ShellLite appTabs>
        {airbnb ? (
          <Suspense fallback={null}>
            <AirbnbAlerts />
          </Suspense>
        ) : null}
        <div className={airbnb ? "ke-airbnb-hide-phone" : undefined}>
          <NotificationSettingsScreen />
        </div>
      </ShellLite>
    );
  }
  if (screen === "insights") {
    return (
      <ShellLite appTabs>
        <HostInsightsScreen initial={insights} />
      </ShellLite>
    );
  }
  return (
    <ShellLite appTabs>
      {user ? (
        <Suspense fallback={null}>
          <MenuDeskTools />
        </Suspense>
      ) : null}
      <AppMenuScreen section={section} earnings={earnings} insights={insights} />
    </ShellLite>
  );
}
