import { useEffect, useState } from "react";
import { BuildingPhoto, ListingPhotoFallback } from "@/components/building-photo";
import { catalogueBuildingOnDisk, isMissingCatalogueBuilding } from "@/lib/catalogue-buildings";
import { healMediaUrl, isFailedPhotoUrl, isStockListingPhoto } from "@/lib/listing-photo";
import { R2_PUBLIC_MEDIA_ORIGIN } from "@/lib/photo";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { cn } from "@/lib/utils";

/** Local JPEG when this checkout has the file. Otherwise the public media host, same object live cards use. */
function cardPhotoSrc(src: string): string {
  const path = src.split("?")[0] || "";
  if (path.startsWith("/photos/buildings/") && (isMissingCatalogueBuilding(path) || !catalogueBuildingOnDisk(path))) {
    return `${R2_PUBLIC_MEDIA_ORIGIN}${path}`;
  }
  return src;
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
