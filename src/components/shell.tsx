import type { ReactNode } from "react";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
import { Link, useRouterState } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { AppTabBar } from "@/components/app-tab-bar";
import { FirstRunHelpButton, FirstRunHost } from "@/components/first-run";
import { HeaderAccount } from "@/components/header-account";
import { useCurrentUserState, useLocallySignedOut } from "@/lib/auth/use-current-user";
import { signOut } from "@/lib/auth/client";
import { useCopy } from "@/lib/use-copy";
import { BrandMark } from "@/components/brand-mark";
import { CountBadge } from "@/components/count-badge";
import { restoreMyAccount } from "@/lib/server/family";
import { StaffInviteBanner } from "@/components/staff-invite-banner";
import { DesktopRouteBack, RouteBack } from "@/components/menu-leaf-back";
import { lazyNamed } from "@/lib/lazy-retry";

// Perf (start-up script work): the drawer renders nothing until it opens, so its code
// (every menu of every desk) loads after the page is up instead of with it. It is
// fetched when the browser is idle, or at the first tap on the menu button.
const loadNavDrawer = () => import("@/components/nav-drawer");
const NavDrawer = lazyNamed(loadNavDrawer, "NavDrawer");
import { applyDocumentLocale } from "@/lib/languages";
import { localePath, stripLocalePrefix } from "@/lib/locale-path";
import { governmentHomePath, signOutTarget } from "@/lib/sign-out-target";
import { useSessionDesks } from "@/components/desk-switcher";
import { useRoleChrome } from "@/components/role-chrome";
import { clearGuestViewCookie, guestViewExitPath } from "@/lib/guest-view";
import { accountSearch, canSeeAdminDesk } from "@/lib/desks";
import { NATIVE_ADMIN_NOTE_PATH } from "@/lib/native-admin";
import { useNativeHidesAdmin } from "@/lib/use-native-shell";
import { SiteFooter } from "@/components/site-footer";
import { rememberResumePath } from "@/lib/retention";
import { ApplyPendingShortlist } from "@/components/apply-pending-shortlist";
import { ApplyReferral } from "@/components/apply-referral";
import { KeyboardInset } from "@/components/keyboard-inset";
import { useFoldScrollAnchor } from "@/lib/use-fold-scroll-anchor";
import { FacebookEmailPrompt } from "@/components/facebook-email-prompt";
import { FacebookRoleBoot } from "@/components/facebook-role-boot";
import { DeskHeaderChrome } from "@/components/desk-header";
import { DeskWorkHeader, useDeskToolsBelowHeader, workDeskRole } from "@/components/desk-work-header";
import { LanguageSelect } from "@/components/language-select";
import { isDeskShellPath } from "@/lib/desk-shell-path";
import { useWebsiteLayout } from "@/lib/use-website-layout";
import { cn } from "@/lib/utils";

const SHELL_FRAME =
  "flex w-full min-w-0 flex-col bg-bg pl-[var(--ke-safe-left,env(safe-area-inset-left))] pr-[var(--ke-safe-right,env(safe-area-inset-right))] text-fg";
const FULL_SHELL_FRAME = cn(SHELL_FRAME, "min-h-dvh");
const APP_TAB_PAD = "ke-tab-pad [[data-channel=app]_&]:pb-[calc(6.5rem+var(--ke-safe-bottom,env(safe-area-inset-bottom)))]";
const HEADER_BAR =
  "ke-site-header sticky top-[var(--ke-view-as-h,0px)] z-40 border-b border-border bg-bg/95 pt-[var(--ke-safe-top,env(safe-area-inset-top))] backdrop-blur-md";

export function Shell({ children, headerCategories, fitViewport = false, pageClassName, backCity }: { children: ReactNode; headerCategories?: ReactNode; fitViewport?: boolean; pageClassName?: string; backCity?: string }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const locallyOut = useLocallySignedOut();
  const { session, sticky } = useSessionDesks();
  const deskToolsBelowHeader = useDeskToolsBelowHeader();
  const website = useWebsiteLayout();
  const chrome = useRoleChrome();
  const viewingGuest = chrome.guestView === true;
  const hideAdmin = useNativeHidesAdmin();
  const headerUser = viewingGuest ? null : user;
  // Server role chrome is in the first HTML. Do not paint "For daycares" or a
  // signed-out avatar while that session is still catching up on the client.
  const headerSignedIn = (Boolean(headerUser) || chrome.signedIn) && !locallyOut && !viewingGuest;
  const headerKnown = !chrome.pending || Boolean(headerUser);
  const [open, setOpen] = useState(false);
  // The drawer's code loads on intent (hover, focus, touch on the menu
  // button) and mounts on first open, so nothing extra runs while a page is
  // loading or during its first tap.
  const [drawerWanted, setDrawerWanted] = useState(false);
  // Keep the drawer mounted after its first open so closing can animate.
  if (open && !drawerWanted) setDrawerWanted(true);
  const prefetchDrawer = useCallback(() => {
    void loadNavDrawer().catch(() => undefined);
  }, []);
  const frameRef = useRef<HTMLDivElement>(null);

  useIsoLayoutEffect(() => {
    const frame = frameRef.current;
    if (!fitViewport || !frame) return;
    const tabs = frame.querySelector<HTMLElement>('[data-ke="app-tab-bar"]');
    if (!tabs) return;
    const apply = () => frame.style.setProperty("--ke-frame-tabs", `${tabs.getBoundingClientRect().height}px`);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(tabs);
    return () => observer.disconnect();
  }, [fitViewport]);

  useEffect(() => {
    applyDocumentLocale(locale);
  }, [locale]);

  useIsoLayoutEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const root = document.documentElement;
    const apply = () => {
      const height = Math.ceil(header.getBoundingClientRect().height);
      if (height > 0) root.style.setProperty("--ke-header-h", `${height}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--ke-header-h");
    };
  }, [pathname, locale]);

  useEffect(() => {
    setOpen(false);
    rememberResumePath(pathname);
  }, [pathname]);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const barePath = stripLocalePrefix(pathname);
  const deskShell = isDeskShellPath(pathname) ? "desk" : "site";
  const hideTabs = false;
  const compact = ["/login", "/signup", "/forgot-password", "/reset-password", "/account"].includes(barePath);
  const verifyLite = barePath.startsWith("/verify-2fa");
  const menuLite = barePath.startsWith("/menu");
  const hideFooter =
    fitViewport ||
    hideTabs ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/support") ||
    pathname.startsWith("/verify-2fa") ||
    pathname.startsWith("/menu");

  const homeTo = chrome.role === "government" ? governmentHomePath(pathname, locale) : localePath("/", locale);

  if (verifyLite) {
    return (
      <div className={FULL_SHELL_FRAME} data-ke="shell-frame" data-route-back-shell="" data-ke-shell={deskShell}>
        <KeyboardInset />
        <header className={HEADER_BAR}>
          <div data-ke="desk-guest-header" data-overlay={workDeskRole(chrome.role) ? "1" : undefined}>
            <DeskHeaderChrome homeTo={homeTo} locale={locale} showForDaycares={false} signedIn={headerSignedIn} />
          </div>
          {deskToolsBelowHeader ? null : <DeskWorkHeader />}
        </header>
        {deskToolsBelowHeader ? <DeskWorkHeader belowHeader /> : null}
        <div className={cn("ke-page ke-desk-page min-h-0 min-w-0 flex-1", pageClassName)} data-ke="page">
          <DesktopRouteBack city={backCity} />
          {children}
        </div>
        {website ? <AppTabBar /> : null}
      </div>
    );
  }

  if (menuLite) {
    return (
      <div className={SHELL_FRAME} data-ke="shell-frame" data-route-back-shell="" data-ke-shell={deskShell} data-ke-compact="">
        <KeyboardInset />
        <header className={HEADER_BAR}>
          {/* Same top row as every other desk page: switcher, search and bell on work desks.
              The logo row comes first, so on the website it is the header's top line. */}
          <div data-ke="desk-guest-header" data-overlay={workDeskRole(chrome.role) ? "1" : undefined}>
            <DeskHeaderChrome homeTo={homeTo} locale={locale} showForDaycares={!headerSignedIn} signedIn={headerSignedIn} />
          </div>
          {deskToolsBelowHeader ? null : <DeskWorkHeader />}
        </header>
        {deskToolsBelowHeader ? <DeskWorkHeader belowHeader /> : null}
        <div className="flex min-w-0 flex-col" data-ke="menu-content">
          <div className={cn("ke-desk-page min-w-0", pageClassName)} data-ke="page">
            <DesktopRouteBack city={backCity} />
            {children}
          </div>
        </div>
        <AppTabBar />
      </div>
    );
  }

  return (
    <div ref={frameRef} className={compact ? SHELL_FRAME : FULL_SHELL_FRAME} data-ke="shell-frame" data-route-back-shell="" data-ke-shell={deskShell} data-ke-compact={compact ? "" : undefined} data-ke-viewport={fitViewport ? "inbox" : undefined}>
      <KeyboardInset />
      <FoldScrollAnchor />
      <header className={HEADER_BAR}>
        {deskShell === "desk" ? (
          <>
            <div data-ke="desk-guest-header" data-overlay={workDeskRole(chrome.role) ? "1" : undefined}>
              <DeskHeaderChrome homeTo={homeTo} locale={locale} showForDaycares={headerKnown && !headerSignedIn} signedIn={headerSignedIn} />
            </div>
            {deskToolsBelowHeader ? null : <DeskWorkHeader />}
          </>
        ) : (
        <>
        {/* The website (a laptop with a mouse) draws the same header here as on every other
            page (styles.css ke-one-header). Phones and tablets keep the row below. */}
        <div data-ke="website-header-row" className="hidden">
          <DeskHeaderChrome homeTo={homeTo} locale={locale} showForDaycares={headerKnown && !headerSignedIn} signedIn={headerSignedIn} />
        </div>
        {website && !deskToolsBelowHeader ? <DeskWorkHeader /> : null}
        <div data-ke="site-header-row" className="ke-gutter relative mx-auto min-w-0 max-w-6xl">
          <div className={`flex w-full min-w-0 flex-wrap items-center gap-3 max-md:gap-2 ${headerCategories ? "min-h-14 md:min-h-16" : "min-h-14 h-auto md:min-h-16"}`}>
            <RouteBack placement="app" city={backCity} />
            <Link to={homeTo} className="relative z-20 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center" aria-label="KidEase">
              <BrandMark size="sm" />
            </Link>
            {headerCategories ? (
              <div
                data-ke="header-care-categories"
                className="order-last w-full min-w-0 md:order-none md:w-auto md:flex-1"
              >
                {headerCategories}
              </div>
            ) : null}
            <div className="relative z-20 ml-auto flex items-center gap-2 bg-bg pl-1 max-md:min-w-0 max-md:max-w-full max-md:flex-wrap max-md:gap-1.5 md:shrink-0">
              <LanguageSelect pill className="shrink-0" />
              {headerSignedIn && chrome.role === "provider" ? (
                // A signed-in daycare already has a centre: send them to their desk, not the marketing page.
                <Link
                  to={localePath("/provider", locale)}
                  search={{ desk: "today" }}
                  data-ke="header-daycare-desk"
                  className="ke-web-only hidden min-h-[44px] min-w-[44px] items-center px-1.5 text-[13px] font-medium text-muted underline-offset-4 hover:text-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:inline-flex"
                >
                  {t(session?.centreRole === "staff" || session?.centreRole === "read_only" ? "staffDeskTitle" : "daycareDeskTitle")}
                </Link>
              ) : headerKnown && !headerSignedIn ? (
                <Link
                  to={localePath("/claim", locale)}
                  data-ke="list-your-daycare"
                  className="hidden min-h-[44px] min-w-[44px] touch-manipulation items-center px-1.5 text-[13px] font-medium text-muted underline-offset-4 hover:text-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:inline-flex"
                >
                  {t("navForDaycares")}
                </Link>
              ) : null}
              <FirstRunHelpButton />
              <HeaderAccount />
              <a
                href={localePath("/menu", locale)}
                data-ke="menu-trigger"
                className="relative grid size-12 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full text-fg transition-colors duration-150 ease-out hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary touch-manipulation"
                aria-label={t("menu")}
                aria-expanded={open}
                aria-controls="ke-nav-drawer"
                onPointerEnter={prefetchDrawer}
                onFocus={prefetchDrawer}
                onTouchStart={prefetchDrawer}
                onClick={(e) => {
                  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  // Marketing pages open the drawer. A desk follows the link into /menu.
                  if (`${deskShell}` === "desk") return;
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(true);
                }}
              >
                <Menu className="size-6" strokeWidth={1.75} />
                <CountBadge
                  count={Math.max(0, Number(session?.attention?.notifications) || 0)}
                  marker="menu-badge"
                  className="absolute right-0.5 top-0.5"
                />
              </a>
            </div>
          </div>
        </div>
        </>
        )}
      </header>
      {viewingGuest && chrome.guestViewKind === "daycare" ? (
        <div data-ke="daycare-guest-view-banner" className="ke-guest-view-banner" role="region" aria-label={t("guestViewAsParent")}>
          <p>{t("guestViewBannerDaycare")}</p>
          <a href={guestViewExitPath("daycare", locale)} data-ke="daycare-guest-view-exit" onClick={() => clearGuestViewCookie()}>
            {t("guestViewExitDaycare")}
          </a>
        </div>
      ) : viewingGuest ? (
        <div data-ke="admin-guest-view-banner" className="border-b border-border bg-surface px-4 py-3">
          <p className="text-sm text-fg">{t("guestViewBanner")}</p>
          <a
            href={hideAdmin ? NATIVE_ADMIN_NOTE_PATH : guestViewExitPath("operator", locale)}
            className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-fg"
            onClick={() => clearGuestViewCookie()}
          >
            {t("guestViewExit")}
          </a>
        </div>
      ) : null}
      {session?.restoreUntil ? (
        <div
          data-ke="account-restore"
          className="border-b border-border bg-surface px-4 py-3"
        >
          <p className="text-sm text-fg">{t("accountRestoreBody")}</p>
          <button
            type="button"
            className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-fg"
            onClick={() => {
              void restoreMyAccount()
                .then(() => window.location.reload())
                .catch(() => undefined);
            }}
          >
            {t("accountRestoreAction")}
          </button>
        </div>
      ) : null}
      <StaffInviteBanner />
      <FacebookRoleBoot />
      <FacebookEmailPrompt />
      {drawerWanted || open ? (
      <Suspense fallback={null}>
      <NavDrawer
        open={open}
        onClose={close}
        title={t("explore")}
        parentLabel={t("parentSignIn")}
        providerLabel={t("providerLogin")}
        signedIn={(Boolean(headerUser) || chrome.signedIn) && !locallyOut && !viewingGuest}
        menusReady={!chrome.pending}
        accountLabel={t("account")}
        accountHref="/account"
        accountSearch={accountSearch(sticky)}
        role={chrome.role}
        paid={chrome.paid}
        isAdmin={!viewingGuest && canSeeAdminDesk(session?.role, session?.email ?? user?.primaryEmail)}
        onSignOut={() => void signOut(signOutTarget({ role: chrome.role, pathname, locale }))}
        headerExtra={null}
        navExtra={null}
      />
      </Suspense>
      ) : null}
      {deskShell === "desk" && deskToolsBelowHeader ? <DeskWorkHeader belowHeader /> : null}
      <div data-ke="shell-content" className={cn("flex min-h-0 min-w-0 flex-col", !compact && "flex-1", !hideTabs && !compact && APP_TAB_PAD)}>
        <ApplyPendingShortlist />
        <ApplyReferral />
        <div className={cn("ke-page min-h-0 min-w-0", deskShell === "desk" && "ke-desk-page", !compact && "flex-1", pageClassName)} data-ke="page">
          <DesktopRouteBack city={backCity} />
          {children}
          {hideFooter ? null : <SiteFooter />}
        </div>
      </div>
      {hideTabs ? null : <AppTabBar />}
      <FirstRunHost />
    </div>
  );
}

/** Keeps the item the reader was looking at in place across a fold, unfold or Split View resize. */
function FoldScrollAnchor() {
  useFoldScrollAnchor();
  return null;
}
