import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keepUnchangedRows, sameRow } from "../src/lib/stable-rows.ts";

const a = { id: "a", name: "Alpha", tags: ["x"], fee: { monthly: 900 } };
const b = { id: "b", name: "Beta", tags: [], fee: null };

test("identical re-read keeps the same array, so React does no work", () => {
  const prev = [a, b];
  const next = JSON.parse(JSON.stringify(prev));
  assert.equal(keepUnchangedRows(prev, next), prev);
});

test("a changed row comes through new; unchanged rows keep their object", () => {
  const prev = [a, b];
  const next = JSON.parse(JSON.stringify(prev));
  next[1].name = "Beta 2";
  const out = keepUnchangedRows(prev, next);
  assert.notEqual(out, prev);
  assert.equal(out[0], a);
  assert.equal(out[1].name, "Beta 2");
  assert.notEqual(out[1], b);
});

test("nested changes, added keys, reorders, additions and removals are not hidden", () => {
  const nested = JSON.parse(JSON.stringify([a, b]));
  nested[0].fee.monthly = 950;
  assert.equal(keepUnchangedRows([a, b], nested)[0].fee.monthly, 950);
  const extra = JSON.parse(JSON.stringify([a, b]));
  extra[0].live = true;
  assert.equal(keepUnchangedRows([a, b], extra)[0].live, true);
  const reordered = keepUnchangedRows([a, b], JSON.parse(JSON.stringify([b, a])));
  assert.deepEqual(reordered.map((r) => r.id), ["b", "a"]);
  assert.equal(reordered[0], b);
  assert.equal(keepUnchangedRows([a, b], JSON.parse(JSON.stringify([a]))).length, 1);
  assert.equal(keepUnchangedRows([a], JSON.parse(JSON.stringify([a, b]))).length, 2);
  assert.equal(sameRow({ id: "a", v: undefined }, { id: "a" }), false);
});

test("empty or missing previous rows pass the new page through", () => {
  const next = [a];
  assert.equal(keepUnchangedRows(null, next), next);
  assert.equal(keepUnchangedRows([], next), next);
});

test("search revalidation reuses unchanged rows", () => {
  const src = readFileSync(new URL("../src/routes/search.tsx", import.meta.url), "utf8");
  assert.match(src, /setItems\(\(rows\) => keepUnchangedRows\(rows, result\.items\)\)/);
});
