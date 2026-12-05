// The search results page in the Explore look (Kyle, 3 Dec 2026). Same card as the home
// rows at the same scale, the picture category chips, quick filters inside Filters, and
// responsive map controls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const css = src("src/styles.css");
const search = src("src/routes/search.tsx");
const bar = src("src/components/explore-filter-bar.tsx");
const sheet = src("src/components/mobile-search-sheet.tsx");
const block = css.slice(
  css.indexOf("/* ke-search-look:start"),
  css.indexOf("/* ke-search-look:end */"),
);

test("the look is one scoped block before the clean-look rules", () => {
  assert.ok(block.length > 2000);
  assert.ok(css.indexOf("/* ke-search-look:end */") < css.indexOf("Clean look. Every rule below"));
  const selectors =
    block.replace(/\/\*[\s\S]*?\*\//g, "").match(/^(?:\s*html|\[data-ke)[^{\n]*[{,]$/gm) ?? [];
  assert.ok(selectors.length > 40);
  for (const selector of selectors)
    assert.match(selector, /search-page|search-map-float/, selector.trim());
  // White paper is light theme only.
  assert.match(
    block,
    /html\[data-desk="1"\]:not\(\[data-resolved-theme="dark"\]\):has\(\[data-ke="search-page"\]\) \{\s*--color-bg: #ffffff;/,
  );
});

test("cards follow the home rows' scale: 3 on a phone, 4, 5, 6, then 7 from 1440", () => {
  assert.match(
    block,
    /\.ke-result-stack \{\s*display: grid !important;\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) !important;/,
  );
  const steps = [
    ...block.matchAll(/@container \(min-width: (\d+)px\)[^@]*?repeat\((\d+), minmax/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(steps, [
    [560, 4],
    [860, 5],
    [1100, 6],
    [1300, 7],
    [2100, 8],
    [2362, 9],
    [600, 3],
  ]);
  // Map open on the website: two or three across beside it.
  assert.match(
    block,
    /:has\(> \[data-ke="search-split-map"\]\) \.ke-result-stack \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important;/,
  );
  // Map on a phone: full screen.
  assert.match(block, /\.ke-search-map-frame \{\s*height: calc\(100dvh - 190px/);
  assert.match(block, /\.ke-search-results \{\s*container-type: inline-size;/);
  assert.match(block, /aspect-ratio: 20 \/ 19;/);
});

test("the picture chips and Filters are reused and each viewport has a map control", () => {
  assert.match(search, /data-ke="search-chips" className="ke-home-chips ke-search-chips"/);
  assert.match(search, /<CareCategoryIcon id="all" \/>/);
  assert.match(
    search,
    /<HomeCareTypeRow compact selected=\{browseSelected\} onSelect=\{writeBrowseType\} \/>/,
  );
  assert.match(search, /renderFilterBar\(\{ showChips: false, showMap: false \}\)/);
  assert.match(
    search,
    /renderFilterBar\(\{ showFilters: false, showMap: false, className: "ke-search-sheet-quick" \}\)/,
  );
  assert.equal((search.match(/data-ke="explore-map-toggle"/g) || []).length, 1);
  assert.match(search, /data-ke="search-map-visibility"/);
  assert.match(search, /data-ke="search-sheet-fast"/);
  assert.match(bar, /showChips = true,\s*showFilters = true,\s*showMap = true,/);
  assert.match(sheet, /exploreLook \? null : \(/);
});

test("the laptop map defaults to split view and can be hidden", () => {
  assert.match(search, /const websiteMapOpen = mapOpenChoice \?\? \(mapLayout === "laptop"\);/);
  assert.match(search, /const showSplitMap = splitMap && view !== "map" && websiteMapOpen;/);
  assert.match(search, /setMapOpenChoice\(!websiteMapOpen\)/);
});

test("phones and tablets drop the logo row; the website keeps its header", () => {
  assert.match(
    block,
    /@media \(max-width: 1023px\) \{\s*html\[data-desk="1"\]:has\(\[data-ke="search-page"\]\) \.ke-site-header \{\s*display: none !important;/,
  );
});

test("the Map pill is not drawn over an empty search", () => {
  const route = readFileSync(new URL("../src/routes/search.tsx", import.meta.url), "utf8");
  assert.match(route, /!mapShown && items !== null && resultCount === 0/);
  assert.match(route, /\{canToggleMap \? \(\s*<div className="ke-search-map-float"/);
});
