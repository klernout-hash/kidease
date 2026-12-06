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
import type { HostInsights } from "@/lib/host-desk";
import { loadEarningsDesk, loadParentPayments } from "@/lib/server/earnings-desk";
import { loadHostInsights } from "@/lib/server/host-desk";
import { connectPaymentsPublic, listCentreIdsForPayouts } from "@/lib/server/connect-payments";
import type { ConnectPublicState } from "@/lib/connect-payments";

const MenuDeskTools = lazyNamed(() => import("@/components/menu-desk-tools"), "MenuDeskTools");
const AirbnbAccount = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbAccount");
const AirbnbPreferences = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbPreferences");
const AirbnbLanguage = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbLanguage");
const AirbnbAlerts = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbAlerts");

const SECTIONS = ["resources", "guides", "help", "legal"] as const;

const SCREENS = ["earnings", "insights", "payments", "blocked", "notifications", "account", "language", "appearance", "accessibility"] as const;
const ACCOUNT_PANES = ["personal", "security", "privacy", "payments"] as const;
type MenuScreen = (typeof SCREENS)[number];
type AccountPane = (typeof ACCOUNT_PANES)[number];
type EarningsView = "payouts" | "details" | "upcoming" | "paid" | "statement";

const VIEWS: EarningsView[] = ["payouts", "details", "upcoming", "paid", "statement"];

type PaymentsResult = { ok: true; bills: EarnBill[]; maskedEmail: string | null } | { ok: false };

type MenuLoader = {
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
  insights: null,
  desk: null,
  payments: null,
  connect: null,
  centres: [],
  signedOut: true,
};

export function menuValidateSearch(
  s: Record<string, unknown>,
): { section?: MenuGroupId; screen?: MenuScreen; pane?: AccountPane; view?: EarningsView; period?: string; bill?: string } {
  const section = SECTIONS.find((value) => value === s.section);
  const screen = SCREENS.find((value) => value === s.screen);
  const view = VIEWS.find((value) => value === s.view);
  const period = typeof s.period === "string" && /^\d{4}-\d{2}$/.test(s.period) ? s.period : undefined;
  const bill = typeof s.bill === "string" && s.bill.trim() && s.bill.length <= 80 ? s.bill.trim() : undefined;
  const pane = screen === "account" ? ACCOUNT_PANES.find((value) => value === s.pane) : undefined;
  return { section, screen, pane, view, period, bill };
}

export async function menuLoader({
  deps,
  context,
}: {
  deps: { screen?: MenuScreen };
  context: { roleChrome?: { role?: string | null } };
}): Promise<MenuLoader> {
  if (menuGuest(context) && (deps.screen === "earnings" || deps.screen === "insights" || deps.screen === "payments" || deps.screen === "account")) {
    return GUEST_MENU;
  }
  if (deps.screen === "earnings") {
    try {
      const connect = await connectPaymentsPublic();
      const centres = connect.ready ? await listCentreIdsForPayouts().catch(() => null) : null;
      return {
        insights: null,
        desk: await loadEarningsDesk(),
        payments: null,
        connect,
        centres: centres && centres.enabled ? centres.centres : [],
      };
    } catch {
      return { insights: null, desk: { ok: false }, payments: null, connect: null, centres: [] };
    }
  }
  if (deps.screen === "payments") {
    try {
      return { insights: null, desk: null, payments: await loadParentPayments(), connect: null, centres: [] };
    } catch {
      return { insights: null, desk: null, payments: { ok: false }, connect: null, centres: [] };
    }
  }
  if (deps.screen === "insights") {
    try {
      return { insights: await loadHostInsights(), desk: null, payments: null, connect: null, centres: [] };
    } catch {
      return {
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
        connect: null,
        centres: [],
      };
    }
  }
  return { insights: null, desk: null, payments: null, connect: null, centres: [] };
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
  const { section, screen, pane, view, bill, period } = useSearch({ strict: false }) as ReturnType<typeof menuValidateSearch>;
  const { insights, desk, payments, connect, centres, signedOut } = useLoaderData({ strict: false }) as MenuLoader;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const airbnb = useAirbnbUi();
  if (signedOut && (screen === "insights" || screen === "earnings" || screen === "payments" || screen === "account")) {
    const french = pathname.startsWith("/fr");
    const next = `${pathname}?screen=${screen}${pane ? `&pane=${pane}` : ""}`;
    const login = `${french ? "/fr/login" : "/login"}?intent=in&next=${encodeURIComponent(next)}`;
    return (
      <ShellLite appTabs>
        <main className="ke-gutter mx-auto w-full max-w-lg pb-5 pt-10">
          <EmptyState
            titleAs={screen === "account" ? "h1" : undefined}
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
  if (screen === "account" || screen === "language" || screen === "appearance" || screen === "accessibility") {
    return (
      <ShellLite appTabs>
        <Suspense fallback={null}>
          {screen === "account" ? <AirbnbAccount pane={pane} /> : screen === "language"
            ? <AirbnbLanguage />
            : <AirbnbPreferences screen={screen} />}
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
      <AppMenuScreen section={section} />
    </ShellLite>
  );
}
