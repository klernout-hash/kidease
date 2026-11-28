import assert from "node:assert/strict";
import { test } from "node:test";
import {
  destinationAfterSignIn,
  guardPrivatePath,
  homeForRole,
  listingActionMode,
  showsOwnListingEdit,
  showsParentBrowseActions,
  navRoleForSession,
  serverSaysGuest,
  privateReturnPath,
  bottomBarKind,
  roleFlipAllowed,
  roleNavItems,
  chromeRole,
  upgradeNavLabel,
} from "../src/lib/role-access.ts";

test("public browse stays open and private URLs follow the role", () => {
  assert.equal(guardPrivatePath({ pathname: "/search", signedIn: false }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/daycare/city/winnipeg", signedIn: false }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/daycare/little-fox", signedIn: false }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/parent", signedIn: false }).kind, "signin");
  assert.deepEqual(guardPrivatePath({ pathname: "/dashboard", signedIn: false }), {
    kind: "signin",
    next: "/dashboard",
  });
  assert.equal(guardPrivatePath({ pathname: "/fr/dashboard", signedIn: false }).kind, "signin");
  assert.equal(guardPrivatePath({ pathname: "/dashboard", signedIn: true, role: "provider" }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/parent/daily-feed", signedIn: false }).kind, "signin");
  assert.equal(guardPrivatePath({ pathname: "/provider/leads", signedIn: false }).kind, "signin");
  assert.equal(guardPrivatePath({ pathname: "/provider/families", signedIn: false }).kind, "signin");
  assert.equal(guardPrivatePath({ pathname: "/inbox/thread-1", signedIn: false }).kind, "signin");
  assert.equal(guardPrivatePath({ pathname: "/parent/signup", signedIn: false }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/provider/subscription", signedIn: false }).kind, "signin");
  assert.equal(guardPrivatePath({ pathname: "/admin", signedIn: false }).kind, "not_found");
  assert.equal(guardPrivatePath({ pathname: "/admin", signedIn: true, role: "parent" }).kind, "not_found");
  assert.equal(guardPrivatePath({ pathname: "/admin", signedIn: true, role: "provider" }).kind, "not_found");
  assert.equal(guardPrivatePath({ pathname: "/admin", signedIn: true, role: "admin" }).kind, "allow");
  assert.deepEqual(guardPrivatePath({ pathname: "/provider", signedIn: true, role: "parent" }), {
    kind: "home",
    to: "/parent",
  });
  for (const prefix of ["", "/fr"]) {
    assert.deepEqual(guardPrivatePath({ pathname: prefix + "/parent", signedIn: true, role: "provider" }), {
      kind: "home",
      to: prefix + "/provider",
    });
    assert.deepEqual(guardPrivatePath({ pathname: prefix + "/provider", signedIn: true, role: "parent" }), {
      kind: "home",
      to: prefix + "/parent",
    });
    assert.equal(guardPrivatePath({ pathname: prefix + "/parent", signedIn: true, role: "admin" }).kind, "allow");
    assert.equal(guardPrivatePath({ pathname: prefix + "/provider", signedIn: true, role: "admin" }).kind, "allow");
  }
  assert.equal(guardPrivatePath({ pathname: "/inbox", signedIn: true, role: "parent" }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/account", signedIn: true, role: "provider" }).kind, "allow");
  assert.deepEqual(guardPrivatePath({ pathname: "/parent?tab=payments", signedIn: false }), {
    kind: "signin",
    next: "/parent?tab=payments",
  });
  assert.equal(guardPrivatePath({ pathname: "/parent", signedIn: true, degraded: true }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/provider", signedIn: false, degraded: true }).kind, "allow");
  assert.equal(guardPrivatePath({ pathname: "/admin", signedIn: true, degraded: true }).kind, "not_found");
  assert.equal(privateReturnPath({ pathname: "/parent", href: "/parent?tab=payments" }), "/parent?tab=payments");
  assert.equal(navRoleForSession({ role: "parent", ownsCentre: true }), "provider");
  assert.equal(navRoleForSession({ role: "parent", activeMember: true }), "provider");
  assert.equal(navRoleForSession({ role: "parent" }), "parent");
  assert.equal(navRoleForSession({ role: "provider" }), "provider");
});

test("sign-in lands on the stored role home unless the next path is allowed", () => {
  assert.equal(destinationAfterSignIn({ role: "parent" }), "/parent");
  assert.equal(destinationAfterSignIn({ role: "provider" }), "/provider");
  assert.equal(destinationAfterSignIn({ role: "admin" }), "/admin");
  assert.equal(destinationAfterSignIn({ role: "parent", next: "/search" }), "/search");
  assert.equal(destinationAfterSignIn({ role: "parent", next: "/provider" }), "/parent");
  assert.equal(destinationAfterSignIn({ role: "provider", next: "/parent?tab=saved" }), "/provider");
  assert.equal(destinationAfterSignIn({ role: "provider", next: "/search" }), "/search");
  assert.equal(destinationAfterSignIn({ role: "parent", ownsCentre: true }), "/provider");
  assert.equal(destinationAfterSignIn({ role: "parent", ownsCentre: true, next: "/parent" }), "/provider");
  assert.equal(
    destinationAfterSignIn({ role: "provider", next: "/invite/tok" }),
    "/invite/tok",
  );
  assert.equal(
    destinationAfterSignIn({ role: "parent", ownsCentre: true, next: "/invite/tok" }),
    "/invite/tok",
  );
  assert.equal(destinationAfterSignIn({ role: "parent", next: "/invite/tok" }), "/invite/tok");
  assert.equal(destinationAfterSignIn({ role: "admin", next: "/parent" }), "/parent");
  assert.equal(destinationAfterSignIn({ role: "admin", ownsCentre: true, next: "/parent" }), "/parent");
  assert.equal(homeForRole("support"), "/support");
});

test("menus stay on one role and the plan label switches when paid", () => {
  assert.equal(upgradeNavLabel(false), "Upgrade");
  assert.equal(upgradeNavLabel(true), "My plan");
  const parent = roleNavItems({ role: "parent", paid: false, subscriptionsOn: true }).map((item) => item.label);
  const parentPaid = roleNavItems({ role: "parent", paid: true, subscriptionsOn: true }).map((item) => item.label);
  const parentHidden = roleNavItems({ role: "parent", paid: false }).map((item) => item.label);
  const daycare = roleNavItems({ role: "provider", paid: true, subscriptionsOn: true }).map((item) => item.label);
  const daycareFree = roleNavItems({ role: "provider", paid: false, subscriptionsOn: true }).map((item) => item.label);
  const daycareHidden = roleNavItems({ role: "provider", paid: false }).map((item) => item.label);
  const guest = roleNavItems({ role: "guest", subscriptionsOn: true }).map((item) => item.label);
  const guestHidden = roleNavItems({ role: "guest" }).map((item) => item.label);
  assert.ok(parent.includes("Saved"));
  assert.ok(parent.includes("Upgrade"));
  assert.equal(parentHidden.includes("Upgrade"), false);
  assert.equal(parentHidden.includes("My plan"), false);
  assert.equal(parent.includes("My plan"), false);
  assert.ok(parentPaid.includes("My plan"));
  assert.equal(parentPaid.includes("Upgrade"), false);
  assert.equal(parent.includes("My listing"), false);
  assert.ok(daycare.includes("Today"));
  assert.equal(daycare.includes("My plan"), false);
  assert.equal(daycare.includes("Upgrade"), false);
  assert.equal(daycareFree.includes("Upgrade"), false);
  assert.equal(daycareHidden.includes("Upgrade"), false);
  assert.equal(daycareHidden.includes("My plan"), false);
  assert.equal(daycare.includes("Saved"), false);
  assert.ok(guest.includes("Sign in"));
  assert.ok(guest.includes("List your daycare"));
  assert.equal(guest.includes("I'm a parent"), false);
  assert.ok(guest.includes("Plans"));
  assert.equal(guestHidden.includes("Plans"), false);
  assert.equal(guest.includes("Subscription"), false);
  assert.equal(guest.includes("Upgrade"), false);
  assert.equal(guest.includes("My plan"), false);
  assert.equal(roleNavItems({ role: "parent" }).find((item) => item.id === "home")?.to, "/parent");
  assert.equal(roleNavItems({ role: "guest", subscriptionsOn: true }).find((item) => item.id === "plans")?.to, "/plans");
  assert.equal(roleNavItems({ role: "guest" }).some((item) => item.id === "plans"), false);
  assert.equal(guest.includes("Admin"), false);
  assert.equal(roleNavItems({ role: "admin" }).some((item) => item.label === "Admin"), false);
});

test("only an admin can change tabs with a desk hint", () => {
  for (const pathname of ["/account", "/menu", "/search", "/inbox", "/fr/parent"]) {
    assert.equal(bottomBarKind({ role: "provider", pathname, pending: false, highlightedDesk: "parent" }), "daycare");
  }
  assert.equal(bottomBarKind({ role: "parent", pathname: "/fr/provider", pending: false, highlightedDesk: "provider" }), "parent");
  assert.equal(bottomBarKind({ role: "guest", pathname: "/search", pending: false, highlightedDesk: "parent" }), "guest");
  assert.equal(bottomBarKind({ role: "admin", pathname: "/search", pending: false, highlightedDesk: "parent" }), "parent");
  assert.equal(bottomBarKind({ role: "admin", pathname: "/search", pending: false, highlightedDesk: "provider" }), "daycare");
});

test("listing actions follow the viewer, and a role sticks after sign-up", () => {
  assert.equal(listingActionMode({ role: "guest", ownsListing: false }), "parent");
  assert.equal(listingActionMode({ role: "parent", ownsListing: false }), "parent");
  assert.equal(listingActionMode({ role: "provider", ownsListing: false }), "none");
  assert.equal(listingActionMode({ role: "provider", ownsListing: true }), "edit");
  assert.equal(listingActionMode({ role: "admin", ownsListing: false }), "all");
  assert.equal(showsParentBrowseActions("parent"), true);
  assert.equal(showsParentBrowseActions("guest"), true);
  assert.equal(showsParentBrowseActions("provider"), false);
  assert.equal(showsParentBrowseActions("government"), false);
  assert.equal(showsOwnListingEdit("edit", true), true);
  assert.equal(showsOwnListingEdit("edit", false), false);
  assert.equal(showsOwnListingEdit("none", true), false);
  assert.equal(roleFlipAllowed("parent", "provider", 60_000), true);
  assert.equal(roleFlipAllowed("parent", "provider", 31 * 60 * 1000), false);
  assert.equal(roleFlipAllowed("admin", "parent", 0), false);
});

test("a server guest stays signed out while the browser session is still starting", () => {
  const guest = { signedIn: false, role: null, degraded: false };
  assert.equal(serverSaysGuest(guest, false), true);
  assert.equal(serverSaysGuest(guest, true), false);
  assert.equal(serverSaysGuest({ signedIn: true, role: null, degraded: false }, false), false);
  assert.equal(serverSaysGuest({ signedIn: false, role: "parent", degraded: false }, false), false);
  assert.equal(serverSaysGuest(null, false), false);
});


test("the shared navigation shows the Support desk only to Support roles", () => {
  for (const role of ["guest", "parent", "provider", "admin", "government", "support", "support_lead"]) {
    const nav = roleNavItems({ role: chromeRole(role) });
    assert.equal(nav.some((item) => item.to === "/support"), role === "support" || role === "support_lead", role);
  }
});
