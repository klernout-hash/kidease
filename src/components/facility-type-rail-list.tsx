import { Fragment, memo, Suspense, useMemo, useState, type ReactNode } from "react";
import { DaycareCard } from "@/components/daycare-card";
import { ListingRail } from "@/components/listing-rail";
import { ChipButton } from "@/components/chip";
import { ChipCarousel } from "@/components/chip-carousel";
import {
  BROWSE_DAYCARE_TYPES,
  BROWSE_RAIL_CAP,
  BROWSE_RAIL_COPY,
  BROWSE_RAIL_PAGE,
  type BrowseDaycareType,
} from "@/components/facility-type-rails";
import { matchesListedDaycareType } from "@/lib/care-type";
import { homeRailItems } from "@/lib/now-loops";
import { matchesFacilityType, type FacilityType } from "@/lib/facility-type";
import type { DaycareCard as Card } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";
import { localePath } from "@/lib/locale-path";
import { uniqueById } from "@/lib/utils";

function matchesBrowseDaycareType(
  item: { amenities?: string | null; hours?: string | null; name?: string | null; facilityType?: string | null },
  type: BrowseDaycareType,
): boolean {
  if (type === "before_after") return matchesListedDaycareType(item, "before_after");
  return matchesListedDaycareType(item, type);
}

function take(rows: Card[], n = BROWSE_RAIL_CAP) {
  return uniqueById(rows).slice(0, n);
}

export function facilityTypeRailItems(items: Card[], type: FacilityType, n = BROWSE_RAIL_CAP, skipLiveLooking = false): Card[] {
  const pool = skipLiveLooking ? items : homeRailItems(items);
  const byDistance = [...pool].sort((a, b) => a.distanceKm - b.distanceKm);
  return take(
    byDistance.filter((row) => matchesFacilityType(row, type)),
    n,
  );
}

export function browseTypeRailItems(items: Card[], type: BrowseDaycareType, n = BROWSE_RAIL_CAP, skipLiveLooking = false): Card[] {
  if (type !== "before_after") return facilityTypeRailItems(items, type, n, skipLiveLooking);
  const pool = skipLiveLooking ? items : homeRailItems(items);
  const byDistance = [...pool].sort((a, b) => a.distanceKm - b.distanceKm);
  return take(
    byDistance.filter((row) => matchesBrowseDaycareType(row, "before_after")),
    n,
  );
}

function DaycareTypeMenu({
  selected,
  onSelect,
}: {
  selected?: BrowseDaycareType;
  onSelect: (type?: BrowseDaycareType) => void;
}) {
  const { t } = useCopy();
  return (
    <div className="mt-4" data-ke="daycare-type-menu">
      <ChipCarousel arrows={false} label={t("railByCare")} className="ke-daycare-type-menu">
        <ChipButton
          on={!selected}
          aria-pressed={!selected}
          data-browse-type="all"
          onClick={() => onSelect(undefined)}
        >
          {t("catAll")}
        </ChipButton>
        {BROWSE_DAYCARE_TYPES.map((type) => (
          <ChipButton
            key={type}
            on={selected === type}
            aria-pressed={selected === type}
            data-browse-type={type}
            onClick={() => onSelect(selected === type ? undefined : type)}
          >
            {t(BROWSE_RAIL_COPY[type])}
          </ChipButton>
        ))}
      </ChipCarousel>
    </div>
  );
}

/** Cards on the first phone screen hydrate with the page. */
export const STACK_FIRST_SCREEN = 6;

type StackCardsProps = {
  items: readonly Card[];
  start: number;
  end?: number;
  labelFar: boolean;
  ratingFloor?: number;
  showFees?: boolean;
};

const StackCards = memo(function StackCards({ items, start, end, labelFar, ratingFloor, showFees }: StackCardsProps) {
  return (
    <>
      {items.slice(start, end).map((item, offset) => {
        const index = start + offset;
        return (
          <DaycareCard
            key={item.id}
            item={item}
            presentation="visual"
            eager={index < 2}
            priority={index === 0}
            labelFar={labelFar}
            ratingFloor={ratingFloor}
            showFees={showFees}
          />
        );
      })}
    </>
  );
});

/**
 * Perf (search TBT): a page holds up to 96 cards. The server renders all of
 * them (works before JavaScript, same HTML for Google). Cards below the first
 * screen sit in one Suspense boundary, so React hydrates them after the page,
 * in small slices that let taps through. Suspense adds no DOM, so the grid is
 * unchanged. StackCards is memoized and gets only stable props: an update to
 * the page never forces that boundary to hydrate in one blocking pass.
 */
function StackResults(props: Omit<StackCardsProps, "start" | "end">) {
  return (
    <>
      <StackCards {...props} start={0} end={STACK_FIRST_SCREEN} />
      {props.items.length > STACK_FIRST_SCREEN ? (
        <Suspense fallback={null}>
          <StackCards {...props} start={STACK_FIRST_SCREEN} />
        </Suspense>
      ) : null}
    </>
  );
}

type AfterFacilityRail = { type: BrowseDaycareType; content: ReactNode };

/** Canada daycare-type rows. Same six-type menu on Explore and Search. */
export function DaycareTypeRails({
  items,
  rows,
  afterRail,
  eagerThumbs = false,
  visual = false,
  labelFar = false,
  skipLiveLooking = false,
  menu = true,
  seeAll = true,
  selected,
  onSelect,
  city,
  ratingFloor,
  /** Search uses one readable column. Explore keeps the horizontal rails. */
  layout = "rails",
  showFees = true,
}: {
  items?: Card[];
  rows?: Partial<Record<BrowseDaycareType, Card[]>>;
  afterRail?: AfterFacilityRail;
  eagerThumbs?: boolean;
  visual?: boolean;
  /** Name search labels far centres with province and kilometres. */
  labelFar?: boolean;
  /** Home featured rail: show the same centres the chip counted, including incomplete cards. */
  skipLiveLooking?: boolean;
  menu?: boolean;
  /** Home links each row to search. Search itself stays in the row. */
  seeAll?: boolean;
  selected?: BrowseDaycareType;
  onSelect?: (type?: BrowseDaycareType) => void;
  city?: string;
  ratingFloor?: number;
  layout?: "rails" | "stack";
  /** Off on home cards: no fee pills there (KB-55). */
  showFees?: boolean;
}) {
  const { t, locale } = useCopy();
  const [localType, setLocalType] = useState<BrowseDaycareType | undefined>();
  const active = onSelect ? selected : localType;
  function pick(type?: BrowseDaycareType) {
    if (onSelect) onSelect(type);
    else setLocalType(type);
  }
  const source = items ?? [];
  const kinds = active ? BROWSE_DAYCARE_TYPES.filter((kind) => kind === active) : BROWSE_DAYCARE_TYPES;
  // Perf (search TBT): build only the rows this layout shows, once per input.
  // The stack shows one type (or all), so it no longer sorts six rails on every render.
  const needed = layout === "stack" ? (active ? [active] : []) : kinds;
  const resolved = useMemo(() => {
    const out: Partial<Record<BrowseDaycareType, Card[]>> = {};
    for (const kind of needed) out[kind] = rows?.[kind] ?? browseTypeRailItems(source, kind, BROWSE_RAIL_CAP, skipLiveLooking);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, rows, skipLiveLooking, needed.join(",")]);
  const stackAll = useMemo(() => uniqueById(source), [source]);
  const stackItems = active ? (resolved[active] ?? []) : stackAll;

  if (layout === "stack") {
    return (
      <div data-ke="daycare-type-browse" data-ke-layout="guest-stack">
        {menu ? <DaycareTypeMenu selected={active} onSelect={pick} /> : null}
        {stackItems.length ? (
          // Perf (search TBT): cards below the first screen skip layout and paint
          // until they come near the viewport (content-visibility), so every
          // layout the page forces at start-up stays small. Same DOM, same HTML.
          // The clip margin keeps focus rings and the card shadow in view.
          <div className="ke-result-stack mt-4 [&>*:nth-child(n+7)]:[content-visibility:auto] [&>*:nth-child(n+7)]:[contain-intrinsic-size:auto_26rem] [&>*:nth-child(n+7)]:[overflow-clip-margin:0.5rem]" data-ke="guest-search-stack">
            <StackResults items={stackItems} labelFar={labelFar} ratingFloor={ratingFloor} showFees={showFees} />
          </div>
        ) : (
          <p className="mt-6 text-sm text-muted">{t("noFacilityTypeResultsLead").replace("{type}", active ? t(BROWSE_RAIL_COPY[active]).toLowerCase() : t("catAll").toLowerCase())}</p>
        )}
      </div>
    );
  }

  return (
    <div data-ke="daycare-type-browse">
      {menu ? <DaycareTypeMenu selected={active} onSelect={pick} /> : null}
      <div data-ke="daycare-type-rails">
        {kinds.map((kind) => {
          const title = t(BROWSE_RAIL_COPY[kind]);
          const row = resolved[kind] ?? [];
          const forced = active === kind;
          return (
            <Fragment key={kind}>
              <ListingRail
                title={title}
                items={row}
                railId={kind}
                expandable
                pageSize={BROWSE_RAIL_PAGE}
                seeAllHref={
                  seeAll
                    ? localePath(
                        `${
                          kind === "before_after" ? "/search?cat=before-after" : `/search?fac=${kind}`
                        }${city?.trim() ? `&q=${encodeURIComponent(city.trim())}` : ""}`,
                        locale,
                      )
                    : undefined
                }
                eagerThumbs={Boolean(eagerThumbs) && kind === kinds[0]}
                visual={visual}
                labelFar={labelFar}
                ratingFloor={ratingFloor}
                showFees={showFees}
                persist={forced}
                empty={
                  forced && !row.length
                    ? {
                        title,
                        body: t("noFacilityTypeResultsLead").replace("{type}", title.toLowerCase()),
                      }
                    : undefined
                }
              />
              {kind === afterRail?.type ? afterRail.content : null}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** @deprecated alias: Explore home still mounts this name. */
export function FacilityTypeRails(props: {
  items?: Card[];
  rows?: Partial<Record<BrowseDaycareType, Card[]>>;
  afterRail?: AfterFacilityRail;
  eagerThumbs?: boolean;
  visual?: boolean;
  skipLiveLooking?: boolean;
  menu?: boolean;
  seeAll?: boolean;
  selected?: BrowseDaycareType;
  onSelect?: (type?: BrowseDaycareType) => void;
  city?: string;
  showFees?: boolean;
}) {
  return <DaycareTypeRails {...props} />;
}
