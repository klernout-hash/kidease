// Item 4 (30 Nov handoff): public Save, Winnipeg search, French choice persistence.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a saved-list read that started before a heart tap does not undo the tap", async () => {
  const { createShortlistEdits } = await import("../src/lib/shortlist-edits.ts");
  const edits = createShortlistEdits();
  const since = edits.begin();
  edits.mark("mb-101322", true);
  edits.mark("bc-2335", false);
  // The read was answered before the taps landed on the server.
  const merged = edits.apply(["bc-2335", "on-1"], since);
  assert.deepEqual(new Set(merged), new Set(["mb-101322", "on-1"]));
  // A read that started after the taps is the truth.
  const later = edits.begin();
  assert.deepEqual(edits.apply(["on-1"], later), ["on-1"]);
  edits.clear();
  assert.deepEqual(edits.apply(["x1"], 0), ["x1"]);
});

test("the shared saved-list read merges taps made while it was in flight", () => {
  const shortlist = src("src/lib/shortlist.ts");
  assert.match(shortlist, /const since = localEdits\.begin\(\);/);
  assert.match(shortlist, /const ids = localEdits\.apply\(rows, since\);\s*writeShortlistCache\(ids, userId\);/);
  assert.match(shortlist, /localEdits\.mark\(id, saved\);/);
  assert.match(shortlist, /cachedUserId = null;\s*localEdits\.clear\(\);/);
});

test("a guest save carried after sign-in is never dropped silently", () => {
  const apply = src("src/components/apply-pending-shortlist.tsx");
  assert.match(apply, /Promise\.allSettled\(ids\.map\(\(id\) => saveDaycare\(\{ data: id \}\)\)\)/);
  assert.doesNotMatch(apply, /Promise\.all\(ids\.map/);
  assert.match(apply, /if \(!gone\) addGuestShortlist\(\{ id \}\);/);
  assert.match(apply, /if \(failed\.length\) toast\.error\(t\("saveRetry"\)\);/);
  assert.doesNotMatch(apply, /ran\.current = false;\s*\}\);\s*\}, \[user/);
});

test("a signed-in Save that fails says so, not 'sign in'", () => {
  const button = src("src/components/save-listing-button.tsx");
  const fail = button.slice(button.indexOf("} catch {"), button.indexOf("} finally {"));
  assert.match(fail, /toast\.error\(t\("saveRetry"\)\)/);
  assert.doesNotMatch(fail, /needSignInSave/);
  // The guest path still opens the sign-in sheet and stashes the centre.
  assert.match(button, /stashPendingSave\(daycareId\);\s*addGuestShortlist\(\{ id: daycareId \}\);/);
  assert.match(button, /data-ke="save-signin-sheet"/);
});

test("saveRetry copy ships in English, French and every extra pack", () => {
  assert.match(src("src/lib/copy-en.ts"), /saveRetry: "We couldn't save this centre\. Please try again\."/);
  assert.match(src("src/lib/copy-fr.ts"), /saveRetry: "Impossible d'enregistrer ce centre\. Veuillez réessayer\."/);
  for (const code of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(src(`src/lib/i18n/${code}.json`));
    assert.equal(typeof pack.saveRetry, "string", code);
    assert.ok(pack.saveRetry.trim().length > 0, code);
  }
});

test("Enter in the Where list searches the typed place; Near me needs an explicit pick", () => {
  const place = src("src/components/place-search.tsx");
  assert.match(place, /const destNavigated = useRef\(false\);/);
  // Focus no longer pre-highlights Near me.
  assert.match(place, /destNavigated\.current = false;\s*setActive\(-1\);\s*setDestOpen\(true\);/);
  assert.doesNotMatch(place, /holdDest\.current = true;\s*setActive\(0\);\s*setDestOpen\(true\);/);
  // Enter with nothing chosen by arrow keys runs the typed search.
  assert.match(
    place,
    /if \(e\.key === "Enter" && \(!destNavigated\.current \|\| active < 0\)\) \{\s*e\.preventDefault\(\);\s*onEnter\?\.\(\);\s*return;/,
  );
  assert.match(place, /if \(active === 0\) \{\s*setDestOpen\(false\);\s*emptyMenu\.onNearby\?\.\(\);/);
  assert.doesNotMatch(place, /if \(active <= 0\) \{\s*setDestOpen\(false\);\s*emptyMenu\.onNearby/);
});

test("the search sheet only steps back over its own history entry", () => {
  const sheet = src("src/components/mobile-search-sheet.tsx");
  assert.match(sheet, /function ownsHistoryEntry\(\): boolean/);
  assert.match(sheet, /state\.msv2 === 1/);
  const submit = sheet.slice(sheet.indexOf("async function submit("), sheet.indexOf("const last = draft.step"));
  assert.match(submit, /if \(pushed\.current && ownsHistoryEntry\(\)\) \{\s*pendingCommit\.current = commit;\s*history\.back\(\);/);
  assert.match(submit, /pushed\.current = false;\s*commit\(\);/);
  // A typed city with no pick still goes through the place resolver.
  assert.match(submit, /await resolveLocationQuery\(query\)/);
  assert.match(submit, /if \(!dialogRef\.current\?\.open\) \{\s*setSubmitting\(false\);/);
  const close = sheet.slice(sheet.indexOf("function close()"), sheet.indexOf("const cities ="));
  assert.match(close, /if \(pushed\.current && ownsHistoryEntry\(\)\)/);
});

test("a saved English profile beats the French cookie, so a signed-in French pick must reach the profile", async () => {
  const geo = await import("../src/lib/locale-geo.ts");
  const decision = geo.decideVisitorLocale({ profileChosen: true, profileLocale: "en", cookie: "fr" });
  assert.equal(decision.source, "profile");
  assert.equal(decision.locale, "en");
  // Fixed side: the pick is queued for LocaleChoiceSync before the page reloads.
  const select = src("src/components/language-select.tsx");
  assert.match(select, /if \(dest\) \{[\s\S]{0,400}if \(user \|\| isPending\) queueLocaleSync\(\);\s*window\.location\.assign\(dest\);/);
  const screens = src("src/components/airbnb-screens.tsx");
  assert.match(screens, /if \(user && dest\) queueLocaleSync\(\);[\s\S]{0,160}if \(dest\) window\.location\.assign\(dest\);/);
  // Default-locale detection is untouched: no choice still means English outside French regions.
  assert.equal(geo.decideVisitorLocale({}).locale, "en");
});

test("queueLocaleSync marks the choice for LocaleChoiceSync", async () => {
  const store = new Map();
  globalThis.window = { sessionStorage: { setItem: (k, v) => store.set(k, v) } };
  try {
    const geo = await import("../src/lib/locale-geo.ts");
    geo.queueLocaleSync();
    assert.equal(store.get(geo.LOCALE_SYNC_KEY), "1");
  } finally {
    delete globalThis.window;
  }
});
