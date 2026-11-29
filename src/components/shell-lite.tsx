import type { ReactNode } from "react";
import { AppTabBar } from "@/components/app-tab-bar";
import { DeskHeaderChrome } from "@/components/desk-header";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useRoleChrome } from "@/components/role-chrome";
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
  const { user } = useCurrentUserState();
  const chrome = useRoleChrome();
  const signedIn = Boolean(user) || (chrome.signedIn && !chrome.pending && !chrome.guestView);
  return (
    <div data-ke="shell-frame" data-ke-shell="desk" data-ke-compact="" className="flex min-h-dvh w-full min-w-0 flex-col bg-bg pl-[var(--ke-safe-left,env(safe-area-inset-left))] pr-[var(--ke-safe-right,env(safe-area-inset-right))] text-fg">
      <header className="ke-site-header sticky top-0 z-40 border-b border-border bg-bg/95 pt-[var(--ke-safe-top,env(safe-area-inset-top))] backdrop-blur-md">
        <DeskHeaderChrome homeTo="/" locale={locale} showForDaycares={!signedIn} signedIn={signedIn} />
      </header>
      <div
        data-ke={appTabs ? "menu-content" : undefined}
        className="flex min-w-0 flex-col"
      >
        {children}
      </div>
      {appTabs ? <AppTabBar /> : null}
    </div>
  );
}
