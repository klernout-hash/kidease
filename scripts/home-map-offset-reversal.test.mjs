/**
 * A guest who can see a protected home pin must not be able to walk it back
 * to the stored door. The public map, pin detail, search payload, and coarse
 * distance point all publish the shifted coordinates and the listing id.
 *
 * These tests fail while that shift is a pure function of the listing id.
 * They pass once replaying the public source, with no server secret, misses
 * the door by more than 5 metres. The published point must stay an area, not
 * the door.
 *
 * Run:
 *   node --experimental-strip-types --test scripts/home-map-offset-reversal.test.mjs
 *
 * homeThreadPlace in src/lib/server/home-address-privacy.ts uses the same
 * offset and is not called here, because it reads the database. The map tile
 * handler in src/lib/server/map-pins.ts is the encode step below: it returns
 * encodeMapPinWire(presentPin(pin, guest)) with no auth middleware.
 */
import assert from "node:assert/strict";
import { createHmac, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  GUEST_HOME_VIEWER,
  presentMapView,
  presentPin,
  sealHomeRecords,
} from "../src/lib/home-address-seal.ts";
import { encodeMapPinWire } from "../src/lib/map-cluster.ts";
import { listingDistancePoint } from "../src/lib/ncf-point-distance.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sealSource = readFileSync(join(root, "src/lib/home-address-seal.ts"), "utf8");

const EARTH_M = 6_371_000;

/** Stored doors. Not on a 5-decimal grid, so rounding has something to hide. */
const DOORS = [
  { id: "home-wpg-1", name: "Maple Family Care", lat: 49.8951367, lng: -97.1384123, street: "123 Secret Lane", city: "Winnipeg", province: "MB", postal: "R3C 1A1" },
  { id: "home-yyz-2", name: "Harbour Family Care", lat: 43.653226, lng: -79.3831843, street: "45 Hidden Court", city: "Toronto", province: "ON", postal: "M5V 2T6" },
  { id: "home-yvr-3", name: "Cedar Home Care", lat: 49.2827291, lng: -123.1207375, street: "88 Quiet Street", city: "Vancouver", province: "BC", postal: "V6B 1A1" },
  { id: "home-yxy-4", name: "Northern Home Care", lat: 60.721187, lng: -135.056845, street: "7 Cabin Road", city: "Whitehorse", province: "YT", postal: "Y1A 2C3" },
  { id: "home-yfb-5", name: "Arctic Family Care", lat: 63.746693, lng: -68.516966, street: "2 Snow Lane", city: "Iqaluit", province: "NU", postal: "X0A 0H0" },
  { id: "home-yqb-6", name: "Fleur Familiale", lat: 46.813878, lng: -71.207981, street: "12 Rue Cachee", city: "Quebec", province: "QC", postal: "G1R 4P5" },
];

function storedPin(door) {
  return {
    id: door.id,
    slug: "family-care",
    name: door.name,
    nameFr: "",
    lat: door.lat,
    lng: door.lng,
    address: door.street,
    city: door.city,
    province: door.province,
    postalCode: door.postal,
    protectedHome: true,
    facilityType: "family_home",
    amenities: "licensed,home",
    showPublicAddress: false,
  };
}

function storedRecord(door) {
  return {
    id: door.id,
    name: door.name,
    facilityType: "family_home",
    amenities: "licensed,home",
    address: door.street,
    city: door.city,
    province: door.province,
    postalCode: door.postal,
    lat: door.lat,
    lng: door.lng,
  };
}

function metres(a, b) {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

function initialBearing(a, b) {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return Math.atan2(y, x);
}

function destination(lat, lng, offsetM, bearing) {
  const latR = (lat * Math.PI) / 180;
  const lngR = (lng * Math.PI) / 180;
  const ang = offsetM / EARTH_M;
  const lat2 = Math.asin(Math.sin(latR) * Math.cos(ang) + Math.cos(latR) * Math.sin(ang) * Math.cos(bearing));
  const lng2 =
    lngR +
    Math.atan2(
      Math.sin(bearing) * Math.sin(ang) * Math.cos(latR),
      Math.cos(ang) - Math.sin(latR) * Math.sin(lat2),
    );
  return {
    lat: (lat2 * 180) / Math.PI,
    lng: (((lng2 * 180) / Math.PI + 540) % 360) - 180,
  };
}

function extractFunction(src, name) {
  const start = src.search(new RegExp(`function ${name}\\b`));
  if (start < 0) return null;
  const paren = src.indexOf("(", start);
  let depth = 0;
  let endParen = -1;
  for (let i = paren; i < src.length; i += 1) {
    if (src[i] === "(") depth += 1;
    else if (src[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        endParen = i;
        break;
      }
    }
  }
  if (endParen < 0) return null;
  let i = endParen + 1;
  while (/\s/.test(src[i] || "")) i += 1;
  if (src[i] === ":") {
    i += 1;
    while (/\s/.test(src[i] || "")) i += 1;
    if (src[i] === "{") {
      let typed = 0;
      for (; i < src.length; i += 1) {
        if (src[i] === "{") typed += 1;
        else if (src[i] === "}") {
          typed -= 1;
          if (typed === 0) {
            i += 1;
            break;
          }
        }
      }
    } else {
      while (src[i] && src[i] !== "{") i += 1;
    }
  }
  while (/\s/.test(src[i] || "")) i += 1;
  if (src[i] !== "{") return null;
  let braces = 0;
  let end = -1;
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === "{") braces += 1;
    else if (src[j] === "}") {
      braces -= 1;
      if (braces === 0) {
        end = j;
        break;
      }
    }
  }
  if (end < 0) return null;
  const params = src.slice(paren, endParen + 1).replace(/:\s*[A-Za-z_][A-Za-z0-9_]*/g, "");
  return { source: `function ${name}${params} ${src.slice(i, end + 1)}`, body: src.slice(i, end + 1) };
}

/** Replay the offset the way a reader of this repo can, with no server secret. */
function publicOffsetFunction() {
  const needed = ["approximateHomePoint"];
  const seen = new Set();
  const chunks = [];
  const earth = sealSource.match(/const EARTH_M = [^;]+;/);
  if (earth) chunks.push(earth[0]);
  while (needed.length) {
    const name = needed.pop();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const extracted = extractFunction(sealSource, name);
    if (!extracted) continue;
    chunks.push(extracted.source);
    for (const match of extracted.body.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      const callee = match[1];
      if (["if", "for", "while", "switch", "catch", "function", "return"].includes(callee)) continue;
      if (extractFunction(sealSource, callee)) needed.push(callee);
    }
  }
  if (!seen.has("approximateHomePoint")) return null;
  const requireStub = (id) => {
    if (id === "node:crypto" || id === "crypto") return { createHmac, createHash, randomBytes };
    throw new Error(`blocked import ${id}`);
  };
  try {
    const fn = new Function(
      "createHmac",
      "createHash",
      "randomBytes",
      "require",
      `"use strict"; const process = { env: Object.create(null) };\n${chunks.join("\n")}\nreturn approximateHomePoint;`,
    )(createHmac, createHash, randomBytes, requireStub);
    const sample = fn("probe-listing", 50, -100);
    const again = fn("probe-listing", 50, -100);
    if (!sample || sample.lat !== again.lat || sample.lng !== again.lng) return null;
    if (!Number.isFinite(sample.lat) || !Number.isFinite(sample.lng)) return null;
    return fn;
  } catch {
    return null;
  }
}

function offsetUsesServerSecret() {
  const extracted = extractFunction(sealSource, "approximateHomePoint");
  const bodies = [extracted?.body || ""];
  const pending = ["approximateHomePoint"];
  const seen = new Set();
  while (pending.length) {
    const name = pending.pop();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const part = extractFunction(sealSource, name);
    if (!part) continue;
    bodies.push(part.body);
    for (const match of part.body.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      if (extractFunction(sealSource, match[1])) pending.push(match[1]);
    }
  }
  return /process\.env|globalThis\.process|createHmac|randomBytes|subtle\.digest|HOME_MAP_OFFSET|serverSecret/.test(bodies.join("\n"));
}

const offsetFn = publicOffsetFunction();

function recoverDoor(id, lat, lng) {
  if (!offsetFn) return null;
  const ref = { lat: 50, lng: -100 };
  let dest;
  try {
    dest = offsetFn(id, ref.lat, ref.lng);
  } catch {
    return null;
  }
  if (!dest || !Number.isFinite(dest.lat) || !Number.isFinite(dest.lng)) return null;
  const distanceM = metres(ref, dest);
  const bearing = initialBearing(ref, dest);
  return destination(lat, lng, distanceM, bearing + Math.PI);
}

/**
 * The published point stays off the door, and replaying the public offset
 * does not land on the door either.
 */
function assertDoorStaysHidden(label, door, published) {
  const shown = metres(published, door);
  assert.ok(shown > 100, `${label} puts ${door.id} on the door (${shown.toFixed(1)} m away)`);
  const recovered = recoverDoor(published.id, published.lat, published.lng);
  if (!recovered) {
    assert.equal(offsetUsesServerSecret(), true, `${label} offset for ${door.id} is still a pure function of the listing id`);
    return;
  }
  const leaked = metres(recovered, door);
  assert.ok(
    leaked > 5,
    `${label} recovers ${door.id} from the public pin (${leaked.toFixed(2)} m from the stored door)`,
  );
}

test("guest map wire for a protected home cannot be walked back to the door", () => {
  for (const door of DOORS) {
    const wire = encodeMapPinWire(presentPin(storedPin(door), GUEST_HOME_VIEWER));
    assert.equal(wire[0], door.id);
    assert.equal(wire.length, 5);
    assert.equal(wire[3], door.name);
    assert.ok(wire[4] >= 500 && wire[4] <= 1000);
    assert.equal(JSON.stringify(wire).includes(door.street), false);
    assertDoorStaysHidden("map wire", door, { id: wire[0], lat: wire[1], lng: wire[2] });
  }
});

test("pin detail for a guest returns the same reversible area point", () => {
  for (const door of DOORS) {
    const detail = presentPin(storedPin(door), GUEST_HOME_VIEWER);
    assert.equal(detail.address, "");
    assert.equal(detail.radiusM >= 500, true);
    assertDoorStaysHidden("pin detail", door, detail);
  }
});

test("a one-listing map cluster publishes the shifted point and the listing id", () => {
  for (const door of DOORS) {
    const pin = storedPin(door);
    const view = presentMapView(
      {
        mode: "clusters",
        clusters: [
          {
            lat: door.lat,
            lng: door.lng,
            count: 1,
            minLat: door.lat,
            maxLat: door.lat,
            minLng: door.lng,
            maxLng: door.lng,
            pin,
          },
        ],
        total: 1,
        truncated: false,
        bbox: { minLat: door.lat - 1, maxLat: door.lat + 1, minLng: door.lng - 1, maxLng: door.lng + 1 },
        zoom: 7,
      },
      GUEST_HOME_VIEWER,
    );
    const cluster = view.clusters[0];
    assert.equal(cluster.pin.id, door.id);
    assert.equal(cluster.pin.radiusM >= 500, true);
    assert.equal(cluster.lat, cluster.pin.lat);
    assert.equal(cluster.lng, cluster.pin.lng);
    assertDoorStaysHidden("cluster", door, { id: cluster.pin.id, lat: cluster.lat, lng: cluster.lng });
  }
});

test("pin-mode map view publishes a wire for every protected home", () => {
  const pins = DOORS.map(storedPin);
  const view = presentMapView(
    {
      mode: "pins",
      pins,
      total: pins.length,
      truncated: false,
      bbox: { minLat: 40, maxLat: 70, minLng: -141, maxLng: -50 },
      zoom: 10,
    },
    GUEST_HOME_VIEWER,
  );
  const wires = view.pins.map(encodeMapPinWire);
  assert.equal(wires.length, DOORS.length);
  for (let i = 0; i < DOORS.length; i += 1) {
    assert.equal(wires[i].length, 5);
    assertDoorStaysHidden("pin view", DOORS[i], { id: wires[i][0], lat: wires[i][1], lng: wires[i][2] });
  }
});

test("sealed search and listing records cannot be walked back to the door", () => {
  const sealed = sealHomeRecords(DOORS.map(storedRecord));
  assert.equal(sealed.length, DOORS.length);
  for (let i = 0; i < DOORS.length; i += 1) {
    assert.equal(sealed[i].address, "");
    assert.equal(sealed[i].addressProtected, true);
    assert.ok(sealed[i].mapRadiusM >= 500);
    assert.equal(JSON.stringify(sealed[i]).includes(DOORS[i].street), false);
    assertDoorStaysHidden("sealed record", DOORS[i], sealed[i]);
  }
});

test("a duplicate of the stored coordinates in the same payload is shifted and still reversible", () => {
  const door = DOORS[0];
  const sealed = sealHomeRecords({
    daycare: storedRecord(door),
    echo: { id: door.id, lat: door.lat, lng: door.lng, label: door.street },
  });
  assert.equal(sealed.echo.address, undefined);
  assert.equal(JSON.stringify(sealed).includes(door.street), false);
  assertDoorStaysHidden("duplicate coordinate", door, { id: door.id, lat: sealed.echo.lat, lng: sealed.echo.lng });
  assertDoorStaysHidden("sealed daycare", door, sealed.daycare);
});

test("the coarse distance point for a protected home is the same reversible shift", () => {
  for (const door of DOORS) {
    const point = listingDistancePoint({
      id: door.id,
      lat: door.lat,
      lng: door.lng,
      facilityType: "family_home",
      amenities: "licensed,home",
      showPublicAddress: false,
    });
    assert.equal(point.coarse, true);
    assertDoorStaysHidden("distance point", door, { id: door.id, lat: point.lat, lng: point.lng });
  }
});

test("opted-in homes, centres, and an unlocked parent keep the stored door", () => {
  const door = DOORS[0];
  const opted = presentPin({ ...storedPin(door), showPublicAddress: true }, GUEST_HOME_VIEWER);
  assert.equal(opted.lat, door.lat);
  assert.equal(opted.lng, door.lng);
  assert.equal(opted.address, door.street);
  assert.equal(opted.radiusM, undefined);
  assert.equal(encodeMapPinWire(opted).length, 4);

  const centre = presentPin(
    {
      ...storedPin(door),
      id: "centre-1",
      name: "Oak Child Care Centre",
      address: "500 Portage Avenue",
      lat: 49.89,
      lng: -97.14,
      protectedHome: false,
      facilityType: "child_care_centre",
      amenities: "licensed",
      showPublicAddress: false,
    },
    GUEST_HOME_VIEWER,
  );
  assert.equal(centre.lat, 49.89);
  assert.equal(centre.lng, -97.14);
  assert.equal(centre.address, "500 Portage Avenue");
  assert.equal(centre.radiusM, undefined);

  const unlocked = presentPin(storedPin(door), {
    userId: "parent-1",
    revealAll: false,
    revealIds: new Set([door.id]),
  });
  assert.equal(unlocked.lat, door.lat);
  assert.equal(unlocked.lng, door.lng);
  assert.equal(unlocked.address, door.street);

  const publicHome = sealHomeRecords({ ...storedRecord(door), showPublicAddress: true });
  assert.equal(publicHome.lat, door.lat);
  assert.equal(publicHome.address, door.street);

  const centreRecord = sealHomeRecords({
    ...storedRecord(door),
    id: "centre-1",
    facilityType: "child_care_centre",
    amenities: "licensed",
    address: "500 Portage Avenue",
  });
  assert.equal(centreRecord.lat, door.lat);
  assert.equal(centreRecord.address, "500 Portage Avenue");

  const exactDistance = listingDistancePoint({
    id: door.id,
    lat: door.lat,
    lng: door.lng,
    facilityType: "family_home",
    showPublicAddress: true,
  });
  assert.equal(exactDistance.coarse, false);
  assert.equal(exactDistance.lat, door.lat);
  assert.equal(exactDistance.lng, door.lng);
});
