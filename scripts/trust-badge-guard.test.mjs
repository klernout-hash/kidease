import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// SEC-04 badge guard. KidEase holds no SOC 2 or ISO 27001 report, so no page may
// claim one. Words like "certified" also have honest uses (criminal record
// checks, tax forms, the "no government certified us" line), so this is an
// allow-list of today's real uses, not a word ban. Any new hit fails.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BADGE_WORDS = /SOC ?2|ISO ?27001|certified|certifié/giu;
const SCANNED = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|html|css)$/;

/** file → snippets that make a hit legitimate. Every entry must still match. */
const ALLOW = {
  // The report framework IDs are data, gated by independent evidence below.
  "src/lib/trust-centre.ts": ['framework: "SOC2_T1" | "SOC2_T2" | "ISO27001"'],
  // Payroll TD1 / TP-1015.3 form: the employee ticks "I certify" before signing.
  "src/components/payroll-staff-forms.tsx": [
    "const [certified, setCertified]",
    "signedName: signed, certified }",
    "setCertified(false)",
    "checked={certified}",
    "setCertified(event.target.checked)",
    "!certified ||",
  ],
  "src/lib/server/payroll-forms.ts": ["signedName?: string; certified?: boolean", "certified: input?.certified === true"],
  "src/lib/payroll/tax-forms.ts": [
    "certified: true;",
    "signedName?: string; certified?: boolean",
    "raw.certified !== true",
    "signedName, certified: true",
    "certified: value.certified === true",
  ],
  // Revenu Québec: RL slips need a certified software number.
  "src/lib/payroll/slip-xml.ts": ["from certified software or Revenu Québec"],
  "src/lib/payroll/payday-copy.ts": ["a certified software number"],
  // Provincial background-check rules (official names of the checks).
  "src/lib/background-check-jurisdictions.ts": [
    "Certified criminal record check and vulnerable sector check",
    "unless a certified criminal record check",
    "The certified criminal record check or screening certificate",
    "keeps a certified criminal record check",
  ],
  "src/lib/compliance/screening.ts": ["At least one certified person is present"],
  // Staff jobs: ECE credential certified in a province.
  "src/lib/staff-jobs-copy.ts": ["`Certified in ${provinceWord("],
  // Honest negatives: no government certified KidEase.
  "src/lib/copy-en.ts": ["No government has approved, certified, or partnered with KidEase"],
  "src/lib/copy-fr.ts": ["Aucun gouvernement n’a approuvé, certifié ou pris KidEase"],
  // Detectors that block these claims.
  "src/lib/phase1-ops.ts": ["/certified|soc 2|iso 27001|hipaa/i"],
  "src/lib/phase5-rules.ts": ["certified by kidease/i"],
};

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs));
    else if (SCANNED.test(name)) out.push(abs);
  }
  return out;
}

/**
 * Returns hits that are not allowed. A line is cleared by removing its allowed
 * snippets; if a badge word is still left, it is a new claim.
 */
function scanForBadges(files, allow = ALLOW) {
  const problems = [];
  const used = new Set();
  for (const [file, text] of files) {
    const snippets = allow[file] || [];
    text.split("\n").forEach((line, index) => {
      BADGE_WORDS.lastIndex = 0;
      if (!BADGE_WORDS.test(line)) return;
      let rest = line;
      for (const snippet of snippets) {
        if (rest.includes(snippet)) {
          used.add(`${file}\u0000${snippet}`);
          rest = rest.split(snippet).join(" ");
        }
      }
      BADGE_WORDS.lastIndex = 0;
      if (BADGE_WORDS.test(rest)) problems.push(`${file}:${index + 1}: ${line.trim().slice(0, 160)}`);
    });
  }
  const stale = [];
  for (const [file, snippets] of Object.entries(allow)) {
    for (const snippet of snippets) if (!used.has(`${file}\u0000${snippet}`)) stale.push(`${file}: ${snippet}`);
  }
  return { problems, stale };
}

function srcTree() {
  const files = new Map();
  for (const abs of listFiles(join(root, "src"))) files.set(relative(root, abs).split("\\").join("/"), readFileSync(abs, "utf8"));
  return files;
}

test("no SOC 2, ISO 27001 or 'certified' claim outside the allow-list", () => {
  const files = srcTree();
  assert.ok(files.has("src/lib/copy-en.ts") && files.has("src/lib/copy-fr.ts"), "copy files are scanned");
  assert.ok(files.has("src/lib/trust-centre.ts"), "the Trust Centre helper is scanned");
  const { problems, stale } = scanForBadges(files);
  assert.deepEqual(problems, [], "New certification wording. KidEase has no audit report. Remove it, or add an honest use to ALLOW with a reason.");
  assert.deepEqual(stale, [], "Allow-list entries that no longer match. Remove them so the list stays tight.");
});

test("self-test: the guard fails when 'SOC 2 certified' is added", () => {
  const files = srcTree();
  const en = files.get("src/lib/copy-en.ts");
  files.set("src/lib/copy-en.ts", `${en}\nexport const badge = "KidEase is SOC 2 certified";\n`);
  assert.equal(scanForBadges(files).problems.length, 1);

  // Hiding a claim on an allowed line still fails.
  const fr = files.get("src/lib/copy-fr.ts").replace("Aucun gouvernement n’a approuvé, certifié ou pris KidEase", "$& — KidEase est certifié ISO 27001");
  files.set("src/lib/copy-en.ts", en);
  files.set("src/lib/copy-fr.ts", fr);
  assert.equal(scanForBadges(files).problems.length, 1);

  // A new file with any of the words fails.
  const fresh = new Map([["src/components/trust-badge.tsx", "<span>ISO27001</span>"]]);
  assert.equal(scanForBadges(fresh, {}).problems.length, 1);
  assert.equal(scanForBadges(new Map([["src/x.ts", "Certifié"]]), {}).problems.length, 1);
});

test("the honest security lines are not flagged", () => {
  const page = readFileSync(join(root, "src/components/security-page.tsx"), "utf8");
  const { problems } = scanForBadges(new Map([["src/components/security-page.tsx", page]]), {});
  assert.deepEqual(problems, []);
});
