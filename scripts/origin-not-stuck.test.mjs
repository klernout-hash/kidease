import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  SAVED_ORIGIN_VERSION,
  isChosenSavedOrigin,
  isIpCityOrigin,
  originPickIsRemembered,
  resolveDefaultSearchOrigin,
  shouldForgetSavedOrigin,
  trustedSavedOrigin,
} from "../src/lib/default-origin.ts";
import { parseSearchMemory } from "../src/lib/search-memory.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

// Kyle, 3 Dec 2026: "It still shows Vancouver when I open the app in Winnipeg."
// A guessed city was being saved on the device as if the parent had picked it, and any
// saved city beat the visitor's IP city for good. Before #1291 the IP guess was often the
// edge server's city, so returning visitors were stuck on a wrong one.

const VANCOUVER = { lat: 49.2827, lng: -123.1207, label: "Vancouver, BC" };
const WINNIPEG_IP = { country: "CA", region: "MB", city: "Winnipeg", lat: 49.8951, lng: -97.1384 };
const WINNIPEG_SSR = { lat: 49.8951, lng: -97.1384, label: "Winnipeg, MB", source: "ip" };

test("an older saved Vancouver gives way to the IP's Winnipeg, and is dropped", () => {
  const legacy = { ...VANCOUVER, explicit: true, source: "saved" };
  assert.equal(isChosenSavedOrigin(legacy), false);
  const fromHint = resolveDefaultSearchOrigin({ saved: legacy, ip: WINNIPEG_IP });
  assert.equal(fromHint.label, "Winnipeg, MB");
  assert.equal(fromHint.source, "ip");
  // The search page passes the city the server resolved, with its source.
  const fromServer = resolveDefaultSearchOrigin({ saved: legacy, fallback: WINNIPEG_SSR });
  assert.equal(fromServer.label, "Winnipeg, MB");
  assert.equal(fromServer.source, "ip");
  assert.equal(shouldForgetSavedOrigin(legacy, fromServer), true);
  assert.equal(shouldForgetSavedOrigin(legacy, fromHint), true);
});

test("a Vancouver the parent picked stays, even when the IP says Winnipeg", () => {
  const picked = { ...VANCOUVER, explicit: true, source: "manual", v: SAVED_ORIGIN_VERSION, chosen: true };
  assert.equal(isChosenSavedOrigin(picked), true);
  for (const input of [{ ip: WINNIPEG_IP }, { fallback: WINNIPEG_SSR }]) {
    const resolved = resolveDefaultSearchOrigin({ saved: picked, ...input });
    assert.equal(resolved.label, "Vancouver, BC");
    assert.equal(resolved.source, "saved");
  }
  assert.equal(shouldForgetSavedOrigin(picked, WINNIPEG_SSR), false);
  // The flag survives the pass through trustedSavedOrigin that every caller makes first.
  const trusted = trustedSavedOrigin(picked);
  assert.equal(trusted.chosen, true);
  assert.equal(isChosenSavedOrigin(trusted), true);
  assert.equal(resolveDefaultSearchOrigin({ saved: trusted, ip: WINNIPEG_IP }).label, "Vancouver, BC");
});

test("with no IP city, an older saved place is still used and kept", () => {
  const legacy = { ...VANCOUVER, explicit: true, source: "saved" };
  const alone = resolveDefaultSearchOrigin({ saved: legacy });
  assert.equal(alone.label, "Vancouver, BC");
  assert.equal(alone.source, "saved");
  // The directory default (no IP geo at all) is not an IP city and does not replace it.
  const withDefault = resolveDefaultSearchOrigin({
    saved: legacy,
    fallback: { lat: 49.8951, lng: -97.1384, label: "Winnipeg, MB", source: "default" },
  });
  assert.equal(withDefault.label, "Vancouver, BC");
  assert.equal(withDefault.source, "saved");
  // A bare IP pin with no city name is not a city either.
  const pinOnly = { lat: 53.5, lng: -113.5, label: "", source: "ip" };
  assert.equal(isIpCityOrigin(pinOnly), false);
  assert.equal(shouldForgetSavedOrigin(legacy, pinOnly), false);
  assert.equal(shouldForgetSavedOrigin(legacy, { label: "Winnipeg, MB", source: "default" }), false);
  assert.equal(shouldForgetSavedOrigin(null, WINNIPEG_SSR), false);
});

test("a marker alone is not a choice: only v2 with chosen true counts", () => {
  assert.equal(isChosenSavedOrigin({ ...VANCOUVER, explicit: true }), false);
  assert.equal(isChosenSavedOrigin({ ...VANCOUVER, explicit: true, chosen: true }), false);
  assert.equal(isChosenSavedOrigin({ ...VANCOUVER, v: 2, chosen: false }), false);
  assert.equal(isChosenSavedOrigin({ ...VANCOUVER, v: 2, chosen: true }), true);
  assert.equal(trustedSavedOrigin({ ...VANCOUVER, explicit: true }).chosen, undefined);
});

test("only a real pick is written to the device", () => {
  // Typed or chosen from the list, and Near me.
  assert.equal(originPickIsRemembered("manual"), true);
  assert.equal(originPickIsRemembered("gps"), true);
  // A guess, the default, and a remembered place being re-applied on load.
  assert.equal(originPickIsRemembered("ip"), false);
  assert.equal(originPickIsRemembered("default"), false);
  assert.equal(originPickIsRemembered("saved"), false);
  assert.equal(originPickIsRemembered(null), false);
  // A place applied for this visit only (a match result, an unmarked remembered search).
  assert.equal(originPickIsRemembered("manual", { remember: false }), false);

  const store = src("src/lib/store.ts");
  assert.match(store, /const picked = originPickIsRemembered\(source, opts\);\s*if \(picked\) \{\s*const stored: StoredOrigin = \{ \.\.\.next, explicit: true, source, chosen: true \};\s*writeSavedOrigin\(stored\);/);
  // Nothing else in the app writes the saved place.
  for (const file of ["src/components/native-boot.tsx", "src/lib/search-origin.ts", "src/routes/search.tsx", "src/routes/index.tsx"]) {
    assert.doesNotMatch(src(file), /writeSavedOrigin\(/, file);
  }
  // Every new save carries the format marker, and "chosen" only when it was passed in as true.
  const geo = src("src/lib/geo.ts");
  assert.match(geo, /v: STORED_ORIGIN_VERSION,\s*chosen: origin\.chosen === true,/);
  assert.match(geo, /export const STORED_ORIGIN_VERSION = 2;/);
  assert.equal(SAVED_ORIGIN_VERSION, 2);
});

test("page load re-applies a remembered place without rewriting or upgrading it", () => {
  const boot = src("src/components/native-boot.tsx");
  assert.doesNotMatch(boot, /setOrigin\(\{ \.\.\.resolved, explicit: true \}, "saved"\)/);
  assert.match(boot, /setOrigin\(\{ \.\.\.resolved, explicit: saved\.explicit === true, chosen: saved\.chosen === true \}, "saved"\);/);
  const search = src("src/lib/search-origin.ts");
  assert.match(search, /if \(resolved\.source === "ip" && saved && !isChosenSavedOrigin\(saved\)\) clearSavedOrigin\(\);/);
  assert.match(search, /chosen: resolved\.source === "saved" && saved\?\.chosen === true,/);
});

test("the home page drops an older save once the IP names a city, and only then", () => {
  const home = src("src/routes/index.tsx");
  assert.match(home, /if \(saved && isChosenSavedOrigin\(rawSaved\)\) return;/);
  assert.match(home, /if \(!shouldForgetSavedOrigin\(rawSaved, next\)\) return;\s*clearSavedOrigin\(\);/);
});

test("the remembered search place is the parent's only when they picked it", () => {
  // This was the path that saved a guess as a choice: the search page saved whatever city
  // it opened on (the IP guess included) and the next visit applied it as a typed place.
  const page = src("src/routes/search.tsx");
  assert.match(page, /chosen: originChosen,/);
  assert.match(page, /if \(memory\.chosen\) \{[\s\S]*?setOrigin\(\{ lat: memory\.lat, lng: memory\.lng, label: memory\.label, explicit: true \}, "manual"\);/);
  assert.match(page, /\} else if \(!isIpCityOrigin\(boot\.origin\)\) \{[\s\S]*?setOrigin\(\{ lat: memory\.lat, lng: memory\.lng, label: memory\.label \}, "manual", \{ remember: false \}\);/);
  // A match result moving the map is not the parent picking a city.
  assert.match(page, /setOrigin\(\{ lat: first\.lat, lng: first\.lng, label: first\.city \}, "manual", \{ remember: false \}\);/);

  const base = { label: "Vancouver, BC", lat: 49.2827, lng: -123.1207, age: "toddler", budgetMonthly: 900 };
  assert.equal(parseSearchMemory(base).chosen, undefined);
  assert.equal(parseSearchMemory({ ...base, chosen: false }).chosen, undefined);
  assert.equal(parseSearchMemory({ ...base, chosen: "yes" }).chosen, undefined);
  assert.equal(parseSearchMemory({ ...base, chosen: true }).chosen, true);
  // Age and budget are kept either way.
  assert.equal(parseSearchMemory(base).age, "toddler");
  assert.equal(parseSearchMemory(base).budgetMonthly, 900);
});
