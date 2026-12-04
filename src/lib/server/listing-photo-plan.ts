/**
 * Pure planning for a stored centre photo (no Start, no database), so tests can import it.
 */
import { centrePhotoSrc, isCentreStoredPhotoSrc } from "../listing-photo.ts";
import type { Sql } from "../db.ts";
import { R2_MAX_OBJECT_BYTES, resolveR2Config, sha256Hex } from "./r2.ts";

/**
 * Public storage key for a stored centre photo: the same path under `photos/`, which
 * media.kidease.ca serves as is. Null for anything that is not a stored centre photo.
 */
export function centrePhotoR2Key(src: string): string | null {
  return isCentreStoredPhotoSrc(src) ? src.slice(1) : null;
}

/** Base64 of a 4 MB photo is about 5.4 MB; anything larger is refused before it is read. */
export const MAX_DATA_URL_CHARS = Math.ceil((R2_MAX_OBJECT_BYTES * 4) / 3) + 64;

const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp|gif|avif));base64,([a-z0-9+/=\s]+)$/i;

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export type StoreListingPhotoResult =
  | { ok: true; src: string; bytes: number }
  | { ok: false; reason: "unavailable" | "invalid" | "too_big" };

/** Pure: turn a prepared data URL into the bytes, content type and public address to store. */
export function plannedCentrePhoto(daycareId: string, dataUrl: string):
  | { ok: true; key: string; src: string; contentType: string; body: Buffer }
  | { ok: false; reason: "invalid" | "too_big" } {
  const match = DATA_URL_RE.exec(String(dataUrl || "").trim());
  if (!match) return { ok: false, reason: "invalid" };
  const contentType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const body = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (!body.byteLength) return { ok: false, reason: "invalid" };
  if (body.byteLength > R2_MAX_OBJECT_BYTES) return { ok: false, reason: "too_big" };
  const src = centrePhotoSrc(daycareId, sha256Hex(body), EXT_BY_MIME[contentType] ?? "");
  const key = src ? centrePhotoR2Key(src) : null;
  if (!src || !key) return { ok: false, reason: "invalid" };
  return { ok: true, key, src, contentType, body };
}

/**
 * After a save: remove this centre's stored photos that the listing no longer uses.
 * Only addresses inside this centre's own folder are ever deleted, and only when the
 * new photo list does not reference them. Failures are logged and never block a save.
 */
export async function deleteUnusedCentrePhotos(
  sql: Sql,
  daycareId: string,
  before: string[],
  after: string[],
): Promise<number> {
  const keep = new Set(after.map((src) => src.trim()));
  const gone = [...new Set(before.map((src) => src.trim()))].filter(
    (src) => isCentreStoredPhotoSrc(src, daycareId) && !keep.has(src),
  );
  if (!gone.length || !resolveR2Config(process.env).ok) return 0;
  const { deleteListingPhotoObject } = await import("./r2.server.ts");
  let removed = 0;
  for (const src of gone) {
    const key = centrePhotoR2Key(src);
    if (!key) continue;
    // Never remove a photo that any listing still points to.
    const still = await sql<{ one: number }>`
      select 1 as one from daycares where position(${src} in coalesce(photos, '')) > 0 limit 1
    `;
    if (still.length) continue;
    try {
      await deleteListingPhotoObject(key);
      removed += 1;
    } catch (err) {
      console.error("[listing-photo-store] delete failed", err instanceof Error ? err.message : "error");
    }
  }
  return removed;
}
