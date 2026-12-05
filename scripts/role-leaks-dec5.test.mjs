// Dec 5 live E2E: daycare accounts saw parent-only actions, parents saw a claim
// "WAITING" bar, the phone daycare menu listed Badges twice, and search said
// "Saved centres only" while its pins loaded. Each test fails on the old code.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  listingActionModeForChrome,
  showsListingClaimStatus,
  showsOwnListingEdit,
  showsParentListingActions,
} from "../src/lib/role-access.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

const chrome = (role, extra = {}) => ({
  pending: false,
  signedIn: role !== "guest",
  role,
  ...extra,
});

test("daycare accounts never get parent listing actions; admin gets both", () => {
  assert.equal(
    showsParentListingActions(listingActionModeForChrome(chrome("provider"), true)),
    false,
  );
  assert.equal(
    showsParentListingActions(listingActionModeForChrome(chrome("provider"), false)),
    false,
  );
  assert.equal(
    showsOwnListingEdit(listingActionModeForChrome(chrome("provider"), true), true),
    true,
  );
  assert.equal(
    showsParentListingActions(listingActionModeForChrome(chrome("parent"), false)),
    true,
  );
  assert.equal(showsParentListingActions(listingActionModeForChrome(chrome("guest"), false)), true);
  assert.equal(
    showsParentListingActions(listingActionModeForChrome(chrome("government"), false)),
    false,
  );
  const admin = listingActionModeForChrome(chrome("admin"), true);
  assert.equal(showsParentListingActions(admin), true);
  assert.equal(showsOwnListingEdit(admin, true), true);
});

test("a signed-in visitor whose role is still loading sees no parent actions", () => {
  const loading = { pending: true, signedIn: true, role: "guest" };
  assert.equal(listingActionModeForChrome(loading, false), "none");
  assert.equal(showsParentListingActions(listingActionModeForChrome(loading, false)), false);
  // A real guest (not signed in) still gets the asks.
  assert.equal(
    showsParentListingActions(
      listingActionModeForChrome({ pending: true, signedIn: false, role: "guest" }, false),
    ),
    true,
  );
});

test("claim review status shows to the owner and admin only", () => {
  assert.equal(
    showsListingClaimStatus(listingActionModeForChrome(chrome("parent"), false), false),
    false,
  );
  assert.equal(
    showsListingClaimStatus(listingActionModeForChrome(chrome("guest"), false), false),
    false,
  );
  assert.equal(
    showsListingClaimStatus(listingActionModeForChrome(chrome("provider"), false), false),
    false,
  );
  assert.equal(
    showsListingClaimStatus(listingActionModeForChrome(chrome("provider"), true), true),
    true,
  );
  assert.equal(
    showsListingClaimStatus(listingActionModeForChrome(chrome("admin"), false), false),
    true,
  );
  const page = src("src/routes/daycare.$slug.tsx");
  assert.match(
    page,
    /showsListingClaimStatus\(actionMode, ownsListing\) \? \(\s*<ListingStatusBadge/,
  );
});

test("the /c/ centre page gates Request a tour and Join the waitlist by role", () => {
  const page = src("src/routes/c.$slug.tsx");
  assert.match(page, /listingActionModeForChrome\(chrome, ownsListing\)/);
  assert.match(
    page,
    /\{parentActions \? \(\s*<>\s*<Link[\s\S]*?ask: "tour"[\s\S]*?ask: "waitlist"[\s\S]*?<\/>\s*\) : null\}/,
  );
});

test("listing pages read role chrome through the pending-safe helper", () => {
  const page = src("src/routes/daycare.$slug.tsx");
  assert.doesNotMatch(page, /listingActionMode\(\{/);
  assert.match(
    page,
    /function EarlyListingActions[\s\S]*?showsParentListingActions\(listingActionModeForChrome\(chrome, false\)\)/,
  );
});

test("search map never says Saved centres only while its scoped pins load", () => {
  const search = src("src/routes/search.tsx");
  assert.match(search, /\{ itemsOnly: true as const, itemsSource: "results" as const \}/);
  const map = src("src/components/map-view.tsx");
  assert.match(map, /itemsOnly && itemsSource === "saved"\s*\? t\("mapSavedOnly"\)/);
});

test("the phone daycare menu lists Badges once", () => {
  const phone = src("src/components/phone-category-menu.tsx");
  const hostGroups = phone.slice(
    phone.indexOf("function hostGroups"),
    phone.indexOf("function parentGroups"),
  );
  assert.doesNotMatch(hostGroups, /desk: "top-rated"/);
  // The owner-only Business group keeps the one Badges row.
  assert.match(phone, /marker="top-rated"/);
});
