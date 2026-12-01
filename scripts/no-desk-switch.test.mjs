import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { accountDeskFor, canVisitDesk, desksFor, headerDesks, homeLandPath, showDeskSwitcher } from "../src/lib/desks.ts";
import { en as copyEn } from "../src/lib/copy-en.ts";
import { fr as copyFr } from "../src/lib/copy-fr.ts";

// Kyle, Nov 28: one account per role. Only Admin can open both the Parent and
// the Daycare desk. Nobody else is ever offered a Parent <-> Daycare switch.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

const NON_ADMIN = [
  { role: "parent" },
  { role: "parent", ownsCentre: true }, // centre staff / owner stored as parent
  { role: "provider" },
  { role: "provider", ownsCentre: true },
  { role: "government" },
  { role: "support" },
  { role: "support_lead" },
];
const EMAILS = [undefined, "someone@example.com", "kyle@kidease.ca"];

test("no non-admin role gets a desk switcher or both Parent and Daycare desks", () => {
  for (const input of NON_ADMIN) {
    const desks = desksFor(input);
    for (const email of EMAILS) {
      const label = `${input.role}${input.ownsCentre ? "+centre" : ""} ${email ?? "(no email)"}`;
      assert.equal(showDeskSwitcher(desks, input.role, email), false, label);
      const visible = headerDesks(desks, input.role, email);
      assert.equal(visible.includes("parent") && visible.includes("provider"), false, label);
      // A stale client list with every desk still never unlocks a switch.
      assert.equal(showDeskSwitcher(["admin", "support", "provider", "parent"], input.role, email), false, label);
    }
  }
  // "staff" is not a stored role; it parses to parent and must stay closed too.
  assert.equal(showDeskSwitcher(["provider", "parent"], "staff"), false);
});

test("a daycare account has no Parent desk and lands on its own desk", () => {
  const desks = desksFor({ role: "provider" });
  assert.deepEqual(desks, ["provider"]);
  assert.equal(canVisitDesk(desks, "parent", "provider"), false);
  assert.equal(homeLandPath({ role: "provider", desks, sticky: "parent" }), "/provider");
  const parentRoute = src("src/routes/parent.tsx");
  assert.match(parentRoute, /canVisitDesk\(session\.desks, "parent", session\.role, session\.email\)/);
  assert.match(parentRoute, /<Navigate to=\{providerDeskPath\(pathname\)\} search=\{\{ desk: "today" \}\} replace \/>/);
});

test("Admin keeps Parent, Daycare and Admin", () => {
  const desks = desksFor({ role: "admin" });
  assert.equal(showDeskSwitcher(desks, "admin", "kyle@kidease.ca"), true);
  assert.deepEqual(headerDesks(desks, "admin", "kyle@kidease.ca"), ["parent", "provider", "admin"]);
});

test("the Switch to Parent / Switch to Daycare copy is gone in EN and FR", () => {
  for (const [name, copy] of [["en", copyEn], ["fr", copyFr]]) {
    for (const key of ["switchToParent", "switchToDaycare", "switchingToParent", "switchingToDaycare"]) {
      assert.equal(key in copy, false, `${name}.${key}`);
    }
    for (const [key, value] of Object.entries(copy)) {
      if (typeof value !== "string") continue;
      assert.doesNotMatch(value, /switch to (parent|daycare)\b|switching to (parent|daycare)/i, `${name}.${key}`);
      assert.doesNotMatch(value, /passer en mode (parent|garderie)|passage au mode (parent|garderie)/i, `${name}.${key}`);
    }
  }
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|json)$/.test(name)) out.push(full);
  }
  return out;
}

test("no component renders a role switch row, pill or switching screen", () => {
  assert.equal(existsSync(join(root, "src/components/role-switch-pill.tsx")), false);
  for (const file of walk(join(root, "src"))) {
    const text = readFileSync(file, "utf8");
    const rel = file.slice(root.length + 1);
    assert.doesNotMatch(text, /RoleSwitchPill|AirbnbDeskPill|roleSwitchTarget/, rel);
    assert.doesNotMatch(text, /data-ke="(role-switch-row|mode-switch|airbnb-desk-pill)"/, rel);
    assert.doesNotMatch(text, /"(switchToParent|switchToDaycare|switchingToParent|switchingToDaycare)"/, rel);
  }
  // The only switcher left is the Admin one, behind showDeskSwitcher.
  const switcher = src("src/components/desk-switcher.tsx");
  assert.match(switcher, /if \(!session \|\| !showDeskSwitcher\(session\.desks, session\.role, session\.email\)\) return null;/);
  for (const rel of ["src/components/desk-shell.tsx", "src/components/nav-drawer.tsx"]) {
    assert.match(src(rel), /showDeskSwitcher\(session\.desks, session\.role, session\.email\)/, rel);
  }
});

test("e2e smoke checks the daycare sidebar and Menu for a switch entry", () => {
  const e2e = src("scripts/e2e-smoke.mjs");
  assert.match(e2e, /signed-in-no-desk-switch-provider/);
  assert.match(e2e, /signed-in-no-desk-switch-provider-menu/);
});

test("account desk hints must be allowed for the loaded session", () => {
  for (const input of NON_ADMIN) {
    const desks = desksFor(input);
    for (const asked of ["parent", "provider"]) {
      if (desks.includes(asked)) continue;
      const session = { role: input.role, desks };
      assert.equal(accountDeskFor({ asked, sticky: asked, session, ready: true }), desks[0] ?? null);
      assert.equal(accountDeskFor({ asked, sticky: asked, session: null, ready: false }), null);
    }
  }
});
