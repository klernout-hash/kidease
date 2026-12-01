import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";

/**
 * Claim line under the home search. The sentence stays short.
 * The button uses the brand navy in both themes so it stays a solid action
 * when the dark theme lightens the normal primary fill.
 */
export function HeroClaimStrip({ lower = false }: { lower?: boolean } = {}) {
  const { t, locale } = useCopy();
  return (
    <div data-ke="home-claim-strip" data-place={lower ? "lower" : "hero"}>
      {lower ? null : (
        <Link
          to={localePath("/claim", locale)}
          className="mt-3 flex min-h-11 items-center gap-2 rounded-[18px] bg-sky-tint px-3 py-2.5 text-sm font-bold text-fg no-underline"
        >
          <span className="min-w-0 flex-1 text-balance">{t("heroDaycareLead")}</span>
          <span className="shrink-0 text-[#1a3790]">{t("heroClaimListing")}</span>
        </Link>
      )}
      {lower ? (
      <div className="mx-auto mt-4 flex w-full max-w-[40rem] flex-col items-stretch gap-3 sm:max-w-[960px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
        <p className="text-balance text-center text-sm font-medium leading-5 text-fg sm:max-w-[28rem] sm:text-left">
          {t("heroDaycareLead")}
        </p>
        <Button
          asChild
          size="lg"
          className="w-full shrink-0 bg-[#1a3790] font-semibold text-white shadow-2 hover:bg-[#2448a8] hover:text-white sm:w-auto"
        >
          <Link to={localePath("/claim", locale)}>{t("heroClaimListing")}</Link>
        </Button>
      </div>
      ) : null}
    </div>
  );
}
