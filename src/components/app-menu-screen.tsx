import { Link, useRouterState } from "@tanstack/react-router";
import { DeskSwitcher } from "@/components/desk-switcher";
import { Plus, Star } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { AppStoreStatus } from "@/components/app-store-status";
import { CountUp } from "@/components/count-up";
import { KidBlocks, KidStars } from "@/components/kid-art";
import { LanguageSelect } from "@/components/language-select";
import { FirstRunMenuLinks } from "@/components/first-run";
import { HistoryBack } from "@/components/history-back";
import { MenuGlyph, MenuRow } from "@/components/menu-row";
import { ShareKidEaseButton } from "@/components/share-button";
import { useRoleChrome } from "@/components/role-chrome";
import { useSessionDesks } from "@/components/session-desks";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { signOut } from "@/lib/auth/client";
import { safetyText } from "@/lib/safety";
import { notificationSettingsCopy } from "@/lib/notification-settings-copy";
import { menuGroupLinks, menuHighlight, type MenuGroupId } from "@/lib/app-menu";
import { accountSearch, deskQueryForViewer, highlightDesk } from "@/lib/desks";
import { accountDeskPath, menuDeskPath, parentDeskPath, providerDeskPath } from "@/lib/desk-nav";
import { footerLinkLabel } from "@/lib/site-footer-nav";
import { isFrPath, localePath } from "@/lib/locale-path";
import { startGuestViewCookie } from "@/lib/guest-view";
import { signOutTarget } from "@/lib/sign-out-target";
import { chartHasEarnings, insightsCardRating, monthTick, type HostEarnings, type HostInsights } from "@/lib/host-desk";
import { loadHostEarnings, loadHostInsights } from "@/lib/server/host-desk";
import type { CopyKey } from "@/lib/copy";
import type { MenuIconId } from "@/lib/menu-icons";
import { showStoreComingSoon } from "@/lib/store-placeholders";
import { formatPlanCad } from "@/lib/upgrade-plans";
import { useInNativeShell, useStoreChannel } from "@/lib/use-native-shell";
import { useMounted } from "@/lib/use-mounted";
import { useCopy } from "@/lib/use-copy";
import { useAirbnbUi } from "@/lib/use-airbnb-ui";
import { OwnerComplianceMenu, PhoneCategoryMenu } from "@/components/phone-category-menu";
import { MonthBars } from "@/components/month-bars";
import { DaycareMenu, ParentProfile, VisitorProfile } from "@/components/profile-menu";
import { TimeZoneSetting } from "@/components/time-zone-setting";
import { HapticsSetting } from "@/components/haptics-setting";

const AppearanceControl = lazy(() =>
  import("@/components/appearance-control").then((m) => ({ default: m.AppearanceControl })),
);

const GROUP_COPY: Record<MenuGroupId, { title: CopyKey; icon: MenuIconId }> = {
  resources: { title: "menuResources", icon: "daycare" },
  guides: { title: "menuGuides", icon: "howItWorks" },
  help: { title: "menuGetHelp", icon: "help" },
  legal: { title: "menuPrivacyLegal", icon: "privacy" },
};

export function AppMenuScreen({
  section,
  earnings = null,
  insights = null,
}: {
  section?: MenuGroupId;
  earnings?: HostEarnings | null;
  insights?: HostInsights | null;
}) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chrome = useRoleChrome();
  const { user } = useCurrentUserState();
  const { session, sticky } = useSessionDesks();
  const native = useInNativeShell();
  const showStores = showStoreComingSoon(useStoreChannel());
  const plansOn = !native && chrome.subscriptionsEnabled === true;
  const airbnb = useAirbnbUi();
  const currentDesk = highlightDesk("/menu", sticky, null);
  const ownsCentre = Boolean(session?.ownsCentre);
  const highlight = menuHighlight({ role: chrome.role, ownsCentre, currentDesk });
  const ownsListing = chrome.ownedSlugs.length > 0 || session?.centreOwner === true;
  const staffViewer = session?.centreRole === "staff" || session?.centreRole === "read_only";
  const showCreate = highlight === "create" && Boolean(session) && !staffViewer;
  const hostCards = showCreate && ownsListing;
  const signedIn = Boolean(user) || chrome.signedIn;
  // Each desk gets its own Menu. Before, every role that is not a daycare host fell
  // into the parent branch ("find"), so government, admin and staff saw parent rows.
  const fr = locale === "fr";
  const govMenu = chrome.role === "government";
  const adminDeskPath = "/admin";
  const adminMenu = chrome.role === "admin" || chrome.role === "support";
  const staffMenu = staffViewer && !govMenu && !adminMenu;
  const parentMenu = highlight === "find" && !govMenu && !adminMenu && !staffMenu;
  // Approved 4 Dec 2026: visitor Profile (A), parent Profile (A) and daycare Menu (B).
  // Government, admin and staff keep their own Menu below.
  const profileKind = govMenu || adminMenu || staffMenu
    ? null
    : !signedIn
      ? "visitor"
      : highlight === "create" && !staffViewer
        ? "daycare"
        : parentMenu
          ? "parent"
          : null;

  if (section) {
    return (
      <main className="ke-menu-main ke-screen-enter ke-gutter mx-auto flex w-full flex-col pb-5 pt-6" data-ke="app-menu" data-section={section}>
        <HistoryBack fallbackHref={menuDeskPath(pathname)} fallbackLabel={t("navMenu")} fallbackAria={t("backToMenu")} marker="menu-section-back" />
        <h1 className="mt-2 text-[1.75rem] font-semibold tracking-[-0.03em] [font-family:system-ui,Segoe_UI,sans-serif]">{t(GROUP_COPY[section].title)}</h1>
        <nav className="ke-menu-group mt-4" aria-label={t(GROUP_COPY[section].title)}>
          {section === "legal" ? (
            <MenuRow
              to={menuDeskPath(pathname)}
              search={{ screen: "blocked" }}
              label={safetyText(locale).blockedListTitle}
              icon="privacy"
              marker="blocked"
            />
          ) : null}
          {menuGroupLinks(section, { native, plansOn })
            .filter((link) => link.to !== "/get-app" || showStores)
            .map((link) => (
            <MenuRow
              key={link.to}
              to={localePath(link.to, locale)}
              search={link.search}
              label={footerLinkLabel(link, t, locale)}
              icon={GROUP_COPY[section].icon}
              marker={link.to === "/get-app" ? "store-coming-soon" : `more-${link.to.replace(/^\//, "")}`}
            />
          ))}
          {section === "help" ? (
            // Guides, Resources and Share KidEase live under Get help, so the shorter
            // Profile and Menu lists still reach every page the old Menu listed.
            <div data-ke="menu-help-more" className="contents">
              <MenuRow to={menuDeskPath(pathname)} search={{ section: "guides" }} label={t("menuGuides")} icon="howItWorks" marker="help-guides" />
              <MenuRow to={menuDeskPath(pathname)} search={{ section: "resources" }} label={t("menuResources")} icon="daycare" marker="help-resources" />
              <ShareKidEaseButton appearance="row" />
            </div>
          ) : null}
        </nav>
        {section === "help" ? <AppStoreStatus compact /> : null}
      </main>
    );
  }

  if (profileKind) {
    return (
      <>
        {/* A parent's Menu is the same grouped list on every device (approved 5 Dec 2026), so the phone's own category list is not drawn for a parent. */}
        {airbnb && profileKind !== "parent" ? (
          <div className="ke-airbnb-phone-only">
            <PhoneCategoryMenu host={showCreate} />
          </div>
        ) : null}
        <main
          className={`ke-menu-main ke-profile ke-screen-enter mx-auto flex w-full flex-col pb-5${airbnb && profileKind !== "parent" ? " ke-airbnb-hide-phone" : ""}`}
          data-ke="app-menu"
          data-role={chrome.role}
          data-profile={profileKind}
        >
          <div className="ke-profile-col">
            {profileKind === "visitor" ? (
              <VisitorProfile />
            ) : profileKind === "daycare" ? (
              <DaycareMenu summary={hostCards ? <HostCards initialEarnings={earnings} initialInsights={insights} /> : null} />
            ) : (
              <ParentProfile />
            )}
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      {airbnb ? (
        <div className="ke-airbnb-phone-only">
          <PhoneCategoryMenu host={showCreate} />
        </div>
      ) : null}
      <main className={`ke-menu-main ke-screen-enter ke-gutter mx-auto flex w-full flex-col pb-5 pt-6${airbnb ? " ke-airbnb-hide-phone" : ""}`} data-ke="app-menu" data-role={chrome.role}>
      {airbnb ? (
        <p className="text-[1.75rem] font-semibold tracking-[-0.03em] [font-family:system-ui,Segoe_UI,sans-serif]">{t("navMenu")}</p>
      ) : (
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.03em] [font-family:system-ui,Segoe_UI,sans-serif]">{t("navMenu")}</h1>
      )}
      {hostCards ? <HostCards initialEarnings={earnings} initialInsights={insights} /> : null}
      {showCreate ? (
        <Link
          to={providerDeskPath(pathname)}
          search={{ desk: "listings" }}
          hash="list-new"
          data-ke="menu-highlight"
          data-highlight="create"
          className="ke-press mt-6 flex min-h-24 items-center gap-3 rounded-[1.25rem] bg-primary px-5 py-5 text-primary-fg touch-manipulation"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-fg/15">
            <Plus className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-lg font-semibold leading-snug">{t("menuCreateListing")}</span>
          <KidBlocks tone="onPrimary" className="h-12 w-20 shrink-0 text-primary-fg" />
        </Link>
      ) : !signedIn ? (
        <Link
          to={localePath("/login", locale)}
          search={{ intent: "in", next: menuDeskPath(pathname) }}
          data-ke="menu-sign-in"
          className="ke-press mt-6 flex min-h-24 items-center gap-3 rounded-[1.25rem] bg-primary px-5 py-5 text-lg font-semibold text-primary-fg touch-manipulation"
        >
          {t("menuSignInCard")}
        </Link>
      ) : !parentMenu ? null : (
        <Link
          to={localePath("/search", locale)}
          data-ke="menu-highlight"
          data-highlight="find"
          className="ke-press mt-6 flex min-h-24 items-center gap-3 rounded-[1.25rem] bg-primary px-5 py-5 text-primary-fg touch-manipulation"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-fg/15">
            <Plus className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-lg font-semibold leading-snug">{t("menuFindDaycare")}</span>
          <KidBlocks tone="onPrimary" className="h-12 w-20 shrink-0 text-primary-fg" />
        </Link>
      )}

      <OwnerComplianceMenu ownerDesk={showCreate} />
      <nav className="ke-menu-group mt-6" aria-label={t("navMenu")}>
        {(showCreate || (chrome.role === "provider" && !staffViewer)) && !govMenu && !adminMenu ? (
          // A daycare stays on its daily desk; this opens the public site as a family sees it.
          <a
            href={localePath("/", locale)}
            onClick={() => startGuestViewCookie()}
            className="ke-press flex min-h-14 items-center justify-between gap-3 border-b border-border px-1 text-[15px] text-fg"
            data-nav="see-as-parent"
            data-ke="menu-see-as-parent"
          >
            <span className="flex min-w-0 items-center gap-3">
              <MenuGlyph id="parent" />
              <span className="min-w-0 truncate">{t("guestViewAsParent")}</span>
            </span>
            <span className="ke-menu-chevron" aria-hidden />
          </a>
        ) : null}
        {govMenu ? (
          <div data-ke="menu-gov-rows" className="contents">
            <MenuRow to={fr ? "/fr/gov" : "/gov"} label={fr ? "Aperçu" : "Overview"} icon="admin" marker="gov-overview" />
            <MenuRow to={fr ? "/fr/gov/centres" : "/gov/centres"} label={fr ? "Centres" : "Centres"} icon="daycare" marker="gov-centres" />
            <MenuRow to={fr ? "/fr/gov/inspection-sync" : "/gov/inspection-sync"} label="Inspections" icon="verify" marker="gov-inspections" />
            <MenuRow to={fr ? "/fr/gov/reports" : "/gov/reports"} label={fr ? "Rapports" : "Reports"} icon="howItWorks" marker="gov-reports" />
            <MenuRow to={fr ? "/fr/gov/change-requests" : "/gov/change-requests"} label={fr ? "Demandes de changement" : "Change requests"} icon="claim" marker="gov-change-requests" />
            <MenuRow to={fr ? "/fr/gov/compliance" : "/gov/compliance"} label={fr ? "Conformité" : "Compliance"} icon="privacy" marker="gov-compliance" />
            <MenuRow to={fr ? "/fr/gov/data-requests" : "/gov/data-requests"} label={fr ? "Demandes de données" : "Data requests"} icon="terms" marker="gov-data-requests" />
            <MenuRow to={fr ? "/fr/gov/exports" : "/gov/exports"} label={fr ? "Données et exportations" : "Data & exports"} icon="share" marker="gov-exports" />
          </div>
        ) : null}
        {adminMenu ? (
          <div data-ke="menu-admin-rows" className="contents">
            <MenuRow to={adminDeskPath} search={{ tab: "queue" }} label={t("navOverview")} icon="admin" marker="admin-overview" />
            <MenuRow to={adminDeskPath} search={{ tab: "queue", stat: "waiting" }} label={t("navQueue")} icon="claim" marker="admin-queue" />
            <MenuRow to={adminDeskPath} search={{ tab: "daycares" }} label={fr ? "Centres" : "Centres"} icon="daycare" marker="admin-centres" />
            <MenuRow to={adminDeskPath} search={{ tab: "people" }} label={fr ? "Utilisateurs" : "Users"} icon="team" marker="admin-people" />
          </div>
        ) : null}
        {staffMenu ? (
          <div data-ke="menu-staff-rows" className="contents">
            <MenuRow to={providerDeskPath(pathname)} search={{ desk: "today" }} label={t("todayHome")} icon="daycare" marker="staff-today" />
            <MenuRow to={providerDeskPath(pathname)} search={{ desk: "care" }} label={t("navMyRoom")} icon="parent" marker="staff-room" />
            <MenuRow to={providerDeskPath(pathname)} search={{ desk: "hours" }} label={fr ? "Mes heures" : "My hours"} icon="howItWorks" marker="staff-hours" />
          </div>
        ) : null}
        {user && parentMenu ? (
          <MenuRow to={menuDeskPath(pathname)} search={{ screen: "payments" }} label={t("earningsPayments")} icon="terms" marker="payments" />
        ) : null}
        {signedIn && parentMenu ? (
          <MenuRow to={parentDeskPath(pathname)} search={{ tab: "children" }} label={t("children")} icon="parent" marker="children" />
        ) : null}
        {user && parentMenu ? (
          <>
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "payments" }} label={t("payments")} icon="benefits" marker="payments" />
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "documents" }} label={t("familyDocs")} icon="privacy" marker="documents" />
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "tours" }} label={t("inboxTourCalendar")} icon="howItWorks" marker="tour-calendar" />
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "family" }} label={t("shareFamilyNav")} icon="share" marker="family" />
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "centre" }} label={t("parentCentreToolsNav")} icon="daycare" marker="centre-tools" />
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "alerts" }} label={t("searchAlerts")} icon="notifications" marker="alerts" />
            <MenuRow to={parentDeskPath(pathname)} search={{ tab: "stories" }} label={t("parentStoriesNav")} icon="howItWorks" marker="stories" />
          </>
        ) : null}
        {signedIn ? (
        <>
        <MenuRow
          to={highlight === "create" || user ? accountDeskPath(pathname) : localePath("/login", locale)}
          search={
            highlight === "create"
              ? { tab: "profile", desk: deskQueryForViewer("provider", session?.centreRole) }
              : user
                ? accountSearch(sticky, session?.centreRole)
                : { next: isFrPath(pathname) ? "/fr/account?tab=profile" : "/account?tab=profile" }
          }
          label={t("menuAccountSettings")}
          icon={highlight === "create" || user ? "settings" : "login"}
          marker="account"
        />
        </>
        ) : null}
        <FirstRunMenuLinks />
        {signedIn && user ? (
          <MenuRow
            to={menuDeskPath(pathname)}
            search={{ screen: "notifications" }}
            label={notificationSettingsCopy(locale).title}
            icon="notifications"
            marker="notification-settings"
          />
        ) : null}
        <DeskSwitcher />
        <MenuRow to={menuDeskPath(pathname)} search={{ section: "resources" }} label={t("menuResources")} icon="daycare" marker="resources" />
        <MenuRow to={menuDeskPath(pathname)} search={{ section: "guides" }} label={t("menuGuides")} icon="howItWorks" marker="guides" />
        <MenuRow to={menuDeskPath(pathname)} search={{ section: "help" }} label={t("menuGetHelp")} icon="help" marker="help" />
        <MenuRow to={menuDeskPath(pathname)} search={{ section: "legal" }} label={t("menuPrivacyLegal")} icon="privacy" marker="legal" />
        {plansOn && chrome.role === "parent" ? (
          <MenuRow
            to="/parent"
            search={{ tab: "subscription" }}
            label={t(chrome.paid ? "navMyPlan" : "navUpgrade")}
            icon="benefits"
            marker="upgrade"
          />
        ) : null}
        {plansOn && chrome.role !== "provider" && chrome.role !== "parent" ? (
          <MenuRow
            to={localePath("/plans", locale)}
            label={t("navUpgrade")}
            icon="benefits"
            marker="upgrade"
          />
        ) : null}
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-1">
          <span className="flex min-w-0 items-center gap-3 text-[15px] text-fg">
            <MenuGlyph id="language" />
            <span>{t("language")}</span>
          </span>
          <LanguageSelect />
        </div>
        <div className="flex min-h-14 items-center gap-3 border-b border-border px-1">
          <MenuGlyph id="appearance" />
          <div className="min-w-0 flex-1">
            <Suspense fallback={null}>
              <AppearanceControl />
            </Suspense>
          </div>
        </div>
        <TimeZoneSetting />
        <HapticsSetting />
        <ShareKidEaseButton appearance="row" />
      </nav>
      <AppStoreStatus compact />

      {user ? (
        <div className="mt-6 flex flex-col gap-3" data-ke="menu-account-actions">
          {/* N-37: Sign out comes first. It is never below Delete account. */}
          <button
            type="button"
            data-ke="menu-sign-out"
            onClick={() => void signOut(signOutTarget({ role: chrome.role, pathname, locale }))}
            className="flex min-h-11 w-full items-center justify-center gap-3 rounded-full bg-fg px-4 py-3.5 text-sm font-semibold text-bg touch-manipulation active:scale-[0.99]"
          >
            <MenuGlyph id="logout" className="text-bg" />
            {t("signOut")}
          </button>
          <Link
            to={localePath("/delete-account", locale)}
            data-ke="menu-delete-account"
            className="flex min-h-11 w-full items-center justify-center rounded-full px-4 text-sm font-semibold text-fg ring-1 ring-border touch-manipulation"
          >
            {t("deleteAccount")}
          </Link>
        </div>
      ) : null}
    </main>
    </>
  );
}

function HostCards({
  initialEarnings = null,
  initialInsights = null,
}: {
  initialEarnings?: HostEarnings | null;
  initialInsights?: HostInsights | null;
}) {
  const { t, locale } = useCopy();
  const french = locale === "fr";
  const mounted = useMounted();
  const seeded = initialEarnings != null || initialInsights != null;
  const [settled, setSettled] = useState(seeded);
  const [earnings, setEarnings] = useState<HostEarnings | null>(initialEarnings);
  const [insights, setInsights] = useState<HostInsights | null>(initialInsights);

  useEffect(() => {
    if (seeded) return;
    let live = true;
    void Promise.all([loadHostEarnings().catch(() => null), loadHostInsights().catch(() => null)]).then(
      ([nextEarnings, nextInsights]) => {
        if (!live) return;
        setEarnings(nextEarnings);
        setInsights(nextInsights);
        setSettled(true);
      },
    );
    return () => {
      live = false;
    };
  }, [seeded]);

  const cad = (cents: number) => formatPlanCad(cents / 100, french ? "fr" : "en");
  const bars = earnings?.ok ? earnings.bars : [];
  const showChart = chartHasEarnings(bars);
  const rating = insights?.ok ? insightsCardRating(insights) : null;
  const cardClass =
    "ke-press flex min-h-36 flex-col justify-between gap-3 rounded-[1.25rem] bg-surface p-4 ring-1 ring-border touch-manipulation";
  const waiting = mounted && !settled;

  return (
    <div className="mt-6 grid grid-cols-2 gap-4" data-ke="menu-summary">
      <Link to="/menu" search={{ screen: "earnings" }} data-ke="menu-earnings" className={cardClass}>
        <span className="text-sm text-muted">{t("menuEarningsMonth")}</span>
        {earnings?.ok && typeof earnings.thisMonthCents === "number" ? (
          <CountUp value={earnings.thisMonthCents} format={cad} className="font-display text-2xl tabular-nums" />
        ) : earnings?.ok ? (
          <span className="flex items-end justify-between gap-2">
            {/* Earlier months can have paid bills: then this month is simply empty so far. */}
            <span className="min-w-0 text-sm font-medium leading-snug">{t(showChart ? "menuEarningsNoneThisMonth" : "menuEarningsEmpty")}</span>
            <KidBlocks className="h-10 w-14 shrink-0 text-primary" />
          </span>
        ) : waiting ? (
          <span className="ke-skeleton block h-8 w-20 rounded-md" aria-hidden />
        ) : null}
        {showChart ? (
          <MonthBars
            bars={bars}
            compact
            label={`${t("earningsByMonth")}. ${bars.map((bar) => `${monthTick(bar.period, french)} ${cad(bar.cents)}`).join(", ")}`}
          />
        ) : null}
      </Link>
      <Link to="/menu" search={{ screen: "insights" }} data-ke="menu-insights" className={cardClass}>
        <span className="text-sm text-muted">{t("menuReviews")}</span>
        {rating ? (
          <span className="flex items-center gap-1.5 font-display text-2xl tabular-nums">
            <Star className="size-5 fill-current text-primary" aria-hidden />
            <CountUp value={rating.ratingX10} format={(n) => (n / 10).toFixed(1)} />
            <CountUp value={rating.reviewCount} format={(n) => `(${n})`} className="text-sm font-medium text-muted" />
          </span>
        ) : insights?.ok ? (
          <span className="flex items-end justify-between gap-2">
            <span className="min-w-0 text-sm font-medium leading-snug">{t("menuReviewsEmpty")}</span>
            <KidStars className="h-10 w-14 shrink-0" />
          </span>
        ) : waiting ? (
          <span className="ke-skeleton block h-8 w-16 rounded-md" aria-hidden />
        ) : null}
      </Link>
    </div>
  );
}
