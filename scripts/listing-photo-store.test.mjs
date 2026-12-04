import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  MAX_INLINE_LISTING_PHOTOS,
  MAX_LISTING_PHOTOS,
  applyManagedListingPhotos,
  centrePhotoFolderId,
  centrePhotoSrc,
  classifyListingPhotos,
  isCentreStoredPhotoSrc,
  isOwnerUploadedPhoto,
  makeListingCover,
  moveListingPhoto,
  removeListingPhoto,
  screenManagedPhotos,
} from "../src/lib/listing-photo.ts";
import { centrePhotoR2Key, plannedCentrePhoto } from "../src/lib/server/listing-photo-plan.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const hash = (i) => i.toString(16).padStart(64, "0");
const stored = (id, i) => `/photos/centres/${id}/${hash(i)}.webp`;

test("a centre can keep 40 photos, at most 10 of them inside the listing", () => {
  assert.equal(MAX_LISTING_PHOTOS, 40);
  assert.equal(MAX_INLINE_LISTING_PHOTOS, 10);
  const many = Array.from({ length: 45 }, (_, i) => stored("dc-1", i));
  assert.equal(screenManagedPhotos("dc-1", many).length, 40);
  const inline = Array.from({ length: 14 }, (_, i) => `data:image/jpeg;base64,aW${i}==`);
  const mixed = screenManagedPhotos("dc-1", [...inline, stored("dc-1", 1)]);
  assert.equal(mixed.filter((p) => p.startsWith("data:")).length, 10);
  assert.ok(mixed.includes(stored("dc-1", 1)));
  const saved = classifyListingPhotos(applyManagedListingPhotos("", many));
  assert.equal(1 + saved.interiors.length, 40);
});

test("a photo from another centre's folder is never saved on this listing", () => {
  const mine = stored("dc-1", 1);
  const theirs = stored("dc-2", 2);
  assert.deepEqual(screenManagedPhotos("dc-1", [theirs, mine]), [mine]);
  assert.equal(isCentreStoredPhotoSrc(mine, "dc-1"), true);
  assert.equal(isCentreStoredPhotoSrc(mine, "DC-1"), true);
  assert.equal(isCentreStoredPhotoSrc(theirs, "dc-1"), false);
  assert.equal(isCentreStoredPhotoSrc("/photos/centres/dc-1/../x.webp"), false);
  assert.equal(isCentreStoredPhotoSrc("/photos/centres/dc-1/abc.webp"), false);
  assert.equal(centrePhotoFolderId("../etc"), null);
  // Stored centre photos count as the owner's own photos everywhere else.
  assert.equal(isOwnerUploadedPhoto(mine), true);
});

test("order and cover choice are kept when saved", () => {
  const a = stored("dc-1", 1);
  const b = stored("dc-1", 2);
  const c = `data:image/webp;base64,Yw==`;
  const logo = "/photos/wpg/1-logo.png";
  let list = [a, b, c];
  list = makeListingCover(list, 2);
  list = moveListingPhoto(list, 1, 1);
  const saved = applyManagedListingPhotos(`${a},${logo}`, screenManagedPhotos("dc-1", list));
  assert.equal(saved, `${c},${b},${a},${logo}`);
  assert.equal(classifyListingPhotos(saved).storefront, c);
  assert.deepEqual(removeListingPhoto(list, 1), [c, a]);
});

test("each stored photo gets one address from its content, inside the centre's folder", () => {
  const body = Buffer.from("webp-bytes");
  const dataUrl = `data:image/webp;base64,${body.toString("base64")}`;
  const plan = plannedCentrePhoto("DC-1", dataUrl);
  assert.equal(plan.ok, true);
  assert.match(plan.src, /^\/photos\/centres\/dc-1\/[a-f0-9]{64}\.webp$/);
  // Public object at the same path, served by media.kidease.ca.
  assert.equal(plan.key, plan.src.slice(1));
  assert.match(plan.key, /^photos\/centres\/dc-1\//);
  assert.equal(centrePhotoR2Key("/photos/wpg/1.jpg"), null);
  assert.equal(plannedCentrePhoto("dc-1", dataUrl).src, plan.src);
  assert.equal(plannedCentrePhoto("dc-1", "data:image/svg+xml;base64,PHN2Zz4=").ok, false);
  assert.equal(plannedCentrePhoto("dc-1", "https://example.com/a.jpg").ok, false);
  const huge = Buffer.alloc(4 * 1024 * 1024 + 1).toString("base64");
  assert.deepEqual(plannedCentrePhoto("dc-1", `data:image/jpeg;base64,${huge}`), { ok: false, reason: "too_big" });
  assert.equal(centrePhotoSrc("dc-1", "nothex", "webp"), null);
});

test("only people who may edit the listing can store photos; a held photo is never stored", () => {
  const store = read("src/lib/server/listing-photo-store.ts");
  const handler = store.slice(store.indexOf("export const storeListingPhoto"), store.indexOf("export async function putCentrePhoto"));
  assert.ok(handler.indexOf("assertCentreCanMutateListing") > 0);
  assert.ok(handler.indexOf("assertCentreCanMutateListing") < handler.indexOf("putCentrePhoto("));
  assert.match(handler, /authMiddleware/);
  const flow = read("src/lib/centre-photo-upload.ts");
  assert.ok(flow.indexOf("checkListingPhoto(") > 0);
  assert.ok(flow.indexOf("checkListingPhoto(") < flow.indexOf("storeListingPhoto("));
  assert.ok(flow.indexOf('return { kind: "held" }') < flow.indexOf("storeListingPhoto("));
  // Both photo managers go through it.
  assert.match(read("src/components/listing-spaces-editor.tsx"), /uploadCentrePhoto\(file/);
  assert.match(read("src/components/provider-listing-forms.tsx"), /uploadCentrePhoto\(file/);
  const check = read("src/lib/server/photo-check.ts");
  assert.match(check, /status, 'held'|'held', \$\{data\.dataUrl\}/);
  assert.doesNotMatch(check.slice(0, check.indexOf("export const resolveHeldPhoto")), /putCentrePhoto/);
  // Only an admin's "allow" makes a held photo public.
  const resolve = check.slice(check.indexOf("export const resolveHeldPhoto"));
  assert.ok(resolve.indexOf("requireAdmin") < resolve.indexOf("putCentrePhoto"));
  assert.ok(resolve.indexOf('data.action === "reject"') < resolve.indexOf("putCentrePhoto"));
});

test("deleting removes the stored file only when no listing uses it", () => {
  const plan = read("src/lib/server/listing-photo-plan.ts");
  const del = plan.slice(plan.indexOf("export async function deleteUnusedCentrePhotos"));
  assert.match(del, /isCentreStoredPhotoSrc\(src, daycareId\) && !keep\.has\(src\)/);
  assert.ok(del.indexOf("from daycares where position(") < del.indexOf("deleteListingPhotoObject(key)"));
  assert.match(del, /if \(still\.length\) continue;/);
  const r2 = read("src/lib/server/r2.server.ts");
  assert.match(r2, /if \(!key\.startsWith\("photos\/centres\/"\)\) throw/);
  const claims = read("src/lib/server/claims.ts");
  assert.match(claims, /screenManagedPhotos\(data\.daycareId, data\.managedPhotos\)/);
  assert.match(claims, /deleteUnusedCentrePhotos\(/);
  const spaces = read("src/lib/listing-spaces-store.ts");
  assert.match(spaces, /screenManagedPhotos\(input\.daycareId, input\.photos\)/);
  assert.match(spaces, /deleteUnusedCentrePhotos\(sql, input\.daycareId/);
});
