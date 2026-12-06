import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { KIDEASE_CARD_PHOTOS, basedOnSearchCity, cardPlaceLine, cityOfLabel, continueSearchLine, lastSearchOnDevice, monthYearLabel } from "../src/lib/home-phone.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

// Kyle, 3 Dec 2026, on the mock-up: "This is amazing and how we want the app to look like!
// Don't shift from this UI." These guards pin that layout for phones and tablets.

function phoneBlock() {
  const css = src("src/styles.css");
  const start = css.indexOf("/* ke-phone-home:start");
  const end = css.indexOf("/* ke-phone-home:end */");
  assert.ok(start > 0 && end > start, "the phone home block exists");
  return css.slice(start, end);
}

test("the search-based row only names the city the page is showing", () => {
  assert.equal(cityOfLabel("Winnipeg, MB"), "Winnipeg");
  assert.equal(cityOfLabel("R3G 0N4"), "");
  assert.equal(cityOfLabel(""), "");
  assert.equal(basedOnSearchCity("Winnipeg, MB", "Winnipeg, MB"), "Winnipeg");
  assert.equal(basedOnSearchCity("winnipeg", "Winnipeg, MB"), "Winnipeg");
  // A search for another city says nothing about the centres loaded here.
  assert.equal(basedOnSearchCity("Vancouver, BC", "Winnipeg, MB"), "");
  assert.equal(basedOnSearchCity("", "Winnipeg, MB"), "");
  assert.equal(basedOnSearchCity("Winnipeg, MB", ""), "");
});

test("the place line is the neighbourhood and city when a neighbourhood is known", () => {
  assert.equal(cardPlaceLine("St. Vital", "Winnipeg"), "St. Vital, Winnipeg");
  assert.equal(cardPlaceLine("Winnipeg", "Winnipeg"), "Winnipeg");
  assert.equal(cardPlaceLine("", "Winnipeg"), "Winnipeg");
  assert.equal(cardPlaceLine("St. Vital", ""), "St. Vital");
  assert.equal(KIDEASE_CARD_PHOTOS.length, 2);
});

test("the Continue card says only what this device remembers about the last search", () => {
  const counts = { infant: 1, toddler: 0, preschool: 0, "school-age": 0 };
  const sheet = { where: "Winnipeg, MB", from: "2027-01-04", counts, at: "2026-12-03T02:00:00.000Z" };
  const last = lastSearchOnDevice(sheet, { label: "Brandon, MB", at: "2026-12-01T00:00:00.000Z" });
  assert.deepEqual(last, { where: "Winnipeg, MB", ages: ["infant"], from: "2027-01-04" });
  assert.equal(continueSearchLine(last, ["Infant"], "en"), "Winnipeg · Infant · Jan 2027");
  assert.equal(monthYearLabel("2027-01-04", "en"), "Jan 2027");
  assert.equal(monthYearLabel("", "en"), "");
  assert.equal(monthYearLabel("soon", "en"), "");
  // The newer of the two wins; a place alone shows the place alone.
  const recent = lastSearchOnDevice(sheet, { label: "Brandon, MB", at: "2026-12-03T03:00:00.000Z" });
  assert.deepEqual(recent, { where: "Brandon, MB", ages: [], from: "" });
  assert.equal(continueSearchLine(recent, [], "en"), "Brandon");
  assert.equal(continueSearchLine(lastSearchOnDevice({ ...sheet, from: "", counts: { ...counts, infant: 0 } }, null), [], "fr"), "Winnipeg");
  assert.equal(lastSearchOnDevice(null, null), null);
  assert.equal(continueSearchLine(null, [], "en"), "");
  // A postal code is shown as typed.
  assert.equal(continueSearchLine({ where: "R3G 0N4", ages: [], from: "" }, [], "en"), "R3G 0N4");
  const card = src("src/components/resume-visit.tsx");
  assert.match(card, /lastSearchOnDevice\(readMobileSearches\(\)\[0\], readRecentSearches\(\)\[0\]\)/);
  assert.match(src("src/routes/index.tsx"), /lastSearchOnDevice\(readMobileSearches\(\)\[0\], readRecentSearches\(\)\[0\]\)\?\.where/);
});

test("everything in the phone layout stays under 900px", () => {
  const block = phoneBlock();
  const medias = block.match(/@media [^{]+\{/g) ?? [];
  assert.deepEqual(medias, ["@media (max-width: 899px) {"]);
  // The pieces that exist only for this layout are hidden everywhere else.
  assert.match(block, /\.ke-home-continue,\s*\[data-ke="home-discovery-surface"\] \.ke-home-promos,\s*\[data-ke="home-discovery-surface"\] \.ke-home-based-on \{\s*display: none;/);
});

test("search is one centred pill that says Start your search", () => {
  const block = phoneBlock();
  const sheet = src("src/components/mobile-search-sheet.tsx");
  assert.match(sheet, /data-ke="msv2-pill-start"[\s\S]*?\{filled \|\| t\("homeStartSearch"\)\}/);
  assert.match(block, /\[data-ke="msv2-home"\] > div:first-child > div:first-child \{\s*height: 56px;[^}]*border-radius: 28px;/);
  assert.match(block, /\[data-ke="msv2-pill"\] > \[data-ke="msv2-pill-start"\] \{\s*display: flex;[^}]*font-size: 16px !important;\s*font-weight: 600;/);
  assert.match(block, /\[data-ke="msv2-home-filters"\] \{\s*display: none;/);
});

test("the Continue card and the promo cards replace the blue bubble on phones", () => {
  const block = phoneBlock();
  const home = src("src/routes/index.tsx");
  assert.match(block, /\.ke-home-bubble \{\s*display: none;/);
  assert.match(home, /<HomeContinueCard \/>/);
  assert.match(home, /data-ke="home-promos"[\s\S]*?data-ke="home-promo-claim"[\s\S]*?<SmartMatchEntry promo \/>/);
  const resume = src("src/components/resume-visit.tsx");
  // Only when there is something to go back to, and only facts this device has.
  assert.match(resume, /if \(!href\) return null;[\s\S]{0,400}?return \(\s*<a href=\{href\} data-ke="home-continue"/);
  assert.match(resume, /\{place \? <span className="ke-home-continue-place">\{place\} ›<\/span> : null\}/);
  assert.match(block, /\.ke-home-continue \{\s*display: flex;[^}]*border-radius: 24px;/);
  assert.match(block, /\.ke-home-promo \{\s*display: flex;\s*flex: 0 0 min\(85vw, 332px\);[^}]*border-radius: 24px;/);
});

test("cards are 150 wide with a square photo; the search-based row is wide", () => {
  const block = phoneBlock();
  assert.match(block, /\.ke-rail--visual \.ke-rail-card \{\s*--ke-card-w: 150px;\s*contain-intrinsic-size: var\(--ke-card-w\) calc\(var\(--ke-card-w\) \+ var\(--ke-card-text\)\);/);
  assert.match(block, /\.ke-rail--visual\.ke-rail--wide \.ke-rail-card \{\s*--ke-card-w: min\(62vw, 242px\);/);
  assert.match(block, /\.ke-visual-card \{\s*min-height: calc\(100cqw \+ var\(--ke-card-text\)\);/);
  // A listing without a photo gets the same square box, so names in a row line up.
  assert.match(block, /\.ke-rail-card \.ke-photo-frame,[^{]*\.ke-rail-card \.ke-card-photo,[^{]*\.ke-rail-more \.ke-card-photo \{\s*aspect-ratio: 1 \/ 1;\s*width: 100%;\s*border-radius: 14px;/);
  assert.match(block, /\.ke-rail-card h3 \{[^}]*font-size: 15px !important;\s*font-weight: 600;\s*line-height: 19px;/);
  const home = src("src/routes/index.tsx");
  assert.match(home, /\{basedOnCity && featuredReady \? \([\s\S]*?t\("homeRowBasedOn"\)\.replace\("\{city\}", basedOnCity\)[\s\S]*?visual\s*wide\s*showFees=\{false\}/);
  assert.match(src("src/components/listing-rail.tsx"), /wide && "ke-rail--wide"/);
});

test("under the name: the place, then the distance and one green fact", () => {
  const card = src("src/components/daycare-card.tsx");
  assert.match(card, /const phonePlace = cardPlaceLine\(areaPlace, item\.city\);/);
  assert.match(card, /const phoneFact = openSpotsLine \|\| cardFeeProgram;/);
  assert.match(card, /<span data-ke="card-phone-lines" className="hidden">/);
  const block = phoneBlock();
  assert.match(block, /\[data-ke="card-area"\],[^{]*\[data-ke="card-badges"\],[^{]*\[data-ke="card-open-spots"\] \{\s*display: none;/);
  assert.match(block, /\[data-ke="card-phone-fact"\] \{\s*color: var\(--color-ok\);/);
});

test("section titles are 22px with a round arrow", () => {
  const block = phoneBlock();
  assert.match(block, /\.ke-listing-rail-title \{[^}]*font-size: 22px !important;\s*font-weight: 700;/);
  assert.match(block, /\.ke-see-all,[^{]*\.ke-listing-rail-arrow \{\s*width: 44px;[^}]*radial-gradient\(circle at center, #f7f7f7 0 18px, transparent 18\.5px\);/);
});

test("floating tabs on phones: a visitor has Explore, Saved, Profile; a parent has five", () => {
  const bar = src("src/components/app-tab-bar.tsx");
  const guest = bar.slice(bar.indexOf('{kind === "guest" && !storeTabs ? ('));
  const order = [...guest.matchAll(/marker="([a-z-]+)"/g)].map((m) => m[1]).slice(0, 3);
  // Tours and Messages never show before sign-in (Kyle, 3 Dec 2026).
  assert.deepEqual(order, ["explore", "saved", "profile"]);
  const parent = bar.slice(bar.indexOf('{kind === "parent" && !storeTabs ? ('), bar.indexOf('{kind === "guest" && !storeTabs ? ('));
  assert.deepEqual([...parent.matchAll(/marker="([a-z-]+)"/g)].map((m) => m[1]).slice(0, 5), ["explore", "saved", "bookings", "messages", "me"]);
  const block = phoneBlock();
  const css = src("src/components/app-tab-bar.css");
  const mediaQueries = css.match(/@media [^{]+\{/g) ?? [];
  assert.deepEqual(mediaQueries.filter((query) => query.includes("width <")), ["@media (width < 1024px) {"]);
  const tabs = css.match(/@media \(width < 1024px\) \{[\s\S]*?(?=\n\s*@media)/)?.[0] ?? "";
  assert.match(bar, /className="ke-floating-tabs ke-app-only /);
  assert.match(tabs, /position: fixed !important;\s*inset: auto var\(--ke-float-right\) var\(--ke-float-bottom\) var\(--ke-float-left\) !important;/);
  assert.match(tabs, /\[data-ke="app-tab-bar"\]\[data-bar\] > div \{[^}]*min-height: var\(--ke-float-height\) !important;[^}]*border: 1px solid var\(--ke-tab-line\) !important;\s*border-radius: 2\.285714rem !important;\s*background: var\(--ke-tab-glass\) !important;/);
  assert.match(tabs, /\[data-ke="app-tab"\]\[aria-current="page"\] \{\s*background: var\(--ke-tab-active\);\s*color: var\(--color-primary\);/);
  assert.match(tabs, /\[data-ke="tab-dot"\] \{[^}]*background: var\(--ke-activity-dot\);/);
  assert.match(css, /:root \{[^}]*--ke-activity-dot: #e5553b;/);
  assert.match(css, /html:is\(\[data-theme="dark"\], \[data-resolved-theme="dark"\]\) \{[^}]*--ke-activity-dot: #f08880;/);
  assert.match(tabs, /> span:last-child \{[^}]*font-size: 0\.75rem !important;[^}]*color: inherit !important;/);
  assert.match(tabs, /Roboto, sans-serif;[^}]*\}\s*html:is\([^)]*android[^)]*\)[^{}]*> span:last-child \{\s*font-size: 0\.857143rem !important;/);
  assert.match(block, /\.ke-floating-category span \{\s*color: inherit;\s*font-size: 15px !important;/);
  assert.match(bar, /kind === "guest" && !storeTabs\s*\? "grid-cols-3"/);
  assert.match(bar, /: "grid-cols-5"/);
  assert.match(tabs, /\.ke-floating-tabs \[data-ke="tab-label-wide"\],[^{]*\{\s*display: none !important;/);
  assert.match(tabs, /\.ke-floating-tabs \[data-ke="tab-label-phone"\] \{\s*display: inline !important;/);
  assert.match(bar, /data-phone-only=\{phoneOnly \? "" : undefined\}/);
  // Scrolling content clears the floating capsule. Compact pages use their own allowance.
  assert.match(tabs, /--ke-frame-tabs: calc\(var\(--ke-float-height\) \+ var\(--ke-float-bottom\) \+ 0\.571429rem\);/);
  assert.match(tabs, /padding-block-end: var\(--ke-frame-tabs\) !important;/);
  assert.match(tabs, /--ke-compact-tab-pad: calc\(5\.5rem \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(src("src/styles.css"), /\[data-ke="shell-frame"\]\[data-ke-compact\] \{[^}]*padding-bottom: var\(--ke-compact-tab-pad, 0px\);/);
  // The page title is kept for screen readers in a 1px box; the 24px gutter must not widen it.
  assert.match(block, /\.ke-gutter:not\(\.ke-desk-title\):not\(\.ke-desk-eyebrow\) \{\s*padding-left: max\(24px,/);
  assert.match(css, /--ke-float-bottom: max\(\s*calc\(var\(--ke-safe-bottom, env\(safe-area-inset-bottom, 0px\)\) - 0\.428571rem\),\s*1rem\s*\);/);
});

test("the new labels exist in all ten languages", () => {
  const keys = ["homeStartSearch", "homeContinueSearch", "homeRowBasedOn", "homePromoClaim", "homePromoClaimCta", "homePromoStart"];
  const en = src("src/lib/copy-en.ts");
  const fr = src("src/lib/copy-fr.ts");
  for (const key of keys) {
    assert.match(en, new RegExp(`\\n {4}${key}: "`));
    assert.match(fr, new RegExp(`\\n {4}${key}: "`));
  }
  assert.match(en, /homeStartSearch: "Start your search",/);
  assert.match(en, /homeRowBasedOn: "Based on your \{city\} search",/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const copy = JSON.parse(src(`src/lib/i18n/${lang}.json`));
    for (const key of keys) assert.ok(copy[key], `${lang} ${key}`);
    assert.ok(copy.homeRowBasedOn.includes("{city}"), `${lang} keeps {city}`);
  }
});
