import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { HOME_ROW_CAP, infantCareRows, newOnKidEaseRows, verifiedCentreRows } from "../src/lib/home-rows.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
const NOW = Date.parse("2026-12-02T15:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();

test("Infant care holds only centres whose confirmed ages start with infants", () => {
  const rows = [
    { id: "a", agesKnown: true, ageMinMonths: 3 },
    { id: "b", agesKnown: true, ageMinMonths: 24 },
    { id: "c", agesKnown: false, ageMinMonths: 0 },
    { id: "d", ageMinMonths: 0 },
    { id: "e", agesKnown: true, ageMinMonths: null },
  ];
  assert.deepEqual(infantCareRows(rows).map((r) => r.id), ["a"]);
});

test("Verified centres uses the same test as the Licence verified badge", () => {
  const stamp = iso(10);
  const rows = [
    { id: "ok", licenseStatus: "matched", licenseVerificationSource: "admin", licenseVerifiedAt: stamp },
    { id: "expired", licenseStatus: "expired", licenseVerificationSource: "admin", licenseVerifiedAt: stamp },
    { id: "no-stamp", licenseStatus: "matched", licenseVerificationSource: "admin", licenseVerifiedAt: null },
    { id: "registry-only", licenseStatus: "matched", licenseVerifiedAt: stamp },
    { id: "plain" },
  ];
  assert.deepEqual(verifiedCentreRows(rows).map((r) => r.id), ["ok"]);
});

test("New on KidEase is live centres that joined in the last 60 days, newest first", () => {
  const rows = [
    { id: "old", live: true, claimedAt: iso(61) },
    { id: "week", live: true, claimedAt: iso(7) },
    { id: "today", live: true, claimedAt: iso(0) },
    { id: "not-live", live: false, claimedAt: iso(2) },
    { id: "never", live: true, claimedAt: null },
    { id: "future", live: true, claimedAt: iso(-3) },
    { id: "edge", live: true, claimedAt: iso(60) },
  ];
  assert.deepEqual(newOnKidEaseRows(rows, NOW).map((r) => r.id), ["today", "week", "edge"]);
});

test("a row holds each centre once and at most 18", () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `c${i % 30}`, agesKnown: true, ageMinMonths: 6 }));
  const out = infantCareRows(many);
  assert.equal(out.length, HOME_ROW_CAP);
  assert.equal(new Set(out.map((r) => r.id)).size, HOME_ROW_CAP);
});

test("the home page shows the three rows, each only when it has centres, in every language", () => {
  const home = src("src/components/home-discovery.tsx");
  for (const key of ["homeRowInfant", "homeRowVerified", "homeRowNew"]) {
    assert.match(home, new RegExp(`title=\\{t\\("${key}"\\)\\}`), key);
    assert.match(src("src/lib/copy-en.ts"), new RegExp(`\\n    ${key}: "`));
    assert.match(src("src/lib/copy-fr.ts"), new RegExp(`\\n    ${key}: "`));
    for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
      const value = JSON.parse(src(`src/lib/i18n/${lang}.json`))[key];
      assert.ok(typeof value === "string" && value.length > 0, `${key} in ${lang}`);
    }
  }
  // ListingRail renders nothing for an empty list, so an unbacked row never shows.
  assert.match(src("src/components/listing-rail.tsx"), /if \(!shown\.length && !empty && !persist\) return null;/);
});
