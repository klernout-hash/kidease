import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function src(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("learning stories and child health stay inside the parent desk", () => {
  const page = src("src/routes/parent.tsx");
  const desk = src("src/components/parent-desk.tsx");
  const nav = src("src/lib/desk-nav.ts");
  assert.doesNotMatch(page, /StoriesDeskLink/);
  assert.doesNotMatch(page, /ChildHealthLog/);
  assert.match(desk, /<ChildHealthLog key=\{`\$\{user\.id\}:\$\{childHealthVersion\}`\} \/>/);
  assert.match(nav, /id: "stories"/);
  assert.match(nav, /parentStoriesNav/);
  assert.match(page, /ParentMenuFrame/);
  assert.match(page, /search.tab === "documents"/);
  assert.match(page, /search.tab === "stories"/);
});

test("phone menu can open pay, documents, tours, family, daycare notes, and alerts", () => {
  const phone = src("src/components/phone-category-menu.tsx");
  const classic = src("src/components/app-menu-screen.tsx");
  for (const marker of ["payments", "documents", "tour-calendar", "family", "centre-tools", "alerts", "stories"]) {
    assert.match(phone, new RegExp(`marker: "${marker}"`));
    assert.match(classic, new RegExp(`marker="${marker}"`));
  }
  assert.match(phone, /My family/);
  assert.doesNotMatch(phone, /NotificationBell/);
});


test("listing phone bar keeps one primary beside the fee and the status", () => {
  const page = src("src/routes/daycare.$slug.tsx");
  const start = page.indexOf('data-ke="listing-sticky-bar"');
  const bar = page.slice(start, start + 2600);
  assert.match(bar, /data-ke="listing-sticky-cta"/);
  // Approved layout, 3 Dec 2026: the bar says the fee and the status, then Message and the main
  // button. Save stays on the photo and More moved into the action card.
  assert.match(bar, /data-ke="listing-sticky-facts"/);
  assert.match(bar, /data-ke="listing-sticky-message-button"/);
  assert.doesNotMatch(bar, /SaveListingButton|ListingMoreActions/);
  assert.match(page, /more=\{\s*<ListingMoreActions>/);
  assert.doesNotMatch(bar, /ListingCtaSnippet/);
  assert.match(src("src/components/listing-parent-pack.tsx"), /data-ke="listing-availability"/);
});
