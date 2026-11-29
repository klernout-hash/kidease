import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  defaultDistanceUnit,
  displayDistance,
  kmToMi,
  miToKm,
} from "../src/lib/units.ts";
import { isBackgroundLocationRequested } from "../src/lib/location-consent.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("distance units default to km for Canada", () => {
  it("converts km and miles", () => {
    assert.equal(kmToMi(16.09344), 10);
    assert.equal(miToKm(10), 16.1);
    assert.equal(displayDistance(25, "km"), "25");
    assert.equal(displayDistance(16.09344, "mi"), "10");
  });

  it("defaults to km on .ca including en-US browsers", () => {
    assert.equal(defaultDistanceUnit("en-CA"), "km");
    assert.equal(defaultDistanceUnit("fr-CA"), "km");
    assert.equal(defaultDistanceUnit("en"), "km");
    assert.equal(defaultDistanceUnit("en-US"), "km");
  });
});

describe("nearby uses PostGIS ST_DWithin with a catalogue fallback", () => {
  it("SQL is geography + ST_DWithin and never hardcodes a key", () => {
    const nearby = read("src/lib/server/nearby.ts");
    const neon = read("src/lib/server/catalog-neon.ts");
    const geo = read("src/lib/server/listing-geo-sql.ts");
    assert.match(geo, /st_dwithin/i);
    assert.match(geo, /st_makepoint\(\$1, \$2\)/);
    assert.match(neon, /LISTING_WITHIN_RADIUS_SQL/);
    assert.match(neon, /postgis/);
    assert.match(nearby, /NEARBY_SQL/);
    const migration = read("migrations/0011_listing_geography.sql");
    assert.match(migration, /create extension if not exists postgis/i);
    assert.match(migration, /geography\(Point, 4326\)/);
    assert.match(migration, /gist \(location\)/);
    assert.doesNotMatch(migration, /AIza[0-9A-Za-z_-]{20,}/);
  });

  it("search prefers nearbyListings and still imports from centres.json", () => {
    const search = read("src/lib/server/daycares.ts");
    const nearby = read("src/lib/server/nearby.ts");
    assert.match(search, /nearbyListings/);
    assert.match(nearby, /catalogNearFromJson/);
    assert.match(nearby, /dbSource === "neon"/);
    assert.match(nearby, /importCatalogSlice/);
    assert.match(nearby, /isNeonCatalogPreferred/);
    assert.match(nearby, /nearbyListingsDual/);
    assert.match(search, /nearbyListingsDual/);
  });

  it("PGLite skips the PostGIS migration; Neon migrate.mjs still applies it", () => {
    const db = read("src/lib/db.ts");
    const pglite = read("src/lib/server/pglite-sql.ts");
    assert.doesNotMatch(db, /import\.meta\.glob/);
    assert.match(db, /import\.meta\.env\.SSR/);
    assert.match(pglite, /import\.meta\.glob\("\/migrations\/\*\.sql"/);
    assert.match(pglite, /geography|postgis/);
    assert.match(read("scripts/migrate.mjs"), /migrations/);
  });
});

describe("Places autocomplete stays on the server key", () => {
  it("uses Photon on the server, not a Google Maps key", () => {
    const src = read("src/lib/server/google-places.ts");
    assert.match(read("src/lib/photon.ts"), /photon\.komoot\.io/);
    assert.match(src, /photonSearchUrl/);
    assert.match(src, /placesBiasOrigin/);
    assert.match(read("src/lib/photon.ts"), /countrycode/);
    assert.match(read("src/lib/photon.ts"), /CANADA_BBOX/);
    assert.doesNotMatch(src, /maps\.googleapis\.com/);
    assert.doesNotMatch(src, /process\.env\.GOOGLE_PLACES_API_KEY/);
    assert.doesNotMatch(src, /process\.env\.GOOGLE_MAPS_API_KEY/);
    assert.doesNotMatch(src, /AIza[0-9A-Za-z_-]{20,}/);
    assert.doesNotMatch(read("src/components/place-search.tsx"), /process\.env\.GOOGLE_/);
    assert.match(read("src/components/place-search.tsx"), /suggestPlacesBrowser/);
    assert.match(read("src/components/place-search.tsx"), /geocodeWithBrowser/);
    assert.doesNotMatch(read("src/lib/place-suggest.ts"), /loadGoogleMaps/);
  });

  it("search and home use PlaceSearch", () => {
    assert.match(read("src/routes/search.tsx"), /ExploreSearchBar/);
    assert.match(read("src/components/explore-search-bar.tsx"), /PlaceSearch/);
    // N-39 mockup 1: home uses the Where/When/Who pill. Its Where step asks the same
    // server-first Places lookup PlaceSearch uses, never a browser Google key.
    const home = read("src/routes/index.tsx");
    const sheet = read("src/components/mobile-search-sheet.tsx");
    const places = read("src/components/place-search.tsx");
    assert.match(home, /<MobileSearchHome/);
    assert.match(sheet, /import \{ suggestWherePlaces \} from "@\/components\/place-search"/);
    assert.match(sheet, /suggestWherePlaces\(placeQuery/);
    assert.match(places, /export function suggestWherePlaces[\s\S]*?return loadSuggestions\(q, origin\)/);
    assert.match(places, /remote = await suggestPlaces\(/);
    assert.doesNotMatch(sheet, /process\.env\.GOOGLE_|loadGoogleMaps/);
  });
});

describe("precise location is when-in-use only", () => {
  it("does not request background location", () => {
    assert.equal(isBackgroundLocationRequested("when-in-use"), false);
    assert.equal(isBackgroundLocationRequested("always"), true);
    const native = read("src/lib/native.ts");
    assert.match(native, /enableHighAccuracy: true/);
    assert.doesNotMatch(native, /watchPosition\([\s\S]*background|ACCESS_BACKGROUND_LOCATION/);
    assert.doesNotMatch(read("capacitor.config.ts"), /ACCESS_BACKGROUND_LOCATION|NSLocationAlways/);
    assert.match(read("src/components/native-boot.tsx"), /readLocationConsent/);
    assert.match(read("src/lib/use-presence.ts"), /locationConsent !== "granted"/);
    assert.match(read("src/routes/search.tsx"), /LocationConsentCard/);
  });
});

describe("dual chrome and map clustering stay in place", () => {
  it("keeps app sheet + website side-by-side and existing clusters", () => {
    const search = read("src/routes/search.tsx");
    const shell = read("src/components/shell.tsx");
    assert.match(search, /ExploreCategoryChips/);
    assert.match(shell, /<AppTabBar\b/);
    assert.match(read("src/components/app-tab-bar.tsx"), /data-channel=app/);
    assert.match(search, /ke-gutter mx-auto max-w-7xl/);
    const map = read("src/components/map-view.tsx");
    assert.match(map, /markersForMapView/);
    assert.match(map, /ke-logo-cluster/);
    assert.match(map, /ke-cluster-bubble/);
    assert.match(map, /createKidEaseMap/);
    assert.match(map, /createListingOverlay/);
    assert.doesNotMatch(map, /mapId:\s*["'`]/);
  });
});
