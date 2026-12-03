import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { readResumePath } from "@/lib/retention";
import { readRecentSearches } from "@/lib/recent-searches";
import { readMobileSearches } from "@/lib/mobile-search-v2";
import { KIDEASE_CARD_PHOTOS, continueSearchLine, lastSearchOnDevice, type LastSearch } from "@/lib/home-phone";
import type { CopyKey } from "@/lib/copy";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

/** Return link. Reads localStorage after mount so SSR stays empty. */
export function ResumeVisitCard({ className, quiet = false, short = false }: { className?: string; quiet?: boolean; short?: boolean }) {
  const { t } = useCopy();
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    setHref(readResumePath());
  }, []);

  if (!href) return null;

  if (quiet) {
    return (
      <a
        href={href}
        data-ke="resume-visit"
        className={cn(
          "inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 touch-manipulation",
          className,
        )}
        title={short ? t("resumeVisitPill") : undefined}
      >
        {short ? t("homeContinue") : t("resumeVisitPill")}
      </a>
    );
  }

  return (
    <Button asChild variant="secondary" size="md" className={cn("whitespace-nowrap", className)}>
      <a href={href} data-ke="resume-visit">
        {t("resumeVisitPill")}
      </a>
    </Button>
  );
}

/**
 * Phone and tablet home (approved mock-up, 3 Dec 2026): the "Continue your search" card.
 * Shows only when this browser has a search or listing to go back to. The line under the
 * title is the last place searched on this device, when there is one. Nothing is invented:
 * the device does not store the age or start date of a past search, so they are not shown.
 */
/** The age-group words the site already uses. */
const AGE_WORD: Record<string, CopyKey> = {
  infant: "infant",
  toddler: "toddler",
  preschool: "preschool",
  "school-age": "schoolAge",
};

export function HomeContinueCard() {
  const { t, locale } = useCopy();
  const [href, setHref] = useState<string | null>(null);
  const [search, setSearch] = useState<LastSearch | null>(null);

  useEffect(() => {
    setHref(readResumePath());
    setSearch(lastSearchOnDevice(readMobileSearches()[0], readRecentSearches()[0]));
  }, []);

  if (!href) return null;
  // The place, then the ages and the start month this device remembers. Nothing is guessed.
  const place = continueSearchLine(search, (search?.ages ?? []).map((band) => (AGE_WORD[band] ? t(AGE_WORD[band]) : "")), locale);

  return (
    <a href={href} data-ke="home-continue" className="ke-home-continue">
      <span className="ke-home-continue-text">
        <span className="ke-home-continue-kind">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 11l8-7 8 7v9H4z" />
            <path d="M10 20v-6h4v6" />
          </svg>
          {t("deskSpotsLicensed")}
        </span>
        <span className="ke-home-continue-title">{t("homeContinueSearch")}</span>
        {place ? <span className="ke-home-continue-place">{place} ›</span> : null}
      </span>
      <span className="ke-home-continue-stack" aria-hidden="true">
        <img src={KIDEASE_CARD_PHOTOS[1]} alt="" width={62} height={62} loading="lazy" decoding="async" />
        <img src={KIDEASE_CARD_PHOTOS[0]} alt="" width={62} height={62} loading="lazy" decoding="async" />
      </span>
    </a>
  );
}
