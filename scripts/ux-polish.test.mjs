import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

test("empty states share the FeelPhoto-adjacent icon treatment", () => {
  const empty = src("src/components/empty-state.tsx");
  assert.match(empty, /bg-primary\/10/);
  assert.match(empty, /LucideIcon/);
  assert.match(empty, /icon: Icon = Search/);
});

test("listing rails keep 44px chevrons and allow nested hideTitle", () => {
  const rail = src("src/components/listing-rail.tsx");
  assert.match(rail, /hideTitle/);
  assert.match(rail, /className/);
  assert.match(rail, /size-11/);
  assert.match(rail, /railPrev/);
  assert.match(rail, /railNext/);
  assert.doesNotMatch(rail, /className="grid size-8 /);
});

test("parent rails drop stacked headings and show an empty state", () => {
  const rails = src("src/components/parent-desk-rails.tsx");
  assert.match(rails, /EmptyState/);
  assert.match(rails, /hideTitle/);
  assert.match(rails, /min-h-11/);
  assert.match(rails, /emptyFindCare/);
});

test("app home uses one location bar; website does not stack rails and the featured grid", () => {
  const home = src("src/routes/index.tsx");
  const appBlock = home.slice(home.indexOf("ke-app-only"));
  const webBlock = home.slice(home.indexOf("ke-web-only"), home.indexOf("ke-app-only"));
  assert.match(home, /const featuredSearch/);
  assert.match(home, /<MobileSearchHome/);
  assert.doesNotMatch(appBlock, /featuredSearch/);
  assert.doesNotMatch(appBlock, /heroCityBrowse/);
  assert.doesNotMatch(appBlock, /CITY_CHIPS/);
  assert.match(home, /setOrigin\(\{ \.\.\.place, explicit: true \}, place.source\)/);
  assert.doesNotMatch(appBlock, /locationForm/);
  assert.doesNotMatch(appBlock, /useLocation\(\)/);
  assert.doesNotMatch(home, /ParentDeskRails/);
  // The app home shows rows by category, not the map and big-card grid (Kyle, 2 Dec 2026).
  assert.match(appBlock, /<HomeDiscovery/);
  assert.doesNotMatch(appBlock, /<DeskOpenSpots/);
  assert.doesNotMatch(webBlock, /featuredSearch/);
  assert.match(home, /data-ke="home-search-hero"[\s\S]*?\{featuredSearch\}/);
  assert.doesNotMatch(webBlock, /heroCityBrowse/);
  assert.doesNotMatch(webBlock, /HomePopularCities/);
  assert.doesNotMatch(webBlock, /<HomeDiscovery/, "the rows are built once, not once per layout");
  assert.equal((home.match(/<HomeDiscovery/g) ?? []).length, 1);
  assert.match(src("src/components/home-discovery.tsx"), /FacilityTypeRails[\s\S]*items=\{shown\}[\s\S]*visual/);
  assert.doesNotMatch(webBlock, /ke-web-grid/);
  assert.doesNotMatch(home, /const locationForm/);
  assert.doesNotMatch(home, /const \[manual, setManual\]/);
  assert.match(src("src/components/mobile-search-sheet.tsx"), /PlaceSearch/);
});

test("listing nearby uses a rail; compare and missing listing use EmptyState copy", () => {
  const listing = src("src/routes/daycare.$slug.tsx");
  assert.match(listing, /ListingRail/);
  assert.match(listing, /listingMissing/);
  assert.match(listing, /listingMissingLead/);
  assert.doesNotMatch(listing, /Listing not available/);

  const compare = src("src/routes/compare.tsx");
  assert.match(compare, /EmptyState/);
  assert.match(compare, /noCompare/);
  assert.match(compare, /items.length \? \(/);

  const copy = (src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts"));
  assert.match(copy, /listingMissing: "Listing not available"/);
  assert.match(copy, /listingMissing: "Fiche indisponible"/);
  assert.match(copy, /noCompare: "Nothing to compare yet."/);
  assert.match(copy, /noCompare: "Rien à comparer pour l’instant."/);
});

test("home rows match Airbnb: two big cards on a phone, three small in Recently viewed, seven on a laptop", () => {
  const css = src("src/styles.css");
  const start = css.indexOf("/* Home rows: one sizing rule for every screen");
  assert.ok(start > 0, "the home rows block exists");
  const block = css.slice(start, css.indexOf("/* Search map sheet", start));
  // The card width comes from the row's own width, so it is right at any window size.
  assert.match(block, /container-type: inline-size/);
  assert.match(block, /--ke-card-w: calc\(\(100cqw - var\(--ke-row-gaps\) \* var\(--ke-row-gap\)\) \/ \(var\(--ke-row-n\) \+ var\(--ke-row-peek\)\)\)/);
  // Every row: 2 and a peek on a phone, then 4, 5, 6, 7 on a laptop, 8 on a big monitor or TV.
  assert.match(block, /\.ke-rail--visual \{\s*container-type: inline-size;\s*--ke-row-n: 2;\s*--ke-row-peek: 0\.12;/);
  const across = [...block.matchAll(/@media \(min-width: (\d+)px\) \{\s*\[data-ke="home-discovery-surface"\] \.ke-rail--visual \{ --ke-row-n: (\d+);/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(across, [[600, 4], [900, 5], [1100, 6], [1200, 7], [1700, 8], [2400, 10], [2900, 12]]);
  // Recently viewed is the one row of small cards on a phone: three and a peek.
  assert.match(block, /@media \(min-width: 360px\) and \(max-width: 599px\) \{\s*\[data-ke="home-discovery-surface"\] \[data-ke="recently-viewed-cards"\] \.ke-rail--visual \{ --ke-row-n: 3; --ke-row-peek: 0\.1;/);
  assert.match(block, /aspect-ratio: var\(--ke-card-photo-ratio\)/);
  assert.match(css, /--ke-card-photo-ratio: 20 \/ 19;/);
  // A clean card at every size: no shadow, a name that never splits a word, a small heart
  // that still has a 44px tap area.
  assert.match(block, /\.ke-visual-card \{\s*filter: none;/);
  assert.match(block, /h3 \{[^}]*overflow-wrap: break-word;[^}]*hyphens: manual;/);
  assert.doesNotMatch(block, /overflow-wrap: anywhere/);
  assert.match(block, /\[data-ke="save-listing"\] \{[^}]*width: 44px;[^}]*height: 44px;[^}]*background: transparent;/);
  assert.match(block, /\[data-ke="save-listing"\]::before \{[^}]*inset: 5px;/);
  // Small cards use Airbnb's small scale and drop the word pills and the city.
  assert.match(block, /@container \(max-width: 139px\) \{[\s\S]*h3 \{[^}]*font-size: 13px;/);
  assert.match(block, /@container \(max-width: 139px\) \{[\s\S]*card-spot-badge[\s\S]*card-photo-pills[\s\S]*card-licensed[\s\S]*card-area-place[^}]*display: none;/);
  assert.match(src("src/components/daycare-card.tsx"), /<span data-ke="card-area-place">\{areaPlace\} · <\/span>/);
  // Recently viewed is drawn before the other rows in both looks.
  assert.match(block, /\.ke-home-app > section > \.ke-classic-only \{\s*order: 1;/);
  assert.match(block, /\.ke-home-app > section > \[data-ke="home-rows"\] \{\s*order: 2;/);
  // The app shell keeps sideways rows on the home page; search results keep their grid.
  assert.match(block, /html\[data-channel="app"\] \[data-ke="home-discovery-surface"\] \.ke-rail--visual \{\s*display: flex;/);
});
