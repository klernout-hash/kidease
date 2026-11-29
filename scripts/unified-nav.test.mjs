import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DESK_NAV, visibleDeskNav } from "../src/lib/desk-nav.ts";
import { navFormFactor, SIDE_NAV_QUERY, sidebarSkipIds } from "../src/lib/nav-form-factor.ts";
import { bottomBarKind } from "../src/lib/role-access.ts";

// N-47 / N-66: one navigation pattern per form factor, the same for every role.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

test("phone and tablet portrait get tabs; tablet landscape and desktop get the sidebar", () => {
  const sizes = {
    "390x844": "tabs",
    "820x1180": "tabs",
    "951x669": "rail",
    "960x800": "tabs",
    "1080x960": "side",
    "1200x1920": "tabs",
    "1180x820": "side",
    "1920x1200": "side",
    "1280x800": "side",
  };
  for (const [size, form] of Object.entries(sizes)) {
    const [w, h] = size.split("x").map(Number);
    assert.equal(navFormFactor(w, h), form, size);
  }
  const css = src("src/styles.css");
  assert.ok(css.includes(`@custom-variant ke-side {\n  @media ${SIDE_NAV_QUERY} {`));
  // The bar steps aside at the sidebar size in every channel (web and native app).
  assert.ok(css.includes(`@media ${SIDE_NAV_QUERY} {\n  [data-ke="app-tab-bar"],\n  html[data-channel="app"] [data-ke="app-tab-bar"],`));
});

test("one sidebar: the shell renders it once, from the same entries as the tabs, with no header hamburger", () => {
  const shell = src("src/components/shell.tsx");
  const sidebar = src("src/components/shell-sidebar.tsx");
  const bar = src("src/components/app-tab-bar.tsx");
  assert.match(sidebar, /<AppTabBar variant="side" menu=\{menu\} \/>/);
  assert.match(sidebar, /data-ke="shell-sidebar"/);
  assert.match(sidebar, /hidden ke-side:flex/);
  // Sticky under the header and scrolls on its own (N-66).
  assert.match(sidebar, /ke-side:sticky top-\[calc\(var\(--ke-header-h,4rem\)/);
  assert.match(sidebar, /max-h-\[calc\(100dvh-var\(--ke-header-h,4rem\)/);
  assert.match(sidebar, /overflow-y-auto overscroll-contain/);
  // The bottom bar hides at the sidebar size.
  assert.match(bar, /className="ke-app-only ke-side:hidden fixed/);
  // Exactly one drawer trigger, and it lives in the sidebar, not the header.
  assert.equal((shell.match(/data-ke="menu-trigger"/g) ?? []).length, 1);
  const header = shell.slice(shell.lastIndexOf("<header"), shell.lastIndexOf("</header>"));
  assert.doesNotMatch(header, /menu-trigger/);
  assert.match(shell, /<ShellSidebar\s+menu=\{/);
  // No icon rail anywhere.
});

test("desk pages put their sections in the same sidebar, without repeating primary entries", () => {
  const desk = src("src/components/desk-shell.tsx");
  assert.match(desk, /sideNav=\{sideNav\}/);
  assert.match(desk, /sidebarSkipIds\(desk, \{ hostListing: session\?\.hostListing === true \}\)/);
  assert.doesNotMatch(desk, /<aside/);
  assert.deepEqual([...sidebarSkipIds("daycare", { hostListing: false })].sort(), ["listings", "messages", "today", "tours"]);
  assert.deepEqual([...sidebarSkipIds("daycare", { hostListing: true })].sort(), ["calendar", "listings", "messages", "today"]);
  // Every skipped id is a real desk item, so nothing silently disappears.
  for (const deskId of ["admin", "support", "daycare", "parent"]) {
    const ids = new Set(DESK_NAV[deskId].map((item) => item.id));
    for (const id of sidebarSkipIds(deskId)) assert.ok(ids.has(id), `${deskId}:${id}`);
  }
});

test("owner-only desk entries stay hidden from Staff, also while the centre role loads", () => {
  // The sidebar uses the same visibleDeskNav as before; a pending centre role shows nothing.
  assert.deepEqual(visibleDeskNav("daycare", { centreRolePending: true }), []);
  const desk = src("src/components/desk-shell.tsx");
  assert.match(desk, /const centreRolePending = desk === "daycare" && !session;/);
  assert.match(desk, /centreRolePending && !sessionReady \?/);
});

test("Support desk is in role nav for support roles only, never for guests or the public", () => {
  assert.equal(bottomBarKind({ role: "support", pathname: "/support", pending: false }), "support");
  assert.equal(bottomBarKind({ role: "support", pathname: "/", pending: false }), "support");
  assert.equal(bottomBarKind({ role: "guest", pathname: "/support", pending: false }), "guest");
  assert.equal(bottomBarKind({ role: "guest", pathname: "/", pending: true }), "guest");
  assert.equal(bottomBarKind({ role: "support", pathname: "/", pending: true }), "guest");
  assert.equal(bottomBarKind({ role: "parent", pathname: "/", pending: false }), "parent");
  const bar = src("src/components/app-tab-bar.tsx");
  const guest = bar.slice(bar.indexOf('{kind === "guest" && !storeTabs ? ('), bar.indexOf("</>", bar.indexOf('{kind === "guest" && !storeTabs ? (')));
  assert.doesNotMatch(guest, /support/i);
  assert.match(bar, /\{kind === "support" && !storeTabs \? \(/);
});

test("gov keeps its Access-gated home link and the sidebar does not assume /gov is public", () => {
  const bar = src("src/components/app-tab-bar.tsx");
  assert.match(bar, /to=\{governmentHomePath\(pathname, locale\)\}/);
  assert.doesNotMatch(src("src/components/shell-sidebar.tsx"), /\/gov/);
});

test("phone home waits for the help position check before showing the launcher", () => {
  const css = src("src/styles.css");
  const launcher = src("src/components/help-launcher-shell.tsx");
  assert.match(
    css,
    /@media \(max-width: 767px\) \{\s*html\[data-channel="app"\]:has\(\[data-ke="home-discovery-surface"\]\) \.ke-help-bot:not\(\[data-position-checked\]\) \{\s*visibility: hidden;/,
  );
  assert.match(launcher, /else delete node\.dataset\.covering;\s*node\.dataset\.positionChecked = "1";/);
});
