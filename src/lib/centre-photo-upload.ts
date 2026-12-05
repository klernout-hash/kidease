/**
 * One new centre photo, from the chosen file to an address the listing can save.
 *
 * 1. Shrink to a full-quality copy (longest edge 1600 px, about 1.5 MB at most).
 * 2. When the photo check is on, check a small copy first. A photo it holds back stops
 *    here: it is never stored, so it never becomes public.
 * 3. Store it on its own (one request per photo, one retry) and return its address.
 * 4. If storage is not reachable, return a smaller copy to keep inside the listing, while
 *    the listing still has room for one (MAX_INLINE_LISTING_PHOTOS).
 */
import { photoCheckEventProps, sha256Hex, type PhotoWarning } from "@/lib/ai/photo-check";
import { measurePhotoDataUrl } from "@/lib/ai/photo-measure";
import { MAX_INLINE_LISTING_PHOTOS } from "@/lib/listing-photo";
import {
  downgradeListingPhotoFile,
  LISTING_PHOTO_CHECK_TARGET_BYTES,
  LISTING_PHOTO_STORED_TARGET_BYTES,
  listingPhotoByteBudget,
} from "@/lib/listing-photo-downgrade";
import { capturePostHogEvent } from "@/lib/posthog";
import { storeListingPhoto, type StoreListingPhotoResult } from "@/lib/server/listing-photo-store";
import { checkListingPhoto } from "@/lib/server/photo-check";

export type CentrePhotoUpload =
  | { kind: "added"; src: string; stored: boolean; warnings: PhotoWarning[] }
  | { kind: "held" }
  | { kind: "failed"; reason: "store" | "too_big" };

export async function uploadCentrePhoto(
  file: File,
  opts: {
    daycareId: string;
    /** Photos the listing has now, in order (used for the duplicate check and the inline cap). */
    current: readonly string[];
    photoCheckOn: boolean;
    onProgress?: (pct: number) => void;
  },
): Promise<CentrePhotoUpload> {
  const progress = (n: number) => opts.onProgress?.(Math.max(0, Math.min(100, Math.round(n))));
  // Shrinking is the first 60% of the bar. Throws ListingPhotoPrepareError for files it cannot read.
  const dataUrl = await downgradeListingPhotoFile(file, {
    targetBytes: LISTING_PHOTO_STORED_TARGET_BYTES,
    onProgress: (n) => progress(n * 0.6),
  });
  let warnings: PhotoWarning[] = [];
  if (opts.photoCheckOn) {
    try {
      const checkCopy =
        dataUrl.length <= 440_000
          ? dataUrl
          : await downgradeListingPhotoFile(file, { targetBytes: LISTING_PHOTO_CHECK_TARGET_BYTES });
      progress(66);
      const measure = await measurePhotoDataUrl(checkCopy).catch(() => ({ meanLuma: 255, edgeScore: 99 }));
      const existingHashes: string[] = [];
      for (const src of opts.current) existingHashes.push(await sha256Hex(src));
      const result = await checkListingPhoto({
        data: {
          daycareId: opts.daycareId,
          dataUrl: checkCopy,
          meanLuma: measure.meanLuma,
          edgeScore: measure.edgeScore,
          existingHashes,
        },
      });
      if (result.hold) {
        capturePostHogEvent("photo_check_held", photoCheckEventProps({ daycare_id: opts.daycareId }));
        return { kind: "held" };
      }
      if (result.warnings.length) {
        warnings = result.warnings;
        capturePostHogEvent("photo_check_warned", photoCheckEventProps({ daycare_id: opts.daycareId }));
      }
    } catch {
      // Same as before: a check that cannot run does not block the photo.
    }
  }
  progress(75);
  let stored: StoreListingPhotoResult = { ok: false, reason: "unavailable" };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      stored = await storeListingPhoto({ data: { daycareId: opts.daycareId, dataUrl } });
      if (stored.ok || stored.reason !== "unavailable") break;
    } catch {
      stored = { ok: false, reason: "unavailable" };
    }
  }
  progress(96);
  if (stored.ok) return { kind: "added", src: stored.src, stored: true, warnings };
  if (stored.reason !== "unavailable") return { kind: "failed", reason: "too_big" };
  const inlineNow = opts.current.filter((src) => src.startsWith("data:")).length;
  if (inlineNow >= MAX_INLINE_LISTING_PHOTOS) return { kind: "failed", reason: "store" };
  // Storage is not reachable: keep a smaller copy inside the listing, as before.
  const inlineBytes = listingPhotoByteBudget(MAX_INLINE_LISTING_PHOTOS);
  const inline =
    dataUrl.length <= inlineBytes * 1.4 ? dataUrl : await downgradeListingPhotoFile(file, { targetBytes: inlineBytes });
  return { kind: "added", src: inline, stored: false, warnings };
}
