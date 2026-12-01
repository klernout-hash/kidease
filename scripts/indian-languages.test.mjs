import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { en } from "../src/lib/copy-en.ts";
import { EXTRA_LOCALES, isExtraLocale } from "../src/lib/extra-copy.ts";
import {
  LANGUAGES,
  PENDING_LOCALES,
  SHIPPED_LOCALES,
  applyDocumentLocale,
  isRtl,
  isShippedLocale,
  languageMeta,
  localeFromPreference,
  localeTag,
} from "../src/lib/languages.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Each Indian language, the script its picker label must be written in, and its CSS font. */
const INDIAN = {
  hi: { script: /^[\u0900-\u097F]+$/, font: "Noto Sans Devanagari" },
  bn: { script: /^[\u0980-\u09FF]+$/, font: "Noto Sans Bengali" },
  te: { script: /^[\u0C00-\u0C7F]+$/, font: "Noto Sans Telugu" },
  mr: { script: /^[\u0900-\u097F]+$/, font: "Noto Sans Devanagari" },
  ta: { script: /^[\u0B80-\u0BFF]+$/, font: "Noto Sans Tamil" },
  ur: { script: /^[\u0600-\u06FF]+$/, font: "Noto Nastaliq Urdu" },
  gu: { script: /^[\u0A80-\u0AFF]+$/, font: "Noto Sans Gujarati" },
  kn: { script: /^[\u0C80-\u0CFF]+$/, font: "Noto Sans Kannada" },
  ml: { script: /^[\u0D00-\u0D7F]+$/, font: "Noto Sans Malayalam" },
  or: { script: /^[\u0B00-\u0B7F]+$/, font: "Noto Sans Oriya" },
};

function fakeDocument() {
  const documentElement = { lang: "", dir: "" };
  globalThis.document = { documentElement };
  return documentElement;
}

test("all ten Indian languages are registered with a native-script label and a Canadian tag", () => {
  // Each Indian language is either still pending or shipped with a full pack, never both.
  const shippedIndian = SHIPPED_LOCALES.filter((code) => code in INDIAN);
  assert.deepEqual([...PENDING_LOCALES, ...shippedIndian].sort(), Object.keys(INDIAN).sort());
  for (const code of PENDING_LOCALES) assert.equal(isShippedLocale(code), false, `${code} is pending and shipped`);
  for (const [code, { script }] of Object.entries(INDIAN)) {
    const meta = LANGUAGES.find((lang) => lang.code === code);
    assert.ok(meta, code);
    assert.match(meta.native, script, `${code} label "${meta.native}" is in its own script`);
    assert.equal(meta.bcp47, `${code}-CA`);
    assert.equal(localeTag(code), `${code}-CA`);
  }
  assert.equal(new Set(LANGUAGES.map((lang) => lang.code)).size, LANGUAGES.length);
});

test("Urdu takes the same right-to-left path as Arabic; the other nine stay left-to-right", () => {
  const html = fakeDocument();
  try {
    applyDocumentLocale("ar");
    assert.equal(html.dir, "rtl");
    applyDocumentLocale("ur");
    assert.equal(html.lang, "ur-CA");
    assert.equal(html.dir, "rtl");
    assert.equal(isRtl("ur"), true);
    for (const code of Object.keys(INDIAN).filter((c) => c !== "ur")) {
      applyDocumentLocale(code);
      assert.equal(html.lang, `${code}-CA`);
      assert.equal(html.dir, "ltr", code);
      assert.equal(isRtl(code), false, code);
    }
    applyDocumentLocale("en");
    assert.equal(html.dir, "ltr");
  } finally {
    delete globalThis.document;
  }
});

test("English stays the default; a pending language reads English until its pack is complete", () => {
  assert.equal(localeFromPreference(null), "en");
  for (const code of PENDING_LOCALES) {
    if (isShippedLocale(code)) continue;
    assert.equal(localeFromPreference(code), "en", code);
    assert.equal(isExtraLocale(code), false, code);
    assert.equal(languageMeta(code).code, code);
  }
});

test("Hindi ships: offered, loaded lazily, and no longer pending", () => {
  assert.equal(isShippedLocale("hi"), true);
  assert.equal(isExtraLocale("hi"), true);
  assert.equal(PENDING_LOCALES.includes("hi"), false);
  assert.equal(localeFromPreference("hi"), "hi");
  assert.equal(localeTag("hi"), "hi-CA");
  assert.equal(localeFromPreference(null), "en");
});

test("Urdu ships right to left in Urdu script, like Arabic", () => {
  assert.equal(isShippedLocale("ur"), true);
  assert.equal(isExtraLocale("ur"), true);
  assert.equal(PENDING_LOCALES.includes("ur"), false);
  assert.equal(localeFromPreference("ur"), "ur");
  assert.equal(localeTag("ur"), "ur-CA");
  assert.equal(isRtl("ur"), true);
  const pack = JSON.parse(readFileSync(join(root, "src/lib/i18n/ur.json"), "utf8"));
  assert.deepEqual(Object.keys(pack).sort(), Object.keys(en).sort());
  assert.equal(pack.app, "KidEase");
  for (const [key, value] of Object.entries(pack)) {
    // Urdu letters (ی ک ہ), not the Arabic look-alikes (ي ك ه ى), and Latin digits.
    assert.doesNotMatch(value, /[\u064A\u0643\u0647\u0649]/, `ur.${key} uses an Arabic look-alike letter`);
    assert.doesNotMatch(value, /[\u0660-\u0669\u06F0-\u06F9]/, `ur.${key} uses non-Latin digits`);
  }
  assert.match(pack.deleteAccountType, /DELETE/);
});

test("a language is offered only with a complete pack and a chunk marker", () => {
  const markers = readFileSync(join(root, "scripts/check-locale-chunks.mjs"), "utf8");
  const extraCopy = readFileSync(join(root, "src/lib/extra-copy.ts"), "utf8");
  for (const code of SHIPPED_LOCALES) {
    if (code === "en" || code === "fr") continue;
    assert.ok(EXTRA_LOCALES.includes(code), `${code} is offered, so it needs a pack loader`);
    assert.ok(existsSync(join(root, `src/lib/i18n/${code}.json`)), `${code} pack file`);
    assert.match(extraCopy, new RegExp(`\\b${code}: \\(\\) => import\\("\\./i18n/${code}\\.json"`), `${code} loader`);
    assert.match(markers, new RegExp(`\\b${code}: "`), `${code} chunk marker`);
  }
  for (const code of EXTRA_LOCALES) assert.ok(isShippedLocale(code), `${code} has a pack but is not offered`);
});

test("partial Indian packs in progress keep valid placeholders and the brand", () => {
  const placeholders = (value) =>
    [...String(value).matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((match) => match[0]).sort();
  for (const code of PENDING_LOCALES) {
    const file = join(root, `src/lib/i18n/${code}.json`);
    if (!existsSync(file)) continue;
    const pack = JSON.parse(readFileSync(file, "utf8"));
    for (const [key, value] of Object.entries(pack)) {
      assert.ok(key in en, `${code}.${key} is not an English key`);
      assert.equal(typeof value, "string", `${code}.${key}`);
      assert.ok(value.trim(), `${code}.${key} empty`);
      assert.deepEqual(placeholders(value), placeholders(en[key]), `${code}.${key}`);
    }
    if ("app" in pack) assert.equal(pack.app, "KidEase");
  }
});

test("every Indian script has a system font stack with a Noto fallback and no tight tracking", () => {
  const css = readFileSync(join(root, "src/styles.css"), "utf8");
  for (const [code, { font }] of Object.entries(INDIAN)) {
    const rule = new RegExp(`html:lang\\(${code}\\)[^{]*\\{[^}]*--font-sans:[^;]*"${font}"`);
    assert.match(css, rule, `${code} font stack names ${font}`);
    assert.match(css, new RegExp(`html:lang\\(${code}\\)[^{]*\\{[^}]*--font-sans:\\s*"Plus Jakarta Sans"`), `${code} keeps Latin in the brand font`);
  }
  assert.match(css, /letter-spacing: normal;\s*overflow-wrap: anywhere;/);
  assert.doesNotMatch(css, /fonts\.googleapis\.com/);
});
