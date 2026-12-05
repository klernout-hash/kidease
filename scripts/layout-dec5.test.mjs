// Dec 5 E2E layout pass: account column, Delete account placement, toasts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESK_GROUPS } from "../src/lib/desk-nav.ts";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("parent account column is centred on laptop", () => {
  assert.match(src("src/routes/account.tsx"), /desk === "parent" \? "mx-auto max-w-lg pb-3"/);
});

test("Delete account is the last account row, quiet danger; Wallet stays", () => {
  const account = src("src/routes/account.tsx");
  const list = account.slice(account.indexOf("const sections = ["), account.indexOf("].filter((item) => {"));
  const ids = [...list.matchAll(/id: "([a-z-]+)" as const/g)].map((m) => m[1]);
  assert.equal(ids.at(-1), "delete");
  assert.ok(ids.includes("wallet"));
  assert.match(account, /item\.id === "delete" && "mt-4 border-b-0 text-sm text-danger"/);
});

test("daycare desk menu puts Delete account last, under Settings", () => {
  const groups = DESK_GROUPS.daycare;
  assert.ok(!groups.find((g) => g.id === "account").itemIds.includes("delete"));
  assert.equal(groups.at(-1).id, "settings");
  assert.equal(groups.at(-1).itemIds.at(-1), "delete");
  assert.match(src("src/components/nav-drawer.tsx"), /danger \? "text-sm font-normal text-danger hover:bg-surface"/);
});

test("toasts sit below the header on every device", () => {
  const toaster = src("src/components/kidease-toaster.tsx");
  assert.match(toaster, /offset=\{\{ top: TOAST_TOP \}\}/);
  assert.match(toaster, /mobileOffset=\{\{ top: TOAST_TOP \}\}/);
  assert.match(toaster, /var\(--ke-header-h/);
});

test("Get alerts waits for the save confirmation to close", () => {
  const prompt = src("src/components/get-alerts-prompt.tsx");
  assert.match(prompt, /if \(successShowing\(\) && waitedMs < SUCCESS_WAIT_MAX_MS\)/);
  assert.match(prompt, /\[data-success-variant\]/);
});
