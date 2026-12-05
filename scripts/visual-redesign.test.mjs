import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { homeLandPath, shouldHoldHomeDiscovery } from "../src/lib/desks.ts";

const root = new URL("..", import.meta.url);

function src(path) {
  return readFileSync(new URL(path, root), "utf8");
}

test("launch hold hides discovery only while a role desk is still resolving", () => {
  assert.equal(homeLandPath({ role: "government" }), "/gov");
  assert.equal(homeLandPath({ role: "parent" }), null);
  assert.equal(
    shouldHoldHomeDiscovery({
      pending: true,
      signedIn: false,
      remembered: "provider",
    }),
    true,
  );
  assert.equal(
    shouldHoldHomeDiscovery({
      pending: false,
      signedIn: true,
      role: "provider",
      remembered: "provider",
    }),
    true,
  );
  assert.equal(
    shouldHoldHomeDiscovery({
      pending: false,
      signedIn: false,
      remembered: "provider",
    }),
    false,
  );
  assert.equal(
    shouldHoldHomeDiscovery({
      pending: true,
      signedIn: true,
      role: "parent",
    }),
    false,
  );
  assert.equal(
    shouldHoldHomeDiscovery({
      pending: false,
      signedIn: true,
      role: null,
    }),
    true,
  );
  assert.equal(
    shouldHoldHomeDiscovery({
      landed: true,
      pending: true,
      signedIn: true,
      role: "provider",
    }),
    false,
  );
  assert.equal(
    shouldHoldHomeDiscovery({
      guestView: true,
      pending: false,
      signedIn: true,
      role: "provider",
    }),
    false,
  );
  assert.match(src("src/routes/index.tsx"), /data-ke="launch-shell"/);
  assert.match(src("src/routes/index.tsx"), /data-ke="home-discovery-surface"/);
  assert.match(src("src/routes/__root.tsx"), /data-ke-launch-hold/);
  assert.doesNotMatch(src("src/routes/index.tsx"), /homeLandPath/);
  assert.doesNotMatch(src("src/routes/__root.tsx"), /launch-hold-boot/);
  assert.doesNotMatch(src("src/components/app-tab-bar.tsx"), /AirbnbDeskPill/);
});

test("guest visual cards use the compact photo layout and one details action", () => {
  const card = src("src/components/daycare-card.tsx");
  assert.match(card, /data-ke="visual-card"/);
  assert.match(card, /className="ke-card-photo"/);
  assert.match(src("src/styles.css"), /--ke-card-photo-ratio:\s*20 \/ 19;/);
  assert.match(card, /data-ke="card-view-details"/);
  assert.doesNotMatch(card, /w-full items-center justify-center whitespace-normal rounded-md bg-primary/);
  assert.doesNotMatch(card, /rounded-\[14px\]/);
  assert.match(card, /data-ke="card-live-pill"/);
  assert.match(card, /SubsidyPill/);
  assert.match(card, /publicBrowseClaim/);
  assert.doesNotMatch(card, /ClaimListingCta/);
  assert.match(card, /data-ke="card-age-range"/);
  assert.doesNotMatch(card, /Provincial fee cap · eligibility varies/);
  assert.doesNotMatch(card, /data-ke="card-source"/);
  assert.doesNotMatch(card, /Availability not confirmed/);
  const visual = card.slice(card.indexOf('presentation === "visual"'), card.indexOf("return (\n    <article data-slug"));
  assert.match(visual, /data-ke="card-view-details"/);
  assert.match(visual, /showLivePill=\{showLivePill\}/);
  assert.doesNotMatch(visual, /card-book-tour|card-request-info|card-join-waitlist/);
  assert.match(src("src/routes/daycare.$slug.tsx"), /claimFreeListing|ClaimListingCta/);
});

test("guest detail drops the dominant claim, repeated unknown table, and floating role pill", () => {
  const page = src("src/routes/daycare.$slug.tsx");
  assert.match(page, /data-ke="fees-and-support"/);
  assert.match(page, /t\("listingFeesTitle"\)/);
  const secondary = page.slice(page.indexOf("function ListingOverflowItems"), page.indexOf("function DirectionsButton"));
  assert.match(secondary, /offerClaim \? \(/);
  assert.match(secondary, /to="\/claim"/);
  assert.match(secondary, /claimFreeListing/);
  assert.match(page, /<ListingMoreActions>/);
  assert.doesNotMatch(page, /data-ke="listing-claim-button"/);
  assert.match(page, /compact/);
  assert.match(page, /hidden flex-wrap/);
  assert.match(src("src/components/listing-parent-pack.tsx"), /data-ke="programs-unknown-once"/);
  assert.match(src("src/components/inspection-trust-card.tsx"), /data-compact="1"/);
  assert.match(src("src/styles.css"), /display: none !important/);
});

test("provider editor is photo-led with a published preview", () => {
  const editor = src("src/components/host-listing-desk.tsx");
  assert.match(editor, /data-ke="host-cover"/);
  assert.match(editor, /data-ke="host-cover-empty"/);
  assert.match(editor, /data-ke="desk-kidease-photo"/);
  assert.match(editor, /t\("deskKidEasePhoto"\)/);
  assert.match(editor, /copy\.listed/);
  assert.match(src("src/lib/host-listing-copy.ts"), /listed: "Listed"/);
  assert.match(editor, /Preview published listing/);
  assert.match(editor, /Manage photos/);
  assert.match(editor, /data-ke="host-section-card"/);
  assert.match(editor, /data-ke="host-section-group"/);
  assert.match(editor, /Registry facts stay locked/);
  assert.match(editor, /not a draft/);
  const fields = src("src/components/provider-parent-fields.tsx");
  assert.match(src("src/components/meals-editor.tsx"), /data-ke="editor-meals"/);
  assert.match(fields, /data-ke="editor-amenities"/);
  assert.match(fields, /Leave blank if unknown/);
  assert.doesNotMatch(fields, /part === "meals" \? DESK_AMENITIES/);
  assert.match(src("src/components/provider-listing-forms.tsx"), /data-ke="photo-tour-preview"/);
  assert.match(src("src/components/gov/gov-login.tsx"), /forgot-password\?from=gov/);
  assert.match(src("src/components/gov/gov-frame.tsx"), /data-ke="gov-task"/);
  assert.match(src("src/components/gov/gov-dashboard.tsx"), /data-ke="gov-expiries"/);
  assert.match(src("src/lib/server/gov-portal.ts"), /cannot widen/);
  assert.match(src("src/lib/server/gov-portal.ts"), /province: actor\.province/);
  assert.match(src("src/lib/desks.ts"), /kidease-session-hint/);
  assert.doesNotMatch(src("src/routes/__root.tsx"), /kidease-session-hint/);
});

test("tablet editor photo previews stay within the stack frame", () => {
  const editor = src("src/components/host-listing-desk.tsx");
  const stack = editor.slice(editor.indexOf('data-ke="photo-tour-stack"'), editor.indexOf('data-ke="photo-tour-count"'));
  assert.match(stack, /top:.*bottom:/);
  assert.match(stack, /h-full w-full rounded-2xl object-cover/);
});
