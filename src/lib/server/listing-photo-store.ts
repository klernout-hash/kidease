/**
 * One centre photo per request, stored once in KidEase's photo storage (R2, the same
 * public media bucket and credentials the admin media upload uses).
 *
 * The listing keeps only the address `/photos/centres/<id>/<sha256>.<ext>`. The object is
 * public at the same path under `photos/` (media.kidease.ca), and `/img` reads it from R2.
 * That keeps the photo at full quality and keeps photos out of the listing's own row,
 * so a centre can have up to MAX_LISTING_PHOTOS without slowing its page down.
 *
 * The photo check runs before this (checkListingPhoto). A held photo is never sent here,
 * so it never becomes a public object. When storage is not configured the answer says so
 * and the desk keeps the photo inside the listing as before (up to MAX_INLINE_LISTING_PHOTOS).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { assertCentreCanMutateListing } from "@/lib/server/centre-access";
import {
  centrePhotoR2Key,
  MAX_DATA_URL_CHARS,
  plannedCentrePhoto,
  type StoreListingPhotoResult,
} from "@/lib/server/listing-photo-plan";
import { resolveR2Config } from "@/lib/server/r2";

export type { StoreListingPhotoResult };

export const storeListingPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId?: string; dataUrl?: string } | undefined) => {
    const dataUrl = String(input?.dataUrl || "");
    return {
      daycareId: String(input?.daycareId || "").trim().slice(0, 80),
      dataUrl: dataUrl.length > MAX_DATA_URL_CHARS ? "" : dataUrl,
      tooBig: dataUrl.length > MAX_DATA_URL_CHARS,
    };
  })
  .handler(async ({ context, data }): Promise<StoreListingPhotoResult> => {
    if (data.tooBig) return { ok: false, reason: "too_big" };
    if (!data.daycareId || !data.dataUrl) return { ok: false, reason: "invalid" };
    const sql = await getSql();
    // Owners and staff who may edit this listing; everyone else is refused here.
    await assertCentreCanMutateListing(sql, context.userId, data.daycareId);
    return putCentrePhoto(data.daycareId, data.dataUrl);
  });

/** Server only: polish, then write one photo to storage. Callers check permission first. */
export async function putCentrePhoto(daycareId: string, dataUrl: string): Promise<StoreListingPhotoResult> {
  if (!resolveR2Config(process.env).ok) return { ok: false, reason: "unavailable" };
  const { prepareListingUploadPhoto } = await import("@/lib/server/polish-listing-photo");
  const prepared = await prepareListingUploadPhoto(dataUrl);
  const plan = plannedCentrePhoto(daycareId, prepared ?? "");
  if (!plan.ok) return { ok: false, reason: plan.reason };
  try {
    const { putR2ObjectBytes } = await import("@/lib/server/r2.server");
    await putR2ObjectBytes({ key: plan.key, contentType: plan.contentType, body: plan.body });
  } catch (err) {
    console.error("[listing-photo-store] upload failed", err instanceof Error ? err.message : "error");
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, src: plan.src, bytes: plan.body.byteLength };
}

export { deleteUnusedCentrePhotos } from "@/lib/server/listing-photo-plan";
