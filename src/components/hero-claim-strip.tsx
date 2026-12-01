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
          data-ke="home-claim-link"
          className="mt-3 flex min-h-11 items-center gap-2 rounded-[18px] bg-[#E8F1FD] px-3 py-2.5 text-sm font-bold text-[#0D1433] no-underline touch-manipulation dark:text-[#E6EBF5]"
        >
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-[#1a3790]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
            <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4" />
          </svg>
          <span className="min-w-0 flex-1 text-balance text-[#0D1433] dark:text-[#E6EBF5]">{t("heroDaycareLead")}</span>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[#1a3790]">
            {t("heroClaimListing")}
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </span>
        </Link>
      )}
      {lower ? (
      <div className="mx-auto mt-4 flex w-full max-w-[40rem] flex-col items-stretch gap-3 sm:max-w-[960px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
        <p className="text-balance text-center text-sm font-medium leading-5 text-fg sm:max-w-[28rem] sm:text-start">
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
