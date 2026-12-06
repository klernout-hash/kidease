import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { isSearchMapServerFnPath, productionServerFnId, SEARCH_MAP_FN_ID } from "./server-fn-ids.mjs";

const route = readFileSync(new URL("../src/routes/search.tsx", import.meta.url), "utf8");
const e2e = readFileSync(new URL("./e2e-smoke.mjs", import.meta.url), "utf8");

// Since #1195 (30 Nov 2026) the laptop split map (view stays "list") never fetched its pins
// and drew an empty pin list: "0 daycares" beside a full result list.

test("one flag covers both maps: the map view and the laptop split map", () => {
  assert.match(route, /const showSplitMap = splitMap && view !== "map" && \(spanned \|\| websiteMapOpen\);\s*(?:\/\/[^\n]*\n\s*)*const mapShown = view === "map" \|\| showSplitMap;/);
  assert.equal(route.match(/const mapShown =/g)?.length, 1);
});

test("the map request gate opens whenever any map is on screen", () => {
  assert.match(route, /mapGate\.current\.select\(mapShown && mapCanSearch \? searchMapKey : ""\);/);
  assert.doesNotMatch(route, /mapGate\.current\.select\(view === "map" && mapCanSearch/);
});

test("the pin fetch effect runs for the split map and re-runs when it opens", () => {
  assert.match(route, /if \(!mapShown \|\| !mapCanSearch\) return;\s*(?:\/\/[^\n]*\n\s*)*(?:if \(fitPending\) return;\s*)?const gate = mapGate\.current;/);
  assert.doesNotMatch(route, /if \(view !== "map" \|\| !mapCanSearch\) return;/);
  assert.match(route, /\}, \[mapShown, searchMapKey, retryRequest, mapCanSearch(?:, fitPending)?\]\);/);
});

test("the split map uses the same scope as the phone map, never a forced empty pin list", () => {
  const start = route.indexOf('data-ke="search-split-map"');
  assert.ok(start > 0, "split map aside exists");
  const block = route.slice(start, route.indexOf("</aside>", start));
  assert.match(block, /<MapView\s+items=\{shownList\}\s+\{\.\.\.mapScope\}/);
  assert.doesNotMatch(block, /EMPTY_MAP_PINS/);
  assert.doesNotMatch(route, /searchPins=\{currentMapResult \? searchMapPins : EMPTY_MAP_PINS\}/);
  // Every MapView on the search page draws the scoped search result.
  const maps = route.match(/<MapView\b[\s\S]*?\/>/g) ?? [];
  assert.ok(maps.length >= 3);
  for (const map of maps) assert.match(map, /\{\.\.\.mapScope\}/);
});

test("the search map server function id matches production and dev ids", () => {
  assert.equal(SEARCH_MAP_FN_ID, productionServerFnId("src/lib/server/daycares.ts", "searchDaycareMap"));
  assert.equal(isSearchMapServerFnPath(`/_serverFn/${SEARCH_MAP_FN_ID}`), true);
  const dev = Buffer.from("src/lib/server/daycares.ts--searchDaycareMap_createServerFn_handler").toString("base64");
  assert.equal(isSearchMapServerFnPath(`/_serverFn/${encodeURIComponent(dev)}`), true);
  assert.equal(isSearchMapServerFnPath(`/_serverFn/${productionServerFnId("src/lib/server/daycares.ts", "searchDaycarePage")}`), false);
  const devPage = Buffer.from("src/lib/server/daycares.ts--searchDaycarePage_createServerFn_handler").toString("base64");
  assert.equal(isSearchMapServerFnPath(`/_serverFn/${devPage}`), false);
  assert.equal(isSearchMapServerFnPath("/search"), false);
});

test("e2e opens the laptop split map on /search?q=Winnipeg and requires a pin read", () => {
  assert.match(e2e, /async function laptopSplitMapPinsSmoke\(browser, base\)/);
  assert.match(e2e, /\/search\?q=Winnipeg%2C\+MB&look=clean/);
  assert.match(e2e, /width: 1280/);
  assert.match(e2e, /isSearchMapServerFnPath\(url\.pathname\)/);
  assert.match(e2e, /record\("laptop-split-map-pins", ok,/);
  assert.match(e2e, /await laptopSplitMapPinsSmoke\(browser, base\);/);
});
