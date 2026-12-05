import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ageGroupRows, closestRows, infantCareRows } from "../src/lib/home-rows.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

// Kyle (4 Dec 2026): a home row stays up whenever it has at least 1 centre. Never hide a row for having too few.
test("home row rules return a row with just one centre", () => {
  assert.equal(infantCareRows([{ id: "a", agesKnown: true, ageMinMonths: 3 }]).length, 1);
  assert.equal(closestRows([{ id: "a", distanceKm: 2 }]).length, 1);
  assert.equal(ageGroupRows([{ id: "a", agesKnown: true, ageMinMonths: 24, ageMaxMonths: 60 }], "preschool").length, 1);
});

test("the home page hides a row only when it has no centres", () => {
  const home = src("src/components/home-discovery.tsx");
  assert.equal((home.match(/\.filter\(\(\{ items \}\) => items\.length > 0\)/g) || []).length, 2);
  assert.doesNotMatch(home, /items\.length\s*<\s*[2-9]/);
  assert.match(src("src/components/listing-rail.tsx"), /if \(!shown\.length && !empty && !persist\) return null;/);
});
