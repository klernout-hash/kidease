import assert from "node:assert/strict";
import { test } from "node:test";
import { AXE_DESK_PAGES, AXE_DESK_ROLES, AXE_PAGES, blockingViolations, listingPathFromHref, loopbackOrigin } from "./a11y-axe-lib.mjs";

test("axe covers the key pages in English and French", () => {
  const paths = AXE_PAGES.map((item) => item.path);
  for (const path of ["/", "/fr", "/login", "/fr/login", "/signup", "/fr/signup", "/account", "/fr/account", "/provider", "/fr/provider", "/parent", "/fr/parent"]) {
    assert.ok(paths.includes(path), path);
  }
});

test("only serious and critical axe results block", () => {
  const blocked = blockingViolations([
    { id: "color-contrast", impact: "serious" },
    { id: "button-name", impact: "critical" },
    { id: "region", impact: "moderate" },
    { id: "note", impact: "minor" },
  ]);
  assert.deepEqual(blocked.map((item) => item.id), ["color-contrast", "button-name"]);
});

test("listing links stay on a centre page", () => {
  assert.equal(listingPathFromHref("/daycare/centre-one"), "/daycare/centre-one");
  assert.equal(listingPathFromHref("/fr/daycare/centre-one"), "/fr/daycare/centre-one");
  assert.equal(listingPathFromHref("/daycare/city/winnipeg"), null);
  assert.equal(listingPathFromHref("/fr/daycare/city/winnipeg"), null);
  assert.equal(listingPathFromHref("https://www.kidease.ca/daycare/centre-one?x=1"), "/daycare/centre-one");
});

test("axe covers the main screen of all six desks with role fixtures", () => {
  assert.deepEqual([...AXE_DESK_ROLES], ["guest", "parent", "provider", "staff", "admin", "government"]);
  for (const role of AXE_DESK_ROLES) {
    assert.ok(AXE_DESK_PAGES.some((item) => item.role === role), role);
  }
  for (const path of ["/parent", "/fr/parent", "/provider?desk=today", "/fr/provider?desk=today", "/admin?tab=queue", "/gov", "/fr/gov"]) {
    assert.ok(AXE_DESK_PAGES.some((item) => item.path === path), path);
  }
});

test("desk scans only seed a loopback preview", () => {
  assert.equal(loopbackOrigin("http://127.0.0.1:8081"), true);
  assert.equal(loopbackOrigin("http://localhost:8081"), true);
  assert.equal(loopbackOrigin("https://www.kidease.ca"), false);
  assert.equal(loopbackOrigin("https://kidease-git-x.vercel.app"), false);
  assert.equal(loopbackOrigin("not a url"), false);
});
