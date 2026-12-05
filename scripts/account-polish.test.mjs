// Account polish after the hub shipped (Kyle, Dec 5): no stray widgets, no loud loading text, no blank previews.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const account = src("src/routes/account.tsx");
const hub = src("src/components/account-hub.tsx");
const vault = src("src/components/family-vault.tsx");

test("the account page does not render the unstyled Help and Take the tour links", () => {
  assert.doesNotMatch(account, /FirstRunMenuLinks/);
});

test("the documents loading line is visually hidden but still announced", () => {
  const lines = vault.split("\n").filter((line) => line.includes("familyDocsLoading"));
  assert.equal(lines.length, 2);
  for (const line of lines) assert.match(line, /sr-only/);
  for (const line of lines) assert.match(line, /role="status"/);
});

test("hub previews show a skeleton while loading and retry once", () => {
  assert.match(hub, /account-hub-skeleton-/);
  assert.match(hub, /motion-reduce:animate-none/);
  assert.match(account, /async function loadOnce/);
  for (const call of ["getMyCaslConsents", "getMySearchAnchors", "listWalletMethods", "loadProfileDesk"]) {
    assert.match(account, new RegExp(`loadOnce\\(\\(\\) => ${call}\\(`));
  }
  assert.match(account, /pending=\{hubPending\}/);
  assert.match(account, /cityPending=/);
});
