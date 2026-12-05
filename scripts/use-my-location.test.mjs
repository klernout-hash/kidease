// "Use my location" prompt (Kyle, 3 Dec 2026). A Winnipeg connection opened the site on
// Regina: the network's city is a guess, and only the person can correct it. When the place
// on screen is a guess the home and search pages show one small card. These tests pin when
// it shows, the 30-day "not now", what a failed location read does, and that the browser is
// never asked for location on load.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {
  LOCATION_PROMPT_KEY,
  LOCATION_PROMPT_SNOOZE_MS,
  locateResult,
  openPlaceSearch,
  parsePromptSnooze,
  placeIsGuess,
  promptCity,
  promptIsSnoozed,
  shouldShowLocationPrompt,
} from "../src/lib/location-prompt.ts";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const NOW = Date.UTC(2026, 11, 3, 18, 0, 0);
const base = {
  source: "ip",
  chosen: false,
  snoozedUntil: 0,
  now: NOW,
  role: "guest",
  city: "Regina",
};

test("a guess is the network's city, the default, or an old save nobody chose", () => {
  assert.equal(placeIsGuess("ip", false), true);
  assert.equal(placeIsGuess("default", false), true);
  assert.equal(placeIsGuess("saved", false), true);
  assert.equal(placeIsGuess("saved", true), false);
  assert.equal(placeIsGuess("gps", false), false);
  assert.equal(placeIsGuess("manual", false), false);
  // Before the page has worked out the place there is nothing to correct yet.
  assert.equal(placeIsGuess(null, false), false);
  assert.equal(placeIsGuess(undefined, false), false);
});

test("the prompt shows for a visitor or a parent whose city is a guess, and for no one else", () => {
  assert.equal(shouldShowLocationPrompt(base), true);
  assert.equal(shouldShowLocationPrompt({ ...base, source: "default" }), true);
  assert.equal(shouldShowLocationPrompt({ ...base, role: "parent" }), true);
  // A daycare, admin or government account is not searching for care.
  assert.equal(shouldShowLocationPrompt({ ...base, role: "other" }), false);
  // A place the person picked, on this device or from their account, never asks again.
  assert.equal(shouldShowLocationPrompt({ ...base, source: "gps" }), false);
  assert.equal(shouldShowLocationPrompt({ ...base, source: "manual" }), false);
  assert.equal(shouldShowLocationPrompt({ ...base, source: "saved", chosen: true }), false);
  // A signed-in parent waits until their account's remembered place has been checked.
  assert.equal(shouldShowLocationPrompt({ ...base, role: "parent", accountPending: true }), false);
  // No city on screen, nothing to correct.
  assert.equal(shouldShowLocationPrompt({ ...base, city: "  " }), false);
});

test("'Not now' keeps the prompt away for 30 days on this device, then it may return", () => {
  assert.equal(LOCATION_PROMPT_SNOOZE_MS, 30 * 24 * 60 * 60 * 1000);
  const until = NOW + LOCATION_PROMPT_SNOOZE_MS;
  assert.equal(shouldShowLocationPrompt({ ...base, snoozedUntil: until }), false);
  assert.equal(shouldShowLocationPrompt({ ...base, snoozedUntil: until, now: until - 1 }), false);
  assert.equal(shouldShowLocationPrompt({ ...base, snoozedUntil: until, now: until }), true);
  assert.equal(promptIsSnoozed(0, NOW), false);
  assert.equal(parsePromptSnooze(JSON.stringify({ until })), until);
  for (const bad of [
    null,
    "",
    "nope",
    "{}",
    JSON.stringify({ until: "soon" }),
    JSON.stringify({ until: null }),
  ]) {
    assert.equal(parsePromptSnooze(bad), 0, String(bad));
  }
});

test("a location read that fails, or lands outside Canada, ends at 'choose a city'", () => {
  const inCanada = (lat, lng) => lat > 41 && lat < 84 && lng > -141 && lng < -52;
  assert.deepEqual(locateResult(null, inCanada), { ok: false, reason: "denied" });
  assert.deepEqual(locateResult(undefined, inCanada), { ok: false, reason: "denied" });
  assert.deepEqual(locateResult({ lat: Number.NaN, lng: -97 }, inCanada), {
    ok: false,
    reason: "denied",
  });
  assert.deepEqual(locateResult({ lat: 40.7, lng: -74 }, inCanada), {
    ok: false,
    reason: "outside",
  });
  assert.deepEqual(locateResult({ lat: 49.9, lng: -97.1 }, inCanada), {
    ok: true,
    lat: 49.9,
    lng: -97.1,
  });
});

test("the city shown is the first part of the place label", () => {
  assert.equal(promptCity("Regina, SK"), "Regina");
  assert.equal(promptCity("  Winnipeg  "), "Winnipeg");
  assert.equal(promptCity(""), "");
  assert.equal(promptCity(null), "");
});

test("'Choose a city' opens the search that is already on the page", () => {
  const clicks = [];
  const entry = (name, visible) => ({
    offsetParent: visible ? {} : null,
    click: () => clicks.push(name),
  });
  const root = (list) => ({ querySelectorAll: () => list });
  assert.equal(openPlaceSearch(root([entry("hidden", false), entry("shown", true)])), true);
  assert.deepEqual(clicks, ["shown"]);
  assert.equal(openPlaceSearch(root([entry("only", false)])), true);
  assert.deepEqual(clicks, ["shown", "only"]);
  assert.equal(openPlaceSearch(root([])), false);
  assert.equal(openPlaceSearch(null), false);
});

function bootScript(store, now = NOW) {
  const dataset = {};
  const context = {
    window: {
      location: { search: "" },
      localStorage: { getItem: (key) => (key in store ? store[key] : null), setItem: () => {} },
    },
    document: { documentElement: { dataset } },
    Date: { now: () => now },
    JSON,
  };
  vm.runInNewContext(src("public/look-boot.js"), context);
  return dataset.placePrompt;
}

test("before first paint the prompt is hidden on a device that already answered", () => {
  assert.equal(bootScript({}), undefined);
  // A place the person picked (format 2, marked chosen): no prompt.
  assert.equal(
    bootScript({
      "kidease-origin": JSON.stringify({
        lat: 49.9,
        lng: -97.1,
        label: "Winnipeg, MB",
        v: 2,
        chosen: true,
      }),
    }),
    "off",
  );
  // A guess that was saved, or an old save with no marker: the prompt may show.
  assert.equal(
    bootScript({
      "kidease-origin": JSON.stringify({
        lat: 50.4,
        lng: -104.6,
        label: "Regina, SK",
        v: 2,
        chosen: false,
      }),
    }),
    undefined,
  );
  assert.equal(
    bootScript({
      "kidease-origin": JSON.stringify({ lat: 49.2, lng: -123.1, label: "Vancouver, BC" }),
    }),
    undefined,
  );
  // "Not now" inside its 30 days: hidden. After it: may show again.
  assert.equal(bootScript({ [LOCATION_PROMPT_KEY]: JSON.stringify({ until: NOW + 1000 }) }), "off");
  assert.equal(
    bootScript({ [LOCATION_PROMPT_KEY]: JSON.stringify({ until: NOW - 1000 }) }),
    undefined,
  );
  // Unreadable storage never breaks the page.
  assert.equal(
    bootScript({ "kidease-origin": "{broken", [LOCATION_PROMPT_KEY]: "nope" }),
    undefined,
  );
  assert.equal(LOCATION_PROMPT_KEY, "kidease-place-prompt");
  assert.match(src("src/lib/geo.ts"), /ORIGIN_STORAGE_KEY = "kidease-origin"/);
  assert.match(src("src/lib/geo.ts"), /STORED_ORIGIN_VERSION = 2/);
  assert.match(src("src/routes/__root.tsx"), /<script src="\/look-boot\.js\?v=2" \/>/);
  assert.match(
    src("src/styles.css"),
    /html\[data-place-prompt="off"\] \[data-ke="place-prompt"\] \{\s*display: none !important;/,
  );
});

test("the browser is asked for location only after the tap", () => {
  const card = src("src/components/location-prompt.tsx");
  // One call, inside the click handler, and nothing in an effect.
  assert.equal(card.match(/getDeviceLocation\(/g)?.length, 1);
  const handler = card.slice(
    card.indexOf("async function locateMe()"),
    card.indexOf("function notNow()"),
  );
  assert.match(handler, /await getDeviceLocation\(\{ precise: true \}\)/);
  const effects = card.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[[^\]]*\]\);/g) ?? [];
  assert.equal(effects.length, 1);
  assert.doesNotMatch(effects[0], /getDeviceLocation|geolocation/);
  // A GPS read is remembered as a real pick; "not now" writes only the 30-day key.
  assert.match(
    handler,
    /setOrigin\(\{ lat: result\.lat, lng: result\.lng, label, explicit: true \}, "gps"\)/,
  );
  assert.match(
    src("src/lib/location-prompt.ts"),
    /localStorage\.setItem\(LOCATION_PROMPT_KEY, JSON\.stringify\(\{ until \}\)\)/,
  );
  assert.doesNotMatch(src("src/lib/location-prompt.ts"), /document\.cookie|fetch\(/);
});

test("the card is a labelled region with real buttons and a polite status line", () => {
  const card = src("src/components/location-prompt.tsx");
  assert.match(card, /className="ke-place-prompt"\s+data-ke="place-prompt"/);
  assert.match(card, /aria-label=\{holdSpace \? undefined : t\("placePromptLabel"\)\}/);
  const prompt = card.slice(
    card.indexOf('className="ke-place-prompt"'),
    card.indexOf("</section>"),
  );
  assert.equal(prompt.match(/<button\s+type="button"/g)?.length ?? 0, 3);
  assert.match(card, /<button type="button" className="ke-place-prompt-choose"/);
  assert.match(card, /role="status" aria-live="polite"/);
  assert.doesNotMatch(card, /autoFocus|\.focus\(/);
  const css = src("src/styles.css");
  const block = css.slice(css.indexOf("ke-place-prompt:start"), css.indexOf("ke-place-prompt:end"));
  assert.ok(css.indexOf("ke-place-prompt:end") < css.indexOf("Clean look. Every rule below"));
  assert.match(block, /\.ke-place-prompt-use \{[^}]*min-height: 44px;/);
  assert.match(block, /\.ke-place-prompt-close \{[^}]*width: 44px;\s*height: 44px;/);
  assert.match(
    block,
    /\.ke-place-prompt-card \{[^}]*border: 1px solid #eeeeee;\s*border-radius: 24px;\s*background: #ffffff;\s*box-shadow: 0 2px 12px rgba\(0, 0, 0, 0\.08\);/,
  );
  assert.match(block, /max-width: 560px;/);
});

test("home shows the location prompt and laptop search uses the inline prompt", () => {
  const home = src("src/routes/index.tsx");
  assert.match(
    home,
    /<LocationPrompt\s+bootSource=\{boot\.origin\.source\}\s+bootLabel=\{boot\.origin\.label\}/,
  );
  assert.match(home, /accountPending=\{parentAccount && !accountPlaceChecked\}/);
  assert.match(home, /\{spotsCity \? <ChangePlaceLink \/> : null\}/);
  // A signed-in parent's remembered place (from their account) wins over the network's guess.
  assert.match(
    home,
    /if \(memory\?\.chosen && !picked && !isChosenSavedOrigin\(readSavedOrigin\(\)\)\) \{\s*setOrigin\(\{ lat: memory\.lat, lng: memory\.lng, label: memory\.label, explicit: true \}, "manual"\);/,
  );
  const search = src("src/routes/search.tsx");
  assert.match(
    search,
    /<LocationPrompt\s+inline\s+bootSource=\{typedPlace \? "manual" : boot\.origin\.source\}/,
  );
  assert.match(search, /followDevice\(fix\);/);
});

test("every language has the prompt's words", () => {
  const keys = [
    "placePromptNear",
    "placePromptFail",
    "placePromptLabel",
    "placeChange",
    "useLocation",
    "canadaSearchChoose",
    "locationConsentLater",
    "locating",
  ];
  for (const file of ["src/lib/copy-en.ts", "src/lib/copy-fr.ts"]) {
    for (const key of keys) assert.match(src(file), new RegExp(`\\b${key}: `), `${file} ${key}`);
  }
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const table = JSON.parse(src(`src/lib/i18n/${lang}.json`));
    for (const key of ["placePromptNear", "placePromptFail", "placePromptLabel", "placeChange"]) {
      assert.ok(typeof table[key] === "string" && table[key].length > 0, `${lang} ${key}`);
    }
    assert.match(table.placePromptNear, /\{city\}/, lang);
  }
});

test("Quebec still opens in French: the language rule does not read the origin or this prompt", () => {
  const geo = src("src/lib/locale-geo.ts");
  assert.doesNotMatch(geo, /location-prompt|kidease-place-prompt/);
  assert.match(geo, /cf-region-code/);
  assert.doesNotMatch(src("src/lib/location-prompt.ts"), /locale|setLocale|applyDocumentLocale/);
  assert.doesNotMatch(src("src/components/location-prompt.tsx"), /setLocale|applyDocumentLocale/);
});

// Found while building the prompt: the search page writes the place it settled on into its
// own address, then read it back as if the person had typed it, and saved it as their
// choice. One visit to Search turned the network's guess into "the city the parent chose".
test("a guessed place the search page wrote into its address stays a guess", async () => {
  const { parseAutoPlace } = await import("../src/lib/location-prompt.ts");
  const noted = JSON.stringify({ label: "Regina, SK", source: "ip" });
  assert.equal(parseAutoPlace(noted, "Regina, SK"), "ip");
  assert.equal(parseAutoPlace(noted, "  regina, sk "), "ip");
  assert.equal(
    parseAutoPlace(JSON.stringify({ label: "Winnipeg, MB", source: "default" }), "Winnipeg, MB"),
    "default",
  );
  // Another place in the address is one the person typed or picked.
  assert.equal(parseAutoPlace(noted, "Winnipeg, MB"), null);
  assert.equal(parseAutoPlace(noted, ""), null);
  assert.equal(parseAutoPlace(null, "Regina, SK"), null);
  assert.equal(parseAutoPlace("{broken", "Regina, SK"), null);
  // Only a guess is ever noted.
  assert.equal(
    parseAutoPlace(JSON.stringify({ label: "Regina, SK", source: "manual" }), "Regina, SK"),
    null,
  );

  const lib = src("src/lib/location-prompt.ts");
  assert.match(lib, /window\.sessionStorage\.setItem\(AUTO_PLACE_KEY/);
  const boot = src("src/lib/search-origin.ts");
  assert.match(boot, /const source = opts\?\.guess \?\? "manual";/);
  assert.match(
    boot,
    /setOrigin\(\{ \.\.\.local, \.\.\.\(postal \? \{ label: postal \} : \{\}\), explicit \}, source\)/,
  );
  const search = src("src/routes/search.tsx");
  assert.match(
    search,
    /noteAutoPlace\(label, settled\.originSource, settled\.originChosen\);\s*writeExploreSearch\(\{ q: label/,
  );
  assert.match(
    search,
    /if \(originSource === "gps" \|\| originSource === "manual"\) clearAutoPlace\(\);/,
  );
  // A guess is never written to the device as the parent's place.
  assert.match(
    src("src/lib/default-origin.ts"),
    /return \(source === "manual" \|\| source === "gps"\) && opts\?\.remember !== false;/,
  );
});
