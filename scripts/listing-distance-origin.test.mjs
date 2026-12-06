import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CANADA_CAMERA } from "../src/lib/canada-origin.ts";
import { doorDistanceKm } from "../src/lib/card-distance.ts";
import { parentDistanceLabel } from "../src/lib/distance-label.ts";
import { isTrustedListingDistanceOrigin } from "../src/lib/listing-distance-origin.ts";

const listing = { lat: 49.9, lng: -97.15 };
const parent = { lat: 49.814, lng: -97.15 };

function labelFrom(origin, source, chosen = false, formatting = {}) {
  const trusted = isTrustedListingDistanceOrigin(origin, source, chosen);
  return parentDistanceLabel({
    km: trusted ? doorDistanceKm(origin, listing) : null,
    away: "km away",
    show: trusted,
    ...formatting,
  });
}

test("a direct listing load hides distance without a known parent origin", () => {
  assert.ok(doorDistanceKm(CANADA_CAMERA, listing) > 900);
  assert.equal(labelFrom(CANADA_CAMERA, null), "");
});

test("listing distance rejects defaults, IP guesses and unverified saved places", () => {
  const oldPlace = { lat: 53.54, lng: -113.49 };
  assert.equal(labelFrom(CANADA_CAMERA, "default"), "");
  assert.equal(labelFrom(CANADA_CAMERA, "gps"), "");
  assert.equal(labelFrom(parent, "default"), "");
  assert.equal(labelFrom(parent, "ip"), "");
  assert.equal(labelFrom(oldPlace, "saved"), "");
  assert.equal(labelFrom(oldPlace, "manual"), "");
});

test("listing distance uses device fixes and verified choices with existing locale and privacy formatting", () => {
  assert.equal(labelFrom(parent, "gps"), "9.6 km away");
  assert.equal(labelFrom(parent, "manual", true), "9.6 km away");
  assert.equal(labelFrom(parent, "saved", true), "9.6 km away");
  assert.equal(labelFrom(parent, "gps", false, { locale: "fr", away: "à {n} km" }), "à 9,6 km");
  assert.equal(labelFrom(parent, "gps", false, { approximate: true, about: "about {n} km" }), "about 10 km");
});

test("the shared listing route gates the distance calculation, match score and label on trust", () => {
  const route = readFileSync(new URL("../src/routes/daycare.$slug.tsx", import.meta.url), "utf8");
  assert.match(route, /const trusted = located && origin\.trustedForListingDistance/);
  assert.match(route, /const km = trusted \? doorDistanceKm/);
  assert.match(route, /distanceKnown: trusted/);
  assert.match(route, /show: trusted/);
});
