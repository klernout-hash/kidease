import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/**
 * Outside audit, 2 Dec 2026: /benefits said "KidEase does not invent a calculator"
 * while every listing shows an "Estimated net cost" tool. The two now agree.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

function copyValue(file, key) {
  const match = src(file).match(new RegExp(`\\n    ${key}:\\s*\\n?\\s*"((?:[^"\\\\]|\\\\.)*)"`));
  assert.ok(match, `${key} exists in ${file}`);
  return match[1];
}

test("the benefits page does not deny the cost estimate that every listing shows", () => {
  assert.match(src("src/components/net-cost-calculator.tsx"), /Estimated net cost/);
  const en = copyValue("src/lib/copy-en.ts", "benefitsProvincialLead");
  const fr = copyValue("src/lib/copy-fr.ts", "benefitsProvincialLead");
  assert.doesNotMatch(en, /does not invent a calculator/);
  assert.match(en, /The cost estimate on a KidEase listing is a rough guide, not your official amount\.$/);
  assert.match(fr, /guide approximatif, pas votre montant officiel\.$/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const value = JSON.parse(src(`src/lib/i18n/${lang}.json`)).benefitsProvincialLead;
    assert.ok(typeof value === "string" && value.includes("KidEase"), lang);
  }
  assert.doesNotMatch(JSON.parse(src("src/lib/i18n/es.json")).benefitsProvincialLead, /no inventa una calculadora/);
});
