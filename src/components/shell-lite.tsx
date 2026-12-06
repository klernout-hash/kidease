import { DesktopRouteBack } from "@/components/menu-leaf-back";
import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { AppTabBar } from "@/components/app-tab-bar";
import { DeskHeaderChrome } from "@/components/desk-header";
import { DeskWorkHeader, useDeskToolsBelowHeader, workDeskRole } from "@/components/desk-work-header";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useRoleChrome } from "@/components/role-chrome";
import { stripLocalePrefix } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";

/**
 * Header-only shell for /menu and /verify-2fa so those routes do not pull
 * NavDrawer, footer, chat, or desk-switcher into the first JS chunk.
 * App tabs still use the same icon bar as every other app-channel page.
 */
export function ShellLite({
  children,
  appTabs = false,
}: {
  children: ReactNode;
  appTabs?: boolean;
}) {
  const { locale } = useCopy();
  const deskToolsBelowHeader = useDeskToolsBelowHeader();
  const { user } = useCurrentUserState();
  const chrome = useRoleChrome();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const onVerify = stripLocalePrefix(pathname).startsWith("/verify-2fa");
  const showTabs = appTabs || onVerify;
  const signedIn = Boolean(user) || (chrome.signedIn && !chrome.pending && !chrome.guestView);
  return (
    <div data-ke="shell-frame" data-route-back-shell="" data-ke-shell="desk" data-ke-compact="" className="flex w-full min-w-0 flex-col bg-bg pl-[var(--ke-safe-left,env(safe-area-inset-left))] pr-[var(--ke-safe-right,env(safe-area-inset-right))] text-fg">
      <header className="ke-site-header sticky top-0 z-40 border-b border-border bg-bg/95 pt-[var(--ke-safe-top,env(safe-area-inset-top))] backdrop-blur-md">
        <div data-ke="desk-guest-header" data-overlay={workDeskRole(chrome.role) ? "1" : undefined}>
          <DeskHeaderChrome homeTo="/" locale={locale} showForDaycares={!signedIn} signedIn={signedIn} />
        </div>
        {deskToolsBelowHeader ? null : <DeskWorkHeader />}
      </header>
      {deskToolsBelowHeader ? <DeskWorkHeader belowHeader /> : null}
      <div
        data-ke={showTabs && !onVerify ? "menu-content" : undefined}
        className="flex min-w-0 flex-col"
      >
        <DesktopRouteBack />
        {children}
      </div>
      {showTabs ? <AppTabBar /> : null}
    </div>
  );
}
