import { Link, useRouterState } from "@tanstack/react-router";
import { Menu } from "lucide-react";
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
