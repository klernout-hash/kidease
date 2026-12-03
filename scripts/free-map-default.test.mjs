// Scorecard 6c (3 Dec 2026): the code must never fall back to Google Maps. A lost or
// mistyped setting means the free map, so Google billing can only start on purpose.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mapProviderFromEnv, preferredMapProvider, browserGoogleMapsKey, resetMapProviderForTests } from "../src/lib/map-provider.ts";

const fake = `AIza${"UnitTestKeyValueNotReal000000"}`;

test("no setting means OpenFreeMap", () => {
  assert.equal(mapProviderFromEnv({}), "openfreemap");
  assert.equal(mapProviderFromEnv({ VITE_GOOGLE_MAPS_API_KEY: fake }), "openfreemap");
  assert.equal(mapProviderFromEnv({ VITE_MAP_PROVIDER: "" }), "openfreemap");
  assert.equal(mapProviderFromEnv({ VITE_MAP_PROVIDER: "Gooogle", VITE_GOOGLE_MAPS_API_KEY: fake }), "openfreemap");
});

test("Google needs the switch AND a key", () => {
  assert.equal(mapProviderFromEnv({ VITE_MAP_PROVIDER: "google" }), "openfreemap");
  assert.equal(mapProviderFromEnv({ VITE_MAP_PROVIDER: "google", VITE_GOOGLE_MAPS_API_KEY: "  " }), "openfreemap");
  assert.equal(mapProviderFromEnv({ VITE_MAP_PROVIDER: "google", VITE_GOOGLE_MAPS_API_KEY: fake }), "google");
  assert.equal(mapProviderFromEnv({ NEXT_PUBLIC_MAP_PROVIDER: " GOOGLE ", VITE_GOOGLE_MAPS_API_KEY: fake }), "google");
});

test("outside a Vite build (no import.meta.env) the page uses the free map and no key", () => {
  resetMapProviderForTests();
  assert.equal(preferredMapProvider(), "openfreemap");
  assert.equal(browserGoogleMapsKey(), "");
});
