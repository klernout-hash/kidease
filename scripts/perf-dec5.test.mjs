// Dec 5 E2E speed pass: daycare search, daycare Listings, parent Messages,
// tablet menu, and the "Couldn't load centres" race after sign-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("parent fit loads only for a parent account, from the server role", () => {
  const fit = src("src/lib/use-parent-fit.ts");
  assert.match(fit, /export function parentFitApplies/);
  assert.match(fit, /input\.role === "parent"/);
  assert.match(fit, /signedIn: chrome\.signedIn && !user\?\.isDevFallback/);
  // Still finding out the role: report loading so search holds one request.
  assert.match(fit, /settled: false/);
});

test("search holds its request until a parent's fit is known, keeping rows on screen", () => {
  const search = src("src/routes/search.tsx");
  assert.match(search, /const fitPending = fitFacts\.settled === false;/);
  assert.match(search, /if \(fitPending && \(bootRowsRef\.current\?\.length \?\? 0\) > 0\) return;/);
  assert.match(search, /sameRowsReRanked/);
  assert.match(search, /\|\| sameRowsReRanked\) \{/);
  // The map waits too, so it asks once.
  assert.match(search, /if \(fitPending\) return;\n\s+const gate = mapGate\.current;/);
});

test("the search watchdog starts when the request is sent", () => {
  const search = src("src/routes/search.tsx");
  assert.match(search, /let watchdog: number \| undefined;/);
  assert.match(search, /const run = \(\) => \{\n\s+if \(!current\(\)\) return;\n\s+watchdog = window\.setTimeout\(\(\) => fail\(\), LOADER_WATCHDOG_MS\);/);
});

test("saved search place and anchors are parent/admin account calls only", () => {
  const search = src("src/routes/search.tsx");
  assert.match(search, /const memoryOwner = user\?\.id && \(roleChrome\.role === "parent" \|\| roleChrome\.role === "admin"\) \? user\.id : null;/);
  assert.match(search, /const memory = memoryOwner\n\s+\? \(await loadSearchMemory\(\)/);
  assert.match(search, /if \(memoryOwner\) void saveSearchMemory/);
  assert.match(search, /if \(!memoryOwner\) \{\n\s+setAnchorsHydrated\(true\);/);
});

test("Listings asks once per centre for pulse status, rooms and the care-details flag", () => {
  for (const file of ["src/components/waitlist-pulse-button.tsx", "src/components/host-today-home.tsx"]) {
    assert.match(src(file), /dedupedQuery\(waitlistPulseKey\(\w+\), WAITLIST_PULSE_SHARE_MS,/, file);
  }
  // A pulse replaces the shared copy so the cooldown shows everywhere.
  assert.match(src("src/components/waitlist-pulse-button.tsx"), /\{ fresh: true \}\)\.catch/);
  // The rooms editor shares the first read only; a photo change asks again.
  assert.match(src("src/components/listing-spaces-editor.tsx"), /const fresh = spacesRead\.current;/);
  for (const [file, key] of [
    ["src/components/host-style-today.tsx", "listing-spaces:"],
    ["src/components/listing-spaces-editor.tsx", "listing-spaces:"],
    ["src/components/provider-parent-fields.tsx", "inclusive-filters-flag"],
    ["src/components/inclusive-care-filters.tsx", "inclusive-filters-flag"],
  ]) {
    const body = src(file);
    assert.ok(body.includes(`dedupedQuery(\`${key}`) || body.includes(`dedupedQuery("${key}`), `${file} dedupes ${key}`);
  }
});

test("the daycare menu draws without waiting for earnings and insights", () => {
  const menu = src("src/routes/menu.tsx");
  assert.match(menu, /if \(typeof window !== "undefined"\) \{\n\s+return \{ earnings: null, insights: null/);
  assert.match(menu, /withPaintBudget\(/);
  assert.match(menu, /seeded\.ready && seeded\.value \? seeded\.value : \[null, null\]/);
  // The cards still fetch for themselves when the loader did not seed them.
  const cards = src("src/components/app-menu-screen.tsx");
  assert.match(cards, /if \(seeded\) return;/);
});

test("parent Messages asks for threads before the browser session check", () => {
  const inbox = src("src/components/inbox-list.tsx");
  assert.match(inbox, /const earlyInbox = chrome\.role === "parent" && view === "family" && !user\?\.id;/);
  assert.match(inbox, /dedupedQuery\(`inbox-list:\$\{forView\}`, INBOX_EARLY_SHARE_MS,/);
  assert.match(inbox, /cachedRead\(`inbox-\$\{view\}`, user\.id, \(\) => readInbox\(view, reload > 0\)\)/);
});

test("test-account fixtures run beside the search and the scan is cached", () => {
  const server = src("src/lib/server/daycares.ts");
  assert.match(server, /const fixtures = appendTestAccountFixtures\(query, \[\]\);\n\s+const found = await rememberSearch\(/);
  assert.match(server, /const fixtures = appendTestAccountFixtures\(data, \[\]\);\n\s+const found = await rememberSearch\(/);
  assert.match(server, /TEST_FIXTURE_ROWS_MS = 60_000/);
  assert.match(server, /appendTestAccountFixtures\(query, listed, fixtures\)/);
});
