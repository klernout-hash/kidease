// A home daycare whose street is protected shows an approximate map pin. Search distance,
// the radius filter, alerts and map boxes must use that same point: a distance or an
// in-or-out answer measured to the real door lets repeated searches from different places
// walk back to it. Every place and coordinate in this file is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { approximateHomePoint, HOME_SEARCH_WIDEN_KM, homeSearchPoint } from "../src/lib/home-address-seal.ts";

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function km(a, b) {
  const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

const door = { lat: 49.9, lng: -97.1 };
const home = { id: "sample-home-7", name: "Sample Home", facilityType: "family_home", amenities: "home", ...door };
const centre = { id: "sample-centre-3", name: "Sample Centre", facilityType: "child_care_centre", ...door };

test("a protected home is measured from its map pin, not its door", () => {
  const pin = approximateHomePoint(home.id, door.lat, door.lng);
  const point = homeSearchPoint(home);
  assert.equal(point.approximate, true);
  assert.deepEqual({ lat: point.lat, lng: point.lng }, { lat: pin.lat, lng: pin.lng });
  assert.ok(km(door, point) > 0.15, "the search point is away from the door");
  assert.ok(km(door, point) <= HOME_SEARCH_WIDEN_KM, "the candidate query is widened far enough");
  const origins = [
    { lat: 49.95, lng: -97.1 },
    { lat: 49.9, lng: -97.2 },
    { lat: 49.85, lng: -97.05 },
    { lat: 49.92, lng: -96.98 },
  ];
  for (const origin of origins) {
    const shown = km(origin, point);
    assert.ok(Math.abs(shown - km(origin, pin)) < 1e-9, "same distance as to the map pin");
    assert.notEqual(Math.round(shown * 1000), Math.round(km(origin, door) * 1000), "not the distance to the door");
  }
});

test("the radius decision follows the map pin: a door inside, a pin outside, stays out", () => {
  const point = homeSearchPoint(home);
  const away = km(door, point);
  // An origin exactly as far from the door as the radius, on the far side from the pin.
  const radius = 5;
  const bearing = Math.atan2(point.lng - door.lng, point.lat - door.lat) + Math.PI;
  const origin = {
    lat: door.lat + ((radius - 0.01) / 111) * Math.cos(bearing),
    lng: door.lng + ((radius - 0.01) / (111 * Math.cos(rad(door.lat)))) * Math.sin(bearing),
  };
  assert.ok(km(origin, door) <= radius, "the door is inside");
  assert.ok(km(origin, point) > radius, `the pin is outside (moved ${away.toFixed(2)} km)`);
});

test("centres, public homes and stand-in points keep their stored point", () => {
  assert.equal(homeSearchPoint(centre).approximate, false);
  assert.equal(homeSearchPoint({ ...home, showPublicAddress: true }).approximate, false);
  assert.equal(homeSearchPoint({ ...home, id: "" }).approximate, false);
  assert.equal(homeSearchPoint({ ...home, lat: 0, lng: 0 }).approximate, false);
  assert.equal(homeSearchPoint({ ...centre, protectedHome: true }).approximate, true);
});

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("every search path uses the search point", () => {
  const daycares = read("src/lib/server/daycares.ts");
  assert.match(daycares, /stray \?\? \(isDoorPin\(d\.lat, d\.lng\) \? homeSearchPoint\(d\)/);
  assert.equal((daycares.match(/includeCardInRadius\(card, /g) || []).length, 0, "no radius check on the stored card");
  assert.ok((daycares.match(/includeCardInRadius\(searchPointCard\(card\), /g) || []).length >= 3);
  const nearby = read("src/lib/server/nearby.ts");
  assert.match(nearby, /nearbyListingsResultRaw\(origin, radius \+ HOME_SEARCH_WIDEN_KM/);
  assert.match(nearby, /nearbyListingsDualResultRaw\(originA, originB, radius \+ HOME_SEARCH_WIDEN_KM/);
  assert.match(nearby, /isAlongCommute\(originA, originB, searchPointOf\(row\)\)/);
  const alerts = read("src/lib/server/search-alerts.ts");
  assert.match(alerts, /queryCentresInRadiusRaw\(origin, radius \+ HOME_SEARCH_WIDEN_KM\)/);
  assert.match(alerts, /facility_type, show_public_address/);
  assert.match(read("src/lib/server/spot-alerts.ts"), /homeSearchPoint\(\{ \.\.\.daycare, \.\.\.stored \}\)/);
  assert.match(read("src/lib/server/area-waitlist-job.ts"), /homeSearchPoint\(\{ \.\.\.row, id: row\.daycare_id, \.\.\.stored \}\)/);
  const ncf = read("src/lib/server/need-care-fast-page.ts");
  assert.doesNotMatch(ncf, /: \{ lat: rawLat, lng: rawLng, coarse: false \}/, "Need care fast never measures to the door");
  const map = read("src/lib/server/map-pins.ts");
  assert.match(map, /keepPinsInBox\(rows\.map\(mapRowToPin\)/);
  assert.match(map, /splitMapPinsByTile\(placed, missing, zoom\)/);
});
