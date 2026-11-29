import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  HANDBOOK_STARTER_SECTIONS,
  HANDBOOK_STARTER_VERIFY_KEYS,
  HANDBOOK_VERIFY_EN,
  HANDBOOK_VERIFY_FR,
  handbookStarterSections,
  handbookStarterTemplate,
  handbookStarterToc,
  renderHandbookStarter,
} from "../src/lib/handbook-starter.ts";
import {
  HANDBOOK_FOOTER_EN,
  HANDBOOK_FOOTER_FR,
  HANDBOOK_FOOTER_KEY,
  HANDBOOK_PROVINCES,
  sanitizeHandbookSections,
} from "../src/lib/staff-handbook.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const BANNED_EN =
  /\bstates?\b|at-will|guarantee|compliant|compliance|certified|lawyer-reviewed|legal advice|free forever/i;
const BANNED_FR = /garanti|conforme|certifié|avis juridique|révisé par un avocat/i;

const allText = (row) => [row.title_en, row.title_fr, row.body_en, row.body_fr].join("\n");

test("every starter section has a key, EN and FR title and body", () => {
  assert.ok(HANDBOOK_STARTER_SECTIONS.length >= 15);
  const keys = new Set();
  for (const row of HANDBOOK_STARTER_SECTIONS) {
    assert.ok(!keys.has(row.key), `duplicate key ${row.key}`);
    keys.add(row.key);
    assert.notEqual(row.key, HANDBOOK_FOOTER_KEY);
    for (const field of ["title_en", "title_fr", "body_en", "body_fr"]) {
      assert.ok(row[field].trim(), `${row.key}.${field} is empty`);
    }
    assert.notEqual(row.body_en, row.body_fr, `${row.key} FR is a copy of EN`);
    assert.equal(typeof row.verifyForProvince, "boolean");
  }
  // Sanitizing keeps every key and all text (fits #1162 limits).
  const clean = sanitizeHandbookSections(handbookStarterSections());
  assert.deepEqual(clean, handbookStarterSections());
});

test("province-specific sections carry the verify marker in both languages, others do not", () => {
  const flagged = HANDBOOK_STARTER_SECTIONS.filter((row) => row.verifyForProvince);
  assert.ok(flagged.length >= 8);
  for (const row of HANDBOOK_STARTER_SECTIONS) {
    const en = row.body_en.includes(`${HANDBOOK_VERIFY_EN}:`);
    const fr = row.body_fr.includes(`${HANDBOOK_VERIFY_FR} :`);
    assert.equal(en, row.verifyForProvince, `${row.key} EN marker`);
    assert.equal(fr, row.verifyForProvince, `${row.key} FR marker`);
    if (row.verifyForProvince) {
      assert.match(row.body_en, /Where to check: \S/, `${row.key} EN pointer`);
      assert.match(row.body_fr, /Où vérifier : \S/, `${row.key} FR pointer`);
    }
  }
  assert.equal(HANDBOOK_VERIFY_FR, "À vérifier pour votre province");
  for (const key of [
    "supervision",
    "safe-sleep",
    "duty-to-report",
    "checks-training",
    "pay-time-off",
  ]) {
    assert.ok(HANDBOOK_STARTER_VERIFY_KEYS.includes(key), key);
  }
});

test("no banned wording, no US wording, CA$ only if money appears", () => {
  for (const row of HANDBOOK_STARTER_SECTIONS) {
    assert.doesNotMatch([row.title_en, row.body_en].join("\n"), BANNED_EN, row.key);
    assert.doesNotMatch([row.title_fr, row.body_fr].join("\n"), BANNED_FR, row.key);
    assert.doesNotMatch(allText(row), /(?<!CA)\$|\bUSD\b|\bUS\$/, row.key);
  }
  const src = read("src/lib/handbook-starter.ts");
  assert.doesNotMatch(src.replace(/\$\{/g, ""), /(?<!CA)\$/);
  assert.doesNotMatch(src, /from "(\.\/server|@\/lib\/server|kysely|pg|node:)/);
});

test("no province-specific number is stated as fact", () => {
  for (const row of HANDBOOK_STARTER_SECTIONS) {
    // No ratios ("1:4"), ages, hours or day counts. The only number allowed is 911.
    const digits = allText(row).replace(/911/g, "").match(/\d/g);
    assert.equal(digits, null, `${row.key} has a number`);
  }
});

test("the template keeps the fixed footer and renders for every province with placeholders flagged", () => {
  const template = handbookStarterTemplate();
  assert.equal(template.kind, "handbook");
  assert.equal(template.province, null);
  const footer = template.sections.at(-1);
  assert.equal(footer.key, HANDBOOK_FOOTER_KEY);
  assert.equal(footer.body_en, HANDBOOK_FOOTER_EN);
  assert.equal(footer.body_fr, HANDBOOK_FOOTER_FR);

  for (const province of HANDBOOK_PROVINCES) {
    const draft = renderHandbookStarter({ province, centreName: "Little Maple" });
    assert.deepEqual(draft.unresolved, [], province);
    assert.deepEqual(draft.placeholders.sort(), ["employment_law", "licensing_rule"], province);
    assert.equal(draft.wordingStatus.employment_law, "placeholder");
    const last = draft.sections.at(-1);
    assert.equal(last.body_en, HANDBOOK_FOOTER_EN);
    assert.equal(last.body_fr, HANDBOOK_FOOTER_FR);
    assert.equal(draft.sections.filter((row) => row.key === HANDBOOK_FOOTER_KEY).length, 1);
    const text = draft.sections.map(allText).join("\n");
    assert.doesNotMatch(text, /\{\{/);
    assert.match(draft.sections[0].body_en, /Little Maple/);
  }
  const qc = renderHandbookStarter({ province: "QC", centreName: "CPE Érable" });
  assert.equal(qc.language, "fr");
  assert.match(
    qc.sections.find((row) => row.key === "pay-time-off").body_fr,
    /les règles sur les normes du travail au Québec/,
  );
});

test("Admin-confirmed wording replaces the placeholder and stays editable", () => {
  const national = {
    ...handbookStarterTemplate(),
    wording: {
      employment_law: { en: "Example Act", fr: "Loi exemple", status: "confirmed" },
    },
  };
  const draft = renderHandbookStarter({ province: "MB", centreName: "X", national });
  assert.equal(draft.wordingStatus.employment_law, "confirmed");
  assert.equal(draft.wordingStatus.licensing_rule, "placeholder");
  assert.match(draft.sections.find((row) => row.key === "pay-time-off").body_en, /Example Act/);
});

test("the table of contents lists every section in both languages", () => {
  const en = handbookStarterToc("en");
  const fr = handbookStarterToc("fr");
  assert.equal(en.length, HANDBOOK_STARTER_SECTIONS.length);
  assert.equal(fr.length, en.length);
  assert.equal(en[0], "Welcome and our mission");
  assert.equal(fr.at(-1), "Accusé de lecture");
});
