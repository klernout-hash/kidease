// The claim page searches the whole catalogue (about 37,000 listings) on every keystroke
// and gives up after 6 seconds. On 3 Dec 2026 production took 8.5 to 13.6 seconds per
// search, so every claim search ended in "We couldn't search for your centre". The cause:
// the city-neighbourhood lookup was rebuilt for every listing instead of once per search.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { claimCityKeys, claimCityScore, claimListingScore } from "../src/lib/claim-search.ts";
import { CITIES } from "../src/lib/geo.ts";

const cities = CITIES.map((c) => c.label.split(",")[0]);
const rows = Array.from({ length: 37000 }, (_, i) => ({
  id: `mb-${i}`,
  name: i % 500 === 0 ? `Maple Grove Early Learning ${i}` : `Little Learners ${i} Child Care`,
  address: `${i} Main St`,
  postalCode: "R3C 0A1",
  licenseNumber: String(100000 + i),
  city: cities[i % cities.length],
}));

test("a claim search over the whole catalogue finishes well inside the 6 second limit", () => {
  for (const q of ["maple", "winnipeg", "sunny", "st vital", "R3C"]) {
    const started = performance.now();
    let hits = 0;
    for (const row of rows) if (claimListingScore(q, row)) hits += 1;
    const ms = performance.now() - started;
    assert.ok(ms < 1500, `"${q}" took ${Math.round(ms)}ms for ${rows.length} listings (${hits} hits)`);
  }
});

test("the city lookup gives the same answer on the first call and on later calls", () => {
  for (const q of ["Winnipeg", "winnipeg", "St. Vital", "montréal", "Vancouver", "zz", "regina"]) {
    const first = claimCityKeys(q);
    const again = claimCityKeys(q);
    assert.deepEqual(again, first);
  }
  assert.ok(claimCityKeys("winnipeg").length > 1, "Winnipeg still brings its neighbourhoods");
  assert.equal(claimCityScore("winnipeg", "Winnipeg"), 60);
  assert.equal(claimCityScore("winnipeg", "St. Vital"), 55);
  assert.equal(claimListingScore("maple", { id: "mb-1", name: "Maple Grove Early Learning", city: "Winnipeg" }), 100);
});

test("the lookup is worked out once per query, not once per listing", () => {
  const source = readFileSync(new URL("../src/lib/claim-search.ts", import.meta.url), "utf8");
  assert.match(source, /cityKeysByQuery\.get\(q\)/);
  assert.match(source, /cityPlaceCache \?\?=/);
});
