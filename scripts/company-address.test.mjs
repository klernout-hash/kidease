/**
 * One official company address (Kyle, 1 Dec 2026): src/lib/company.ts.
 * Every legal / address surface reads it from there; no other file spells it.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  COMPANY_ADDRESS_EN,
  COMPANY_ADDRESS_FR,
  COMPANY_LEGAL_NAME,
  COMPANY_MAILING_ADDRESS,
  COMPANY_POSTAL_CODE,
  COMPANY_STREET,
  companyAddress,
} from "../src/lib/company.ts";
import { TERMS_ADD_EN, TERMS_ADD_FR } from "../src/lib/legal-copy-v2.ts";
import { caslMailingLine, renderBrandedEmail, renderBrandedText } from "../src/lib/email-layout.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (rel) => readFileSync(join(root, rel), "utf8");

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx|mjs|js)$/.test(name) ? [path] : [];
  });
}

test("company.ts holds the official address in EN, FR and mailing form", () => {
  assert.equal(COMPANY_STREET, "91 William Gibson Bay");
  assert.equal(COMPANY_POSTAL_CODE, "R2C 5L7");
  assert.equal(COMPANY_ADDRESS_EN, "91 William Gibson Bay, Winnipeg, Manitoba, Canada, R2C 5L7");
  assert.equal(COMPANY_ADDRESS_FR, "91 William Gibson Bay, Winnipeg (Manitoba) Canada R2C 5L7");
  assert.equal(COMPANY_MAILING_ADDRESS, "91 William Gibson Bay, Winnipeg MB R2C 5L7");
});

test("no other source file spells a company address", () => {
  const spelled = /William Gibson|St\.? Mary|330 St|R2C 5L7|R3C 3Z5/i;
  const hits = files(join(root, "src"))
    .filter((file) => !file.endsWith("src/lib/company.ts"))
    .filter((file) => spelled.test(readFileSync(file, "utf8")))
    .map((file) => file.replace(root, ""));
  assert.deepEqual(hits, []);
});

test("Terms trader block reads company.ts in both languages", () => {
  const en = TERMS_ADD_EN.find((s) => s.id === "trader").blocks[0].items.join("\n");
  const fr = TERMS_ADD_FR.find((s) => s.id === "trader").blocks[0].items.join("\n");
  assert.ok(en.includes(companyAddress("en")) && en.includes(COMPANY_LEGAL_NAME));
  assert.ok(fr.includes(companyAddress("fr")) && fr.includes(COMPANY_LEGAL_NAME));
  assert.match(read("src/lib/legal-copy-v2.ts"), /from "\.\/company\.ts"/);
});

test("email footers, privacy, About, Help and schema.org read company.ts", () => {
  for (const locale of ["en", "fr"]) {
    const mail = { locale, preheader: "p", heading: "h", blocks: [{ kind: "p", text: "x" }], unsubscribeUrl: "https://www.kidease.ca/unsubscribe" };
    assert.ok(caslMailingLine(locale).includes(COMPANY_MAILING_ADDRESS));
    assert.ok(renderBrandedEmail(mail).includes(COMPANY_MAILING_ADDRESS));
    assert.ok(renderBrandedText(mail).includes(COMPANY_MAILING_ADDRESS));
  }
  assert.match(read("src/lib/email-layout.ts"), /COMPANY_MAILING_ADDRESS/);
  assert.match(read("src/components/legal-doc.tsx"), /companyAddress\(/);
  assert.match(read("src/routes/about.tsx"), /companyAddress\(/);
  assert.match(read("src/routes/help.tsx"), /companyAddress\(/);
  const seo = read("src/lib/page-seo.ts");
  for (const name of ["COMPANY_STREET", "COMPANY_CITY", "COMPANY_PROVINCE_CODE", "COMPANY_POSTAL_CODE"]) assert.match(seo, new RegExp(`: ${name},`));
});

test("DocuSign packs show no hard-coded company address", () => {
  assert.doesNotMatch(read("src/lib/docusign-packs.ts"), /William Gibson|St\.? Mary|R2C|R3C 3Z5/);
});
