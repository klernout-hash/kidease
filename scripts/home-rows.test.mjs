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
    assert.ok(home.includes(`title: t("${key}")`), key);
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

test("Closest to you is nearest first, skips the open-spots leaders, and needs a real distance", async () => {
  const { closestRows } = await import("../src/lib/home-rows.ts");
  const rows = [
    { id: "far", distanceKm: 9 },
    { id: "lead", distanceKm: 0.2 },
    { id: "near", distanceKm: 1 },
    { id: "unknown", distanceKm: null },
    { id: "nan", distanceKm: Number.NaN },
    { id: "mid", distanceKm: 3 },
  ];
  assert.deepEqual(closestRows(rows, ["lead"]).map((r) => r.id), ["near", "mid", "far"]);
  assert.deepEqual(closestRows([{ id: "x", distanceKm: null }]), []);
});

test("the fee row holds only the CA$10 a day program; NT and YT get Reduced fees, never $10", async () => {
  const { feeProgramRows } = await import("../src/lib/home-rows.ts");
  const by = { ten: { subsidy_type: "ten" }, max: { subsidy_type: "ten_max" }, qc: { subsidy_type: "qc_965" }, red: { subsidy_type: "reduced" } };
  const rows = [
    { id: "a", province: "MB", t: "max" },
    { id: "b", province: "NL", t: "ten" },
    { id: "c", province: "QC", t: "qc" },
    { id: "d", province: "BC", t: "red" },
    { id: "e", province: "ON", t: null },
  ];
  const out = feeProgramRows(rows, (row) => (row.t ? by[row.t] : null));
  assert.equal(out.kind, "ten");
  assert.deepEqual(out.rows.map((r) => r.id), ["a", "b"]);
  const north = feeProgramRows(
    [
      { id: "n", province: "NT", t: "red" },
      { id: "y", province: "YT", t: "red" },
      { id: "bc", province: "BC", t: "red" },
    ],
    (row) => by[row.t],
  );
  assert.equal(north.kind, "reduced");
  assert.deepEqual(north.rows.map((r) => r.id), ["n", "y"]);
  assert.deepEqual(feeProgramRows([{ id: "z", province: "ON" }], () => null).rows, []);
});

test("Toddler and Preschool care use confirmed age ranges only", async () => {
  const { ageGroupRows } = await import("../src/lib/home-rows.ts");
  const rows = [
    { id: "infant-only", agesKnown: true, ageMinMonths: 0, ageMaxMonths: 18 },
    { id: "toddler", agesKnown: true, ageMinMonths: 18, ageMaxMonths: 36 },
    { id: "wide", agesKnown: true, ageMinMonths: 6, ageMaxMonths: 72 },
    { id: "pre", agesKnown: true, ageMinMonths: 36, ageMaxMonths: 60 },
    { id: "unconfirmed", agesKnown: false, ageMinMonths: 0, ageMaxMonths: 72 },
    { id: "unknown", ageMinMonths: 0, ageMaxMonths: 72 },
  ];
  assert.deepEqual(ageGroupRows(rows, "toddler").map((r) => r.id), ["toddler", "wide"]);
  assert.deepEqual(ageGroupRows(rows, "preschool").map((r) => r.id), ["wide", "pre"]);
  assert.deepEqual(ageGroupRows([], "toddler"), []);
});

test("two rows side by side never open with the same three centres", async () => {
  const { offsetSameLead } = await import("../src/lib/home-rows.ts");
  const a = [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }];
  assert.deepEqual(offsetSameLead(a, a).map((r) => r.id), ["4", "1", "2", "3"]);
  const b = [{ id: "9" }, { id: "2" }, { id: "3" }];
  assert.deepEqual(offsetSameLead(a, b).map((r) => r.id), ["9", "2", "3"]);
  assert.equal(offsetSameLead(a, a.slice(0, 3)).length, 3);
});

test("the home page shows the rows in one fixed order, each with its title in every language", () => {
  const full = src("src/components/home-discovery.tsx");
  const lead = full.slice(full.indexOf("const leadRows"), full.indexOf("const trailingRows"));
  const trailing = full.slice(full.indexOf("const trailingRows"), full.indexOf("const typeKeys"));
  const home = [lead, "<FacilityTypeRails", trailing].join("");
  assert.match(full, /leadRows\.map[\s\S]*?<FacilityTypeRails[\s\S]*?trailingRows\.map/);
  const order = ["availableNow", "homeRowClosest", "availableNextMonth", "homeRowTenDollar", "homeRowInfant", "homeRowToddler", "homeRowPreschool", "<FacilityTypeRails", "homeRowVerified", "homeRowNew"];
  let last = -1;
  for (const key of order) {
    const at = home.indexOf(key);
    assert.ok(at > last, `${key} is in order`);
    last = at;
  }
  for (const key of ["homeRowClosest", "homeRowTenDollar", "homeRowReducedFees", "homeRowToddler", "homeRowPreschool"]) {
    assert.match(src("src/lib/copy-en.ts"), new RegExp(`\\n    ${key}: "`));
    assert.match(src("src/lib/copy-fr.ts"), new RegExp(`\\n    ${key}: "`));
    for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
      const value = JSON.parse(src(`src/lib/i18n/${lang}.json`))[key];
      assert.ok(typeof value === "string" && value.length > 0, `${key} in ${lang}`);
    }
  }
  assert.doesNotMatch(src("src/lib/copy-en.ts"), /homeRowReducedFees: "[^"]*\$10/);
});
