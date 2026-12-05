/** Listing-honesty photo pick. Official operator JPEGs beat /photos/wpg/; never Street View. */

import { isMissingCatalogueBuilding } from "./catalogue-buildings.ts";
import { isUnflaggedSharedFallbackSrc } from "./photo-honesty.ts";

export const LISTING_PLACEHOLDER = "/photos/storefront-placeholder-480.webp";

const EMPTY_MEDIA = /^(?:null|undefined|none|n\/a|about:blank|https?:\/{0,2})$/i;

/** Drop blank, null-like, and scheme-only media URLs before an <img> can paint a broken icon. */
export function healMediaUrl(src?: string | null): string {
  const p = String(src ?? "").trim();
  if (!p || EMPTY_MEDIA.test(p)) return "";
  if (p.includes("..")) return "";
  return p;
}

/** Hosts that serve KidEase listing photos: the R2 media domain, R2 dev buckets, and the site itself. */
const LISTING_IMAGE_HOSTS = new Set(["media.kidease.ca", "www.kidease.ca", "kidease.ca"]);
/** Centre uploads are raster data URLs until they reach R2. SVG is never allowed (it can carry script). */
const SAFE_DATA_IMAGE = /^data:image\/(?:jpeg|jpg|png|webp|avif|gif);base64,[a-z0-9+/]+={0,2}$/i;
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u0020\u007f-\u00a0\\]/;

export function isListingImageHost(host: string): boolean {
  const h = host.toLowerCase();
  if (LISTING_IMAGE_HOSTS.has(h)) return true;
  return h.endsWith(".r2.dev") && /^[a-z0-9-]+\.r2\.dev$/.test(h);
}

/**
 * A listing photo URL that is safe to put in <img src>, or "" (render the
 * branded placeholder). Allowed: same-site paths (`/photos/…`, `/img?…`),
 * https on the KidEase media hosts, and raster base64 data URLs.
 * Everything else — other hosts, http:, javascript:, blob:, SVG data — is "".
 */
export function safeListingImageSrc(src?: string | null): string {
  const p = healMediaUrl(src);
  if (!p) return "";
  if (p.startsWith("data:")) return SAFE_DATA_IMAGE.test(p) ? p : "";
  if (UNSAFE_CHARS.test(p)) return "";
  if (p.startsWith("/")) return p.startsWith("//") ? "" : p;
  let url: URL;
  try {
    url = new URL(p);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
  return isListingImageHost(url.hostname) ? p : "";
}

/**
 * `<img src>` after the allowlist. Prefixes are returned with HTML meta-characters
 * removed, so a resized `/img?src=%2F…` URL stays intact and `javascript:` never paints.
 */
export function listingImageSrcAttribute(src: string): string {
  const allowed = paintableListingSrc(src);
  if (!allowed) return "";
  // Drop characters that would matter in HTML. Keep apostrophes so a file name
  // like l'enfant.jpg still loads. Percent-encoding in /img?src=%2F… is untouched.
  return allowed.replace(/[<>"']/g, (ch) => (ch === "'" ? ch : ""));
}

function paintableListingSrc(src: string): string {
  if (!src || src.includes("..")) return "";
  if (src.startsWith("https://media.kidease.ca/")) return src;
  if (src.startsWith("https://www.kidease.ca/")) return src;
  if (src.startsWith("https://kidease.ca/")) return src;
  if (src.startsWith("https://pub-9e5f137809844fcdb6d6671cd909f312.r2.dev/")) return src;
  if (src.startsWith("/photos/")) return src;
  if (src.startsWith("/img?")) return src;
  if (src.startsWith("/logo")) return src;
  if (src.startsWith("data:image/jpeg;")) return SAFE_DATA_IMAGE.test(src) ? src : "";
  if (src.startsWith("data:image/jpg;")) return SAFE_DATA_IMAGE.test(src) ? src : "";
  if (src.startsWith("data:image/png;")) return SAFE_DATA_IMAGE.test(src) ? src : "";
  if (src.startsWith("data:image/webp;")) return SAFE_DATA_IMAGE.test(src) ? src : "";
  if (src.startsWith("data:image/avif;")) return SAFE_DATA_IMAGE.test(src) ? src : "";
  if (src.startsWith("data:image/gif;")) return SAFE_DATA_IMAGE.test(src) ? src : "";
  return paintableR2DevSrc(src);
}

function paintableR2DevSrc(src: string): string {
  if (!src.startsWith("https://") || src.includes("..")) return "";
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return "";
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
  if (!/^[a-z0-9-]+\.r2\.dev$/.test(host)) return "";
  const prefix = `https://${host}/`;
  return src.startsWith(prefix) ? src : "";
}

/**
 * The starter pair older centres were created with. New centres start with no photos (the
 * public listing and the desk show a KidEase picture instead, never saved). Kept so rows that
 * still hold the pair are recognised as stock, not as the centre's photos.
 */
export const STOCK_CREATE_PHOTOS = "/photos/community.jpg,/photos/playroom.jpg";

/**
 * Cover (storefront) plus interiors. Logos do not count toward this cap.
 * Kyle raised it from 10 to 40 on 3 Dec 2026, once each new photo is stored on
 * its own in KidEase's photo storage (see CENTRE_PHOTO_DIR) instead of inside the listing.
 */
export const MAX_LISTING_PHOTOS = 40;

/**
 * Photos kept inside the listing itself (`data:image/…`) still travel in one save
 * request, so at most this many of them. New uploads go to photo storage instead
 * and do not count toward it; this only applies when storage is not available.
 */
export const MAX_INLINE_LISTING_PHOTOS = 10;

/** Public address folder for photos a centre uploads: `/photos/centres/<id>/<sha256>.<ext>`. */
export const CENTRE_PHOTO_DIR = "/photos/centres";

const CENTRE_PHOTO_ID_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const CENTRE_PHOTO_RE = /^\/photos\/centres\/([a-z0-9][a-z0-9_-]{0,79})\/([a-f0-9]{64})\.(webp|jpe?g|png|gif|avif)$/i;

/** Folder-safe form of a listing id (ids are letters, digits, dashes and underscores). */
export function centrePhotoFolderId(daycareId: string): string | null {
  const id = String(daycareId || "").trim();
  return CENTRE_PHOTO_ID_RE.test(id) ? id.toLowerCase() : null;
}

/** The public address of a stored centre photo. */
export function centrePhotoSrc(daycareId: string, sha256: string, ext: string): string | null {
  const folder = centrePhotoFolderId(daycareId);
  const hash = String(sha256 || "").toLowerCase();
  const kind = String(ext || "").toLowerCase().replace(/^jpeg$/, "jpg");
  if (!folder || !/^[a-f0-9]{64}$/.test(hash) || !/^(webp|jpg|png|gif|avif)$/.test(kind)) return null;
  return `${CENTRE_PHOTO_DIR}/${folder}/${hash}.${kind}`;
}

/** True for a stored centre photo address; with an id, only that centre's own. */
export function isCentreStoredPhotoSrc(src: string, daycareId?: string): boolean {
  const match = CENTRE_PHOTO_RE.exec(String(src || "").trim());
  if (!match) return false;
  if (daycareId === undefined) return true;
  const folder = centrePhotoFolderId(daycareId);
  return Boolean(folder && match[1].toLowerCase() === folder);
}

/** Interiors that sit after the cover. Together they stay within MAX_LISTING_PHOTOS. */
export const MAX_INTERIOR_PHOTOS = MAX_LISTING_PHOTOS - 1;

const STOCK_CREATE_SET = new Set(STOCK_CREATE_PHOTOS.split(","));

/**
 * Not a photo of the centre.
 * Knox Day Nursery (`mb-1028`): `/photos/buildings/mb-1028.jpg` is not on the
 * media host, so `/img` drew "Photo coming soon" with a font librsvg does not
 * have (tofu boxes on a beige card). `/photos/wpg/1028.jpg` is a screenshot of
 * knoxdaynursery.com captured while that site's webfont was missing.
 */
const REJECTED_STOREFRONT_SRCS = new Set([
  "/photos/buildings/mb-1028.jpg",
  "/photos/wpg/1028.jpg",
]);

export function isRejectedStorefrontSrc(src: string) {
  return REJECTED_STOREFRONT_SRCS.has(src.split("?")[0] ?? "");
}

export function isStockListingPhoto(src: string) {
  return (
    STOCK_CREATE_SET.has(src) ||
    src.includes("storefront-placeholder") ||
    isUnflaggedSharedFallbackSrc(src) ||
    isRejectedStorefrontSrc(src)
  );
}

const failedPhotoUrls = new Set<string>();

function failedPhotoKey(src?: string | null): string {
  return healMediaUrl(src).split("?")[0] ?? "";
}

/** Remember a URL that 404'd so later cards skip it instead of requesting it again. */
export function rememberFailedPhoto(src: string) {
  const key = failedPhotoKey(src);
  if (key) failedPhotoUrls.add(key);
}

export function isFailedPhotoUrl(src?: string | null): boolean {
  const key = failedPhotoKey(src);
  return Boolean(key && failedPhotoUrls.has(key));
}

/** Unique assets stay; unflagged shared fallbacks become the official placeholder. */
export function honestListingSrc(src: string | undefined) {
  if (!src || isUnflaggedSharedFallbackSrc(src)) return LISTING_PLACEHOLDER;
  return src;
}

export function isLogoPhoto(src: string) {
  return src.includes("-logo");
}

const NEXT_PHOTO = /^(?:data:|https?:\/\/|\/)/i;

/**
 * Split the persisted photos CSV without breaking `data:image…;base64,…` payloads.
 * JPEG payloads start with `/9j`, so a naive "comma then slash" split paints two
 * broken tiles. The comma after `;base64` stays inside the data URL. A later comma
 * starts the next path, data URL, or http(s) URL.
 */
export function splitPhotoList(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) {
    return splitPhotoList(raw.map((p) => String(p).trim()).filter(Boolean).join(","));
  }
  const text = String(raw ?? "").trim();
  if (!text) return [];
  const parts: string[] = [];
  let i = 0;
  while (i < text.length) {
    while (text[i] === ",") i += 1;
    if (i >= text.length) break;
    if (text.startsWith("data:", i)) {
      const marker = text.indexOf(";base64,", i);
      let end = text.length;
      if (marker !== -1) {
        let j = marker + ";base64,".length;
        while (j < text.length) {
          const comma = text.indexOf(",", j);
          if (comma === -1) {
            j = text.length;
            break;
          }
          const rest = text.slice(comma + 1).trimStart();
          if (NEXT_PHOTO.test(rest)) {
            j = comma;
            break;
          }
          j = comma + 1;
        }
        end = j;
      } else {
        const comma = text.indexOf(",", i);
        end = comma === -1 ? text.length : comma;
      }
      const token = text.slice(i, end).trim();
      if (token) parts.push(token);
      i = end + 1;
      continue;
    }
    const comma = text.indexOf(",", i);
    const end = comma === -1 ? text.length : comma;
    const token = text.slice(i, end).trim();
    if (token) parts.push(token);
    i = end + 1;
  }
  return parts;
}

/**
 * Real interior extras only. Street-view (/photos/wpg/), official storefronts,
 * logos, stock marketing stills, and placeholders are never interiors.
 */
export function isInteriorEligiblePhoto(src: string) {
  const p = (src || "").trim();
  if (!p || p.includes("..")) return false;
  if (isLogoPhoto(p) || isStockListingPhoto(p)) return false;
  if (p.includes("placeholder")) return false;
  if (p.includes("/photos/wpg/")) return false;
  if (p.startsWith("/photos/buildings/")) return false;
  if (p.startsWith("data:image")) return true;
  if (isCentreStoredPhotoSrc(p)) return true;
  if (p.startsWith("/img/")) return true;
  if (/^https?:\/\//i.test(p)) return true;
  if (p.startsWith("/") && !p.startsWith("/photos/")) return true;
  return false;
}

export type ClassifiedListingPhotos = {
  storefront: string;
  interiors: string[];
  logos: string[];
};

/**
 * First non-logo slot is the storefront (applyStorefrontPhoto prepends).
 * Later eligible extras are interiors. Does not invent photos.
 */
export function classifyListingPhotos(raw: string | string[] | null | undefined): ClassifiedListingPhotos {
  const list = splitPhotoList(raw);
  const logos = list.filter(isLogoPhoto);
  const rest = list.filter((p) => !isLogoPhoto(p));
  const storefront = rest[0] || "";
  const interiorCap = storefront ? MAX_INTERIOR_PHOTOS : MAX_LISTING_PHOTOS;
  const interiors = rest.slice(1).filter(isInteriorEligiblePhoto).slice(0, interiorCap);
  return { storefront, interiors, logos };
}

export function listingInteriors(raw: string | string[] | null | undefined): string[] {
  return classifyListingPhotos(raw).interiors;
}

/** First photo the listing hero should paint. Empty when the centre has none.
 *  A mapped `/photos/buildings/` path with no JPEG on disk is not a photo:
 *  preloading it hits a 404 on media.kidease.ca and a placeholder from `/img`. */
export function primaryListingPhoto(raw: string | string[] | null | undefined): string {
  const classified = classifyListingPhotos(raw);
  const list = [classified.storefront, ...classified.interiors].filter(
    (p) => p && !isMissingCatalogueBuilding(p),
  );
  list.sort((a, b) => Number(isOfficialBuildingPhoto(b)) - Number(isOfficialBuildingPhoto(a)));
  return list[0] || "";
}

/** Same persist rule as updateListing: real storefront first; drop stock placeholders. */
export function applyStorefrontPhoto(current: string, storefront?: string) {
  if (!storefront || !(storefront.startsWith("data:image") || storefront.startsWith("/"))) {
    return current;
  }
  const rest = splitPhotoList(current).filter((p) => p && p !== storefront && !isStockListingPhoto(p));
  return [storefront, ...rest].join(",");
}

function acceptInteriorUpload(src: string) {
  const p = (src || "").trim();
  if (!p || p.includes("..")) return false;
  if (p.startsWith("data:image")) return true;
  return isInteriorEligiblePhoto(p);
}

/**
 * Append provider interiors after the storefront.
 * Cover + interiors stay at MAX_LISTING_PHOTOS. Dedupes.
 * Empty extras leave the current list unchanged (fee/hours saves must not wipe photos).
 */
export function applyInteriorPhotos(current: string, extras?: string[]) {
  const incoming = (extras ?? []).filter(acceptInteriorUpload);
  if (!incoming.length) return current;
  const { storefront, interiors, logos } = classifyListingPhotos(current);
  const next = [...interiors];
  const cap = storefront ? MAX_INTERIOR_PHOTOS : MAX_LISTING_PHOTOS;
  for (const extra of incoming) {
    if (!extra || extra === storefront || next.includes(extra)) continue;
    if (next.length >= cap) break;
    next.push(extra);
  }
  const head = storefront || next[0] || "";
  const body = next.filter((p) => p !== head);
  return [head, ...body, ...logos].filter(Boolean).join(",");
}

/** A photo the daycare desk can show, reorder, delete, or set as the cover. */
export function acceptManagedPhoto(src: string): boolean {
  const p = (src || "").trim();
  if (!p || p.includes("..") || isLogoPhoto(p)) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(p)) return true;
  if (/^https?:\/\//i.test(p)) return true;
  if (p.startsWith("/") && !p.startsWith("//")) return true;
  return false;
}

/** Cover first, then interiors. At most MAX_LISTING_PHOTOS. */
export function managedListingPhotos(raw: string | string[] | null | undefined): string[] {
  const { storefront, interiors } = classifyListingPhotos(raw);
  return [storefront, ...interiors].filter(Boolean).slice(0, MAX_LISTING_PHOTOS);
}

/** Stock (/photos/wpg/), shared fallbacks, logos and placeholders are not the centre's photos. */
export function isCentreListingPhoto(src: string | null | undefined): boolean {
  const p = (src || "").trim();
  if (!p) return false;
  if (p.includes("placeholder") || p.includes("-logo") || p.includes("/photos/wpg/")) return false;
  if (isUnflaggedSharedFallbackSrc(p)) return false;
  if (p.startsWith("data:image")) return true;
  if (/^https?:\/\//i.test(p)) return true;
  // Demo and preview centres keep their /photos/demo/ set; those are the centre's photos there.
  return p.startsWith("/") && !p.startsWith("//") && !p.includes("..");
}

/**
 * KidEase's own pictures. Every listing shows one of these until the centre uploads its
 * own photos (Kyle, 2 and 3 Dec 2026: "Use the photos in your draft until [centres] upload
 * theirs at least the app will look clean"). The collected street views and building
 * photos are no longer shown to parents: some were photos of documents, some showed
 * children. The listing page says plainly when a centre has not added its own photos.
 */
export const KIDEASE_LISTING_PHOTOS: readonly string[] = [
  "/photos/demo/daycare-01.webp",
  "/photos/demo/daycare-02.webp",
  "/photos/demo/daycare-03.webp",
  "/photos/demo/daycare-04.webp",
  "/photos/demo/daycare-05.webp",
  "/photos/demo/daycare-06.webp",
  "/photos/demo/daycare-07.webp",
  "/photos/demo/daycare-08.webp",
  "/photos/demo/daycare-09.webp",
  "/photos/demo/daycare-10.webp",
];

/** The same listing always gets the same KidEase picture, so a card does not change between visits. */
export function kidEaseListingPhoto(id: string | null | undefined): string {
  const key = String(id ?? "");
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return KIDEASE_LISTING_PHOTOS[hash % KIDEASE_LISTING_PHOTOS.length] ?? KIDEASE_LISTING_PHOTOS[0]!;
}

/**
 * A photo the centre itself put on its listing. Collected photos (the catalogue's
 * /photos/buildings/ and /photos/wpg/ files), stock, logos and placeholders are not.
 */
export function isOwnerUploadedPhoto(src: string | null | undefined): boolean {
  const p = healMediaUrl(src).trim();
  if (!p || !isCentreListingPhoto(p) || isStockListingPhoto(p)) return false;
  if (p.startsWith("data:image")) return true;
  const path = (p.replace(/^https?:\/\/[^/]+/i, "").split("?")[0] ?? "").toLowerCase();
  if (path.startsWith("/photos/buildings/") || path.startsWith("/photos/wpg/")) return false;
  if (path.startsWith("/img")) return !/photos%2f(buildings|wpg)%2f|photos\/(buildings|wpg)\//i.test(p);
  return true;
}

/** The centre's own photos, in order, without repeats. Empty when it has not added any. */
export function ownerUploadedPhotos(photos: readonly (string | null | undefined)[] | null | undefined): string[] {
  const own: string[] = [];
  for (const src of photos ?? []) {
    const p = healMediaUrl(src);
    if (p && isOwnerUploadedPhoto(p) && !own.includes(p)) own.push(p);
  }
  return own;
}

/** The photos the centre manages and the counts everyone shows: Photo tour, the photo manager,
 *  the section summary, Profile health and the setup checklists all use this, so "1 photo" and
 *  "No photos" can't disagree. Only the centre's own uploads count, the same rule the public
 *  listing uses (ownerUploadedPhotos). The starter pair a new centre used to get
 *  (STOCK_CREATE_PHOTOS), collected street views and building photos, logos and placeholders
 *  are not the centre's photos: the desk used to count the starter cover as "1 photo" and then
 *  paint nothing, because BuildingPhoto refuses stock (Kyle, 5 Dec 2026). */
export function realManagedListingPhotos(raw: string | string[] | null | undefined): string[] {
  return ownerUploadedPhotos(managedListingPhotos(raw));
}

/** True when the listing has at least one photo the centre uploaded itself. */
export function hasOwnerUploadedPhoto(raw: string | string[] | null | undefined): boolean {
  return realManagedListingPhotos(raw).length > 0;
}

export function listingPhotoRoom(count: number): number {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return Math.max(0, MAX_LISTING_PHOTOS - n);
}

/**
 * Replace the cover and interiors. Logos on the current listing stay at the end.
 * Pass an empty list to clear managed photos. Fee saves must not call this.
 */
/**
 * The photos a centre may save, in its own order: at most MAX_LISTING_PHOTOS, at most
 * MAX_INLINE_LISTING_PHOTOS still kept inside the listing, and never a stored photo from
 * another centre's folder.
 */
export function screenManagedPhotos(daycareId: string, ordered: readonly string[]): string[] {
  const out: string[] = [];
  let inline = 0;
  for (const raw of ordered) {
    const p = (raw || "").trim();
    if (!p || out.includes(p)) continue;
    if (p.startsWith(`${CENTRE_PHOTO_DIR}/`) && !isCentreStoredPhotoSrc(p, daycareId)) continue;
    if (/^data:/i.test(p)) {
      if (inline >= MAX_INLINE_LISTING_PHOTOS) continue;
      inline += 1;
    }
    out.push(p);
    if (out.length >= MAX_LISTING_PHOTOS) break;
  }
  return out;
}

export function applyManagedListingPhotos(current: string, ordered: string[]): string {
  const { logos } = classifyListingPhotos(current);
  const next: string[] = [];
  for (const raw of ordered) {
    const p = (raw || "").trim();
    if (!acceptManagedPhoto(p) || next.includes(p)) continue;
    next.push(p);
    if (next.length >= MAX_LISTING_PHOTOS) break;
  }
  const tail = logos.filter((logo) => !next.includes(logo));
  return [...next, ...tail].filter(Boolean).join(",");
}

export function moveListingPhoto<T>(list: readonly T[], index: number, dir: -1 | 1): T[] {
  const next = list.slice();
  const target = index + dir;
  if (index < 0 || target < 0 || index >= next.length || target >= next.length) return next;
  const current = next[index] as T;
  const swap = next[target] as T;
  next[index] = swap;
  next[target] = current;
  return next;
}

export function makeListingCover<T>(list: readonly T[], index: number): T[] {
  if (index <= 0 || index >= list.length) return list.slice();
  const next = list.slice();
  const [item] = next.splice(index, 1);
  if (item === undefined) return next;
  next.unshift(item);
  return next;
}

export function removeListingPhoto<T>(list: readonly T[], index: number): T[] {
  if (index < 0 || index >= list.length) return list.slice();
  return list.filter((_, i) => i !== index);
}

/** True only when the persisted photo list actually changed. Never invents a date. */
export function listingPhotosChanged(before: string, after: string): boolean {
  return splitPhotoList(before).join(",") !== splitPhotoList(after).join(",");
}

/**
 * The JPEG live cards request. Prefer a buildings path already on the row.
 * Otherwise the public id path, never a /photos/wpg/ street-view.
 */
export function liveBuildingPhoto(id: string | null | undefined, photos: readonly string[] | undefined): string {
  const listed = (photos || []).find((src) => {
    const path = src.split("?")[0] || "";
    return path.startsWith("/photos/buildings/") && !path.includes("placeholder") && !isRejectedStorefrontSrc(path);
  });
  if (listed) return listed.split("?")[0] || "";
  const safe = String(id || "").trim();
  if (!/^[a-z]{2}-[a-z0-9-]+$/i.test(safe)) return "";
  const candidate = `/photos/buildings/${safe}.jpg`;
  if (isRejectedStorefrontSrc(candidate)) return "";
  return candidate;
}

export function isOfficialBuildingPhoto(src: string | undefined): boolean {
  return Boolean(src && src.startsWith("/photos/buildings/") && !src.includes("..") && !src.includes("-logo"));
}

/** First unique non-logo photo; prefer official /photos/buildings/ over /photos/wpg/. */
export function listingThumb(photos: string[] | undefined) {
  const list = (photos ?? [])
    .map((p) => healMediaUrl(p))
    .filter(
      (p) =>
        p &&
        !p.includes("-logo") &&
        !isUnflaggedSharedFallbackSrc(p) &&
        !isRejectedStorefrontSrc(p) &&
        !isMissingCatalogueBuilding(p),
    );
  const official = list.find((p) => isOfficialBuildingPhoto(p));
  return official || list[0] || LISTING_PLACEHOLDER;
}

/**
 * Thumbnail for the Explore map pin card.
 * Same pick as listingThumb, but empty when the only still would be a
 * placeholder or stock marketing photo. Never invents a storefront.
 */
export function mapPinThumb(photos: string[] | undefined): string {
  const thumb = listingThumb(photos);
  if (!thumb || isStockListingPhoto(thumb)) return "";
  return thumb;
}

/**
 * Storefront for a catalogue card.
 * Mapped IDs always use real-storefronts (/photos/buildings/{id}.jpg) when
 * that file is unique. Unflagged shared fallbacks (copied street-view, a
 * pumping-station grab reused on five IDs) skip to a unique /photos/wpg/
 * asset when one exists, otherwise the official placeholder.
 * Unmapped IDs keep /photos/wpg/ or the placeholder — never invent a photo.
 */
export function resolveListingStorefront(
  id: string,
  officialById: Record<string, string>,
  wpgById: Record<string, string>,
): string {
  const official = officialById[id];
  if (official && !isUnflaggedSharedFallbackSrc(official) && !isRejectedStorefrontSrc(official)) return official;
  const wpg = wpgById[id];
  if (wpg && !isUnflaggedSharedFallbackSrc(wpg) && !isRejectedStorefrontSrc(wpg)) return wpg;
  return LISTING_PLACEHOLDER;
}

/**
 * Catalogue card photos: official/wpg storefront, then any already-present interiors,
 * then logos. Never invents interiors for unmapped catalogue rows.
 */
export function listingPhotosFor(
  id: string,
  rawPhotos: string[] | undefined,
  officialById: Record<string, string>,
  wpgById: Record<string, string>,
): string[] {
  const storefront = resolveListingStorefront(id, officialById, wpgById);
  const { interiors, logos } = classifyListingPhotos(rawPhotos);
  const extras = interiors.filter((p) => p !== storefront && !isRejectedStorefrontSrc(p));
  return [storefront, ...extras, ...logos];
}
