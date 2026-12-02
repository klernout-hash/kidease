import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { intlLocale } from "../src/lib/languages.ts";
import { BASELINE, countHardcodedCopy } from "./hardcoded-copy-lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("1: 44px tap targets survive the 14px root, and native boxes are 24px with a ring", () => {
  const css = read("src/styles.css");
  assert.match(css, /\.min-h-11 \{\s*min-height: max\(2\.75rem, 44px\);/);
  assert.match(css, /\.min-w-11 \{\s*min-width: max\(2\.75rem, 44px\);/);
  assert.match(css, /\.size-11 \{\s*width: max\(2\.75rem, 44px\);\s*height: max\(2\.75rem, 44px\);/);
  assert.match(css, /input:is\(\[type="checkbox"\], \[type="radio"\]\):not\(\.sr-only\):not\(\.ke-switch\):not\(\[role="switch"\]\) \{\s*width: max\(1\.5rem, 24px\);/);
  assert.match(css, /input:is\(\[type="checkbox"\], \[type="radio"\]\):focus-visible \{\s*outline: 2px solid/);
  for (const marker of ["today-check-in", "profile-edit", "desk-map-link", "health-second-factor-hide", "msv2-summary"]) {
    assert.ok(css.includes(`[data-ke="${marker}"]`), marker);
  }
  const clean = css.indexOf("Clean look. Every rule below");
  assert.ok(clean < 0 || css.indexOf(".min-h-11 {") < clean);
});

test("2: the header photo has one accessible name, not two", () => {
  const header = read("src/components/header-account.tsx");
  // One name source only. #1222 keeps the hidden text (WCAG 2.5.3), so the aria-label goes.
  const names = (header.match(/t\("menuAccountSettings"\)/g) || []).length;
  assert.equal(names, 1);
  assert.match(header, /<span className="sr-only">\{t\("menuAccountSettings"\)\}<\/span>/);
  assert.doesNotMatch(header, /aria-label=\{t\("menuAccountSettings"\)\}/);
});

test("3: named English leftovers come from the copy system, and no desk file gains new hard-coded EN/FR", () => {
  for (const key of ["cwelccDisclaimer", "qboTaxDisclaimer", "govNativeTitle", "govNativeBody", "govNativeOpenWebsite", "govNativeSignedOut", "adminOnWebBody"]) {
    assert.match(read("src/lib/copy-en.ts"), new RegExp(`\\n    ${key}: "`), key);
    assert.match(read("src/lib/copy-fr.ts"), new RegExp(`\\n    ${key}: "`), key);
    for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
      const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
      assert.equal(typeof pack[key], "string", `${lang} ${key}`);
    }
  }
  assert.match(read("src/components/daily-care-desk.tsx"), /<p className="sr-only">\{t\("careOpsLite"\)\}<\/p>/);
  assert.match(read("src/components/gov/gov-login.tsx"), /\{t\("govNativeTitle"\)\}/);
  assert.match(read("src/components/admin-on-web-note.tsx"), /\{t\("adminOnWebBody"\)\}/);
  const baseline = JSON.parse(read("scripts/hardcoded-copy-baseline.json"));
  const now = countHardcodedCopy();
  const grew = Object.entries(now).filter(([file, n]) => n > (baseline[file] ?? 0)).map(([file, n]) => `${file}: ${baseline[file] ?? 0} -> ${n}`);
  assert.deepEqual(grew, [], `New hard-coded EN/FR strings. Use copy keys (EN, FR and the 8 packs). See ${BASELINE}`);
});

test("4: dates and money follow the language on screen", () => {
  assert.equal(intlLocale("en"), "en-CA");
  assert.equal(intlLocale("fr"), "fr-CA");
  assert.equal(intlLocale("de"), "de-CA");
  assert.equal(intlLocale("ar"), "ar-CA-u-nu-latn");
  assert.equal(intlLocale("yue"), "zh-Hant-CA");
  assert.equal(new Date(Date.UTC(2026, 11, 1, 12)).toLocaleDateString(intlLocale("de"), { month: "short", day: "numeric", timeZone: "UTC" }), "1. Dez.");
  assert.match(new Intl.NumberFormat(intlLocale("de"), { style: "currency", currency: "CAD" }).format(10), /^10,00\s?CA\$$/);
  assert.doesNotMatch(read("src/components/host-style-today.tsx"), /toLocaleDateString\(fr \? "fr-CA" : "en-CA"/);
});

test("5 and 6: RTL mirrors the header and alignment; /fr always renders French", () => {
  const rootTsx = read("src/routes/__root.tsx");
  assert.match(rootTsx, /dir=\{pathLocale\(pathname\) !== "fr" && isRtl\(locale\) \? "rtl" : "ltr"\}/);
  assert.match(read("src/components/app-tab-bar.tsx"), /className="absolute -end-1\.5 -top-1\.5"/);
  assert.match(read("src/components/desk-switcher.tsx"), /text-start text-sm font-medium/);
  assert.doesNotMatch(read("src/styles.css") + read("src/desk-kit.css"), /text-align: left;/);
  assert.match(read("src/lib/languages.ts"), /path === "\/fr" \|\| path\.startsWith\("\/fr\/"\) \? "fr" : code/);
  assert.match(read("src/lib/use-copy.ts"), /pathLocale\(pathname\) === "fr" \? "fr" : \(fromQuery \?\?/);
});

test("7: desk content is the main landmark when the screen has none of its own", () => {
  const shell = read("src/components/desk-shell.tsx");
  assert.match(shell, /data-ke="desk-content"/);
  assert.match(shell, /el\.setAttribute\("role", "main"\)/);
  assert.match(shell, /el\.querySelector\("main, \[role='main'\]:not\(\[data-ke='desk-content'\]\)"\)/);
});
