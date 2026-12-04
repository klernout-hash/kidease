import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

const SCROLL_SCRIPT = `window.__keChipCarousel||(window.__keChipCarousel=1,document.addEventListener("click",function(e){var b=e.target.closest("[data-chip-scroll]");if(!b)return;var p=b.closest("[data-chip-carousel]")&&b.closest("[data-chip-carousel]").querySelector(".ke-chip-carousel");if(!p)return;var d=Number(b.getAttribute("data-chip-scroll"))||1;p.scrollBy({left:d*Math.max(p.clientWidth*0.7,140),behavior:"smooth"});}));`;

/**
 * One labelled chip row that scrolls sideways instead of wrapping
 * into a dense grid. Arrows show only when the row overflows so a
 * parent bar can keep Filters / Map sticky on the right.
 */
export function ChipCarousel({
  children,
  label,
  className,
  compact = false,
  arrows = true,
  "data-search-row": row,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  compact?: boolean;
  /** Overlay arrows cover chips on a short row. Touch scroll still works when false. */
  arrows?: boolean;
  "data-search-row"?: string;
}) {
  const { t } = useCopy();
  const wrap = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(compact);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);

  const sync = useCallback(() => {
    const port = scroller.current;
    const inner = track.current;
    if (!port || !inner) return;
    const visible = port.clientWidth;
    const content = inner.scrollWidth;
    const overflowing = content > visible + 2;
    const left = port.scrollLeft;
    const max = content - visible;
    setOverflow(overflowing);
    setCanPrev(overflowing && left > 2);
    setCanNext(overflowing && left < max - 2);
  }, []);

  useLayoutEffect(() => {
    const port = scroller.current;
    const inner = track.current;
    const outer = wrap.current;
    if (!port || !inner) return;

    const onScroll = () => sync();
    port.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    const ro = new ResizeObserver(() => sync());
    ro.observe(port);
    ro.observe(inner);
    if (outer) ro.observe(outer);

    // Measure once when the row appears, so the arrows are right in the first frame.
    // After that the ResizeObserver above follows the row and its chips (a new chip
    // changes the track's size), so a re-render no longer forces a layout (perf: INP).
    sync();
    const fonts = document.fonts?.ready.then(sync);
    return () => {
      port.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      ro.disconnect();
      void fonts;
    };
  }, [sync]);

  function go(dir: -1 | 1) {
    const port = scroller.current;
    if (!port) return;
    const step = Math.max(Math.round(port.clientWidth * 0.7), 140);
    port.scrollBy({ left: dir * step, behavior: "smooth" });
  }

  const showPrev = arrows && overflow && canPrev;
  const showNext = arrows && overflow && canNext;

  return (
    <div
      ref={wrap}
      className={cn("relative w-full min-w-0 max-w-full", className)}
      data-chip-carousel=""
      data-chip-compact={compact ? "1" : "0"}
      data-chip-overflow={overflow ? "1" : "0"}
      data-search-row={row}
    >
      <script dangerouslySetInnerHTML={{ __html: SCROLL_SCRIPT }} />
      {arrows ? (
      <button
        type="button"
        aria-label={t("chipCarouselPrev")}
        data-chip-scroll="-1"
        disabled={overflow ? !canPrev : undefined}
        onClick={() => go(-1)}
        className={cn(
          "absolute left-0 top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-surface text-fg shadow-card ring-1 ring-border hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-30",
          showPrev ? "" : "hidden",
        )}
      >
        <ChevronLeft className="size-4" strokeWidth={2} />
      </button>
      ) : null}
      <div
        ref={scroller}
        role="group"
        aria-label={label}
        className={cn(
          "ke-chip-carousel w-full min-w-0",
          showPrev ? (compact ? "pl-10" : "pl-12") : "pl-0",
          showNext ? (compact ? "pr-10" : "pr-12") : "pr-0",
        )}
      >
        <div ref={track} className="ke-chip-carousel-track">
          {children}
        </div>
      </div>
      {arrows ? (
      <button
        type="button"
        aria-label={t("chipCarouselNext")}
        data-chip-scroll="1"
        disabled={overflow ? !canNext : undefined}
        onClick={() => go(1)}
        className={cn(
          "absolute right-0 top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-surface text-fg shadow-card ring-1 ring-border hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-30",
          showNext ? "" : "hidden",
        )}
      >
        <ChevronRight className="size-4" strokeWidth={2} />
      </button>
      ) : null}
    </div>
  );
}
