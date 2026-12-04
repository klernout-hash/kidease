// No centre shows twice (Kyle, 4 Dec 2026). Made-up centres only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
const { uniqueCentres, sameCentreKeys, planRowsOnce, withoutCentres, centreKeySet } = await import("../src/lib/same-centre.ts");

const c = (id, extra = {}) => ({ id, name: `Centre ${id}`, postalCode: `A1A ${id.padStart(3, "0").slice(-3)}`, province: "MB", ...extra });

test("rule 1: the same id never shows twice in one row", () => {
  const rows = [c("1"), c("2"), c("1"), c("3"), c("2")];
  assert.deepEqual(uniqueCentres(rows).map((r) => r.id), ["1", "2", "3"]);
});

test("rule 1: one centre under two records (same name and postal code) shows once, the live one wins", () => {
  const registry = { id: "reg-9", name: "Maple Leaf Early Learning", postalCode: "R3T 0Z9", province: "MB", live: false };
  const claimed = { id: "live-9", name: "Maple-Leaf  Early Learning ", postalCode: "r3t0z9", province: "MB", live: true, claimed: true };
  const out = uniqueCentres([c("1"), registry, c("2"), claimed]);
  assert.deepEqual(out.map((r) => r.id), ["1", "live-9", "2"], "kept in the first record's slot");
});

test("rule 1: the same licence id in one province is one centre; else the record with more real data wins", () => {
  const thin = { id: "a", name: "Sunny Kids", postalCode: "", province: "MB", licenseNumber: "LIC-0042" };
  const rich = { id: "b", name: "Sunny Kids Daycare Inc", postalCode: "", province: "MB", licenseNumber: "lic 0042", phone: "x", hours: "7-6", fromPrice: 10 };
  assert.deepEqual(uniqueCentres([thin, rich]).map((r) => r.id), ["b"]);
  const otherProvince = { ...rich, id: "c", province: "ON" };
  assert.equal(uniqueCentres([thin, otherProvince]).length, 2, "same number in two provinces is two centres");
});

test("rule 1: placeholders and missing postal codes never merge two centres", () => {
  const a = { id: "a", name: "Little Stars", postalCode: "R2", licenseNumber: "0" };
  const b = { id: "b", name: "Little Stars", postalCode: "R2", licenseNumber: "0" };
  assert.equal(uniqueCentres([a, b]).length, 2, "home daycares share an FSA and a common name; not enough to merge");
  assert.deepEqual(sameCentreKeys(a), ["id:a"]);
});

test("rule 2: each centre fills one home row; the next centre takes its place", () => {
  const pool = Array.from({ length: 10 }, (_, i) => c(String(i + 1)));
  const rows = planRowsOnce([
    { key: "first", build: (free) => free(pool).slice(0, 4) },
    { key: "second", build: (free) => free(pool).slice(0, 4) },
    { key: "third", build: (free) => free(pool).slice(0, 4) },
  ]);
  assert.deepEqual(rows.first.map((r) => r.id), ["1", "2", "3", "4"]);
  assert.deepEqual(rows.second.map((r) => r.id), ["5", "6", "7", "8"], "filled, not shortened");
  assert.deepEqual(rows.third.map((r) => r.id), ["9", "10"]);
  const all = [...rows.first, ...rows.second, ...rows.third].map((r) => r.id);
  assert.equal(new Set(all).size, all.length);
});

test("rule 2: a row left with no centres comes back empty and hides", () => {
  const pool = [c("1"), c("2")];
  const rows = planRowsOnce([
    { key: "a", build: (free) => free(pool) },
    { key: "b", build: (free) => free(pool).filter((r) => r.id === "2") },
  ]);
  assert.deepEqual(rows.b, []);
});

test("rule 2: a builder that ignores the free pool still cannot repeat a centre, even under another record", () => {
  const pool = [c("1"), c("2")];
  const twin = { ...c("1"), id: "1-copy" };
  const rows = planRowsOnce([
    { key: "a", build: () => pool },
    { key: "b", build: () => [twin, c("3")] },
  ]);
  assert.deepEqual(rows.b.map((r) => r.id), ["3"]);
});

test("withoutCentres and centreKeySet drop centres already shown", () => {
  const used = centreKeySet([c("1")]);
  assert.deepEqual(withoutCentres([c("1"), c("2"), { ...c("1"), id: "x" }], used).map((r) => r.id), ["2"]);
});

test("the home page builds every row through one pass, Recently viewed stays outside it", () => {
  const home = src("src/components/home-discovery.tsx");
  assert.match(home, /planRowsOnce<Card, string>\(\[/);
  for (const key of ["availableNow", "closest", "availableNextMonth", "fee", "infant", "toddler", "preschool", "verified", "new"]) {
    assert.match(home, new RegExp(`key: "${key}"`), key);
  }
  assert.match(home, /key: `type:\$\{kind\}`/);
  assert.match(home, /rows=\{plan\.typeRows\}/, "care-type rows come from the same pass");
  assert.doesNotMatch(home, /RecentlyViewed/);
});

test("the server keeps one record per centre where lists merge", () => {
  const server = src("src/lib/server/daycares.ts");
  assert.match(server, /uniqueCentres\(publicListings\(uniqueById\(filterByLocationLock\(ranked, lock\)\)\)\)/);
  assert.match(server, /stampPaidPlacement\(uniqueCentres\(publicListings\(claimed\.rows\)\)\)/);
  const approved = src("src/lib/server/approved-search.ts");
  assert.match(approved, /keys\.some\(\(key\) => sameCentre\.has\(key\)\)/);
});

test("every rail drops a repeated centre as a last pass", () => {
  assert.match(src("src/components/listing-rail.tsx"), /uniqueCentres\(rawItems\)/);
});

test("search, Also nearby, Recently viewed, saved and compare keep one card per centre", () => {
  assert.match(src("src/routes/search.tsx"), /const list = useMemo\(\(\) => uniqueCentres\(publicListings\(items \?\? \[\]\)\), \[items\]\);/);
  const server = src("src/lib/server/daycares.ts");
  assert.match(server, /const metroPeers = uniqueCentres\(/);
  assert.match(server, /\.filter\(\(card\) => !sameCentreKeys\(card\)\.some\(\(key\) => thisCentre\.has\(key\)\)\)/);
  assert.match(src("src/lib/recent.ts"), /return uniqueCentres\(/);
  assert.match(src("src/lib/server/family.ts"), /saved: uniqueCentres\(/);
  assert.match(src("src/routes/compare.tsx"), /const rows = uniqueCentres\(found\);/);
  assert.match(src("src/routes/index.tsx"), /uniqueCentres\(liveOnly \?/);
});
