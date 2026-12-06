import { DesktopRouteBack, RouteBack } from "@/components/menu-leaf-back";
import { Link } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { AppTabBar } from "@/components/app-tab-bar";
import { DeskWorkHeader, useDeskToolsBelowHeader } from "@/components/desk-work-header";
import { AccountMenuPill } from "@/components/account-menu-pill";
import { BrandMark } from "@/components/brand-mark";
import { DeskMenuButton, DeskMenuPill } from "@/components/desk-menu-button";
import { HeaderAccount } from "@/components/header-account";
import { NotificationBell } from "@/components/notification-bell";
import { useRoleChrome } from "@/components/role-chrome";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { useWebsiteLayout } from "@/lib/use-website-layout";

/**
 * Desk header from the locked look: logo, For daycares on a wide window, Sign in, then the top-right Menu button.
 * On the website (a laptop with a mouse) Sign in, the photo and the Menu button become one
 * account button that opens a short list (Kyle, 4 Dec 2026).
 * This is the one header of every page on the website, for every account: desks, the menu,
 * sign-in pages and the public pages all draw it (styles.css ke-one-header). A daycare's four
 * tabs sit in its middle; nobody else has tab links there.
 */
export function DeskHeaderChrome({
  homeTo,
  locale,
  showForDaycares,
  signedIn,
}: {
  homeTo: string;
  locale: string;
  showForDaycares: boolean;
  signedIn: boolean;
}) {
  const { t } = useCopy();
  const website = useWebsiteLayout();
  const chrome = useRoleChrome();
  // A parent on a phone or tablet gets one menu pill beside the bell (approved 5 Dec 2026).
  const parentPill = !website && signedIn && chrome.role === "parent" && !chrome.guestView;
  return (
    <div className="ke-gutter mx-auto flex min-h-14 w-full max-w-none items-center gap-2 py-2">
      <RouteBack placement="app" />
      <Link to={homeTo} data-ke="header-logo" className="inline-flex min-h-11 min-w-11 shrink-0 items-center" aria-label="KidEase">
        <BrandMark size="sm" />
      </Link>
      <div className="ml-auto flex items-center gap-2">
        {(website ? !signedIn : showForDaycares) ? (
          <Link
            to={localePath("/claim", locale)}
            data-ke="list-your-daycare"
            className="hidden min-h-11 min-w-11 touch-manipulation items-center rounded-full bg-soft px-4 text-sm font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-[700px]:inline-flex"
          >
            {t("navForDaycares")}
          </Link>
        ) : null}
        {website ? (
          <>
            {signedIn ? <NotificationBell /> : null}
            <AccountMenuPill signedIn={signedIn} />
          </>
        ) : parentPill ? (
          <NotificationBell />
        ) : signedIn ? (
          <HeaderAccount />
        ) : (
          <Link
            to={localePath("/login", locale)}
            data-ke="header-login"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-[#1A3790] ring-1 ring-[#1A3790] touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:bg-[#1c2538]"
          >
            <LogIn className="size-4" aria-hidden="true" />
            {t("signIn")}
          </Link>
        )}
        {website ? null : parentPill ? <DeskMenuPill /> : <DeskMenuButton />}
      </div>
    </div>
  );
}

/**
 * The same header for pages that are not inside the app shell (the compliance tools and the
 * government sign-in), so no page draws a header of its own.
 */
export function StandaloneSiteHeader({ locale, homeTo }: { locale: string; homeTo?: string }) {
  const { user } = useCurrentUserState();
  const chrome = useRoleChrome();
  const website = useWebsiteLayout();
  const deskToolsBelowHeader = useDeskToolsBelowHeader();
  const signedIn = Boolean(user) || (chrome.signedIn && !chrome.pending && !chrome.guestView);
  return (
    <>
      <header data-route-back-shell="" className="ke-site-header sticky top-0 z-40 border-b border-border bg-bg/95 pt-[var(--ke-safe-top,env(safe-area-inset-top))] backdrop-blur-md">
        <div data-ke="desk-guest-header">
          <DeskHeaderChrome homeTo={homeTo ?? localePath("/", locale)} locale={locale} showForDaycares={false} signedIn={signedIn} />
        </div>
        {website && !deskToolsBelowHeader ? <DeskWorkHeader /> : null}
        {website && signedIn ? <AppTabBar /> : null}
      </header>
      <DesktopRouteBack />
    </>
  );
}
