import { Map } from "lucide-react";
import { localePath } from "@/lib/locale-path";
import { isMissingCatalogueBuilding } from "@/lib/catalogue-buildings";
import { DaycareCard } from "@/components/daycare-card";
import { DeskSpotMap } from "@/components/desk-spot-map";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { useCopy } from "@/lib/use-copy";
import type { DaycareCard as Card } from "@/lib/types";

function hasVerifiedPhoto(item: Card): boolean {
  return (item.photos || []).some((src) => isRealListingPhoto(src) && !isMissingCatalogueBuilding(src));
}

/**
 * Desk Explore spots. Phone keeps a Map link and the listing card.
 * Tablet and landscape show the stylized spot map, then the cards.
 */
export function DeskOpenSpots({
  items,
  placeLabel,
}: {
  items: Card[];
  origin?: { lat: number; lng: number };
  radiusKm?: number;
  placeLabel?: string | null;
}) {
  const { t, locale } = useCopy();
  const rows = items
    .filter((item) => item.slug)
    .slice()
    .sort((a, b) => Number(hasVerifiedPhoto(b)) - Number(hasVerifiedPhoto(a)))
    .slice(0, 4);
  const city = (placeLabel || "").split(",")[0].trim();
  const searchHref = `${localePath("/search", locale)}${city ? `?q=${encodeURIComponent(city)}` : ""}`;
  return (
    <section data-ke="desk-spots" data-phone-map="0" className="pb-2">
      <div className="relative mb-3 h-[9.5rem] overflow-hidden rounded-[1.4rem] ring-1 ring-border" data-ke="desk-map">
        <DeskSpotMap items={rows} />
        <a
          href={searchHref}
          data-ke="desk-full-map"
          className="absolute bottom-2 right-2 z-10 inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-sm font-semibold text-[#1A3790] shadow-card ring-1 ring-border"
        >
          <Map className="size-4" aria-hidden="true" />
          {locale === "fr" ? "Carte complète" : "Full map"}
        </a>
      </div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">
          {city ? `${t("sortOpen")} in ${city}` : t("sortOpen")}
        </h2>
        <a
          href={searchHref}
          data-ke="desk-map-link"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#1A3790]"
        >
          <Map className="size-4" aria-hidden="true" />
          {t("map")}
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
