import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { searchCoverageCopy, searchMapCount } from "../src/lib/search-coverage.ts";

import { searchEvidence } from "../src/lib/search-evidence.ts";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const css = read("styles.css");
const spanned = css.slice(css.lastIndexOf("@media (horizontal-viewport-segments: 2)"));

test("Duo panes and the hinge come from horizontal viewport segments", () => {
  assert.match(spanned, /^@media \(horizontal-viewport-segments: 2\)/);
  for (const name of ["width 0 0", "width 1 0", "left 1 0"]) {
    assert.ok(spanned.includes(`env(viewport-segment-${name},`));
  }
  assert.match(spanned, /app-tab-bar[\s\S]*?display: none/);
  assert.match(spanned, /\.ke-tab-pad\s*\{\s*padding-bottom: 0/);
  assert.match(spanned, /home-search-hero"\]\s*\{\s*grid-area: 1 \/ 1/);
  assert.match(spanned, /home-laptop-categories"\]\s*\{\s*grid-area: 1 \/ 2/);
  assert.match(spanned, /search-split-map"\]\s*\{\s*grid-area: 1 \/ 2/);
  assert.match(spanned, /search-chip-row".*\n\s*flex: 1 1 0;\n\s*min-width: 0;/);
  assert.match(spanned, /search-chip-row".*\.w-max > a \{\s*min-width: 4\.5rem;/);
  assert.match(spanned, /listing-sticky-bar"\]\s*\{[^}]*--ke-listing-bar-width: var\(--ke-right-pane\)/);
  assert.match(read("routes/search.tsx"), /const view = spanned \? "list" : storedView/);
});

test("the listing cap and home alignment use their independent approved ranges", () => {
  assert.match(css, /@media \(max-width: 899px\) and \(max-height: 830px\) \{\s*\[data-ke="listing-gallery"\] \{\s*--ke-listing-hero-limit: 40dvh;/);
  assert.match(css, /max-height: var\(--ke-listing-hero-limit, 420px\)/);
  assert.match(css, /@media \(min-width: 600px\) and \(max-width: 899px\) \{\s*\[data-ke="home-discovery-surface"\] \[data-ke="place-prompt"\] \{\s*max-width: none;\s*\}[^{}]+home-promos[^{}]+\{[^}]+grid-template-columns: repeat\(auto-fit, minmax\(0, 1fr\)\)/);
});

test("search coaching stays eligible when the cookie banner is not rendered", () => {
  const banner = read("components/cookie-consent-banner.tsx");
  assert.match(banner, /const \[open, setOpen\] = useState\(false\)/);
  assert.match(banner, /const visible = enabled && open && \(reopened \|\| !authPage\)/);
  assert.match(banner, /<CookieBannerVisible.Provider value=\{visible\}>\s*\{visible \? <aside/);
  const coach = read("components/first-run.tsx");
  assert.match(coach, /const cookieBannerVisible = useContext\(CookieBannerVisible\)/);
  assert.match(coach, /const waitForCookies = stripLocalePrefix\(pathname\) === "\/search" && cookieBannerVisible/);
  assert.match(coach, /const showWelcome =\s*!waitForCookies/);
});

test("search coaching waits for either consent choice and measures after layout", () => {
  const banner = read("components/cookie-consent-banner.tsx");
  assert.match(banner, /finally \{\s*setSaving\(false\);\s*setOpen\(false\);/);
  assert.match(banner, /data-ke="cookie-essential".*choose\("denied"\)/);
  assert.match(banner, /data-ke="cookie-allow".*choose\("granted"\)/);
  const coach = read("components/first-run.tsx");
  assert.match(coach, /stripLocalePrefix\(pathname\) === "\/search" && cookieBannerVisible/);
  assert.match(coach, /const showWelcome =\s*!waitForCookies/);
  assert.match(coach, /const showTour =\s*!waitForCookies/);
  assert.match(coach, /requestAnimationFrame\(\(\) => \{\s*frame = requestAnimationFrame\(measure\);/);
  assert.match(coach, /new ResizeObserver\(scheduleMeasure\)/);
  const anchor = read("lib/first-run.ts");
  assert.match(anchor, /SEARCH_WHERE_ANCHOR.*data-tour="search-where"/);
  const searchSheet = read("components/mobile-search-sheet.tsx");
  for (const marker of ["msv2-summary", "msv2-pill"]) {
    assert.match(searchSheet, new RegExp(`data-ke="${marker}"[^>]*data-tour="search-where"`));
  }
});

test("the map header uses localized result counts while scoped pins load and after they arrive", () => {
  const search = read("routes/search.tsx");
  const header = search.slice(search.indexOf("const mapStatus"), search.indexOf("const parentFilters"));
  assert.doesNotMatch(header, /mapLoading/);
  assert.match(header, /searchCoverageCopy\(resultEvidence, locale\).count\(resultTotal\)/);
  assert.match(header, /searchMapCount\(/);
  const evidence = searchEvidence({ status: "complete", source: "primary" });
  assert.equal(searchCoverageCopy(evidence, "en").count(1), "1 licensed centre");
  assert.equal(searchCoverageCopy(evidence, "fr").count(2), "2 centres permis");
  assert.equal(searchMapCount(1, 2, evidence, "en"), "1 mapped · 2 licensed centres");
  assert.equal(searchMapCount(2, 2, evidence, "fr"), "2 centres sur la carte · 2 centres permis");
});

test("the back button is 44px square, fee targets extend and the clipped Change control is unfocusable", () => {
  assert.match(read("components/mobile-search-sheet.tsx"), /data-ke="msv2-back"\s+className="[^"]*shrink-0/);
  assert.match(css, /\[data-ke="msv2-back"\] \{\s*width: 44px;\s*height: 44px;/);
  assert.doesNotMatch(css, /\[data-ke="msv2-back"\][^{}]*\{[^}]*width: 32px/);
  assert.match(css, /button\[data-ke="card-fee-pill"\]::after\s*\{[^}]*height: 44px;[^}]*translateY\(-50%\)/);
  assert.match(css, /@media \(max-width: 899px\) \{[^@]*?clip-path: inset\(50%\);[^@]*?\[data-ke="home-eyebrow"\] \[data-ke="place-change"\] \{\s*visibility: hidden;/);
});
