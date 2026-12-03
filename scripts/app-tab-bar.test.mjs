import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

test("app tab bar uses one tab set per desk, including on Menu", () => {
  const bar = src("src/components/app-tab-bar.tsx");
  const lite = src("src/components/shell-lite.tsx");
  const shell = src("src/components/shell.tsx");
  const menu = src("src/routes/menu.tsx");

  assert.match(bar, /icon=\{Search\}/);
  assert.match(bar, /icon=\{Heart\}/);
  assert.match(bar, /icon=\{ClipboardCheck\}/);
  assert.match(bar, /icon=\{MessageCircle\}/);
  assert.match(bar, /icon=\{Home\}/);
  assert.match(bar, /icon=\{Building2\}/);
  assert.match(bar, /icon=\{ClipboardList\}/);
  assert.match(bar, /icon=\{Calendar\}/);
  assert.match(bar, /icon=\{Menu\}/);
  assert.match(bar, /icon=\{User\}/);
  assert.match(bar, /icon=\{Users\}/);
  assert.match(bar, /icon=\{Smile\}/);
  for (const key of ["todayHome", "deskNavListings", "navMenu", "navCalendar", "explore", "saved", "navTours", "navMe", "navMyRoom", "navOverview", "navQueue", "navCentres", "navUsers", "navInspections", "navReports", "profile", "messages"]) {
    assert.match(bar, new RegExp(`t\\("${key}"\\)`));
  }
  // Guests: Explore, Saved, Profile. No Tours and no Messages before sign-in (Kyle, 3 Dec 2026). Sign in, For daycares and Help live under Profile.
  // The guest Tours tab is drawn under 900px only; wider screens keep the four tabs.
  assert.match(bar, /search=\{\{ next: "\/parent\?tab=saved" \}\}\s*label=\{t\("saved"\)\}\s*icon=\{Heart\}\s*marker="saved"\s*active=\{false\}\s*\/>[\s\S]*?<Tab\s*to=\{menuDeskPath\(pathname\)\}\s*label=\{t\("profile"\)\}\s*icon=\{User\}\s*marker="profile"/);
  const guestTabs = bar.slice(bar.indexOf('{kind === "guest" && !storeTabs ? ('), bar.indexOf("export function tabInitials"));
  assert.doesNotMatch(guestTabs, /marker="messages"/);
  assert.doesNotMatch(guestTabs, /marker="bookings"|navTours/);
  assert.doesNotMatch(guestTabs, /next: "\/inbox"/);
  // Signed-in parents: under 900px the last tab reads Profile and shows their initials; Messages gets a dot when unread.
  assert.match(bar, /label=\{t\("navMe"\)\} phoneLabel=\{t\("profile"\)\} icon=\{User\} marker="me" badge=\{notificationBadge\} initials=\{initials\}/);
  assert.match(bar, /icon=\{MessageCircle\}\s*phoneIcon=\{MessageSquare\}\s*marker="messages"\s*dot=\{messageDot\}/);
  assert.doesNotMatch(bar, /marker="(for-daycares|help|sign-in)"/);
  assert.match(bar, /kind === "guest" && !storeTabs\s*\? "grid-cols-3"\s*: storeTabs \|\| staffDesk\s*\? "grid-cols-4"/);
  assert.match(bar, /search=\{\{ tab: "queue" \}\}/);
  assert.match(bar, /search=\{\{ tab: "queue", stat: "waiting" \}\}/);
  assert.match(bar, /search=\{\{ tab: "daycares" \}\}/);
  assert.match(bar, /search=\{\{ tab: "people" \}\}/);
  assert.match(bar, /search=\{\{ tab: "tours" \}\}/);
  assert.doesNotMatch(bar, /navImParent/);
  assert.doesNotMatch(bar, /navImDaycare/);
  assert.match(bar, /bottomBarKind/);
  assert.doesNotMatch(bar, /label="Desk"[\s\S]{0,80}icon=\{Search\}/);
  assert.doesNotMatch(bar, /label=\{t\("enrolled"\)\}/);
  assert.match(bar, /className="size-5 shrink-0"/);
  assert.match(bar, /data-ke="app-tab-bar"/);
  assert.match(bar, /data-ke="app-tab"/);
  assert.match(bar, /active \? "text-primary" : "text-muted"/);

  assert.match(lite, /<AppTabBar \/>/);
  assert.doesNotMatch(lite, /MenuAppTabs/);
  assert.doesNotMatch(lite, /place-items-center">\s*Search/);
  assert.match(menu, /<ShellLite appTabs>/);

  assert.match(shell, /<AppTabBar \/>/);
  assert.doesNotMatch(shell, /function Tab\(/);
});

test("staff desk uses the locked bottom bar, not the old side rail", () => {
  const bar = src("src/components/app-tab-bar.tsx");
  const staff = bar.slice(bar.indexOf("staffDesk ? ("), bar.indexOf('kind === "parent"'));
  assert.ok(staff.length > 80);
  assert.match(staff, /search=\{\{ desk: "today" \}\}/);
  assert.match(staff, /t\("todayHome"\)/);
  assert.match(staff, /search=\{\{ desk: "care" \}\}/);
  assert.match(staff, /t\("navMyRoom"\)/);
  assert.match(staff, /search=\{\{ view: "centre" \}\}/);
  assert.match(staff, /t\("messages"\)/);
  assert.match(staff, /t\("navMe"\)/);
  assert.doesNotMatch(staff, /menu-trigger|app-rail|hamburger/i);
  assert.match(src("src/routes/provider.tsx"), /<DeskShell/);
  assert.match(src("src/styles.css"), /html\[data-desk="1"\] \[data-ke="desk-layout"\] > aside/);
});
