import { useEffect, useRef, useState, type RefObject } from "react";
import { BuildingPhoto, ListingPhotoFallback } from "@/components/building-photo";
import { catalogueBuildingOnDisk, isMissingCatalogueBuilding } from "@/lib/catalogue-buildings";
import { KIDEASE_LISTING_PHOTOS, healMediaUrl, isFailedPhotoUrl, isOwnerUploadedPhoto, isStockListingPhoto, kidEaseListingPhoto, ownerUploadedPhotos } from "@/lib/listing-photo";
import { R2_PUBLIC_MEDIA_ORIGIN } from "@/lib/photo";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { cn } from "@/lib/utils";

type Watch = (visible: boolean) => void;
let sharedObserver: IntersectionObserver | null = null;
const watchers = new Map<Element, Watch>();

/** One observer for every card photo on the page. */
function observe(node: Element, onChange: Watch): () => void {
  if (typeof IntersectionObserver === "undefined") {
    onChange(true);
    return () => undefined;
  }
  sharedObserver ??= new IntersectionObserver((entries) => {
    for (const entry of entries) watchers.get(entry.target)?.(entry.isIntersecting);
  });
  watchers.set(node, onChange);
  sharedObserver.observe(node);
  return () => {
    watchers.delete(node);
    sharedObserver?.unobserve(node);
  };
}

function useOnScreen(ref: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;
    return observe(node, setVisible);
  }, [ref, enabled]);
  return visible;
}

/** Local JPEG when this checkout has the file. Otherwise the public media host, same object live cards use. */
export function cardPhotoSrc(src: string): string {
  const path = src.split("?")[0] || "";
  if (path.startsWith("/photos/buildings/") && (isMissingCatalogueBuilding(path) || !catalogueBuildingOnDisk(path))) {
    return `${R2_PUBLIC_MEDIA_ORIGIN}${path}`;
  }
  return src;
}

/**
 * The slides a card or listing paints. The centre's own photos when it has uploaded any;
 * otherwise one KidEase picture, the same one for that listing every time. Guest and
 * signed-in parent use this same list.
 */
export function explorePhotoSlides(id: string | null | undefined, photos: readonly string[] | undefined): string[] {
  const own = ownerUploadedPhotos(photos).filter((p) => !isFailedPhotoUrl(p));
  if (own.length) return own.map(cardPhotoSrc);
  return [kidEaseListingPhoto(id)];
}

export function PhotoCarousel({
  photos,
  eager = false,
  priority = false,
  className,
  rounded = "rounded-[14px]",
  claim = false,
  still = false,
}: {
  photos: string[];
  /** Rows of cards: the photo changes only when someone taps a dot. Many cards turning
   *  their photos at once made the home page feel jumpy on phones. */
  still?: boolean;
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
        (KIDEASE_LISTING_PHOTOS.includes(p) || isRealListingPhoto(p) || isOwnerUploadedPhoto(p)) &&
        !isStockListingPhoto(p) &&
        !isFailedPhotoUrl(p),
    )
    .map(cardPhotoSrc);
  const list = slides;
  const [i, setI] = useState(0);

  useEffect(() => {
    setI(0);
  }, [list[0]]);

  // Perf: a search page holds up to 96 cards. Only a carousel on screen turns
  // its photos; off-screen ones used to re-render and load photos every 4.2 s.
  const frame = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(frame, list.length > 1 && !still);

  useEffect(() => {
    if (still || list.length < 2 || !onScreen) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % list.length), 4200);
    return () => window.clearInterval(t);
  }, [list.length, onScreen, still]);

  if (!list.length) {
    return <ListingPhotoFallback claim={claim} className={cn("relative overflow-hidden", rounded, className)} />;
  }

  return (
    <div ref={frame} className={cn("ke-photo-frame relative overflow-hidden bg-surface-2", rounded, className)}>
      <BuildingPhoto
        src={list[i]}
        eager={eager || priority}
        priority={priority}
        claim={claim}
        className="size-full object-cover object-center"
      />
      {list.length > 1 ? (
        <div data-ke="photo-dots" className="absolute inset-x-0 bottom-2 z-[1] flex justify-center gap-1">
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
