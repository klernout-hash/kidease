import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  KIDEASE_LISTING_PHOTOS,
  MAX_LISTING_PHOTOS,
  STOCK_CREATE_PHOTOS,
  hasOwnerUploadedPhoto,
  managedListingPhotos,
  realManagedListingPhotos,
} from "../src/lib/listing-photo.ts";
import { groupListingSpaces } from "../src/lib/listing-spaces.ts";
import { sectionSummary } from "../src/lib/host-listing.ts";
import { claimProgress } from "../src/lib/claim-progress.ts";
import { providerSetup } from "../src/lib/first-run.ts";

const enSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/lib/copy-en.ts"), "utf8");
const en = {
  addUpToPhotos: /addUpToPhotos: "([^"]+)"/.exec(enSrc)?.[1],
  deskKidEasePhoto: /deskKidEasePhoto: "([^"]+)"/.exec(enSrc)?.[1],
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

// Kyle, 5 Dec 2026: the daycare desk said "1 photo" and showed no picture. The listing held only
// the starter pair (/photos/community.jpg,/photos/playroom.jpg). The counter kept the starter
// cover; BuildingPhoto refuses stock, so nothing painted. Only the centre's own uploads count now.

const OWN = "/photos/centres/d_abc/" + "a".repeat(64) + ".webp";

test("the starter pair is not a photo of the centre: 0 photos everywhere on the desk", () => {
  // Before the fix this was 1 (the starter cover).
  assert.equal(managedListingPhotos(STOCK_CREATE_PHOTOS).length, 1);
  assert.deepEqual(realManagedListingPhotos(STOCK_CREATE_PHOTOS), []);
  assert.equal(hasOwnerUploadedPhoto(STOCK_CREATE_PHOTOS), false);
  assert.equal(groupListingSpaces(STOCK_CREATE_PHOTOS, []).photos.length, 0);
  assert.equal(groupListingSpaces(STOCK_CREATE_PHOTOS, []).unassigned.length, 0);
});

test("collected street views and building photos are not the centre's photos either", () => {
  assert.deepEqual(realManagedListingPhotos("/photos/buildings/mb-1206.jpg,/photos/wpg/1206.jpg"), []);
  assert.deepEqual(realManagedListingPhotos(`/photos/buildings/mb-1206.jpg,${OWN}`), [OWN]);
});

test("the centre's own uploads count: stored, inline and media-host photos", () => {
  const inline = "data:image/jpeg;base64,AAAA";
  const media = "https://media.kidease.ca/photos/centres/d_abc/" + "b".repeat(64) + ".jpg";
  assert.deepEqual(realManagedListingPhotos([OWN, inline, media]), [OWN, inline, media]);
  assert.deepEqual(realManagedListingPhotos(`${STOCK_CREATE_PHOTOS},${OWN}`), [OWN]);
});

test("section summary, claim progress and the first-run checklist agree on the starter pair", () => {
  const blankish = { photos: STOCK_CREATE_PHOTOS.split(",") };
  assert.equal(sectionSummary("photos", { ...blankish }, "en"), sectionSummary("photos", { photos: [] }, "en"));
  assert.notEqual(sectionSummary("photos", { photos: [OWN] }, "en"), sectionSummary("photos", { photos: [] }, "en"));
  assert.equal(claimProgress({ photos: STOCK_CREATE_PHOTOS.split(",") }).steps.find((s) => s.id === "photos")?.done, false);
  assert.equal(claimProgress({ photos: [OWN] }).steps.find((s) => s.id === "photos")?.done, true);
  const step = (photos) => providerSetup({ hasCentre: true, photos }).steps.find((s) => s.id === "photos")?.done;
  assert.equal(step(STOCK_CREATE_PHOTOS), false);
  assert.equal(step(OWN), true);
});

test("new centres are created without the starter pair", () => {
  const family = src("src/lib/server/family.ts");
  assert.doesNotMatch(family, /applyStorefrontPhoto\(STOCK_CREATE_PHOTOS/);
  assert.match(family, /applyStorefrontPhoto\("", storefront\)/);
});

test("the Photos page opens on a photo grid with the 40-photo limit, rooms below", () => {
  const editor = src("src/components/listing-spaces-editor.tsx");
  assert.equal(MAX_LISTING_PHOTOS, 40);
  assert.equal(en.addUpToPhotos.replace("{max}", String(MAX_LISTING_PHOTOS)), "Add up to 40 photos");
  assert.match(editor, /addUpTo: t\("addUpToPhotos"\)/);
  assert.match(editor, /label=\{copy\.addUpTo\}/);
  const photos = editor.indexOf('data-ke="space-photos"');
  const grid = editor.indexOf('data-ke="space-photo-grid"');
  const rooms = editor.indexOf('data-ke="space-rooms"');
  assert.ok(photos > 0 && grid > photos && rooms > grid, "photos section and grid come before rooms");
  assert.match(editor.slice(photos, rooms), /\{group\.photos\.length\} \/ \{MAX_LISTING_PHOTOS\}/);
  assert.match(editor.slice(rooms), /copy\.roomsOptional/);
});

test("with no photos of its own, the desk shows the KidEase picture, labelled, and never saves it", () => {
  assert.equal(en.deskKidEasePhoto, "KidEase picture, shown until you add yours");
  const editor = src("src/components/listing-spaces-editor.tsx");
  const empty = editor.slice(editor.indexOf('data-ke="desk-kidease-photo"') - 400, editor.indexOf('data-ke="space-rooms"'));
  assert.match(empty, /kidEaseListingPhoto\(daycareId\)/);
  assert.match(empty, /copy\.kidEasePhoto/);
  const desk = src("src/components/host-listing-desk.tsx");
  assert.match(desk, /kidEaseListingPhoto\(daycare\.id\)/);
  assert.match(desk, /t\("deskKidEasePhoto"\)/);
  assert.match(desk, /const photos = realManagedListingPhotos\(daycare\.photos\)/);
  // Shown only: the KidEase pictures never count as uploads and no save path sends them.
  for (const file of ["src/components/listing-spaces-editor.tsx", "src/components/host-listing-desk.tsx"]) {
    assert.doesNotMatch(src(file), /saveListingPhotoListFn\(\{[^}]*kidEaseListingPhoto/);
  }
  assert.ok(KIDEASE_LISTING_PHOTOS.length > 0);
});

test("the new copy keys are in English, French and all 8 language packs", () => {
  for (const key of ["addUpToPhotos", "deskKidEasePhoto", "listingPhotosTitle"]) {
    assert.match(src("src/lib/copy-en.ts"), new RegExp(`\\b${key}: "`));
    assert.match(src("src/lib/copy-fr.ts"), new RegExp(`\\b${key}: "`));
    for (const lang of ["es", "it", "de", "pa", "ar", "zh", "yue", "tl"]) {
      const pack = JSON.parse(src(`src/lib/i18n/${lang}.json`));
      assert.ok(typeof pack[key] === "string" && pack[key].length > 0, `${lang} ${key}`);
      if (key === "addUpToPhotos") assert.match(pack[key], /\{max\}/);
    }
  }
});
