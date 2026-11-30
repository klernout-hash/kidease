import { Link } from "@tanstack/react-router";
import { LogIn, Menu } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { HeaderAccount } from "@/components/header-account";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";

/** Desk header from the locked look: logo, For daycares on a wide window, Sign in. */
export function DeskHeaderChrome({
  homeTo,
  locale,
  showForDaycares,
  signedIn,
  menuTo,
}: {
  homeTo: string;
  locale: string;
  showForDaycares: boolean;
  signedIn: boolean;
  /** Home and desks link here. The Menu page leaves this unset so its header stays as it is. */
  menuTo?: string;
}) {
  const { t } = useCopy();
  return (
    <div className="ke-gutter mx-auto flex min-h-14 w-full max-w-none items-center gap-2 py-2">
      <Link to={homeTo} className="inline-flex min-h-11 min-w-11 shrink-0 items-center" aria-label="KidEase">
        <BrandMark size="sm" />
      </Link>
      <div className="ml-auto flex items-center gap-2">
        {showForDaycares ? (
          <Link
            to={localePath("/claim", locale)}
            data-ke="list-your-daycare"
            className="hidden min-h-11 min-w-11 touch-manipulation items-center rounded-full bg-soft px-4 text-sm font-semibold text-fg hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-[700px]:inline-flex"
          >
            {t("navForDaycares")}
          </Link>
        ) : null}
        {signedIn ? (
          <HeaderAccount />
        ) : (
          <Link
            to={localePath("/login", locale)}
            data-ke="header-login"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-[#1A3790] ring-1 ring-[#1A3790] touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <LogIn className="size-4" aria-hidden="true" />
            {t("signIn")}
          </Link>
        )}
        {menuTo ? (
          <Link
            to={menuTo}
            data-ke="menu-trigger"
            aria-label={t("menu")}
            className="grid size-12 min-h-11 min-w-11 shrink-0 place-items-center rounded-full text-fg touch-manipulation hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Menu className="size-6" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
