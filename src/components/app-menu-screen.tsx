import { Link, useRouterState } from "@tanstack/react-router";
import { DeskSwitcher } from "@/components/desk-switcher";
import { lazy, Suspense } from "react";
import { AppStoreStatus } from "@/components/app-store-status";
import { LanguageSelect } from "@/components/language-select";
import { FirstRunMenuLinks } from "@/components/first-run";
import { HistoryBack } from "@/components/history-back";
import { MenuGlyph, MenuRow } from "@/components/menu-row";
import { ShareKidEaseButton } from "@/components/share-button";
import { useRoleChrome } from "@/components/role-chrome";
import { useSessionDesks } from "@/components/session-desks";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { signOut } from "@/lib/auth/client";
import { notificationSettingsCopy } from "@/lib/notification-settings-copy";
import { menuGroupLinks, menuHighlight, type MenuGroupId } from "@/lib/app-menu";
import { accountSearch, highlightDesk } from "@/lib/desks";
import { accountDeskPath, menuDeskPath, providerDeskPath } from "@/lib/desk-nav";
import { footerLinkLabel } from "@/lib/site-footer-nav";
import { isFrPath, localePath } from "@/lib/locale-path";
import { signOutTarget } from "@/lib/sign-out-target";
import type { CopyKey } from "@/lib/copy";
import type { MenuIconId } from "@/lib/menu-icons";
import { showStoreComingSoon } from "@/lib/store-placeholders";
import { useInNativeShell, useStoreChannel } from "@/lib/use-native-shell";
import { useCopy } from "@/lib/use-copy";
import { PhoneCategoryMenu } from "@/components/phone-category-menu";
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

export function AppMenuScreen({ section }: { section?: MenuGroupId }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chrome = useRoleChrome();
  const { user } = useCurrentUserState();
  const { session, sticky } = useSessionDesks();
  const native = useInNativeShell();
  const showStores = showStoreComingSoon(useStoreChannel());
  const currentDesk = highlightDesk("/menu", sticky, null);
  const ownsCentre = Boolean(session?.ownsCentre);
  const highlight = menuHighlight({ role: chrome.role, ownsCentre, currentDesk });
  const signedIn = Boolean(user) || chrome.signedIn;
  // Each desk gets its own Menu. Before, every role that is not a daycare host fell
  // into the parent branch ("find"), so government, admin and staff saw parent rows.
  const fr = locale === "fr";
  const govMenu = chrome.role === "government";
  const adminDeskPath = "/admin";
  const adminMenu = chrome.role === "admin" || chrome.role === "support";
  const staffMenu = (session?.centreRole === "staff" || session?.centreRole === "read_only") && !govMenu && !adminMenu;
  if (section) {
    return (
      <main className="ke-menu-main ke-screen-enter ke-gutter mx-auto flex w-full flex-col pb-5 pt-6" data-ke="app-menu" data-section={section}>
        <HistoryBack fallbackHref={menuDeskPath(pathname)} fallbackLabel={t("navMenu")} fallbackAria={t("backToMenu")} marker="menu-section-back" />
        <h1 className="mt-2 text-[1.75rem] font-semibold tracking-[-0.03em] [font-family:system-ui,Segoe_UI,sans-serif]">{t(GROUP_COPY[section].title)}</h1>
        <nav className="ke-menu-group mt-4" aria-label={t(GROUP_COPY[section].title)}>
          {menuGroupLinks(section, { native, plansOn: false })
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

  if (!govMenu && !adminMenu && !staffMenu) {
    return (
      <main className="ke-screen-enter w-full" data-ke="app-menu" data-role={chrome.role}>
        <PhoneCategoryMenu host={highlight === "create"} />
      </main>
    );
  }

  return (
    <main className="ke-menu-main ke-screen-enter ke-gutter mx-auto flex w-full flex-col pb-5 pt-6" data-ke="app-menu" data-role={chrome.role}>
      <h1 className="text-[1.75rem] font-semibold tracking-[-0.03em] [font-family:system-ui,Segoe_UI,sans-serif]">{t("navMenu")}</h1>
      <nav className="ke-menu-group mt-6" aria-label={t("navMenu")}>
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
        {signedIn ? (
          <MenuRow
            to={user ? accountDeskPath(pathname) : localePath("/login", locale)}
            search={user ? accountSearch(sticky, session?.centreRole) : { next: isFrPath(pathname) ? "/fr/account?tab=profile" : "/account?tab=profile" }}
            label={t("menuAccountSettings")}
            icon={user ? "settings" : "login"}
            marker="account"
          />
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
  );
}
