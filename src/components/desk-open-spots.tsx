import { lazy, Suspense } from "react";
import { localePath } from "@/lib/locale-path";
import { DaycareCard } from "@/components/daycare-card";
import { useCopy } from "@/lib/use-copy";
import type { DaycareCard as Card } from "@/lib/types";

const HomeMap = lazy(() => import("@/components/map-view").then((m) => ({ default: m.MapView })));

/** Desk Explore: a real map and the real listings under the search, not the category rails. */
export function DeskOpenSpots({
  items,
  origin,
  radiusKm,
  placeLabel,
}: {
  items: Card[];
  origin: { lat: number; lng: number };
  radiusKm: number;
  placeLabel?: string | null;
}) {
  const { t, locale } = useCopy();
  const rows = items.filter((item) => item.slug).slice(0, 4);
  const city = (placeLabel || "").split(",")[0].trim();
  const searchHref = `${localePath("/search", locale)}${city ? `?q=${encodeURIComponent(city)}` : ""}`;
  return (
    <section data-ke="desk-spots" className="pb-2">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">
          {city ? `${t("sortOpen")} in ${city}` : t("sortOpen")}
        </h2>
      </div>
      <div className="relative mb-3 overflow-hidden rounded-2xl ring-1 ring-border" data-ke="desk-map">
        <Suspense fallback={<div className="h-full bg-[#E7EEF8]" aria-hidden="true" />}>
          <HomeMap
            items={rows}
            itemsOnly
            origin={origin}
            radiusKm={radiusKm}
            placeLabel={placeLabel}
            onSelect={() => {
              window.location.assign(searchHref);
            }}
          />
        </Suspense>
        <a
          href={searchHref}
          className="absolute bottom-2 right-2 z-[500] inline-flex min-h-11 items-center rounded-full bg-white px-3 text-sm font-semibold text-[#1A3790] shadow-card ring-1 ring-border"
        >
          {t("fullMapExplore")}
        </a>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-4">
        {rows.map((item, index) => (
          <DaycareCard
            key={item.id || item.slug}
            item={item}
            presentation="visual"
            showFees
            showDistance={false}
            priority={index === 0}
            eager={index < 2}
          />
        ))}
      </div>
    </section>
  );
}
