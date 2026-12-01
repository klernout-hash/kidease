import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { en } from "../src/lib/copy-en.ts";
import { LANGUAGES, SHIPPED_LOCALES } from "../src/lib/languages.ts";
import {
  DESKS,
  ISSUE_NAMES,
  ROOT,
  VIEWPORTS,
  assertLoopbackBase,
  buildIndex,
  buildPlan,
  englishIndex,
  globalAllow,
  indexMarkdown,
  localeExpectation,
  readRoutes,
  recordProblems,
  sampleGlyphs,
  shippedLocales,
  validateRoutes,
  verdict,
  withLang,
} from "./lang-matrix-lib.mjs";
import { keptRuns, validSha } from "./lang-matrix-publish.mjs";

const routes = readRoutes();

test("locales come from SHIPPED_LOCALES, not a list in the matrix", () => {
  assert.deepEqual(shippedLocales(), [...SHIPPED_LOCALES]);
  for (const f of ["scripts/lang-matrix.mjs", "scripts/lang-matrix-lib.mjs", ".github/workflows/lang-matrix.yml"]) {
    const src = readFileSync(join(ROOT, f), "utf8");
    assert.doesNotMatch(src, /\[\s*"en",\s*"fr",\s*"zh"/, `${f} hardcodes a locale list`);
  }
});

test("shard plan covers every shipped locale once and scales past the shard cap", () => {
  const plan = buildPlan();
  assert.deepEqual(plan.flatMap((s) => s.locales.split(",")), [...SHIPPED_LOCALES]);
  // With all 32 registered languages shipped, shards stay at the cap.
  const all = LANGUAGES.map((l) => l.code);
  const big = buildPlan({ locales: all, maxShards: 12 });
  assert.ok(big.length <= 12);
  assert.deepEqual(big.flatMap((s) => s.locales.split(",")), all);
  assert.equal(buildPlan({ locales: ["en", "fr"], maxShards: 12 }).length, 2);
});

test("direction: rtl for ar, ur, ks, sd and nothing else; tags from languages.ts", () => {
  const rtl = LANGUAGES.filter((l) => localeExpectation(l.code).dir === "rtl").map((l) => l.code).sort();
  assert.deepEqual(rtl, ["ar", "ks", "sd", "ur"]);
  assert.equal(localeExpectation("zh").tag, "zh-Hans-CA");
  assert.equal(localeExpectation("hi").tag, "hi-CA");
  assert.ok(sampleGlyphs("hi").length > 0);
  assert.ok(sampleGlyphs("sat").every((c) => c.codePointAt(0) >= 0x1c50 && c.codePointAt(0) <= 0x1c7f));
  assert.deepEqual(sampleGlyphs("en"), []);
});

test("routes table: every desk the matrix promises, valid rows", () => {
  const ids = routes.map((r) => r.id);
  for (const id of ["guest-home", "guest-search", "guest-listing", "parent-home", "parent-messages", "daycare-today", "daycare-menu", "staff-today", "admin-overview", "gov-overview"]) assert.ok(ids.includes(id), id);
  assert.deepEqual([...new Set(routes.map((r) => r.desk))].sort(), [...DESKS].sort());
  assert.deepEqual(VIEWPORTS.map((v) => v.width), [390, 1280]);
  assert.throws(() => validateRoutes([{ id: "x-y", desk: "nope", path: "/", feature: "x" }]), /desk must be/);
  assert.throws(() => validateRoutes([{ id: "x-y", desk: "guest", path: "/?lang=fr", feature: "x" }]), /lang=/);
  assert.throws(() => validateRoutes([{ id: "x-y", desk: "guest", path: "/", feature: "x" }, { id: "x-y", desk: "guest", path: "/a", feature: "x" }]), /duplicate/);
  assert.throws(() => validateRoutes([{ id: "x-y", desk: "guest", path: "/" }]), /feature/);
});

test("?lang= is added to the route path", () => {
  assert.equal(withLang("/", "zh"), "/?lang=zh");
  assert.equal(withLang("/search?q=Winnipeg", "ar"), "/search?q=Winnipeg&lang=ar");
  assert.equal(withLang("/admin?tab=queue", "hi"), "/admin?tab=queue&lang=hi");
});

test("never runs against a hosted preview", () => {
  assert.equal(assertLoopbackBase("http://127.0.0.1:8081").port, "8081");
  assert.ok(assertLoopbackBase("http://localhost:8081"));
  for (const bad of ["https://kidease.ca", "https://kidease-git-x.vercel.app", "http://10.0.0.5:8081", "file:///etc/passwd"]) assert.throws(() => assertLoopbackBase(bad), /refusing|only http|not a URL/);
});

test("English index: translated keys are leaks, identical ones are untranslated, brand terms are neither", () => {
  const enPack = { a: "Find a daycare", b: "Cancel", c: "KidEase", d: "Hello {name}, welcome back", e: "Name", f: "{n} km" };
  const pack = { a: "找托儿所", b: "Cancel", c: "KidEase", d: "{name}，欢迎回来", e: "Name", f: "{n} km" };
  const idx = englishIndex("zh", pack, enPack, globalAllow(), { same: { e: "Name" }, todo: { b: "Cancel" } });
  assert.deepEqual(idx.exact, ["Find a daycare"]);
  assert.deepEqual(idx.untranslated, ["Cancel"]);
  assert.equal(idx.templates.length, 1);
  assert.ok(new RegExp(idx.templates[0]).test("Hello Kyle, welcome back"));
  assert.ok(!idx.exact.includes("KidEase") && !idx.untranslated.includes("KidEase"));
  assert.ok(!idx.untranslated.includes("Name"), "a reviewed same-in-this-language word is not reported");
  assert.deepEqual(englishIndex("en", en).exact, []);
});

test("record problems and the locale × desk index", () => {
  const ok = { locale: "zh", route: "guest-home", viewport: "390", status: 200, audit: { textLength: 500, rawKeys: [], placeholders: [], englishLeak: [], untranslated: [], clipped: [], tofu: [], ellipsized: ["Tab 90>80"] }, consoleErrors: [] };
  const bad = { ...ok, viewport: "1280", audit: { ...ok.audit, langMismatch: 'lang="en-CA"', tofu: ["ᱥ U+1C65"], horizontalOverflow: "page 1400px wide" }, consoleErrors: ["boom"] };
  assert.deepEqual(recordProblems(ok), { issues: [], notes: ["ellipsized"] });
  assert.deepEqual(recordProblems(bad).issues, ["lang-mismatch", "horizontal-overflow", "tofu", "console-errors"]);
  for (const p of recordProblems(bad).issues) assert.ok(ISSUE_NAMES.includes(p));
  const index = buildIndex([ok, bad], { routes, locales: ["en", "zh"] });
  assert.equal(index.cells.zh["guest-home"].issues.length, 4);
  assert.equal(index.totals.fail, 1);
  assert.equal(index.totals.missing, 2 * routes.length - 1);
  const md = indexMarkdown(index, { sha: "abc1234" });
  assert.match(md, /\| locale \|/);
  assert.match(md, /\| zh \| \*\*lang-mismatch/);
  assert.match(md, /Report-only/);
  assert.equal(verdict(index).exitCode, 0, "report-only by default");
  assert.equal(verdict(index, { blocking: true }).exitCode, 1);
});

test("publisher: keeps the newest runs and only accepts a sha", () => {
  assert.deepEqual(keptRuns({ current: "c", runs: ["b", "a", "z"], folders: ["a", "b", "runs.txt", "latest"], keep: 2 }), ["c", "b"]);
  assert.deepEqual(keptRuns({ current: "c", runs: [], folders: [], keep: 5 }), ["c"]);
  assert.equal(validSha("abc1234"), "abc1234");
  assert.throws(() => validSha("../main"), /bad sha/);
});

test("workflow: path filter covers copy, packs and UI; report-only with a blocking switch", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/lang-matrix.yml"), "utf8");
  for (const p of ["src/lib/i18n/**", "src/lib/copy-en.ts", "src/lib/*-copy.ts", "src/components/**", "src/routes/**", "src/styles.css", "src/lib/languages.ts", "e2e/lang-matrix.routes.json"]) assert.ok(wf.includes(`"${p}"`), p);
  assert.match(wf, /LANG_MATRIX_BLOCKING/);
  assert.match(wf, /lang-matrix\.mjs --plan/);
  assert.match(wf, /lang-matrix-publish\.mjs/);
  assert.doesNotMatch(wf, /vercel\.app|kidease\.ca/, "never a hosted preview");
});

test("docs and PR template tell features to add their route", () => {
  const doc = readFileSync(join(ROOT, "docs/qa/feature-language-matrix.md"), "utf8");
  assert.match(doc, /e2e\/lang-matrix\.routes\.json/);
  const tpl = readFileSync(join(ROOT, ".github/pull_request_template.md"), "utf8");
  assert.match(tpl, /lang-matrix\.routes\.json/);
});
