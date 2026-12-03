import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/**
 * Public pages must not print internal mechanics. Found by an outside audit on
 * 2 Dec 2026: /verify listed the exact sign-in attempt limits and which switches
 * turn a check off, /daycare-requirements said "VSC stub", and /get-app showed a
 * raw escape code instead of a dot.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
const LANGS = ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"];

function copyValue(file, key) {
  const match = src(file).match(new RegExp(`\\n    ${key}:\\s*\\n?\\s*"((?:[^"\\\\]|\\\\.)*)"`));
  assert.ok(match, `${key} exists in ${file}`);
  return match[1];
}

function everyLanguage(key) {
  const out = { en: copyValue("src/lib/copy-en.ts", key), fr: copyValue("src/lib/copy-fr.ts", key) };
  for (const lang of LANGS) {
    const value = JSON.parse(src(`src/lib/i18n/${lang}.json`))[key];
    assert.equal(typeof value, "string", `${key} exists in ${lang}`);
    out[lang] = value;
  }
  return out;
}

test("the verify page does not publish the exact sign-in attempt limits", () => {
  for (const [lang, text] of Object.entries(everyLanguage("verifyParentSafetyRate"))) {
    assert.doesNotMatch(text, /\d/, `${lang}: no numbers that tell an attacker how fast to go`);
  }
  assert.match(copyValue("src/lib/copy-en.ts", "verifyParentSafetyRate"), /attempts are limited/);
});

test("the verify page does not say which switch or key turns a check off", () => {
  const bot = everyLanguage("verifyParentSafetyBot");
  const spam = everyLanguage("verifyParentSafetySpam");
  for (const lang of Object.keys(bot)) {
    assert.doesNotMatch(bot[lang], /Turnstile/i, `${lang}: no vendor key talk`);
    // Each line lost its "it is off when..." sentence, so it is one or two sentences, not three.
    assert.ok(bot[lang].split(/[.。।]\s*/).filter(Boolean).length <= 1, `${lang}: bot line is one sentence`);
    assert.ok(spam[lang].split(/[.。।]\s*/).filter(Boolean).length <= 2, `${lang}: spam line is two sentences`);
  }
  assert.doesNotMatch(bot.en, /keys are missing|is off/);
  assert.doesNotMatch(spam.en, /switch is off|turned on/);
});

test("daycare requirements use plain words, not 'stub'", () => {
  const body = everyLanguage("reqMbBody");
  assert.doesNotMatch(body.en, /stub/i);
  assert.match(body.en, /starts with the Vulnerable Sector Check and will add more\.$/);
  for (const lang of ["it", "tl", "pa"]) assert.doesNotMatch(body[lang], /stub|ਸਟੱਬ/i, lang);
});

test("the app page shows a dot, not its escape code", () => {
  const shots = src("src/components/app-shots.tsx");
  assert.match(shots, /Winnipeg · 15 km/);
  // In JSX text a backslash-u sequence is printed as typed, so it must not appear there.
  assert.doesNotMatch(shots, />\s*[^<{]*\\u00b7[^<{]*</);
});

test("the help block is named for what it lists, and the subsidy buttons use names, not codes", () => {
  // The four lines are things to look for on a listing, not questions for a tour.
  const heading = everyLanguage("parentHelperTour");
  assert.equal(heading.en, "Things to check on a listing");
  assert.equal(heading.fr, "À vérifier sur une fiche");
  const helper = src("src/components/parent-helper.tsx");
  for (const name of ["Alberta", "Canada", "Manitoba"]) assert.match(helper, new RegExp(`>\\s*${name}\\s*<`));
  assert.doesNotMatch(helper, />\s*(AB|CA|MB)\s*</);
});
