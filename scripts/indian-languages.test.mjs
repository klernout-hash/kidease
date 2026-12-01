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
  intlTag,
  isShippedLocale,
  languageMeta,
  localeFromPreference,
  localeTag,
} from "../src/lib/languages.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const DEVANAGARI = /^[\u0900-\u097F]+$/;
const BENGALI = /^[\u0980-\u09FF]+$/;
const ARABIC = /^[\u0600-\u06FF]+$/;

/**
 * Each scheduled language of India (Punjabi, shipped earlier, is checked on its
 * own below), the script its picker label must be written in, its CSS font,
 * and whether it reads right to left.
 */
const INDIAN = {
  hi: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  bn: { script: BENGALI, font: "Noto Sans Bengali" },
  te: { script: /^[\u0C00-\u0C7F]+$/, font: "Noto Sans Telugu" },
  mr: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  ta: { script: /^[\u0B80-\u0BFF]+$/, font: "Noto Sans Tamil" },
  ur: { script: ARABIC, font: "Noto Nastaliq Urdu", rtl: true },
  gu: { script: /^[\u0A80-\u0AFF]+$/, font: "Noto Sans Gujarati" },
  kn: { script: /^[\u0C80-\u0CFF]+$/, font: "Noto Sans Kannada" },
  ml: { script: /^[\u0D00-\u0D7F]+$/, font: "Noto Sans Malayalam" },
  or: { script: /^[\u0B00-\u0B7F]+$/, font: "Noto Sans Oriya" },
  as: { script: BENGALI, font: "Noto Sans Bengali" },
  // Bodo marks tone with an apostrophe in its own name (CLDR: बर’).
  brx: { script: /^[\u0900-\u097F\u2019]+$/, font: "Noto Sans Devanagari" },
  doi: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  ks: { script: ARABIC, font: "Noto Nastaliq Urdu", rtl: true },
  kok: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  mai: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  mni: { script: /^[\uABC0-\uABFF]+$/, font: "Noto Sans Meetei Mayek" },
  ne: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  sa: { script: DEVANAGARI, font: "Noto Sans Devanagari" },
  sat: { script: /^[\u1C50-\u1C7F]+$/, font: "Noto Sans Ol Chiki" },
  sd: { script: ARABIC, font: "Noto Naskh Arabic", rtl: true },
};

function fakeDocument() {
  const documentElement = { lang: "", dir: "" };
  globalThis.document = { documentElement };
  return documentElement;
}

test("all 22 scheduled languages of India are registered with a native-script label and a Canadian tag", () => {
  assert.equal(Object.keys(INDIAN).length, 21);
  const pa = LANGUAGES.find((lang) => lang.code === "pa");
  assert.match(pa.native, /^[\u0A00-\u0A7F]+$/);
  assert.equal(isShippedLocale("pa"), true);
  assert.equal(isRtl("pa"), false);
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

test("Urdu, Kashmiri and Sindhi take the same right-to-left path as Arabic; the rest stay left-to-right", () => {
  const html = fakeDocument();
  try {
    applyDocumentLocale("ar");
    assert.equal(html.dir, "rtl");
    assert.deepEqual(
      Object.keys(INDIAN).filter((code) => INDIAN[code].rtl).sort(),
      ["ks", "sd", "ur"],
    );
    for (const [code, { rtl }] of Object.entries(INDIAN)) {
      applyDocumentLocale(code);
      assert.equal(html.lang, `${code}-CA`);
      assert.equal(html.dir, rtl ? "rtl" : "ltr", code);
      assert.equal(isRtl(code), Boolean(rtl), code);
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

test("the Santali and Manipuri labels use their own letters, not look-alikes", () => {
  // ᱲ is OL CHIKI LETTER ERR (U+1C72), not Georgian Mtavruli U+1CB2.
  assert.equal(languageMeta("sat").native, "\u1C65\u1C5F\u1C71\u1C5B\u1C5F\u1C72\u1C64");
  assert.equal(languageMeta("sat").native, "ᱥᱟᱱᱛᱟᱲᱤ");
  assert.equal(languageMeta("mni").native, "ꯃꯤꯇꯩꯂꯣꯟ");
});

test("dates and numbers use a tag the runtime has data for, else Canadian English", () => {
  assert.equal(intlTag("en"), "en-CA");
  assert.equal(intlTag("fr"), "fr-CA");
  // CLDR has Manipuri only in Bengali script; the UI is Meetei Mayek, so no mixing.
  assert.equal(intlTag("mni"), "en-CA");
  for (const code of Object.keys(INDIAN)) {
    const tag = intlTag(code);
    assert.ok(tag === `${code}-CA` || tag === "en-CA", `${code} -> ${tag}`);
    assert.ok(Intl.DateTimeFormat.supportedLocalesOf([tag]).length, `${code} -> ${tag} has data`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat(tag, { month: "long", year: "numeric" }).format(new Date()));
    assert.doesNotThrow(() => new Intl.NumberFormat(tag, { style: "currency", currency: "CAD" }).format(12.5));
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

test("Sindhi ships right to left in the Sindhi Perso-Arabic script, like Arabic", () => {
  assert.equal(isShippedLocale("sd"), true);
  assert.equal(isExtraLocale("sd"), true);
  assert.equal(PENDING_LOCALES.includes("sd"), false);
  assert.equal(localeFromPreference("sd"), "sd");
  assert.equal(localeTag("sd"), "sd-CA");
  assert.equal(isRtl("sd"), true);
  const html = fakeDocument();
  try {
    applyDocumentLocale("sd");
    assert.equal(html.lang, "sd-CA");
    assert.equal(html.dir, "rtl");
  } finally {
    delete globalThis.document;
  }
  const pack = JSON.parse(readFileSync(join(root, "src/lib/i18n/sd.json"), "utf8"));
  assert.deepEqual(Object.keys(pack).sort(), Object.keys(en).sort());
  assert.equal(pack.app, "KidEase");
  for (const [key, value] of Object.entries(pack)) {
    // Sindhi letters (ڪ ٽ ڊ ڙ ي ه), not Arabic kaf/alef maksura (ك ى) or Urdu-only forms (ہ ھ ے ٹ ڈ ڑ ی).
    assert.doesNotMatch(value, /[\u0643\u0649\u06C1\u06BE\u06D2\u0679\u0688\u0691\u06CC]/, `sd.${key} uses a non-Sindhi letter`);
    assert.doesNotMatch(value, /[\u0660-\u0669\u06F0-\u06F9]/, `sd.${key} uses non-Latin digits`);
    assert.doesNotMatch(value, /[\u0900-\u097F]/, `sd.${key} has Devanagari`);
  }
  assert.match(pack.forgotPassword, /[ڪڳڱڄڃٻڀٽٺڊڏڌڙڦڻ]/);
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
  // :lang(mni-Beng) is Manipuri in the Bengali script; Meetei Mayek falls back to it.
  assert.match(css, /html:lang\(mni-Beng\)[^{]*\{[^}]*"Noto Sans Bengali"/);
  assert.match(css, /html:lang\(mni\)[^{]*\{[^}]*"Noto Sans Meetei Mayek"[^}]*"Noto Sans Bengali"/);
  // Kashmiri and Sindhi keep a Naskh and a Nastaliq family so neither falls to boxes.
  for (const code of ["ks", "sd"]) {
    assert.match(css, new RegExp(`html:lang\\(${code}\\)[^{]*\\{[^}]*"Noto Naskh Arabic"`), code);
    assert.match(css, new RegExp(`html:lang\\(${code}\\)[^{]*\\{[^}]*"Noto Nastaliq Urdu"`), code);
  }
  // Every Indian language gets normal tracking and wrapping; every LTR one gets taller headings.
  const wrap = css.match(/:is\(([^)]*(?:\([^)]*\)[^)]*)*)\) :is\(body, h1, h2, h3, h4\)/);
  assert.ok(wrap, "tracking and wrapping rule");
  const tall = css.match(/:is\(([^)]*(?:\([^)]*\)[^)]*)*)\) :is\(h1, h2, h3, h4\) \{\s*line-height: 1\.4;/);
  assert.ok(tall, "heading line-height rule");
  for (const code of Object.keys(INDIAN)) {
    assert.ok(wrap[1].includes(`html:lang(${code})`), `${code} tracking and wrapping`);
    if (code !== "ur" && code !== "ks") assert.ok(tall[1].includes(`html:lang(${code})`), `${code} heading line-height`);
  }
  assert.match(css, /:is\(html:lang\(ur\), html:lang\(ks\)\) body \{\s*line-height: 1\.9;/);
  assert.match(css, /letter-spacing: normal;\s*overflow-wrap: anywhere;/);
  assert.doesNotMatch(css, /fonts\.googleapis\.com/);
});
