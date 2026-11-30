import { useEffect, useState } from "react";
import { BuildingPhoto, ListingPhotoFallback } from "@/components/building-photo";
import { catalogueBuildingOnDisk, isMissingCatalogueBuilding } from "@/lib/catalogue-buildings";
import { healMediaUrl, isFailedPhotoUrl, isStockListingPhoto, liveBuildingPhoto } from "@/lib/listing-photo";
import { R2_PUBLIC_MEDIA_ORIGIN } from "@/lib/photo";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { cn } from "@/lib/utils";

/** Local JPEG when this checkout has the file. Otherwise the public media host, same object live cards use. */
export function cardPhotoSrc(src: string): string {
  const path = src.split("?")[0] || "";
  if (path.startsWith("/photos/buildings/") && (isMissingCatalogueBuilding(path) || !catalogueBuildingOnDisk(path))) {
    return `${R2_PUBLIC_MEDIA_ORIGIN}${path}`;
  }
  return src;
}

/**
 * The slides Explore cards paint. Guest and signed-in parent use this same
 * list, including a buildings JPEG that is not in the local checkout.
 */
export function explorePhotoSlides(id: string | null | undefined, photos: readonly string[] | undefined): string[] {
  const listed = (photos ?? []).filter((p) => p && !p.includes("-logo"));
  const building = liveBuildingPhoto(id, listed);
  const merged = building && !listed.includes(building) ? [building, ...listed] : listed;
  return merged
    .map((p) => healMediaUrl(p))
    .filter(
      (p) =>
        p &&
        !p.includes("-logo") &&
        !p.includes("/photos/wpg/") &&
        isRealListingPhoto(p) &&
        !isStockListingPhoto(p) &&
        !isFailedPhotoUrl(p),
    )
    .map(cardPhotoSrc);
}

export function PhotoCarousel({
  photos,
  eager = false,
  priority = false,
  className,
  rounded = "rounded-[14px]",
  claim = false,
}: {
  photos: string[];
  eager?: boolean;
  priority?: boolean;
  className?: string;
  rounded?: string;
  /** Unclaimed listings only. Live centres keep their own frame. */
  claim?: boolean;
}) {
  const slides = photos
    .map((p) => healMediaUrl(p))
    .filter(
      (p) =>
        p &&
        !p.includes("-logo") &&
        !p.includes("/photos/wpg/") &&
        isRealListingPhoto(p) &&
        !isStockListingPhoto(p) &&
        !isFailedPhotoUrl(p),
    )
    .map(cardPhotoSrc);
  const list = slides;
  const [i, setI] = useState(0);

  useEffect(() => {
    setI(0);
  }, [list[0]]);

  useEffect(() => {
    if (list.length < 2) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % list.length), 4200);
    return () => window.clearInterval(t);
  }, [list.length]);

  if (!list.length) {
    return <ListingPhotoFallback claim={claim} className={cn("relative overflow-hidden", rounded, className)} />;
  }

  return (
    <div className={cn("ke-photo-frame relative overflow-hidden bg-surface-2", rounded, className)}>
      <BuildingPhoto
        src={list[i]}
        eager={eager || priority}
        priority={priority}
        claim={claim}
        className="size-full object-cover object-center"
      />
      {list.length > 1 ? (
        <div className="absolute inset-x-0 bottom-2 z-[1] flex justify-center gap-1">
          {list.map((_, n) => (
            <button
              key={n}
              type="button"
              aria-label={`Photo ${n + 1}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setI(n);
              }}
              className={n === i ? "size-1.5 rounded-full bg-surface" : "size-1.5 rounded-full bg-surface/50"}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
