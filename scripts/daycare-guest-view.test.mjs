// Daycares can see the public site as a family would (Kyle, 3 Dec 2026). Guest view only hides:
// it never grants anything, and private desks ignore it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { guestViewApplies, guestViewExitPath, mayUseGuestView } from "../src/lib/guest-view.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const on = "ke_guest_view=1";

test("operators and daycare accounts may use guest view; parents may not", () => {
  assert.equal(mayUseGuestView({ email: "kyle@kidease.ca" }), true);
  assert.equal(mayUseGuestView({ email: "owner@centre.example", role: "provider" }), true);
  assert.equal(mayUseGuestView({ email: "owner@centre.example", ownsCentre: true }), true);
  assert.equal(mayUseGuestView({ email: "parent@family.example", role: "parent" }), false);
  assert.equal(mayUseGuestView({ email: null }), false);
});

test("a daycare in guest view sees public pages as a visitor; its desks ignore the cookie", () => {
  const who = { cookie: on, email: "owner@centre.example", role: "provider" };
  assert.equal(guestViewApplies({ ...who, pathname: "/" }), true);
  assert.equal(guestViewApplies({ ...who, pathname: "/fr" }), true);
  assert.equal(guestViewApplies({ ...who, pathname: "/daycare/sample-centre" }), true);
  for (const path of ["/provider", "/provider/x", "/parent", "/admin", "/menu", "/inbox", "/account", "/login", "/api/anything"]) {
    assert.equal(guestViewApplies({ ...who, pathname: path }), false, path);
  }
  assert.equal(guestViewApplies({ ...who, cookie: "other=1", pathname: "/" }), false);
  assert.equal(guestViewApplies({ cookie: on, email: "parent@family.example", role: "parent", pathname: "/" }), false);
});

test("Back goes to the daycare's Today, or Admin for operators", () => {
  assert.equal(guestViewExitPath("daycare", "en"), "/provider");
  assert.equal(guestViewExitPath("daycare", "fr"), "/fr/provider");
  assert.equal(guestViewExitPath("operator", "en"), "/admin");
});

test("guest view never adds a permission: it only renders signed out", () => {
  const route = src("src/lib/server/role-route.ts");
  // The guest-view answer is the empty, signed-out chrome, with no role, slugs or session user.
  for (const match of route.matchAll(/return \{ \.\.\.EMPTY,[^}]*guestView: true[^}]*\}/g)) {
    assert.doesNotMatch(match[0], /role:|ownedSlugs|sessionUser|signedIn: true/);
  }
  assert.match(route, /role === "provider" &&\s*guestViewApplies\(/);
  // The browser acts signed out too, so Save or Request a tour ask to sign in instead of acting as the daycare.
  const user = src("src/lib/auth/use-current-user.ts");
  assert.match(user, /return guestView \? GUEST_VIEW_STATE : state;/);
  assert.match(src("src/routes/__root.tsx"), /guestView=\{guestView\}/);
  // The phone app's daycare redirect from Explore to Today leaves guest view alone.
  assert.match(src("src/routes/index.tsx"), /chrome\.role !== "provider" \|\| chrome\.guestView/);
});

test("the daycare Menu and the Listings desk open guest view", () => {
  const menu = src("src/components/app-menu-screen.tsx");
  assert.match(menu, /data-ke="menu-see-as-parent"/);
  assert.match(menu, /onClick=\{\(\) => startGuestViewCookie\(\)\}/);
  const host = src("src/components/host-listing-desk.tsx");
  assert.equal((host.match(/onClick=\{\(\) => startGuestViewCookie\(\)\}/g) ?? []).length, 2);
  const shell = src("src/components/shell.tsx");
  assert.match(shell, /data-ke="daycare-guest-view-banner"/);
  assert.match(shell, /guestViewExitPath\("daycare", locale\)/);
});
