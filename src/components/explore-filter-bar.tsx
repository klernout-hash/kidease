import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { List, Map, SlidersHorizontal } from "lucide-react";
import { ChipButton } from "@/components/chip";
import { ChipCarousel } from "@/components/chip-carousel";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

function IconToggle({
  pressed,
  label,
  count,
  onClick,
  expanded,
  controls,
  children,
  "data-ke": dataKe,
}: {
  pressed: boolean;
  label: string;
  count?: number;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
  children: ReactNode;
  "data-ke"?: string;
}) {
  return (
    <button
      type="button"
      className="ke-explore-icon-btn"
      aria-pressed={expanded === undefined ? pressed : undefined}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={count ? `${label} · ${count}` : label}
      title={label}
      data-ke={dataKe}
      onClick={onClick}
    >
      {children}
      <span className="ke-explore-icon-btn-label">{label}</span>
      {count ? (
        <span className="ke-explore-icon-btn-count" aria-hidden="true">
          {count}
        </span>
      ) : null}
    </button>
  );
}

export function ExploreFilterBar({
  listingCount,
  ageChips,
  liveOn = false,
  liveSearch,
  onLive,
  nearMeOn,
  onNearMe,
  openSpotsOn,
  onOpenSpots,
  openSpotsSearch,
  tenOn,
  onTen,
  filtersOpen,
  filterCount,
  onFilters,
  mapOn,
  onMap,
  className,
  showChips = true,
  showFilters = true,
  showMap = true,
}: {
  listingCount?: number;
  ageChips: ReactNode;
  /** Claim-verified listings. Same set as Filters → Claim verified. */
  liveOn?: boolean;
  liveSearch?: Record<string, unknown>;
  onLive?: () => void;
  nearMeOn: boolean;
  onNearMe: () => void;
  openSpotsOn: boolean;
  onOpenSpots: () => void;
  openSpotsSearch?: Record<string, unknown>;
  tenOn: boolean;
  onTen: () => void;
  filtersOpen: boolean;
  filterCount: number;
  onFilters: () => void;
  mapOn: boolean;
  onMap: () => void;
  className?: string;
  /**
   * The search page (Explore look, 3 Dec 2026) draws this bar in two places: the quick
   * filters inside the Filters sheet, and the Filters button in the category row. The Map
   * control is the page's floating pill. Each part is drawn once, so every marker is unique.
   */
  showChips?: boolean;
  showFilters?: boolean;
  showMap?: boolean;
}) {
  const { t, locale } = useCopy();

  return (
    <div
      className={cn("ke-explore-filter-bar", className)}
      data-ke="explore-filter-bar"
      data-search-row="filter-bar"
      data-listing-count={listingCount}
    >
      {showChips ? (
      <ChipCarousel
        compact
        arrows={false}
        className="ke-explore-filter-scroll"
        label={t("searchRowFilters")}
      >
        {liveSearch ? (
          <Link
            to={localePath("/search", locale)}
            search={liveSearch as never}
            data-ke="live-on-kidease"
            className={cn("ke-chip shrink-0", liveOn && "ke-chip-on")}
            aria-current={liveOn ? "true" : undefined}
            onClick={onLive}
          >
            <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-accent" />
            {t("liveOnKidEase")}
          </Link>
        ) : null}
        {ageChips}
        <ChipButton on={nearMeOn} aria-pressed={nearMeOn} onClick={onNearMe}>
          {t("nearMe")}
        </ChipButton>
        {openSpotsSearch ? (
          <Link
            to={localePath("/search", locale)}
            search={openSpotsSearch as never}
            className={cn("ke-chip", openSpotsOn && "ke-chip-on")}
            aria-current={openSpotsOn ? "true" : undefined}
            onClick={onOpenSpots}
          >
            {t("sortOpen")}
          </Link>
        ) : (
          <ChipButton on={openSpotsOn} aria-pressed={openSpotsOn} onClick={onOpenSpots}>
            {t("sortOpen")}
          </ChipButton>
        )}
        <ChipButton on={tenOn} aria-pressed={tenOn} onClick={onTen}>
          {t("filterTen")}
        </ChipButton>
      </ChipCarousel>
      ) : null}

      {showFilters || showMap ? (
      <div className="ke-explore-filter-actions">
        {showFilters ? (
        <IconToggle
          pressed={filtersOpen || filterCount > 0}
          label={t("filters")}
          expanded={filtersOpen}
          controls="search-filters"
          count={filterCount || undefined}
          data-ke="explore-filters-toggle"
          onClick={onFilters}
        >
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
        </IconToggle>
        ) : null}
        {showMap ? (
        <IconToggle
          pressed={mapOn}
          label={mapOn ? t("list") : t("map")}
          onClick={onMap}
          data-ke="explore-map-toggle"
        >
          {mapOn ? (
            <List className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Map className="size-4 shrink-0" aria-hidden="true" />
          )}
        </IconToggle>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}
