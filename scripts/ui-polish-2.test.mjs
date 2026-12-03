import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("every desk's main screen uses the shared desk kit", () => {
  const kit = read("src/components/desk-kit.tsx");
  for (const name of ["DeskHeader", "StatTile", "StatusChip", "EmptyState", "ListRow", "ChipRow", "NoticeCard"]) {
    assert.match(kit, new RegExp(`export function ${name}\\(`), name);
  }
  // One colour code everywhere: word plus mark, never colour alone.
  assert.match(kit, /export type StatusTone = "act" \| "wait" \| "good" \| "info" \| "closed";/);
  assert.match(kit, /data-status=\{tone\}/);
  const desks = {
    guest: ["src/components/desk-open-spots.tsx", /<DeskHeader/],
    parent: ["src/components/parent-home.tsx", /<StatusChip/],
    daycare: ["src/components/host-style-today.tsx", /<DeskHeader[\s\S]*<StatusChip/],
    staff: ["src/routes/provider.tsx", /data-ke="staff-today"[\s\S]{0,200}<DeskHeader/],
    admin: ["src/components/admin-desk-page.tsx", /<StatTile[\s\S]*<StatusChip|<StatusChip[\s\S]*<StatTile/],
    government: ["src/components/gov/gov-desk-page.tsx", /<StatTile/],
  };
  for (const [desk, [file, pattern]] of Object.entries(desks)) {
    const text = read(file);
    assert.match(text, /from "@\/components\/desk-kit"/, `${desk} imports the kit`);
    assert.match(text, pattern, `${desk} uses the kit`);
  }
  assert.match(read("src/components/gov/gov-dashboard.tsx"), /<StatusChip tone="closed">/);
  assert.match(read("src/components/tour-calendar-page.tsx"), /<StatusChip tone=\{confirmed \? "good" : "wait"\}>/);
});

test("/staff opens the staff desk", () => {
  const route = read("src/routes/staff.tsx");
  assert.match(route, /createFileRoute\("\/staff"\)/);
  assert.match(route, /redirect\(\{ to: "\/provider", search: \{ desk: "today" \}/);
  const tree = read("src/routeTree.gen.ts");
  assert.match(tree, /import \{ Route as StaffRouteImport \} from '\.\/routes\/staff'/);
  assert.match(tree, /const StaffRoute = StaffRouteImport\.update\(\{\s*id: '\/staff',\s*path: '\/staff',/);
  assert.match(tree, /'\/staff': \{\s*id: '\/staff'\s*path: '\/staff'\s*fullPath: '\/staff'/);
  assert.match(tree, /StaffRoute: StaffRoute,/);
});

test("For daycares shows in one place per width, and store checks follow it", () => {
  const css = read("src/styles.css");
  // Guests' tabs are Explore, Saved, Messages, Profile; phones and tablets reach For daycares under Profile.
  assert.match(css, /@media \(max-width: 899px\) \{\s*html\[data-desk="1"\] header \[data-ke="list-your-daycare"\] \{\s*display: none !important;/);
  assert.doesNotMatch(read("src/components/app-tab-bar.tsx"), /marker="for-daycares"/);
  const viewports = read("scripts/store-viewports.mjs");
  assert.match(viewports, /\[data-ke='app-tab-bar'\] \[data-nav='for-daycares'\]/);
  // The hover and touch checks still run on the one visible control.
  assert.match(viewports, /hoverFeedbackChanged\(before, after\)/);
  assert.match(viewports, /touchAction !== "manipulation"/);
  assert.match(css, /\[data-ke="app-tab"\]:not\(\[aria-current="page"\]\):hover \{\s*color: var\(--desk-ink\);/);
});

test("admin uses one count vocabulary and real health signals", () => {
  const admin = read("src/components/admin-desk-page.tsx");
  assert.match(admin, /label: "Catalogue listings", value: catalogueCount/);
  assert.doesNotMatch(admin, /label: "Centres live"/);
  assert.match(admin, /`\$\{waiting\} claims waiting`/);
  assert.match(admin, /label: fixture \? "Claims" : "Claims waiting"/);
  assert.match(admin, /label: fixture \? "Support" : "Needs info"/);
  assert.match(admin, /label: fixture \? "Flags" : "Claimed & live"/);
  assert.match(admin, /fetch\("\/api\/health"/);
  assert.match(admin, /<AdminHealthRows catalogueCount=\{catalogueCount\} \/>/);
});

test("government overview folds unknown tiles into one note and drops dead controls", () => {
  const summary = read("src/components/gov/gov-summary.tsx");
  assert.match(summary, /knownMetrics\.map\(\(metric\) =>/);
  assert.match(summary, /data-ke="gov-summary-pending"/);
  assert.doesNotMatch(summary, /From this desk\./);
  assert.match(summary, /\{agesKnown \? \(/);
  const page = read("src/components/gov/gov-desk-page.tsx");
  assert.doesNotMatch(page, /Back to the overview/);
  assert.match(page, /data-ke="gov-desk-source" data-status="info"/);
  const dashboard = read("src/components/gov/gov-dashboard.tsx");
  assert.doesNotMatch(dashboard, /role="tab"/);
  assert.doesNotMatch(dashboard, /No case file is shown\. Nothing is sent\./);
});

test("native and daycare polish", () => {
  const home = read("src/routes/index.tsx");
  assert.match(home, /if \(!nativeShell \|\| chrome\.role !== "provider"/);
  assert.match(home, /chrome\.role === "provider" \|\| chrome\.ownedSlugs\.length > 0 \? null : <HeroClaimStrip \/>/);
  assert.match(read("src/components/app-tab-bar.tsx"), /preload="intent"/);
  assert.match(read("src/components/host-listing-desk.tsx"), /<Building2 className=/);
  const today = read("src/components/host-style-today.tsx");
  assert.match(today, /setDayPart\(hour < 12 \? "morning" : hour < 18 \? "afternoon" : "evening"\)/);
  assert.match(read("src/routes/provider.tsx"), /greetingName=\{staffFirstName\(user\?\.displayName\)\}/);
  for (const file of ["src/components/background-check-records.tsx", "src/components/staff-timesheet-desk.tsx"]) {
    const text = read(file);
    assert.match(text, /data-ke="page-centre-picker"/, file);
    assert.match(text, /get\("centre"\)/, file);
  }
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    assert.notEqual(pack.exploreHeadline, "Find licensed daycares near you.", lang);
    assert.notEqual(pack.exploreEyebrow, "Free for families", lang);
  }
});
