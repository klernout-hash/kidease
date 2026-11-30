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
  assert.match(bar, /icon=\{CircleHelp\}/);
  assert.match(bar, /icon=\{Calendar\}/);
  assert.match(bar, /icon=\{Menu\}/);
  assert.match(bar, /icon=\{User\}/);
  assert.match(bar, /icon=\{Users\}/);
  assert.match(bar, /icon=\{Smile\}/);
  assert.match(bar, /icon=\{LogIn\}/);
  for (const key of ["todayHome", "deskNavListings", "navMenu", "navCalendar", "explore", "saved", "navTours", "navMe", "navMyRoom", "navOverview", "navQueue", "navCentres", "navUsers", "navInspections", "navReports", "navHelp", "navForDaycares", "signIn", "messages"]) {
    assert.match(bar, new RegExp(`t\\("${key}"\\)`));
  }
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
