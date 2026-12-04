// Website three-field search (Kyle, 2 Dec 2026) and the "Most saved by parents" row
// (Kyle, 3 Dec 2026), with its small-count rule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MOST_SAVED_MIN_CENTRES,
  MOST_SAVED_MIN_SAVERS,
  mostSavedIds,
  mostSavedRows,
} from "../src/lib/most-saved.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a centre needs at least three different savers, and the row at least three centres", () => {
  assert.equal(MOST_SAVED_MIN_SAVERS, 3);
  assert.equal(MOST_SAVED_MIN_CENTRES, 3);
  assert.deepEqual(mostSavedIds([{ daycareId: "a", savers: 9 }, { daycareId: "b", savers: 5 }]), []);
  assert.deepEqual(
    mostSavedIds([
      { daycareId: "a", savers: 3 },
      { daycareId: "b", savers: 7 },
      { daycareId: "c", savers: 2 },
      { daycareId: "d", savers: 4 },
    ]),
    ["b", "d", "a"],
  );
  assert.deepEqual(
    mostSavedIds([
      { daycareId: "a", savers: 3 },
      { daycareId: "b", savers: 2 },
      { daycareId: "c", savers: 1 },
    ]),
    [],
  );
});

test("the row keeps only listings the page already shows, and hides below three", () => {
  const rows = [{ id: "a" }, { id: "b" }, { id: "d" }];
  assert.deepEqual(mostSavedRows(rows, ["b", "d", "a"]).map((r) => r.id), ["b", "d", "a"]);
  assert.deepEqual(mostSavedRows(rows, ["b", "x", "a"]), []);
});

test("the server sends ids only: no counts, no savers", () => {
  const server = read("src/lib/server/most-saved.ts");
  assert.match(server, /count\(distinct s\.user_id\)/);
  assert.match(server, /return mostSavedIds\(rows\)/);
  assert.match(server, /coalesce\(d\.is_demo, 0\) = 0/);
  assert.match(server, /coalesce\(u\.is_demo, 0\) = 0/);
  assert.doesNotMatch(server, /insert|update|delete/i);
});

test("the row sits between Verified centres and New on KidEase", () => {
  const home = read("src/components/home-discovery.tsx");
  const verified = home.indexOf('t("homeRowVerified")');
  const saved = home.indexOf('t("homeRowMostSaved")');
  const fresh = home.indexOf('t("homeRowNew")');
  assert.ok(verified > 0 && verified < saved && saved < fresh);
});

test("the website shows Where, Child's age and Start date; phones keep one pill", () => {
  const sheet = read("src/components/mobile-search-sheet.tsx");
  assert.match(sheet, /data-ke="srch3"/);
  for (const key of ["srch3Where", "srch3Age", "srch3Start"]) assert.ok(sheet.includes(`"${key}"`), key);
  const css = read("src/styles.css");
  const block = css.slice(css.indexOf("ke-website-search:start"), css.indexOf("ke-website-search:end"));
  assert.match(block, /@media \(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)/);
  assert.match(block, /\[data-ke="srch3"\] \{\s*display: flex !important;/);
  assert.match(block, /\[data-ke="msv2-pill"\],[\s\S]*?display: none !important;/);
  assert.ok(css.indexOf("ke-website-search:end") < css.indexOf("Clean look. Every rule below"));
});

test("new wording exists in all ten languages", () => {
  const keys = ["homeRowMostSaved", "srch3Where", "srch3WhereHint", "srch3Age", "srch3AgeHint", "srch3Start", "srch3StartHint", "srch3Search"];
  for (const file of ["src/lib/copy-en.ts", "src/lib/copy-fr.ts"]) for (const k of keys) assert.ok(read(file).includes(`    ${k}: `), `${file} ${k}`);
  for (const lang of ["de", "es", "it", "zh", "yue", "ar", "pa", "tl"]) {
    const json = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    for (const k of keys) assert.ok(json[k], `${lang} ${k}`);
  }
});

test("only the Where field is the search entry, so one entry is visible on any screen", () => {
  const sheet = read("src/components/mobile-search-sheet.tsx");
  const bar = sheet.slice(sheet.indexOf('data-ke="srch3"'), sheet.indexOf('data-ke="msv2-pill"'));
  assert.equal(bar.match(/data-search-entry/g)?.length, 1);
  assert.match(bar, /step === "where" \? \{ "data-search-entry": "" \}/);
});
