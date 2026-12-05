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
  showsCentrePageParentActions,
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

test("the /c/ centre page: only parents and guests get the asks (live smoke after #1384/#1385)", () => {
  assert.equal(showsCentrePageParentActions(chrome("parent")), true);
  assert.equal(showsCentrePageParentActions(chrome("guest")), true);
  assert.equal(showsCentrePageParentActions(chrome("provider")), false);
  assert.equal(showsCentrePageParentActions(chrome("provider", { ownedSlugs: ["x"] })), false);
  assert.equal(showsCentrePageParentActions(chrome("admin")), false);
  assert.equal(showsCentrePageParentActions(chrome("government")), false);
  assert.equal(showsCentrePageParentActions(chrome("support")), false);
  // Nobody gets them while the role chrome is still loading, signed in or not.
  assert.equal(showsCentrePageParentActions({ pending: true, signedIn: true, role: "guest" }), false);
  assert.equal(showsCentrePageParentActions({ pending: true, signedIn: false, role: "guest" }), false);
  // A signed-in account whose stored role maps to guest is not treated as a parent.
  assert.equal(showsCentrePageParentActions({ pending: false, signedIn: true, role: "guest" }), false);
  const page = src("src/routes/c.$slug.tsx");
  assert.match(page, /const parentActions = showsCentrePageParentActions\(chrome\);/);
  assert.doesNotMatch(page, /showsParentListingActions\(actionMode\)/);
});

test("parent Saved: centred 1120px column, its own card grid, standard photo ratio", () => {
  const css = src("src/styles.css");
  const rootRule = css.match(/\n\.ke-saved-root \{([^}]*)\}/);
  assert.ok(rootRule, "top-level .ke-saved-root rule");
  assert.match(rootRule[1], /max-width: 1120px;/);
  assert.match(rootRule[1], /margin-inline: auto;/);
  // Not inside the clean-look block, so it applies to every look.
  assert.ok(css.indexOf(rootRule[0]) < css.indexOf("Clean look. Every rule below"));
  assert.match(css, /\.ke-saved-root \.ke-saved-grid \{[^}]*grid-template-columns: repeat\(auto-fill, minmax\(min\(100%, 14\.5rem\), 1fr\)\);/);
  assert.match(css, /\.ke-saved-root \.ke-saved-grid \.ke-card-photo \{[^}]*aspect-ratio: var\(--ke-card-photo-ratio\);/);
  const shortlist = src("src/components/parent-shortlist.tsx");
  // The narrow search list's columns follow window height and channel: one full-width card
  // with a tall photo on a short laptop window. Saved must not use it.
  assert.doesNotMatch(shortlist, /ke-listings-narrow/);
  assert.match(shortlist, /className="ke-saved-grid" data-ke="saved-grid"/);
  assert.equal((shortlist.match(/mx-auto mt-6 w-full max-w-\[1120px\]/g) || []).length, 2);
});
