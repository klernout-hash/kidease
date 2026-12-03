import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  KIDEASE_LISTING_PHOTOS,
  isOwnerUploadedPhoto,
  kidEaseListingPhoto,
  ownerUploadedPhotos,
} from "../src/lib/listing-photo.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

// Kyle, 2 and 3 Dec 2026: "Use the photos in your draft until [centres] upload theirs at least
// the app will look clean." Approved wording: a line on the listing page, and the "real photos"
// promises reworded.

test("there are ten KidEase pictures and each file is in the app", () => {
  assert.equal(KIDEASE_LISTING_PHOTOS.length, 10);
  for (const photo of KIDEASE_LISTING_PHOTOS) assert.ok(existsSync(join(root, "public", photo)), photo);
});

test("a listing always gets the same KidEase picture, and the ten are spread evenly", () => {
  assert.equal(kidEaseListingPhoto("mb-1255"), kidEaseListingPhoto("mb-1255"));
  assert.ok(KIDEASE_LISTING_PHOTOS.includes(kidEaseListingPhoto("")));
  assert.ok(KIDEASE_LISTING_PHOTOS.includes(kidEaseListingPhoto(null)));
  const counts = new Map();
  for (let i = 0; i < 1000; i += 1) {
    const photo = kidEaseListingPhoto(`mb-${i}`);
    counts.set(photo, (counts.get(photo) ?? 0) + 1);
  }
  assert.equal(counts.size, 10);
  for (const count of counts.values()) assert.ok(count > 50, `uneven spread: ${count}`);
});

test("collected photos are not the centre's own; uploads are", () => {
  // Collected: the catalogue's building photos and street views, however they are addressed.
  assert.equal(isOwnerUploadedPhoto("/photos/buildings/mb-1255.jpg"), false);
  assert.equal(isOwnerUploadedPhoto("https://media.kidease.ca/photos/buildings/mb-1255.jpg"), false);
  assert.equal(isOwnerUploadedPhoto("/img?src=%2Fphotos%2Fbuildings%2Fmb-1.jpg&w=480"), false);
  assert.equal(isOwnerUploadedPhoto("/photos/wpg/1001.jpg"), false);
  assert.equal(isOwnerUploadedPhoto("/photos/storefront-placeholder-480.webp"), false);
  assert.equal(isOwnerUploadedPhoto(""), false);
  assert.equal(isOwnerUploadedPhoto(null), false);
  // The centre's own: an upload, or the photo set a demo centre lists for itself.
  assert.equal(isOwnerUploadedPhoto("data:image/jpeg;base64,AAAA"), true);
  assert.equal(isOwnerUploadedPhoto("/photos/demo/daycare-03.webp"), true);
  assert.deepEqual(
    ownerUploadedPhotos(["/photos/buildings/a.jpg", "data:image/png;base64,BBBB", "data:image/png;base64,BBBB", null]),
    ["data:image/png;base64,BBBB"],
  );
  assert.deepEqual(ownerUploadedPhotos(undefined), []);
});

test("cards and the listing page show the centre's own photos, otherwise one KidEase picture", () => {
  const carousel = src("src/components/photo-carousel.tsx");
  assert.match(carousel, /const own = ownerUploadedPhotos\(photos\)\.filter\(\(p\) => !isFailedPhotoUrl\(p\)\);\s*if \(own\.length\) return own\.map\(cardPhotoSrc\);\s*return \[kidEaseListingPhoto\(id\)\];/);
  const listing = src("src/routes/daycare.$slug.tsx");
  assert.match(listing, /const showsKidEasePhoto = ownPhotos\.length === 0;/);
  assert.match(listing, /const gallery = showsKidEasePhoto \? cardSlides : ownPhotos;/);
  // The listing page says so in one line. Cards stay clean: no tag on the photo.
  assert.match(listing, /\{showsKidEasePhoto \? \(\s*<p [^>]*data-ke="listing-kidease-photo-note">\s*\{t\("listingKidEasePhotoNote"\)\}/);
  assert.doesNotMatch(src("src/components/daycare-card.tsx"), /listingKidEasePhotoNote|Sample photo|KidEase photo/);
  // The list sent to cards carries the centre's own first photo when it has one.
  assert.match(src("src/lib/server/daycares.ts"), /photos: \[ownerUploadedPhotos\(card\.photos\)\[0\] \?\? listingThumb\(card\.photos\)\],/);
});

test("the site no longer promises real photos of every location, in any language", () => {
  const en = src("src/lib/copy-en.ts");
  assert.match(en, /listingKidEasePhotoNote: "This centre hasn’t added its own photos yet\.",/);
  assert.match(en, /trustWhy2: "A centre’s own photos appear once the centre adds them\. Until then the listing shows a KidEase picture and says so\.",/);
  // What parents read. (Providers are still asked for a real photo of their building.)
  assert.doesNotMatch(en, /real photos of the actual locations|with a real photo of the building|real information, real photos|uses a storefront photo of the building|A photo of the building shows only when|A building photo only when the centre has one/);
  assert.match(src("src/lib/copy-fr.ts"), /listingKidEasePhotoNote: "Ce centre n’a pas encore ajouté ses propres photos\.",/);
  assert.doesNotMatch(src("src/lib/copy-fr.ts"), /vraies photos des lieux|avec une vraie photo du bâtiment|de vraies infos, de vraies photos|De vraies photos de la devanture/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const copy = JSON.parse(src(`src/lib/i18n/${lang}.json`));
    for (const key of ["listingKidEasePhotoNote", "trustWhy2", "quote1", "aboutIntro", "teamGoal", "featCentresBody", "aboutDiff2", "aboutCommit3"]) assert.ok(copy[key], `${lang} ${key}`);
  }
});
