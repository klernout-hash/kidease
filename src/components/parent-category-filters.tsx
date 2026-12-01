import { ChipButton } from "@/components/chip";
import { useCopy } from "@/lib/use-copy";
import {
  PARENT_CATEGORY_COPY,
  PARENT_CATEGORY_FILTERS,
  listingParentCategories,
  type ParentCategoryInput,
  type ParentCategoryKey,
} from "@/lib/parent-categories";
import { trackProductEvent } from "@/lib/track-product-event";

/**
 * Licence and program chips inside the single search panel. Each chip matches only
 * registry facts or tags a verified centre declared. Name guesses never match.
 */
export function ParentCategoryFilters({
  selected,
  onChange,
}: {
  selected: readonly ParentCategoryKey[];
  onChange: (next: ParentCategoryKey[]) => void;
}) {
  const { t } = useCopy();
  return (
    <fieldset className="mt-3" data-ke="parent-category-filters">
      <legend className="text-sm font-medium">{t("catFilterLegend")}</legend>
      <p className="mt-1 text-sm text-muted">{t("catFilterHint")}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {PARENT_CATEGORY_FILTERS.map((key) => {
          const on = selected.includes(key);
          return (
            <ChipButton
              key={key}
              on={on}
              aria-pressed={on}
              data-ke="parent-category-chip"
              className="min-h-11 touch-manipulation"
              onClick={() => {
                const next = on ? selected.filter((item) => item !== key) : [...selected, key];
                if (on) trackProductEvent("search_filter_cleared", { filter_key: "tags" });
                else trackProductEvent("search_filter_applied", { filter_key: "tags", value_bucket: key });
                onChange(next);
              }}
            >
              {t(PARENT_CATEGORY_COPY[key])}
            </ChipButton>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Listing page chips: public registry and verified-owner categories only. */
export function ListingCategoryChips({ listing }: { listing: ParentCategoryInput }) {
  const { t } = useCopy();
  const keys = listingParentCategories(listing).public;
  if (!keys.length) return null;
  return (
    <section className="mt-3" data-ke="listing-category-chips" aria-label={t("catChipsHeading")}>
      <ul className="flex flex-wrap gap-2">
        {keys.map((key) => (
          <li
            key={key}
            className="inline-flex min-h-8 items-center rounded-full bg-surface px-3 text-sm font-medium ring-1 ring-border"
          >
            {t(PARENT_CATEGORY_COPY[key])}
          </li>
        ))}
      </ul>
    </section>
  );
}
