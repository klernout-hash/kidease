import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  localeSuggestsManitoba,
  originFromDeviceFix,
  originFromIpHint,
  parseCfColo,
  parseIpGeoHeaders,
  PRODUCT_HOME,
  resolveAnonymousOriginFromHeaders,
  resolveDefaultSearchOrigin,
  shouldRequestExploreGeolocation,
  trustedSavedOrigin,
  visitorCountryRegion,
} from "../src/lib/default-origin.ts";
import { WINNIPEG } from "../src/lib/geo.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function headers(map) {
  return {
    get(name) {
      return map[name.toLowerCase()] ?? null;
    },
  };
}

const TORONTO_IP = {
  country: "CA",
  region: "ON",
  city: "Toronto",
  lat: 43.6532,
  lng: -79.3832,
};

const SAVED_TORONTO = { lat: 43.6532, lng: -79.3832, label: "Toronto, ON" };

/**
 * KidEase covers every province. A Canadian IP or GPS fix is a real place,
 * including Toronto. Winnipeg is never the fallback when location is unknown.
 */
describe("Canada-wide Explore never falls back to Winnipeg", () => {
  it("behind Cloudflare the host's own location headers are the server's, so they are ignored", () => {
    assert.equal(parseCfColo("8f3a2b1c0d9e8f7a-YYZ"), "YYZ");
    // Kyle, Dec 2 2026: a parent in Winnipeg was shown Vancouver. The x-vercel-ip-* headers
    // described the Cloudflare server that relayed the request, not the parent.
    const hint = parseIpGeoHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "BC",
        "x-vercel-ip-city": "Vancouver",
        "x-vercel-ip-latitude": "49.2827",
        "x-vercel-ip-longitude": "-123.1207",
        "x-vercel-ip-timezone": "America/Vancouver",
        "cf-ipcountry": "CA",
        "cf-ray": "8f3a2b1c0d9e8f7a-YVR",
      }),
    );
    assert.equal(hint?.colo, "YVR");
    assert.equal(hint?.country, "CA");
    assert.equal(hint?.city, undefined);
    assert.equal(hint?.region, undefined);
    assert.equal(hint?.lat, undefined);
    assert.equal(hint?.timeZone, undefined);
    const origin = originFromIpHint(hint);
    assert.notEqual(origin.label, "Vancouver, BC");
    assert.equal(origin.source, "default");
  });

  it("behind Cloudflare the visitor headers Cloudflare adds are the visitor's, and they win", () => {
    const hint = parseIpGeoHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "BC",
        "x-vercel-ip-city": "Vancouver",
        "x-vercel-ip-latitude": "49.2827",
        "x-vercel-ip-longitude": "-123.1207",
        "cf-ipcountry": "CA",
        "cf-region-code": "MB",
        "cf-ipcity": "Winnipeg",
        "cf-iplatitude": "49.8951",
        "cf-iplongitude": "-97.1384",
        "cf-timezone": "America/Winnipeg",
        "cf-ray": "8f3a2b1c0d9e8f7a-YVR",
      }),
    );
    assert.equal(hint?.city, "Winnipeg");
    assert.equal(hint?.region, "MB");
    assert.equal(hint?.timeZone, "America/Winnipeg");
    const origin = originFromIpHint(hint);
    assert.equal(origin.label, WINNIPEG.label);
    assert.equal(origin.source, "ip");
  });

  it("the Québec French default reads the visitor's province, not the relaying server's", () => {
    // A Winnipeg parent relayed through a Montréal Cloudflare server must not be sent to French,
    // and a Québec parent relayed through Toronto must not lose it.
    assert.deepEqual(
      visitorCountryRegion(headers({ "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "QC", "cf-ipcountry": "CA", "cf-ray": "abc-YUL" })),
      { country: "CA", region: null },
    );
    assert.deepEqual(
      visitorCountryRegion(
        headers({ "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "ON", "cf-ipcountry": "CA", "cf-region-code": "QC", "cf-ray": "abc-YYZ" }),
      ),
      { country: "CA", region: "QC" },
    );
    assert.deepEqual(visitorCountryRegion(headers({ "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "QC" })), { country: "CA", region: "QC" });
    assert.deepEqual(visitorCountryRegion(null), { country: null, region: null });
    const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(read("src/lib/locale-choice.server.ts"), /const place = visitorCountryRegion\(request\.headers\);/);
    assert.doesNotMatch(read("src/lib/locale-choice.server.ts"), /headers\.get\("x-vercel-ip/);
    assert.doesNotMatch(read("src/lib/server/fr-auth-mail.server.ts"), /headers\?\.get\("x-vercel-ip/);
  });

  it("without Cloudflare in front, the host's location headers still count", () => {
    const hint = parseIpGeoHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "ON",
        "x-vercel-ip-city": "Toronto",
        "x-vercel-ip-latitude": "43.6532",
        "x-vercel-ip-longitude": "-79.3832",
      }),
    );
    assert.equal(hint?.city, "Toronto");
    assert.equal(originFromIpHint(hint).label, "Toronto, ON");
  });

  it("SSR Toronto + YYZ edge stays Toronto even if the clock header says Winnipeg", () => {
    const origin = resolveAnonymousOriginFromHeaders(
      headers({
        "cf-ipcountry": "CA",
        "cf-region-code": "ON",
        "cf-ipcity": "Toronto",
        "cf-iplatitude": "43.6532",
        "cf-iplongitude": "-79.3832",
        "cf-timezone": "America/Winnipeg",
        "cf-ray": "abc123-YYZ",
      }),
    );
    assert.equal(origin.label, "Toronto, ON");
    assert.equal(origin.source, "ip");
    assert.notEqual(origin.label, WINNIPEG.label);
  });

  it("keeps a saved Toronto origin and prefers granted Canadian GPS", () => {
    assert.equal(trustedSavedOrigin(SAVED_TORONTO, { timeZone: "America/Winnipeg" })?.label, "Toronto, ON");
    const resolved = resolveDefaultSearchOrigin({
      saved: SAVED_TORONTO,
      ip: TORONTO_IP,
      timeZone: "America/Winnipeg",
      gpsAllowed: true,
      gps: { lat: 43.6532, lng: -79.3832, accuracyM: 8_000 },
    });
    assert.match(resolved.label, /Toronto/);
    assert.equal(resolved.source, "gps");
  });

  it("keeps explicit typed/Places Toronto even if the clock is Winnipeg", () => {
    const resolved = resolveDefaultSearchOrigin({
      saved: { ...SAVED_TORONTO, explicit: true },
      timeZone: "America/Winnipeg",
    });
    assert.equal(resolved.source, "saved");
    assert.equal(resolved.label, "Toronto, ON");
  });

  it("keeps Canadian GPS, including a coarse Toronto fix", () => {
    const coarse = originFromDeviceFix(
      { lat: 43.6532, lng: -79.3832, accuracyM: 5_000 },
      PRODUCT_HOME,
      { timeZone: "America/Winnipeg" },
    );
    assert.match(coarse.label, /Toronto/);
    assert.equal(coarse.source, "gps");

    const street = originFromDeviceFix(
      { lat: 43.66, lng: -79.39, accuracyM: 25 },
      PRODUCT_HOME,
      { timeZone: "America/Winnipeg" },
    );
    assert.equal(street.source, "gps");
    assert.match(street.label, /Toronto/);
  });

  it("trusts Manitoba IP and a saved Winnipeg origin across visits", () => {
    const mb = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "MB",
        "x-vercel-ip-city": "Winnipeg",
        "x-vercel-ip-timezone": "America/Winnipeg",
      }),
    );
    assert.equal(mb.label, "Winnipeg, MB");
    assert.equal(mb.source, "ip");

    const saved = resolveDefaultSearchOrigin({
      saved: { lat: WINNIPEG.lat, lng: WINNIPEG.lng, label: WINNIPEG.label },
      timeZone: "America/Winnipeg",
    });
    assert.equal(saved.source, "saved");
    assert.equal(saved.label, WINNIPEG.label);
  });

  it("never asks for geolocation on Explore load until the parent taps Near me", () => {
    assert.equal(trustedSavedOrigin(SAVED_TORONTO, { timeZone: "America/Winnipeg" })?.label, "Toronto, ON");
    assert.equal(
      shouldRequestExploreGeolocation({
        consent: "unset",
        savedTrusted: Boolean(trustedSavedOrigin(SAVED_TORONTO, { timeZone: "America/Winnipeg" })),
      }),
      false,
    );
    assert.equal(
      shouldRequestExploreGeolocation({
        consent: "unset",
        savedTrusted: false,
      }),
      false,
    );
    assert.equal(
      shouldRequestExploreGeolocation({
        consent: "unset",
        savedTrusted: true,
      }),
      false,
    );
    assert.equal(shouldRequestExploreGeolocation({ consent: "denied", savedTrusted: false }), false);
    assert.equal(shouldRequestExploreGeolocation({ consent: "granted", savedTrusted: true }), true);
  });

  it("wiring: persist only explicit choices, request GPS, drop inferred Toronto", () => {
    const boot = read("src/lib/search-origin.ts");
    const store = read("src/lib/store.ts");
    const search = read("src/routes/search.tsx");
    const native = read("src/components/native-boot.tsx");
    const geo = read("src/lib/geo.ts");
    assert.match(boot, /shouldRequestExploreGeolocation/);
    assert.match(boot, /getDeviceLocation/);
    assert.match(boot, /clearSavedOrigin/);
    assert.match(boot, /trustedSavedOrigin/);
    assert.match(boot, /readClientTimeZone/);
    // Only a real pick is written, always marked explicit and chosen.
    assert.match(store, /const stored: StoredOrigin = \{ \.\.\.next, explicit: true, source, chosen: true \};/);
    assert.match(search, /explicit: true/);
    assert.match(search, /writeExploreSearch\(\{ q: place.label/);
    assert.match(native, /trustedSavedOrigin/);
    assert.match(native, /clearSavedOrigin/);
    assert.match(geo, /explicit: origin.explicit === true/);
    assert.doesNotMatch(boot, /gpsAllowed = consent === "granted"/);
  });
});
