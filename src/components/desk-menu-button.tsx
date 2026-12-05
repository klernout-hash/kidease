import { Link, useRouterState } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { menuDeskPath } from "@/lib/desk-nav";
import { stripLocalePrefix } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";

/**
 * Top-right header Menu button on every desk and every width (as at 373104cb).
 * It opens the existing /menu page. It does not open a drawer, and the bottom
 * tab bar stays where it is.
 */
export function DeskMenuButton() {
  const { t } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const onMenu = stripLocalePrefix(pathname) === "/menu";
  return (
    <Link
      to={menuDeskPath(pathname)}
      search={{}}
      data-ke="desk-menu-button"
      aria-label={t("menu")}
      aria-current={onMenu ? "page" : undefined}
      title={t("menu")}
      className="relative grid size-11 min-h-11 min-w-11 shrink-0 touch-manipulation place-items-center rounded-full bg-white text-[#0D1433] shadow-[0_2px_8px_rgba(13,20,51,0.08)] ring-1 ring-border transition-colors duration-150 ease-out hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:bg-[#1c2538] dark:text-[#E6EBF5]"
    >
      <Menu className="size-5" strokeWidth={2} aria-hidden="true" />
    </Link>
  );
}

/**
 * A parent's one menu entry on a phone or tablet (approved draft, 5 Dec 2026): the same pill the
 * laptop draws, a Menu icon beside the account photo, opening the /menu page.
 */
export function DeskMenuPill() {
  const { t } = useCopy();
  const { user } = useCurrentUserState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const onMenu = stripLocalePrefix(pathname) === "/menu";
  return (
    <Link
      to={menuDeskPath(pathname)}
      search={{}}
      data-ke="desk-menu-button"
      aria-current={onMenu ? "page" : undefined}
      className="relative flex h-12 min-h-11 shrink-0 touch-manipulation items-center gap-2.5 rounded-full border border-[#dddddd] bg-white pl-3.5 pr-1.5 text-[#222] shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition-shadow duration-150 ease-out hover:shadow-[0_2px_12px_rgba(0,0,0,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-border dark:bg-[#1c2538] dark:text-fg"
    >
      {/* The name comes from this text alone; the icon and photo are decoration (WCAG 2.5.3). */}
      <span className="sr-only">{t("menu")}</span>
      <Menu className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
      <span data-ke="header-avatar" aria-hidden="true" className="contents">
        {user ? (
          <ProfileAvatar userId={user.id} fallback={user.profileImageUrl} name={user.displayName} size="sm" className="bg-[#6a6a6a] text-white" />
        ) : (
          <span className="size-9 rounded-full bg-[#6a6a6a]" />
        )}
      </span>
    </Link>
  );
}
