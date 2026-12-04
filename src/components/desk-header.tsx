import { Link } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { AccountMenuPill } from "@/components/account-menu-pill";
import { BrandMark } from "@/components/brand-mark";
import { DeskMenuButton } from "@/components/desk-menu-button";
import { HeaderAccount } from "@/components/header-account";
import { NotificationBell } from "@/components/notification-bell";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { useWebsiteLayout } from "@/lib/use-website-layout";

/**
 * Desk header from the locked look: logo, For daycares on a wide window, Sign in, then the top-right Menu button.
 * On the website (a laptop with a mouse) Sign in, the photo and the Menu button become one
 * account button that opens a short list (Kyle, 4 Dec 2026).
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
        {website ? (
          <>
            {signedIn ? <NotificationBell /> : null}
            <AccountMenuPill signedIn={signedIn} />
          </>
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
        {website ? null : <DeskMenuButton />}
      </div>
    </div>
  );
}
