// Kyle approved on 3 Dec 2026: "the loading version matches the real page". Before this, a
// listing opened for a second or two as a plainer page (two different buttons, a five-tab
// bar for a visitor) and then jumped to the real layout.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { protectHomeRecord } from "../src/lib/home-address-seal.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const page = read("src/routes/daycare.$slug.tsx");
const server = read("src/lib/server/daycares.ts");
const seo = read("src/lib/listing-seo.ts");
const start = page.indexOf("function ListingFirstPaint(");
const first = page.slice(start, page.indexOf("function EarlyListingActions("));
const loaded = page.slice(page.indexOf("  const d = data.daycare;"), page.indexOf("const LISTING_BAR_CLASS = "));

test("the server sends the listing itself, sealed, with whether the centre has joined", () => {
  assert.match(seo, /preview\?: Daycare \| null;/);
  assert.match(seo, /joined\?: boolean \| null;/);
  const handler = server.slice(server.indexOf("export const getListingSeo"), server.indexOf("export const getDaycaresByIds"));
  // Hidden listings are refused before anything is read for the first paint.
  assert.ok(handler.indexOf("hideListingFromPublicPage") < handler.indexOf("listingFirstPaintDaycare(found)"));
  // One seal covers the head data and the first paint, with this viewer's rights.
  assert.match(handler, /await sealPublicHomes\(\{ base: toDaycare\(found\), preview: previewDaycare \}\)/);
  assert.match(handler, /preview,\s*joined,/);
  const helper = server.slice(server.indexOf("async function listingFirstPaintDaycare"), server.indexOf("/** Slim catalogue snapshot"));
  // The same row choice as the full read, a short limit, and no guess when the database is slow.
  assert.match(helper, /d\.claimed_at is not null/);
  assert.match(helper, /rejectAfter\(1500, "listing-first-paint-timeout"\)/);
  assert.match(helper, /return \{ joined: null, daycare: stamp\(catalogue\) \};/);
  assert.match(helper, /joined: Boolean\(daycare\.live\) \|\| listingHasOwnerClaim\(daycare\)/);
});

test("the first paint is the real page's frame, pieces and order", () => {
  assert.ok(start > 0);
  assert.match(page, /if \(!data && seo\?\.preview\) \{\s*return \(\s*<ListingFirstPaint\s*d=\{seo\.preview\}\s*joined=\{seo\.joined \?\? null\}\s*slug=\{slug\}\s*onAsk=\{setQueuedAsk\}/);
  // Same frame: the look's styles and the hidden app tabs key on these.
  // While loading it is the page's main landmark (the loaded page's frame is an article).
  assert.match(first, /<main\s+data-ke="listing-desk"\s+data-first-paint="true"/);
  assert.match(first, /className="ke-listing-page ke-listing-read mx-auto min-w-0 w-full max-w-none/);
  assert.match(first, /<div className=\{LISTING_BAR_CLASS\} data-ke="listing-sticky-bar" data-first-paint="true">/);
  // Same pieces as the loaded page.
  for (const piece of ["<ListingHeroGallery", "<ListingCategoryChips", "<ListingBadges", "<ListingActionCard", "<ListingHeaderPills", "<ListingMoreActions", "<ListingAbout desc={desc} tagline={tagline} aidNote={!hasPublicFees} />", 'data-ke="listing-kidease-photo-note"', 'data-ke="listing-place-type"', 'data-ke="listing-backlink"']) {
    assert.ok(first.includes(piece), `first paint has ${piece}`);
    assert.ok(loaded.includes(piece), `loaded page has ${piece}`);
  }
  // Same section order.
  const order = ['<ListingActionCard', 'data-ke="listing-glance"', '<ListingAbout ', 'id="listing-availability-details"', 'id="listing-subsidies"', 'id="listing-licence"', 'id="listing-reviews"', 'id="listing-location"'];
  for (const where of [first, loaded]) {
    let at = -1;
    for (const mark of order) {
      const next = where.indexOf(mark, at + 1);
      assert.ok(next > at, `${mark} comes in order`);
      at = next;
    }
  }
});

test("the first paint never shows a different button than the loaded page", () => {
  // The loaded page: Request a tour once the centre has joined, otherwise Request info.
  assert.match(loaded, /const primaryLabel = tourReady \? t\("requestTour"\) : t\("requestInfo"\);/);
  assert.match(first, /const tourReady = joined === true;/);
  assert.match(first, /const primaryLabel = tourReady \? t\("requestTour"\) : t\("requestInfo"\);/);
  // The old loading buttons are not part of it.
  assert.doesNotMatch(first, /Request a spot|listing-early-spot|EarlyListingActions/);
  // Unknown is a placeholder card, not a guess.
  assert.match(first, /joined === null \? \(\s*<div className="ke-listing-action" data-ke="listing-action-card" data-joined="unknown" aria-hidden="true">/);
  // A tap made while loading is kept and runs through the loaded page's own handlers.
  assert.match(page, /type FirstPaintAsk = "tour" \| "info" \| "message" \| "save";/);
  assert.match(first, /const ask = \(kind: FirstPaintAsk\) => \(\) => onAsk\(kind\);/);
  assert.match(page, /if \(!data \|\| !queuedAsk\) return;[\s\S]{0,120}if \(kind === "message"\) onMessage\(\);\s*else if \(kind === "tour"\) onTour\(\);\s*else if \(kind === "info"\) onInfo\(\);/);
  // Save has its own sheet and state: a press on the first paint goes to the loaded page's button.
  assert.match(first, /onClickCapture=\{\(event\) => \{\s*if \(!\(event\.target as HTMLElement\)\.closest\('\[data-ke="save-listing"\]'\)\) return;\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*onAsk\("save"\);/);
  assert.match(page, /querySelectorAll<HTMLElement>\('\.ke-listing-page \[data-ke="save-listing"\]'\)/);
  // The photo viewer's state lives in the page, so it survives the swap.
  assert.match(page, /photo=\{photo\}\s*onPhoto=\{setPhoto\}\s*galleryOpen=\{galleryOpen\}\s*onGalleryOpen=\{setGalleryOpen\}/);
  // What only the full read knows is a placeholder, never made-up content.
  assert.doesNotMatch(first, /Not confirmed|Fees not confirmed/);
  assert.ok((first.match(/\{later\("h-/g) ?? []).length >= 4);
});

test("a home daycare has no street in the first paint", () => {
  // The line under "Where it is" is the loaded page's own rule.
  assert.match(first, /const whereLine = d\.addressProtected \? d\.addressPlace \|\| `\$\{d\.city\}, \$\{d\.province\}` : /);
  // Made-up address. The server seals the listing before the page gets it.
  const sealed = protectHomeRecord(
    { id: "sample-home-1", name: "Sample Home", facilityType: "family_home", amenities: ["home"], address: "12 Example Cres", city: "12 Example Cres, Sampletown", postalCode: "S0S 0S0", lat: 50.45, lng: -104.6 },
    false,
  );
  assert.equal(sealed.addressProtected, true);
  assert.equal(sealed.address, "");
  const line = sealed.addressProtected ? sealed.addressPlace || `${sealed.city}, ${sealed.province}` : "street";
  assert.ok(!line.includes("Example Cres"), line);
  assert.ok(!JSON.stringify(sealed).includes("Example Cres"));
});

test("one seal hides a home's street in both the head data and the first paint", async () => {
  const { sealHomeRecords } = await import("../src/lib/home-address-seal.ts");
  // Made-up home daycare. The description repeats the street, as some catalogue rows do.
  const row = {
    id: "sample-home-2",
    slug: "sample-home-2",
    name: "Sample Home Care",
    facilityType: "family_home",
    amenities: ["home"],
    address: "48 Example Drive",
    city: "Sampletown",
    province: "MB",
    postalCode: "R0R 0R0",
    description: "A home daycare at 48 Example Drive, Sampletown.",
    lat: 49.9,
    lng: -97.1,
  };
  const sealed = sealHomeRecords({ base: { ...row }, preview: { ...row } });
  const text = JSON.stringify(sealed);
  assert.ok(!text.includes("48 Example Drive"), "the street must not reach the page");
  assert.ok(!text.includes("R0R 0R0"), "the full postal code must not reach the page");
  assert.equal(sealed.preview.addressProtected, true);
  assert.notEqual(sealed.preview.lat, row.lat);
});
