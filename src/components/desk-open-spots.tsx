import { Map } from "lucide-react";
import { localePath } from "@/lib/locale-path";
import { DaycareCard } from "@/components/daycare-card";
import { DeskSpotMap } from "@/components/desk-spot-map";
import { DeskHeader } from "@/components/desk-kit";
import { useCopy } from "@/lib/use-copy";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { honestVacancy } from "@/lib/now-loops";
import type { DaycareCard as Card } from "@/lib/types";

function hasCataloguePhoto(item: Card): boolean {
  return (item.photos || []).some((src) => {
    if (!isRealListingPhoto(src)) return false;
    if (src.startsWith("/photos/buildings/")) return true;
    try {
      const url = new URL(src);
      return url.protocol === "https:" && url.hostname === "media.kidease.ca" && url.pathname.startsWith("/photos/");
    } catch {
      return false;
    }
  });
}

/**
 * Desk Explore spots. Phone keeps a Map link and the listing card.
 * Tablet and landscape show the stylized spot map, then the cards.
 */
export function DeskOpenSpots({
  items,
  placeLabel,
  heading,
}: {
  items: Card[];
  origin?: { lat: number; lng: number };
  radiusKm?: number;
  placeLabel?: string | null;
  /** Signed-in parent uses “Open spots near you”. Guest keeps the city. */
  heading?: string | null;
}) {
  const { t, locale } = useCopy();
  const rows = [...items]
    .filter((item) => item.slug)
    .sort((a, b) => Number(hasCataloguePhoto(b)) - Number(hasCataloguePhoto(a)))
    .slice(0, 8);
  const city = (placeLabel || "").split(",")[0].trim();
  // The title must match the cards: "Open spots" only when a shown centre has a
  // fresh, confirmed open spot. Otherwise these are licensed centres, not openings.
  const anyOpen = rows.some((item) => {
    const vacancy = honestVacancy(item);
    return vacancy.kind === "open" && vacancy.spots > 0;
  });
  const cityHeading = city
    ? t(anyOpen ? "deskSpotsOpenIn" : "deskSpotsLicensedIn").replace("{city}", city)
    : t(anyOpen ? "sortOpen" : "deskSpotsLicensed");
  const searchHref = `${localePath("/search", locale)}${city ? `?q=${encodeURIComponent(city)}` : ""}`;
  return (
    <section data-ke="desk-spots" data-phone-map="0" className="pb-2">
      <div className="relative mb-3 overflow-hidden rounded-[1.6rem] bg-[#e7eef8] ring-1 ring-border" data-ke="desk-map">
        <div className="relative h-[9.5rem] min-[700px]:h-[11rem]" data-ke="desk-map-canvas">
          <DeskSpotMap items={rows} />
        <a
          href={searchHref}
          data-ke="desk-full-map"
          className="absolute bottom-2 right-2 z-10 inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-sm font-semibold text-[#1A3790] shadow-card ring-1 ring-border dark:bg-[#1c2538]"
        >
          <Map className="size-4" aria-hidden="true" />
          {locale === "fr" ? "Carte complète" : "Full map"}
        </a>
        </div>
      </div>
      <DeskHeader
        as="h2"
        size="section"
        className="mb-2 items-center"
        title={heading ? (anyOpen ? heading : t("deskSpotsLicensedNear")) : cityHeading}
        action={
        <a
          href={searchHref}
          data-ke="desk-map-link"
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 px-1 text-sm font-semibold text-[#1A3790]"
        >
          <Map className="size-4" aria-hidden="true" />
          {t("map")}
        </a>
        }
      />
      <div className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-4">
        {rows.map((item, index) => (
          <DaycareCard
            key={item.id || item.slug}
            item={item}
            presentation="visual"
            showFees
            showDistance={false}
            priority={index === 0}
            eager={index < 4}
          />
        ))}
      </div>
    </section>
  );
}
