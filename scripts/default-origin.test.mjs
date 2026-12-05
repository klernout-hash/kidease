import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isCoarseFix,
  isTrustedAnonymousIp,
  isUntrustedAnonymousToronto,
  isUntrustedTorontoOrigin,
  originFromDeviceFix,
  originFromIpHint,
  parseIpGeoHeaders,
  placesBiasOrigin,
  PRODUCT_HOME,
  resolveAnonymousOriginFromHeaders,
  resolveDefaultSearchOrigin,
  searchOriginOrWinnipeg,
} from "../src/lib/default-origin.ts";
import { CANADA_CAMERA } from "../src/lib/canada-origin.ts";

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

describe("anonymous default origin stays Canada-wide when geo is missing", () => {
  it("falls back to a neutral Canada view with no headers", () => {
    const origin = resolveAnonymousOriginFromHeaders(null);
    assert.equal(origin.label, "");
    assert.equal(origin.source, "default");
    assert.equal(origin.lat, CANADA_CAMERA.lat);
    assert.notEqual(origin.lat, 49.8951);
  });

  it("trusts a Toronto IP because KidEase covers every province", () => {
    const hint = parseIpGeoHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "ON",
        "x-vercel-ip-city": "Toronto",
        "x-vercel-ip-latitude": "43.6532",
        "x-vercel-ip-longitude": "-79.3832",
      }),
    );
    assert.equal(isUntrustedAnonymousToronto(hint), true);
    assert.equal(isTrustedAnonymousIp(hint), true);
    const origin = originFromIpHint(hint);
    assert.equal(origin.label, "Toronto, ON");
    assert.equal(origin.source, "ip");
  });

  it("treats Ontario-only IP (no city) as the neutral Canada view", () => {
    const origin = resolveAnonymousOriginFromHeaders(
      headers({
        "cf-ipcountry": "CA",
        "cf-region-code": "ON",
      }),
    );
    assert.equal(origin.label, "");
    assert.equal(origin.source, "default");
  });

  it("trusts Manitoba IP and other specific Canadian cities", () => {
    const mb = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "MB",
        "x-vercel-ip-city": "Brandon",
      }),
    );
    assert.equal(mb.label, "Brandon, MB");
    assert.equal(mb.source, "ip");

    const van = resolveAnonymousOriginFromHeaders(
      headers({
        "cf-ipcountry": "CA",
        "cf-region-code": "BC",
        "cf-ipcity": "Vancouver",
        "cf-iplatitude": "49.2827",
        "cf-iplongitude": "-123.1207",
      }),
    );
    assert.equal(van.label, "Vancouver, BC");
    assert.equal(van.source, "ip");
  });

  it("rejects non-Canada IP", () => {
    const origin = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "US",
        "x-vercel-ip-city": "Chicago",
      }),
    );
    assert.equal(origin.label, "");
    assert.equal(origin.source, "default");
    assert.equal(origin.lat, CANADA_CAMERA.lat);
  });
});

describe("plain search falls back to Winnipeg after the user's area", () => {
  it("uses Winnipeg when nothing places the parent", () => {
    const origin = searchOriginOrWinnipeg(resolveAnonymousOriginFromHeaders(null));
    assert.equal(origin.label, "Winnipeg, MB");
    assert.equal(origin.lat, 49.8951);
    assert.equal(origin.lng, -97.1384);
    assert.equal(origin.source, "default");
  });

  it("does not treat an Edmonton city header as a Winnipeg pin", () => {
    const origin = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "MB",
        "x-vercel-ip-city": "Edmonton",
        "x-vercel-ip-latitude": "49.8951",
        "x-vercel-ip-longitude": "-97.1384",
      }),
    );
    assert.equal(origin.label, "Winnipeg, MB");
    assert.equal(origin.lat, 49.8951);
    assert.equal(origin.lng, -97.1384);
  });

  it("keeps a matching Edmonton pin when only the clock says Winnipeg", () => {
    const origin = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "AB",
        "x-vercel-ip-city": "Edmonton",
        "x-vercel-ip-latitude": "53.5461",
        "x-vercel-ip-longitude": "-113.4938",
        "x-vercel-ip-timezone": "America/Winnipeg",
      }),
    );
    assert.equal(origin.label, "Edmonton, AB");
    assert.equal(origin.source, "ip");
  });

  it("keeps a trusted Canadian city ahead of Winnipeg", () => {
    const toronto = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "ON",
        "x-vercel-ip-city": "Toronto",
        "x-vercel-ip-latitude": "43.6532",
        "x-vercel-ip-longitude": "-79.3832",
      }),
    );
    assert.equal(searchOriginOrWinnipeg(toronto).label, "Toronto, ON");
    const edmonton = resolveAnonymousOriginFromHeaders(
      headers({
        "x-vercel-ip-country": "CA",
        "x-vercel-ip-country-region": "AB",
        "x-vercel-ip-city": "Edmonton",
      }),
    );
    assert.equal(searchOriginOrWinnipeg(edmonton).label, "Edmonton, AB");
    assert.equal(searchOriginOrWinnipeg(edmonton).source, "ip");
  });
});

describe("GPS and saved origin still allow multi-city search", () => {
  it("uses precise GPS in Toronto when permitted", () => {
    const resolved = resolveDefaultSearchOrigin({
      gpsAllowed: true,
      gps: { lat: 43.66, lng: -79.39, accuracyM: 25 },
    });
    assert.equal(resolved.source, "gps");
    assert.ok(Math.abs(resolved.lat - 43.66) < 0.001);
    assert.match(resolved.label, /Toronto/);
  });

  it("uses coarse Toronto GPS when permission is granted", () => {
    assert.equal(isCoarseFix({ accuracyM: 40_000 }), true);
    const resolved = resolveDefaultSearchOrigin({
      gpsAllowed: true,
      gps: { lat: 43.6532, lng: -79.3832, accuracyM: 40_000 },
    });
    assert.match(resolved.label, /Toronto/);
    assert.equal(resolved.source, "gps");
  });

  it("keeps a Canadian SSR city and does not invent Winnipeg", () => {
    const resolved = resolveDefaultSearchOrigin({
      fallback: { lat: 43.6532, lng: -79.3832, label: "Toronto, ON" },
    });
    assert.equal(isUntrustedTorontoOrigin({ lat: 43.6532, lng: -79.3832, label: "Toronto, ON" }), false);
    assert.equal(resolved.label, "Toronto, ON");
    assert.notEqual(resolved.label, "Winnipeg, MB");
  });

  it("keeps a saved Toronto origin the parent picked; an older save gives way to the IP city", () => {
    // Saved before 3 Dec 2026 (no marker): it may be a guess, so the IP's city answers.
    const inferred = resolveDefaultSearchOrigin({
      saved: { lat: 43.6532, lng: -79.3832, label: "Toronto, ON" },
      ip: {
        country: "CA",
        region: "ON",
        city: "Toronto",
        lat: 43.6532,
        lng: -79.3832,
      },
    });
    assert.equal(inferred.label, "Toronto, ON");
    assert.equal(inferred.source, "ip");
    // With no IP city the older save is still used.
    const alone = resolveDefaultSearchOrigin({ saved: { lat: 43.6532, lng: -79.3832, label: "Toronto, ON" } });
    assert.equal(alone.label, "Toronto, ON");
    assert.equal(alone.source, "saved");

    const resolved = resolveDefaultSearchOrigin({
      saved: { lat: 43.6532, lng: -79.3832, label: "Toronto, ON", explicit: true, v: 2, chosen: true },
      ip: {
        country: "CA",
        region: "ON",
        city: "Toronto",
        lat: 43.6532,
        lng: -79.3832,
      },
    });
    assert.equal(resolved.source, "saved");
    assert.equal(resolved.label, "Toronto, ON");
  });

  it("originFromDeviceFix keeps a coarse Canadian fix", () => {
    const resolved = originFromDeviceFix({ lat: 43.65, lng: -79.38, accuracyM: 80_000 });
    assert.match(resolved.label, /Toronto/);
    assert.equal(resolved.source, "gps");
    assert.equal(originFromDeviceFix({ lat: 40.7, lng: -74 }).source, "default");
    assert.equal(originFromDeviceFix({ lat: 40.7, lng: -74 }).label, PRODUCT_HOME.label);
  });

  it("Places bias defaults to the Canada camera and keeps a Canadian origin", () => {
    assert.equal(placesBiasOrigin().lat, CANADA_CAMERA.lat);
    assert.equal(placesBiasOrigin({ lat: 51.0447, lng: -114.0719 }).lng, -114.0719);
    assert.equal(placesBiasOrigin({ lat: 40.7128, lng: -74.006 }).lat, CANADA_CAMERA.lat);
  });
});

describe("wiring keeps explicit search and documents the fallback", () => {
  it("search and home SSR loaders use the request-origin helper", () => {
    const search = read("src/routes/search.tsx");
    const home = read("src/routes/index.tsx");
    const boot = read("src/lib/search-origin.ts");
    assert.match(search, /resolveRequestSearchOrigin/);
    assert.match(search, /bootSearchOrigin\(place, boot\.origin, \{ guess: place \? autoPlaceSource\(place\) : null \}\)/);
    assert.match(search, /incoming\.q \|\| ""/);
    assert.match(search, /incoming\.city/);
    assert.match(home, /resolveRequestSearchOrigin/);
    assert.match(boot, /incomingQ/);
    assert.match(boot, /resolveLocationQuery/);
    assert.match(boot, /resolveDefaultSearchOrigin/);
    assert.match(boot, /searchOriginOrWinnipeg/);
    assert.match(search, /searchOriginOrWinnipeg/);
    assert.match(boot, /isUntrustedTorontoOrigin/);
    assert.match(boot, /shouldRequestExploreGeolocation/);
    assert.match(boot, /trustedSavedOrigin/);
    assert.match(boot, /readClientTimeZone/);
    assert.doesNotMatch(boot, /setOrigin\(WINNIPEG\)/);
  });

  it("Places stays Canada-biased without hard-bounding other cities", () => {
    const places = read("src/lib/server/google-places.ts");
    const photon = read("src/lib/photon.ts");
    assert.match(photon, /CANADA_BBOX/);
    assert.match(photon, /countrycode/);
    assert.match(places, /placesBiasOrigin/);
    assert.match(places, /photonSearchUrl/);
    assert.doesNotMatch(places, /strictbounds/);
    assert.doesNotMatch(places, /country:us/);
    assert.doesNotMatch(places, /maps\.googleapis\.com/);
  });

  it("default origin is not written as a saved choice", () => {
    const store = read("src/lib/store.ts");
    // Only a real pick (typed, chosen, or Near me) is written. A remembered place being
    // re-applied ("saved"), an IP city and the default are never written.
    assert.match(store, /const picked = originPickIsRemembered\(source, opts\);\s*if \(picked\) \{/);
    assert.doesNotMatch(store, /source === "saved"\) \{\s*const stored/);
    assert.match(read("src/lib/default-origin.ts"), /return \(source === "manual" \|\| source === "gps"\) && opts\?\.remember !== false;/);
    assert.match(read("src/components/native-boot.tsx"), /resolveDefaultSearchOrigin/);
  });
});
