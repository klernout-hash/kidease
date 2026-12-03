// Listing page: the layout Kyle approved on 3 Dec 2026 ("The listing, help and claim drafts are
// now fully approved to ship live!"). These guards pin the order of the page, the action card,
// the bottom bar and the scope of the look, so a later edit cannot quietly undo the approval.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const page = src("src/routes/daycare.$slug.tsx");
const card = src("src/components/listing-action-card.tsx");
const css = src("src/styles.css");
const block = css.slice(css.indexOf("ke-listing-look:start"), css.indexOf("ke-listing-look:end"));

test("the page reads in the approved order", () => {
  const body = page.slice(page.indexOf('id="listing-overview" className="ke-listing-sections'));
  const order = [
    "<ListingActionCard",
    'data-ke="listing-glance"',
    // About is one block shared with the page's first paint (the section itself carries data-ke="listing-about").
    "<ListingAbout ",
    'id="listing-availability-details"',
    'id="listing-fees"',
    'id="listing-licence"',
    'id="listing-reviews"',
    'id="listing-location"',
    't("similar")',
  ].map((mark) => [mark, body.indexOf(mark)]);
  for (const [mark, at] of order) assert.ok(at >= 0, `${mark} is on the page`);
  assert.match(page, /function ListingAbout\([\s\S]{0,400}<section data-ke="listing-about">/);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i - 1][1] < order[i][1], `${order[i - 1][0]} comes before ${order[i][0]}`);
});

test("section titles use the approved wording, in every language", () => {
  const keys = ["listingGlance", "listingAboutCentre", "listingOpenings", "listingFeesTitle", "listingLicenceSafety", "listingReviewsTitle", "listingWhere", "listingMessageCentre", "listingJoinWaitlist", "listingNotJoinedTitle", "listingNotJoinedBody", "listingCallCentre", "listingClaimStripTitle", "listingClaimStripBody", "listingShowAllPhotos"];
  const en = src("src/lib/copy-en.ts");
  assert.match(en, /listingGlance: "At a glance"/);
  assert.match(en, /listingLicenceSafety: "Licence and safety"/);
  assert.match(en, /listingWhere: "Where it is"/);
  for (const file of ["src/lib/copy-en.ts", "src/lib/copy-fr.ts"]) for (const key of keys) assert.match(src(file), new RegExp(` {4}${key}: "`), `${file} ${key}`);
  for (const lang of ["es", "it", "de", "tl", "pa", "zh", "yue", "ar"]) {
    const dict = JSON.parse(src(`src/lib/i18n/${lang}.json`));
    for (const key of keys) assert.ok(typeof dict[key] === "string" && dict[key].length > 1, `${lang} ${key}`);
  }
});

test("the action card only says what the listing really has", () => {
  // A status line needs a fresh, confirmed vacancy; a fee line needs a posted fee or a fee program.
  assert.match(page, /const vacancy = honestVacancy\(d\);/);
  assert.match(page, /vacancy\.kind === "open" \|\| vacancy\.kind === "waitlist"/);
  assert.match(page, /subsidy \|\| feeFromLine \? \(/);
  assert.match(page, /call=\{callHref \? /);
  assert.match(page, /website=\{siteHref \? /);
  // No invented badges, reply rates or screening claims.
  assert.doesNotMatch(page + card, /Gold Star|Rising Star|Parent Favourite|Replies to|within 24 hours/);
  // A centre that has not joined gets the honest card and the claim strip.
  assert.match(card, /listingNotJoinedTitle/);
  assert.match(card, /data-ke="listing-claim-strip"/);
  assert.match(page, /claim=\{offerClaim \? \{ id: d\.id, q: name \} : null\}/);
  // Every earlier action is still reachable: tour, message, waitlist, the second request, More, edit.
  for (const mark of ["listing-primary-cta", "listing-card-message", "listing-card-waitlist", "listing-sticky-tour"]) assert.match(card, new RegExp(`data-ke="${mark}"`));
  assert.match(page, /more=\{\s*<ListingMoreActions>\s*<ListingOverflowItems \/>/);
  assert.match(page, /edit=\{ownEdit \? <ListingEditLink \/> : null\}/);
});

test("the openings card lists only age groups with a confirmed open spot", () => {
  const openings = page.slice(page.indexOf('data-ke="listing-openings-card"') - 80, page.indexOf('data-ke="listing-openings-card"') + 700);
  assert.match(openings, /vacancy\.kind === "open" \? \(/);
  assert.match(openings, /\.filter\(\(\[, count\]\) => count > 0\)/);
});

test("the bottom bar carries the fee, the status, Message and the main button", () => {
  const start = page.indexOf('data-ke="listing-sticky-bar"');
  const bar = page.slice(start, page.indexOf("<RequestSpotSheet"));
  for (const mark of ["listing-sticky-facts", "listing-sticky-message-button", "listing-sticky-cta"]) assert.match(bar, new RegExp(`data-ke="${mark}"`));
  assert.match(bar, /data-ke=\{parentActions \? "listing-parent-actions" : undefined\}/);
});

test("the look is scoped to the listing page and sits before the clean-look rules", () => {
  assert.ok(block.length > 2000);
  assert.ok(css.indexOf("ke-listing-look:end") < css.indexOf("/* The website on a laptop or desktop (see ke-website-nav above)"));
  const selectors = block.replace(/\/\*[\s\S]*?\*\//g, "").match(/^\s*html[^{\n]*[{,]$/gm) ?? [];
  assert.ok(selectors.length > 60);
  for (const selector of selectors) assert.match(selector, /ke-listing-page|listing-sticky-bar/, selector.trim());
  // White paper is light theme only; dark mode keeps its own colours.
  assert.match(block, /html\[data-desk="1"\]:not\(\[data-resolved-theme="dark"\]\):has\(\.ke-listing-page\) \{\s*--color-bg: #ffffff;/);
  // The system font, and no extra word space with it.
  assert.match(block, /--font-sans: -apple-system, "SF Pro Text"/);
  assert.match(block, /word-spacing: normal;/);
});

test("the website layout needs a laptop with a mouse; phones and tablets keep one column and the bar", () => {
  const medias = block.match(/@media [^{]+\{/g) ?? [];
  const website = medias.filter((media) => /\(min-width: 1024px\)/.test(media));
  assert.ok(website.length >= 1);
  for (const media of website) assert.match(media, /\(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)/);
  const wide = block.slice(block.indexOf("@media (min-width: 1024px) and (hover: hover) and (pointer: fine)"));
  assert.match(wide, /grid-template-columns: minmax\(0, 1fr\) 372px !important;/);
  assert.match(wide, /\[data-ke="listing-sticky-bar"\] \{\s*display: none !important;/);
  assert.match(wide, /position: sticky;/);
  for (const line of wide.match(/^\s*html[^{\n]*[{,]$/gm) ?? []) assert.match(line, /:not\(\[data-runtime="ios"\]\):not\(\[data-runtime="android"\]\)/, line.trim());
  // Everywhere else the app tabs step aside for the page's own bar.
  assert.match(block, /@media \(max-width: 1023px\), \(hover: none\), \(pointer: coarse\) \{\s*html\[data-desk="1"\]:has\(\.ke-listing-page\[data-ke="listing-desk"\]\):has\(\[data-ke="listing-sticky-bar"\]\) \[data-ke="app-tab-bar"\]/);
});

test("live fixes: no blank band under the listing, Back and Share above the photo, green fee", () => {
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  const block = css.slice(css.indexOf("ke-listing-look:start"), css.indexOf("ke-listing-look:end"));
  // Phones and tablets: the hidden app tabs leave no room behind, and the bar sits on the bottom edge.
  assert.match(block, /:has\(\[data-ke="listing-sticky-bar"\]\) \[data-ke="shell-frame"\] \{\s*padding-bottom: 0 !important;/);
  assert.match(block, /> \[data-ke="listing-sticky-bar"\] \{\s*bottom: 0 !important;\s*margin-bottom: 0 !important;/);
  // The website: the bottom-bar spacer is gone from the listing page.
  assert.match(block, /\[data-ke="page"\]:has\(> \.ke-listing-page\[data-ke="listing-desk"\]\)::after \{\s*content: none !important;/);
  // Back and Share are painted above the photo.
  assert.match(block, /div:has\(> \[data-ke="listing-back"\]\) \{\s*z-index: 21 !important;/);
  // One fact takes the full row; four still fit four across.
  assert.match(block, /\[data-ke="listing-highlights"\] \{\s*grid-template-columns: repeat\(auto-fit, minmax\(150px, 1fr\)\) !important;/);
  // The fee program is green, as in the approved draft.
  assert.match(block, /\.ke-listing-head \[data-ke="subsidy-tag"\] \{[^}]*background: #0c7a54 !important;/);
});
