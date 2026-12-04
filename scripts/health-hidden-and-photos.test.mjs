// Scorecard 3a + 5 (3 Dec 2026): health shows hidden listings by reason, and the photo
// count only counts photos the centre uploaded itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CATALOG_COUNT_SQL, HIDDEN_LISTING_COUNT_SQL, OWNER_UPLOADED_PHOTO_SQL, hiddenCountsFromRows } from "../src/lib/catalog-counts.ts";

test("hidden listings are counted by reason, duplicates folded together, nothing personal", () => {
  assert.match(HIDDEN_LISTING_COUNT_SQL, /from listing_suppression/);
  assert.match(HIDDEN_LISTING_COUNT_SQL, /where lifted_at is null/);
  assert.match(HIDDEN_LISTING_COUNT_SQL, /like 'duplicate_of:%' then 'duplicate'/);
  assert.doesNotMatch(HIDDEN_LISTING_COUNT_SQL, /listing_id|note|decided_by|lifted_by/);
  assert.deepEqual(
    hiddenCountsFromRows([
      { reason: "duplicate", n: 214 },
      { reason: "non_registry_source", n: 267 },
      { reason: "closed_or_historic", n: 6 },
      { reason: "not_childcare", n: 1 },
      { reason: "bad reason!", n: 9 },
    ]),
    { total: 488, byReason: { duplicate: 214, non_registry_source: 267, closed_or_historic: 6, not_childcare: 1 } },
  );
  assert.equal(hiddenCountsFromRows(null), null);
});

test("the photo count no longer counts collected building photos or KidEase pictures", () => {
  assert.match(CATALOG_COUNT_SQL, /photos_confirmed/);
  assert.ok(CATALOG_COUNT_SQL.includes(OWNER_UPLOADED_PHOTO_SQL));
  assert.doesNotMatch(CATALOG_COUNT_SQL, /photos ~ '\/photos\/buildings\/'/);
  assert.match(OWNER_UPLOADED_PHOTO_SQL, /!~\* '\/photos\/\(buildings\|wpg\|demo\)\/'/);
  assert.match(OWNER_UPLOADED_PHOTO_SQL, /regexp_split_to_table\(photos, ','\)/);
});

test("health reads the hidden counts and never fails the probe when the table is missing", () => {
  const probe = readFileSync(new URL("../src/lib/server/uptime.ts", import.meta.url), "utf8");
  assert.match(probe, /payload\.hiddenListings = hidden/);
  assert.match(probe, /No suppression table yet/);
});
