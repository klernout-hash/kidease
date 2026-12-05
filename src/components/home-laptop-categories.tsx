import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { CareCategoryIcon } from "@/components/care-category-icon";
import { browseTypeSearch } from "@/components/facility-type-rails";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";

const categories = [
  ["all", "catAll"],
  ["open", "sortOpen"],
  ["child_care_centre", "railDaycareCentres"],
  ["family_home", "railHome"],
  ["group_home", "homeLaptopGroup"],
  ["nursery_preschool", "railNursery"],
  ["school_age", "railSchool"],
  ["before_after", "catBeforeAfter"],
] as const;

type Category = (typeof categories)[number][0];

export function HomeLaptopCategories({
  city,
  selected = ["all"],
  searchFor,
}: {
  city?: string | null;
  selected?: readonly Category[];
  searchFor?: (id: Category) => Record<string, unknown>;
}) {
  const { t, locale } = useCopy();
  const port = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const node = port.current;
    const content = track.current;
    if (!node || !content) return;
    function measure() {
      if (!node) return;
      const start = node.scrollLeft > 1;
      const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
      setEdges((current) =>
        current.start === start && current.end === end ? current : { start, end },
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(content);
    node.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, []);

  return (
    <nav
      data-ke="home-laptop-categories"
      className="ke-home-laptop-only relative"
      aria-label={t("railByCare")}
    >
      <div ref={port} className="overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
        <div ref={track} className="mx-auto flex w-max">
          {categories.map(([id, label], index) => (
            <Link
              key={id}
              to={localePath(id === "all" && !searchFor ? "/" : "/search", locale)}
              search={
                searchFor
                  ? searchFor(id)
                  : id === "all"
                    ? undefined
                    : id === "open"
                      ? { openings: "1", q: city || undefined }
                      : browseTypeSearch(id, city ?? undefined)
              }
              aria-current={selected.includes(id) ? "page" : undefined}
              className="flex min-h-[44px] w-[calc(var(--ke-home-laptop-max)/8)] shrink-0 touch-manipulation flex-col items-center justify-center gap-1 px-2 py-2 text-center text-sm font-semibold text-muted hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:text-fg aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
            >
              <CareCategoryIcon id={id} index={index} />
              <span>{t(label)}</span>
            </Link>
          ))}
        </div>
      </div>
      {(["start", "end"] as const).map((side) => {
        if (!edges[side]) return null;
        const previous = side === "start";
        const Icon = previous ? ChevronLeft : ChevronRight;
        return (
          <div
            key={side}
            className={`absolute inset-y-0 flex w-20 items-center from-bg via-bg to-transparent ${previous ? "left-0 justify-start bg-linear-to-r" : "right-0 justify-end bg-linear-to-l"}`}
          >
            <button
              type="button"
              aria-label={t(previous ? "railPrev" : "railNext")}
              className="grid size-[44px] touch-manipulation place-items-center rounded-full bg-surface text-fg ring-1 ring-border focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => {
                const node = port.current;
                node?.scrollBy({
                  left: node.clientWidth * (previous ? -0.65 : 0.65),
                  behavior: "smooth",
                });
              }}
            >
              <Icon className="size-5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </nav>
  );
}
