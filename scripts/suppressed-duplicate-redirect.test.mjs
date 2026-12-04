// Scorecard 3b (3 Dec 2026): the 214 listings hidden on 1 Dec as duplicates
// (listing_suppression reason duplicate_of:<kept id>) answered 404. Their URLs now 301
// to the listing we kept, when that listing is public and not hidden itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decideListingLoader } from "../src/lib/listing-not-found.ts";

test("a hidden duplicate with a public keeper redirects to the keeper", () => {
  assert.deepEqual(decideListingLoader("sample-copy-1", null, { kind: "keeper", slug: "sample-kept-1" }), {
    type: "redirect-keeper",
    slug: "sample-kept-1",
  });
});

test("no keeper, or a keeper pointing at itself, keeps today's behaviour", () => {
  assert.deepEqual(decideListingLoader("sample-copy-2", null, null), { type: "not-found" });
  assert.deepEqual(decideListingLoader("sample-copy-3", null, { kind: "keeper", slug: "Sample-Copy-3" }), { type: "not-found" });
  assert.deepEqual(decideListingLoader("sample-copy-4", null, { kind: "city", city: "winnipeg" }), {
    type: "redirect-city",
    city: "winnipeg",
  });
});

test("the lookup is read-only, needs an active duplicate row, and a public unhidden keeper", () => {
  const src = readFileSync(new URL("../src/lib/server/catalog-neon.ts", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("export async function neonSuppressedDuplicateKeeper"), src.indexOf("export async function neonHiddenReviewPlace"));
  assert.match(fn, /s\.lifted_at is null and s\.reason like 'duplicate_of:%'/);
  assert.match(fn, /exists \(select 1 from daycares pub where pub\.id = k\.id and \$\{PUBLIC_LISTING_SQL\}\)/);
  assert.match(fn, /not exists \(select 1 from listing_suppression ks where ks\.listing_id = k\.id and ks\.lifted_at is null\)/);
  assert.doesNotMatch(fn, /\b(update|insert|delete)\b/i);
  const handler = readFileSync(new URL("../src/lib/server/daycares.ts", import.meta.url), "utf8");
  assert.match(handler, /if \(keeper\) return \{ kind: "keeper" as const, slug: keeper \}/);
});
