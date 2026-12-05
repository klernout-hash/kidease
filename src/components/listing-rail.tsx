import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, House, School, ToyBrick } from "lucide-react";
import type { DaycareCard as Card } from "@/lib/types";
import { ListingShadowArt } from "@/components/building-photo";
import { DaycareCard } from "@/components/daycare-card";
import { useCopy } from "@/lib/use-copy";
import { uniqueCentres } from "@/lib/same-centre";
import { cn } from "@/lib/utils";

/** Cards a row renders at first: enough for the widest common screen (a 1920 laptop shows 7 and a peek). */
const FIRST_CARDS = 9;

export function ListingRail({
  title,
  items: rawItems,
  limit = 12,
  pageSize = 12,
  expandable = false,
  seeAllHref,
  laptopTitleHref,
  hideTitle = false,
  eagerThumbs = true,
  className,
  railId,
  empty,
  persist = false,
  visual = false,
  labelFar = false,
  showDistance = true,
  ratingFloor,
  showFees = true,
  wide = false,
}: {
  title: string;
  items: Card[];
  limit?: number;
  /** First window, then each "show more" adds this many in the same row. */
  pageSize?: number;
  /** Keep later centres out of the row until the listing card at the end is clicked. */
  expandable?: boolean;
  seeAllHref?: string;
  laptopTitleHref?: string;
  hideTitle?: boolean;
  /** Off on marketing home so hidden app rails do not preload against the LCP hero. */
  eagerThumbs?: boolean;
  className?: string;
  railId?: string;
  empty?: { title?: string; body: string };
  /** Keep the row even when sparse so a selected Explore filter never disappears. */
  persist?: boolean;
  /** Large photo cards for home and parent discovery sections. */
  visual?: boolean;
  /** Name search labels far centres with province and kilometres. */
  labelFar?: boolean;
  /** Off when a national Live card is outside the parent's city. */
  showDistance?: boolean;
  ratingFloor?: number;
  /** Off on home cards: no fee pills there (KB-55). */
  showFees?: boolean;
  /** Phone home: the wide cards of the "Based on your search" row (approved mock-up). */
  wide?: boolean;
}) {
  // Last pass: one card per centre, even if a list upstream repeats one.
  const items = useMemo(() => uniqueCentres(rawItems), [rawItems]);
  const { t } = useCopy();
  const scroller = useRef<HTMLDivElement>(null);
  const [extra, setExtra] = useState(0);
  const [enteredFrom, setEnteredFrom] = useState(0);
  const sig = `${railId ?? title}:${items.length}:${items[0]?.id ?? ""}:${items.at(-1)?.id ?? ""}`;
  useEffect(() => {
    setExtra(0);
    setEnteredFrom(0);
  }, [sig]);

  // Perf (home TBT/INP): a home page can hold eleven rows of twelve cards. Each row
  // first renders the cards a wide screen can show (nine), then the rest of its row
  // when the browser is idle, so start-up is shorter and a tap is answered sooner.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (expandable || items.length <= FIRST_CARDS) return;
    const done = () => startTransition(() => setSettled(true));
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(done, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(done, 1200);
    return () => window.clearTimeout(id);
  }, [expandable, items.length]);
  const page = Math.max(1, pageSize);
  const shownCount = expandable
    ? Math.min(items.length, page + extra)
    : Math.min(items.length, limit, settled ? limit : FIRST_CARDS);
  const shown = items.slice(0, shownCount);
  const more = expandable && items.length > shown.length;
  if (!shown.length && !empty && !persist) return null;

  function go(dir: -1 | 1) {
    const port = scroller.current;
    const step = port ? Math.max(Math.round(port.clientWidth * 0.72), 196) : 208;
    port?.scrollBy({ left: dir * step, behavior: "smooth" });
  }

  function revealMore() {
    setEnteredFrom(shownCount);
    setExtra((n) => n + page);
    requestAnimationFrame(() => {
      const port = scroller.current;
      if (!port) return;
      port.scrollBy({ left: Math.max(Math.round(port.clientWidth * 0.42), 180), behavior: "smooth" });
    });
  }

  const showChevrons = shown.length > 1 || more;

  if (!shown.length && (empty || persist)) {
    return (
      <section
        className={cn("ke-listing-rail ke-listing-rail--empty mt-3 first:mt-2 md:mt-4", className)}
        data-ke="explore-rail-empty"
        data-rail={railId}
      >
        <div className="ke-listing-rail-head mb-2 flex items-center justify-between gap-3">
          <h2 className="ke-listing-rail-title min-w-0 text-base font-semibold tracking-[-0.03em] md:text-[1.05rem]">
            {empty?.title || title}
          </h2>
        </div>
        <p className="mt-1 max-w-xl text-sm text-muted">{empty?.body}</p>
      </section>
    );
  }

  return (
    <section className={cn("ke-listing-rail mt-3 first:mt-2 md:mt-4", className)} data-rail={railId}>
      {hideTitle && !seeAllHref && !showChevrons ? (
        <h2 className="sr-only">{title}</h2>
      ) : (
        <div className={cn("ke-listing-rail-head ke-see-all-row mb-2 flex items-center justify-between gap-3", !hideTitle && "md:mb-3")}>
          {hideTitle ? <h2 className="sr-only">{title}</h2> : (
            <h2
              className={cn(
                "ke-listing-rail-title min-w-0 font-semibold tracking-[-0.03em]",
                visual ? "text-lg md:text-xl" : "text-base md:text-[1.05rem]",
              )}
            >
              {laptopTitleHref || seeAllHref ? (
                <>
                  <span className="ke-home-laptop-hide-title">{title}</span>
                  <a href={laptopTitleHref || seeAllHref} className="ke-home-laptop-only ke-home-row-title">{title}</a>
                </>
              ) : title}
            </h2>
          )}
          <div className="flex shrink-0 items-center gap-[8px]">
            {seeAllHref ? (
              <a
                href={seeAllHref}
                className="ke-see-all inline-flex min-h-[44px] min-w-[44px] items-center justify-center pe-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                {t("seeAll")}
              </a>
            ) : null}
            {showChevrons ? (
              <div className="ke-listing-rail-arrows hidden items-center gap-[8px] sm:flex">
                <button
                  type="button"
                  aria-label={t("railPrev")}
                  onClick={() => go(-1)}
                  className="ke-listing-rail-arrow grid size-11 min-h-[44px] min-w-[44px] place-items-center rounded-full bg-surface text-fg ring-1 ring-border"
                >
                  <ChevronLeft className="size-4" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  aria-label={t("railNext")}
                  onClick={() => go(1)}
                  className="ke-listing-rail-arrow grid size-11 min-h-[44px] min-w-[44px] place-items-center rounded-full bg-surface text-fg ring-1 ring-border"
                >
                  <ChevronRight className="size-4" strokeWidth={2} />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}
      <div className="ke-listing-rail-port">
        <div ref={scroller} className={cn("ke-rail", visual && "ke-rail--visual", wide && "ke-rail--wide")}>
          {(() => {
            // Every card has a picture now (the centre's own or a KidEase one), so the first card leads.
            const firstWithPhoto = shown.length ? 0 : -1;
            return shown.map((item, i) => {
            const lead = eagerThumbs && firstWithPhoto >= 0 && i === firstWithPhoto;
            const nearLead = eagerThumbs && firstWithPhoto >= 0 && i >= firstWithPhoto && i < firstWithPhoto + 2;
            return (
            <div
              key={item.id}
              className={cn("ke-rail-card", enteredFrom > 0 && i >= enteredFrom && "ke-rail-card--in")}
              style={enteredFrom > 0 && i >= enteredFrom ? { animationDelay: `${Math.min(i - enteredFrom, 8) * 35}ms` } : undefined}
            >
              <DaycareCard
                item={item}
                presentation={visual ? "visual" : "rail"}
                compact={!visual}
                eager={nearLead}
                priority={lead}
                labelFar={labelFar}
                showDistance={showDistance}
                ratingFloor={ratingFloor}
                showFees={showFees}
                wide={wide}
              />
            </div>
            );
          });
          })()}
          {more ? (
            <div className="ke-rail-card">
              <button type="button" className="ke-rail-more" onClick={revealMore}>
                <span
                  className={cn(
                    "relative block w-full overflow-hidden rounded-[14px]",
                    "ke-card-photo",
                  )}
                  aria-hidden="true"
                >
                  <ListingShadowArt />
                  <span className="absolute inset-0 z-[1] flex items-center justify-center gap-3 text-primary">
                    <School className="size-7 shrink-0" strokeWidth={1.75} />
                    <House className="size-7 shrink-0" strokeWidth={1.75} />
                    <ToyBrick className="size-7 shrink-0" strokeWidth={1.75} />
                  </span>
                </span>
                <span className="ke-rail-more-label">{t("seeMoreListings")}</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
