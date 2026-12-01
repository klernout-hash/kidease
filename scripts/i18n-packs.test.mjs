/**
 * Fast pack check, no browser: every SHIPPED_LOCALES pack has 100% of the
 * copy-en keys, the same {placeholders}, nothing extra, and keeps no value
 * identical to English unless it is a global brand/unit term
 * (scripts/i18n-allowlist/_global.json) or listed for that locale
 * (scripts/i18n-allowlist/<code>.json). The list of locales is read from the
 * app, so a newly shipped language is checked with no change here.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { en } from "../src/lib/copy-en.ts";
import { EXTRA_LOCALES } from "../src/lib/extra-copy.ts";
import { ALLOWLIST_DIR, ROOT, globalAllow, identicalKeys, loadPack, localeAllow, placeholders, shippedLocales } from "./lang-matrix-lib.mjs";

const locales = shippedLocales().filter((c) => c !== "en");
const allow = globalAllow();
/**
 * Keys where a pack may add a placeholder English does not use, because the
 * code fills it in when present (src/lib/distance-label.ts: French "à {n} km"
 * instead of "{n} km away").
 */
const OPTIONAL_PLACEHOLDERS = { kmAway: ["{n}"] };
const regenerate = (code) => `node --experimental-strip-types scripts/i18n-allowlist.mjs --write ${code}`;

test("every shipped locale other than en and fr is an extra locale with a JSON pack", () => {
  assert.ok(shippedLocales().includes("en"));
  assert.deepEqual([...EXTRA_LOCALES].sort(), locales.filter((c) => c !== "fr").sort());
  for (const code of locales.filter((c) => c !== "fr")) assert.ok(existsSync(join(ROOT, "src/lib/i18n", `${code}.json`)), `src/lib/i18n/${code}.json`);
});

for (const code of locales) {
  test(`${code}: 100% of copy-en keys, matching placeholders, no extra keys`, async () => {
    const pack = await loadPack(code);
    assert.ok(pack, `${code} has no pack`);
    const missing = [];
    const empty = [];
    const badPh = [];
    for (const [key, value] of Object.entries(en)) {
      if (!(key in pack)) missing.push(key);
      else if (typeof pack[key] !== "string" || !pack[key].trim()) empty.push(key);
      else if (placeholders(pack[key]).filter((p) => !(OPTIONAL_PLACEHOLDERS[key] ?? []).includes(p) || placeholders(value).includes(p)).join() !== placeholders(value).join()) badPh.push(`${key}: ${placeholders(value).join(" ") || "none"} -> ${placeholders(pack[key]).join(" ") || "none"}`);
    }
    const extra = Object.keys(pack).filter((k) => !(k in en));
    assert.deepEqual(missing.slice(0, 20), [], `${code}: ${missing.length} keys missing`);
    assert.deepEqual(empty.slice(0, 20), [], `${code}: ${empty.length} empty values`);
    assert.deepEqual(badPh.slice(0, 20), [], `${code}: ${badPh.length} placeholder mismatches`);
    assert.deepEqual(extra.slice(0, 20), [], `${code}: ${extra.length} keys not in copy-en (stale)`);
    assert.equal(pack.app, "KidEase");
  });

  test(`${code}: no value identical to English beyond the allowlist`, async () => {
    const pack = await loadPack(code);
    const listed = localeAllow(code);
    const same = identicalKeys(pack, en, allow);
    const unlisted = same.filter((k) => !(k in listed.same) && !(k in listed.todo));
    assert.deepEqual(
      unlisted.slice(0, 20).map((k) => `${k}: ${JSON.stringify(en[k]).slice(0, 60)}`),
      [],
      `${code}: ${unlisted.length} strings are still English. Translate them, or (brand/unit only) add them to _global.json, or run ${regenerate(code)} and get a native-speaker review.`,
    );
    const stale = [...Object.keys(listed.same), ...Object.keys(listed.todo)].filter((k) => !same.includes(k));
    assert.deepEqual(stale.slice(0, 20), [], `${code}: ${stale.length} allowlist entries are translated now or gone. Run ${regenerate(code)}.`);
    for (const [k, v] of Object.entries({ ...listed.same, ...listed.todo })) assert.equal(v, en[k], `${code} allowlist ${k} has an out-of-date English value. Run ${regenerate(code)}.`);
  });
}

test("allowlist files: only shipped locales, valid shape, global terms are names not words", () => {
  for (const file of readdirSync(ALLOWLIST_DIR)) {
    assert.match(file, /\.json$/);
    const raw = JSON.parse(readFileSync(join(ALLOWLIST_DIR, file), "utf8"));
    if (file === "_global.json") {
      assert.ok(Array.isArray(raw.values) && Array.isArray(raw.patterns));
      for (const p of raw.patterns) new RegExp(p, "u");
      // Plain English UI words never belong in the global list.
      for (const word of ["Cancel", "Next", "Continue", "Save", "Search", "Help", "Map", "List"]) assert.equal(allow.test(word), false, word);
      continue;
    }
    const code = file.replace(/\.json$/, "");
    assert.ok(locales.includes(code), `${file} is for a locale that is not shipped`);
    assert.equal(typeof raw.same, "object");
    assert.equal(typeof raw.todo, "object");
    for (const k of Object.keys(raw.same)) assert.ok(!(k in raw.todo), `${code}: ${k} is in both same and todo`);
  }
});
