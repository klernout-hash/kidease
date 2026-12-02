import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CAPABILITIES,
  COUNTRY_CODES,
  HOME_MARKET,
  INDIA,
  INDIA_PILOT_CITY_ENV,
  PAUSABLE_FLOWS,
  TODO_OWNER,
  allPaused,
  allowedLocales,
  availableMarkets,
  canChangeAccountMarket,
  confirmMarketChoice,
  countryCode,
  deniedCapabilities,
  flowPaused,
  getMarket,
  launchBlockers,
  launchReady,
  listMarkets,
  marketAllows,
  marketOn,
  marketPause,
  marketPauseKey,
  marketSwitch,
  resolveLanguage,
  resolveServiceMarket,
  servedCities,
  servedCity,
  suggestMarket,
} from "../src/lib/jurisdictions/index.ts";
import { productFlagRows } from "../src/lib/admin-feature-registry.ts";
import { FEATURE_FLAG_CATALOG, FLAG_DEFAULTS, evaluateFeatureFlag } from "../src/lib/flags.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const FLAG = "FEATURE_JURISDICTION_IN";
/** A staging-like deployment with India switched on. */
const ON = { [FLAG]: "1" };
const OFF = {};
const BOTH = ["CA", "IN"];
const CA_ONLY = ["CA"];

/** Everything a visitor could send or set. None of it is an input to a decision. */
const VISITOR_NOISE = {
  geoCountry: "IN",
  storeCountry: "IN",
  deviceRegion: "IN",
  region: "in",
  query: "?region=in&country=IN&market=IN",
  cookie: "kidease-region=in",
  acceptLanguage: "kn-IN,hi-IN;q=0.9",
  timeZone: "Asia/Kolkata",
  headers: { "x-vercel-ip-country": "IN", "cf-ipcountry": "IN" },
};

const OPEN_ROWS = PAUSABLE_FLOWS.map((flow) => ({
  key: marketPauseKey("IN", flow),
  value: "open",
}));
const OPEN = marketPause("IN", OPEN_ROWS);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

// ---------------------------------------------------------------- registry

test("registry: one entry per country; Canada is live and open, India is gated to one pilot city", () => {
  assert.deepEqual([...COUNTRY_CODES], ["CA", "IN"]);
  assert.deepEqual(
    listMarkets().map((m) => m.code),
    ["CA", "IN"],
  );
  assert.equal(HOME_MARKET, "CA");

  const ca = getMarket("CA");
  assert.equal(ca.switch, null);
  assert.equal(ca.launch.kind, "live");
  assert.equal(ca.serviceArea.kind, "open");
  assert.equal(ca.currency, "CAD");
  assert.equal(ca.states.length, 13);
  assert.ok(ca.states.some((s) => s.code === "QC" && s.name.fr === "Québec"));

  const india = getMarket("IN");
  assert.equal(india.switch, FLAG);
  assert.equal(india.launch.kind, "gated");
  assert.equal(india.serviceArea.kind, "pilot-city");
  assert.equal(india.currency, "INR");
  assert.equal(india.timeZone, "Asia/Kolkata");
  assert.equal(india.callingCode, "+91");
  for (const city of india.serviceArea.candidates) {
    assert.ok(
      india.states.some((s) => s.code === city.state),
      `${city.id} names a listed state`,
    );
  }
});

test("registry: country codes are exact; anything else is unknown", () => {
  assert.equal(countryCode("in"), "IN");
  assert.equal(countryCode(" CA "), "CA");
  for (const bad of ["", "IND", "India", "US", "MX", null, undefined, 91, {}, ["IN"]]) {
    assert.equal(countryCode(bad), null);
  }
});

test("pilot city is a config value: Bengaluru by default, another candidate by env, closed on a bad value", () => {
  assert.equal(INDIA_PILOT_CITY_ENV, "INDIA_PILOT_CITY");
  assert.deepEqual(
    servedCities(INDIA, {}).map((c) => c.id),
    ["bengaluru"],
  );
  assert.deepEqual(
    servedCities(INDIA, { INDIA_PILOT_CITY: "" }).map((c) => c.id),
    ["bengaluru"],
  );
  assert.deepEqual(
    servedCities(INDIA, { INDIA_PILOT_CITY: " Pune " }).map((c) => c.id),
    ["pune"],
  );
  // A typo closes the market. It never falls back to Bengaluru or to every city.
  assert.deepEqual(servedCities(INDIA, { INDIA_PILOT_CITY: "bangalore" }), []);
  assert.deepEqual(servedCities(INDIA, { INDIA_PILOT_CITY: "*" }), []);
  // Exactly one city is ever served.
  for (const city of INDIA.serviceArea.candidates) {
    assert.equal(servedCities(INDIA, { INDIA_PILOT_CITY: city.id }).length, 1);
  }
  assert.equal(servedCity(INDIA, "BENGALURU", {})?.state, "KA");
  assert.equal(servedCity(INDIA, "pune", {}), null);
  assert.equal(servedCities(getMarket("CA"), {}), null);
});

test("languages: India offers Indian English and Kannada only; Canada keeps the app's own language system", () => {
  assert.deepEqual(
    allowedLocales(INDIA).map((l) => l.tag),
    ["en-IN", "kn-IN"],
  );
  assert.equal(INDIA.locales.defaultTag, "en-IN");
  assert.equal(allowedLocales(getMarket("CA")), null);
});

// ------------------------------------------------------------------ switch

test("switch: India is off by default and Canada is always on", () => {
  assert.equal(FLAG_DEFAULTS[FLAG], false);
  assert.deepEqual(marketSwitch("IN", OFF), { market: "IN", on: false, reason: "env-off" });
  assert.deepEqual(marketSwitch("IN", { [FLAG]: "0" }), {
    market: "IN",
    on: false,
    reason: "env-off",
  });
  assert.deepEqual(availableMarkets(OFF), ["CA"]);
  for (const env of [OFF, ON, { [FLAG]: "0" }, { VERCEL_ENV: "production" }]) {
    assert.deepEqual(marketSwitch("CA", env, { remote: { [FLAG]: false } }), {
      market: "CA",
      on: true,
      reason: "always-on",
    });
  }
  assert.equal(marketOn("US", ON), false);
  assert.equal(marketSwitch(undefined, ON).reason, "unknown-market");
});

test("switch: env turns India on outside production; a remote value can only turn it off", () => {
  assert.deepEqual(marketSwitch("IN", ON, { remote: null }), {
    market: "IN",
    on: true,
    reason: "env-on",
  });
  assert.deepEqual(availableMarkets(ON, { remote: null }), ["CA", "IN"]);
  // Remote "on" with the env off or unset: still off.
  assert.equal(marketOn("IN", OFF, { remote: { [FLAG]: true } }), false);
  assert.equal(marketOn("IN", { [FLAG]: "0" }, { remote: { [FLAG]: true } }), false);
  // The generic flag reader would say yes here, which is why nothing may use it for this switch.
  assert.equal(evaluateFeatureFlag(FLAG, OFF, { remote: { [FLAG]: true } }), true);
  // Remote "off" with the env on: off.
  assert.deepEqual(marketSwitch("IN", ON, { remote: { [FLAG]: false } }), {
    market: "IN",
    on: false,
    reason: "remote-forced-off",
  });
  assert.equal(marketOn("IN", ON, { remote: { [FLAG]: true } }), true);
});

test("switch: Production stays off while any launch item is open, whatever the env says", () => {
  const prod = { ...ON, VERCEL_ENV: "production" };
  assert.ok(launchBlockers(INDIA, prod).length > 0);
  assert.deepEqual(marketSwitch("IN", prod, { remote: null }), {
    market: "IN",
    on: false,
    reason: "launch-blockers",
  });
  assert.equal(marketOn("IN", prod, { remote: { [FLAG]: true } }), false);
  assert.deepEqual(availableMarkets(prod, { remote: { [FLAG]: true } }), ["CA"]);
  assert.equal(marketOn("IN", { ...ON, VERCEL_ENV: "preview" }, { remote: null }), true);
});

// ------------------------------------------------------------- launch gate

test("launch gate: India lists every open owner item; payments are not one of them; Canada has none", () => {
  assert.deepEqual(launchBlockers(getMarket("CA")), []);
  const fields = launchBlockers(INDIA, {}).map((b) => b.field);
  for (const want of [
    "ownerFacts.contractingEntity",
    "ownerFacts.supportContact",
    "ownerFacts.complaintsContact",
    "ownerFacts.urgentSafetyContact",
    "notices.terms",
    "notices.privacy",
    "notices.support",
    "notices.complaints",
    "notices.urgentSafety",
    "sources.providerVerification",
    "signOffs.operatingModelAndBrand",
    "signOffs.providerAndSafetyReadiness",
    "signOffs.privacyAndMarketIsolation",
    "signOffs.appStoreAndCoreFlow",
    "signOffs.canadaRegressionAndRollback",
  ]) {
    assert.ok(fields.includes(want), want);
  }
  assert.equal(
    fields.some((f) => /payment|checkout|subscription/i.test(f)),
    false,
  );
  assert.equal(launchReady(INDIA, {}), false);
  assert.ok(
    launchBlockers(INDIA, { INDIA_PILOT_CITY: "nowhere" }).some(
      (b) => b.field === "serviceArea.pilotCity",
    ),
  );
});

test("launch gate: a fully filled market is ready, and one placeholder blocks it again", () => {
  const filled = {
    ...INDIA,
    notices: {
      terms: "/in/terms",
      privacy: "/in/privacy",
      support: "/in/support",
      complaints: "/in/complaints",
      urgentSafety: "/in/safety",
    },
    sources: { providerVerification: "ops register", sourced: true },
    launch: {
      kind: "gated",
      ownerFacts: {
        contractingEntity: "x",
        supportContact: "x",
        complaintsContact: "x",
        urgentSafetyContact: "x",
      },
      signOffs: {
        operatingModelAndBrand: true,
        providerAndSafetyReadiness: true,
        privacyAndMarketIsolation: true,
        appStoreAndCoreFlow: true,
        canadaRegressionAndRollback: true,
      },
    },
  };
  assert.deepEqual(launchBlockers(filled, {}), []);
  const oneOpen = {
    ...filled,
    launch: {
      ...filled.launch,
      ownerFacts: { ...filled.launch.ownerFacts, contractingEntity: TODO_OWNER },
    },
  };
  assert.deepEqual(
    launchBlockers(oneOpen, {}).map((b) => b.field),
    ["ownerFacts.contractingEntity"],
  );
});

// ------------------------------------------- country off / city / unknowns

test("country switched off: India pages are unavailable and never show Canada instead", () => {
  const guest = resolveServiceMarket({ available: CA_ONLY, surface: "IN" });
  assert.deepEqual(guest, {
    status: "unavailable",
    reason: "market-off",
    market: "IN",
    supportedCities: [],
  });
  const account = resolveServiceMarket({
    available: CA_ONLY,
    surface: "IN",
    account: { stored: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" } },
  });
  assert.equal(account.status, "unavailable");
  assert.equal(account.reason, "market-off");
  assert.equal(
    confirmMarketChoice({
      available: CA_ONLY,
      market: "IN",
      cityId: "bengaluru",
      adultConfirmed: true,
    }).ok,
    false,
  );
  assert.equal(
    suggestMarket({ available: CA_ONLY, signals: { geoCountry: "IN", storeCountry: "IN" } }),
    null,
  );
});

test("city out of bounds: only the pilot city is served; other cities get the supported list, not a tour flow", () => {
  const none = resolveServiceMarket({ available: BOTH, surface: "IN", env: {} });
  assert.equal(none.status, "ok");
  assert.equal(none.city, null);
  assert.equal(none.confirmed, false);
  assert.deepEqual(
    none.supportedCities.map((c) => c.id),
    ["bengaluru"],
  );

  const inside = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    cityId: "Bengaluru",
    env: {},
  });
  assert.equal(inside.status, "ok");
  assert.equal(inside.city.id, "bengaluru");

  for (const cityId of [
    "pune",
    "chennai",
    "mumbai",
    "winnipeg",
    "toronto",
    "*",
    "bengaluru' or 1=1",
  ]) {
    const out = resolveServiceMarket({ available: BOTH, surface: "IN", cityId, env: {} });
    assert.equal(out.status, "unavailable", cityId);
    assert.equal(out.reason, "city-not-served");
    assert.equal(out.market, "IN");
    assert.deepEqual(
      out.supportedCities.map((c) => c.id),
      ["bengaluru"],
    );
  }

  // The pilot moves with the config value, not with the request.
  const moved = { INDIA_PILOT_CITY: "pune" };
  assert.equal(
    resolveServiceMarket({ available: BOTH, surface: "IN", cityId: "pune", env: moved }).status,
    "ok",
  );
  assert.equal(
    resolveServiceMarket({ available: BOTH, surface: "IN", cityId: "bengaluru", env: moved })
      .reason,
    "city-not-served",
  );
  // A bad config value closes India.
  const bad = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    cityId: "bengaluru",
    env: { INDIA_PILOT_CITY: "x" },
  });
  assert.deepEqual(bad, {
    status: "unavailable",
    reason: "no-served-city",
    market: "IN",
    supportedCities: [],
  });
});

test("unknown or inconsistent answers are unavailable, never a quiet Canadian result", () => {
  for (const surface of ["", "US", "MX", "india", null, undefined, 0]) {
    assert.deepEqual(resolveServiceMarket({ available: BOTH, surface }), {
      status: "unavailable",
      reason: "unknown-market",
      market: null,
      supportedCities: [],
    });
  }
  // A guest who confirmed Canada, on India pages (and the reverse).
  for (const [surface, market] of [
    ["IN", "CA"],
    ["CA", "IN"],
    ["IN", "US"],
  ]) {
    const out = resolveServiceMarket({
      available: BOTH,
      surface,
      choice: { market, adultConfirmed: true },
    });
    assert.equal(out.status, "unavailable");
    assert.equal(out.reason, "inconsistent");
  }
  // A stored market that is not a known code.
  const odd = resolveServiceMarket({
    available: BOTH,
    surface: "CA",
    account: { stored: { market: "ZZ", cityId: null, confirmedBy: "adult" } },
  });
  assert.equal(odd.reason, "inconsistent");

  // Sweep: nothing served on the India surface ever answers with Canada.
  const accounts = [
    undefined,
    null,
    { stored: null },
    { stored: { market: "CA", cityId: null, confirmedBy: "adult" } },
    { stored: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" } },
  ];
  const choices = [
    undefined,
    { market: "IN", adultConfirmed: false },
    { market: "IN", cityId: "bengaluru", adultConfirmed: true },
    { market: "CA", adultConfirmed: true },
  ];
  for (const available of [CA_ONLY, BOTH]) {
    for (const account of accounts) {
      for (const choice of choices) {
        for (const cityId of [undefined, "bengaluru", "toronto"]) {
          const out = resolveServiceMarket({
            available,
            surface: "IN",
            account,
            choice,
            cityId,
            env: {},
          });
          assert.equal(out.status === "ok" && out.market !== "IN", false);
        }
      }
    }
  }
});

// ------------------------------- URL / IP / device cannot activate anything

test("a URL value, IP country, cookie, header or device setting cannot switch India on", () => {
  for (const env of [OFF, { [FLAG]: "0" }, { ...ON, VERCEL_ENV: "production" }]) {
    assert.equal(
      marketOn(
        "IN",
        { ...env, ...{ region: "in", "x-vercel-ip-country": "IN" } },
        { remote: null },
      ),
      false,
    );
    assert.deepEqual(availableMarkets(env, { remote: null }), ["CA"]);
  }
  // The switch reads the deployment env and the registry. It has no request input at all.
  const source = read("src/lib/jurisdictions/switch.ts");
  for (const banned of [
    /\bRequest\b/,
    /headers/,
    /cookie/i,
    /searchParams/,
    /\blocation\b/,
    /navigator/,
    /ip-country/i,
  ]) {
    assert.equal(banned.test(source.replace(/\/\*\*[\s\S]*?\*\//, "")), false, String(banned));
  }
});

test("location and URL noise do not change the market, the city bounds or any permission", () => {
  const cases = [
    { available: CA_ONLY, surface: "CA" },
    { available: BOTH, surface: "CA" },
    { available: BOTH, surface: "CA", account: { stored: null } },
    { available: BOTH, surface: "IN" },
    { available: BOTH, surface: "IN", cityId: "toronto" },
    { available: CA_ONLY, surface: "IN" },
  ];
  for (const input of cases) {
    assert.deepEqual(
      resolveServiceMarket({ ...input, ...VISITOR_NOISE, env: {} }),
      resolveServiceMarket({ ...input, env: {} }),
    );
  }
  // A guest in India on the Canadian site stays on the Canadian site. No redirect target exists.
  const guest = resolveServiceMarket({ available: BOTH, surface: "CA", ...VISITOR_NOISE });
  assert.deepEqual(guest, {
    status: "ok",
    market: "CA",
    city: null,
    source: "home",
    confirmed: true,
    supportedCities: null,
  });
  assert.equal("redirectTo" in guest, false);
  // Noise does not unlock a switched-off capability or a paused flow either.
  for (const capability of ["payments", "childProfiles", "photos"]) {
    assert.equal(
      marketAllows({ market: "IN", capability, available: BOTH, pause: OPEN, ...VISITOR_NOISE })
        .allowed,
      false,
    );
  }
  assert.equal(
    marketAllows({
      market: "IN",
      capability: "tourRequests",
      available: BOTH,
      pause: allPaused(),
      ...VISITOR_NOISE,
    }).allowed,
    false,
  );
});

test("location can only suggest, and only an adult's confirmation makes a market choice", () => {
  const hint = suggestMarket({
    available: BOTH,
    signals: { geoCountry: "in", storeCountry: "IN", deviceRegion: "IN" },
  });
  assert.deepEqual(hint, { market: "IN", needsAdultConfirmation: true });
  assert.deepEqual(suggestMarket({ available: BOTH, signals: { geoCountry: "IN" } }), {
    market: "IN",
    needsAdultConfirmation: true,
  });
  // Signals that disagree, are unknown, or are empty: no hint.
  assert.equal(
    suggestMarket({ available: BOTH, signals: { geoCountry: "IN", storeCountry: "CA" } }),
    null,
  );
  assert.equal(
    suggestMarket({ available: BOTH, signals: { geoCountry: "IN", deviceRegion: "US" } }),
    null,
  );
  assert.equal(suggestMarket({ available: BOTH, signals: { geoCountry: "US" } }), null);
  assert.equal(suggestMarket({ available: BOTH, signals: {} }), null);

  // A hint is not a decision.
  assert.deepEqual(
    confirmMarketChoice({
      available: BOTH,
      market: hint.market,
      cityId: "bengaluru",
      adultConfirmed: false,
      env: {},
    }),
    {
      ok: false,
      reason: "adult-confirmation-required",
      supportedCities: [],
    },
  );
  assert.deepEqual(
    confirmMarketChoice({
      available: BOTH,
      market: "IN",
      cityId: "bengaluru",
      adultConfirmed: true,
      env: {},
    }),
    {
      ok: true,
      account: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" },
    },
  );
  assert.equal(
    confirmMarketChoice({ available: BOTH, market: "IN", adultConfirmed: true, env: {} }).reason,
    "city-required",
  );
  assert.equal(
    confirmMarketChoice({
      available: BOTH,
      market: "IN",
      cityId: "delhi",
      adultConfirmed: true,
      env: {},
    }).reason,
    "city-not-served",
  );
  assert.equal(
    confirmMarketChoice({ available: BOTH, market: "US", adultConfirmed: true }).reason,
    "unknown-market",
  );
  assert.deepEqual(confirmMarketChoice({ available: BOTH, market: "CA", adultConfirmed: true }), {
    ok: true,
    account: { market: "CA", cityId: null, confirmedBy: "adult" },
  });
  // An unconfirmed guest choice is ignored: the guest is only browsing.
  const browsing = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    choice: { market: "IN", cityId: "bengaluru", adultConfirmed: false },
    env: {},
  });
  assert.equal(browsing.source, "surface");
  assert.equal(browsing.confirmed, false);
  const chosen = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    choice: { market: "IN", cityId: "bengaluru", adultConfirmed: true },
    env: {},
  });
  assert.equal(chosen.source, "confirmed-choice");
  assert.equal(chosen.confirmed, true);
  assert.equal(chosen.city.id, "bengaluru");
});

// ------------------------------------------- travelling / wrong-market sign-in

test("user travelling: a Canadian account in India keeps Canada and is never asked to move", () => {
  for (const stored of [null, { market: "CA", cityId: null, confirmedBy: "adult" }]) {
    const home = resolveServiceMarket({
      available: BOTH,
      surface: "CA",
      account: { stored },
      ...VISITOR_NOISE,
    });
    assert.equal(home.status, "ok");
    assert.equal(home.market, "CA");
    assert.equal(home.source, stored ? "account" : "legacy-account");
    assert.equal(
      canChangeAccountMarket({ current: stored, next: "IN", actor: "location" }).ok,
      false,
    );
    assert.equal(
      canChangeAccountMarket({ current: stored, next: "IN", actor: "system" }).ok,
      false,
    );
    assert.deepEqual(
      canChangeAccountMarket({
        current: stored,
        next: "IN",
        actor: "self",
        reason: "I moved to Bengaluru",
      }),
      {
        ok: false,
        why: "admin-only",
      },
    );
    assert.deepEqual(canChangeAccountMarket({ current: stored, next: "CA", actor: "location" }), {
      ok: true,
      why: "unchanged",
    });
  }
  assert.equal(
    suggestMarket({
      available: BOTH,
      signals: { geoCountry: "IN", storeCountry: "IN" },
      hasAccount: true,
    }),
    null,
  );
  assert.deepEqual(
    canChangeAccountMarket({ current: null, next: "IN", actor: "admin", reason: "short" }),
    { ok: false, why: "reason-required" },
  );
  assert.deepEqual(
    canChangeAccountMarket({
      current: null,
      next: "IN",
      actor: "admin",
      reason: "Verified move, support case",
    }),
    {
      ok: true,
      why: "approved",
    },
  );
  assert.equal(
    canChangeAccountMarket({
      current: null,
      next: "US",
      actor: "admin",
      reason: "Verified move, support case",
    }).why,
    "unknown-market",
  );
  // An Indian account travelling to Canada keeps India the same way.
  const indian = { stored: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" } };
  const away = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    account: indian,
    geoCountry: "CA",
    env: {},
  });
  assert.equal(away.market, "IN");
  assert.equal(away.city.id, "bengaluru");
});

test("wrong-market sign-in: an account on the other market's pages is refused and stays where it was", () => {
  const canadian = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    account: { stored: null },
    cityId: "bengaluru",
    env: {},
  });
  assert.deepEqual(canadian, {
    status: "unavailable",
    reason: "wrong-market",
    market: "CA",
    supportedCities: [],
  });
  const indian = resolveServiceMarket({
    available: BOTH,
    surface: "CA",
    account: { stored: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" } },
  });
  assert.deepEqual(indian, {
    status: "unavailable",
    reason: "wrong-market",
    market: "IN",
    supportedCities: [],
  });
  // A guest choice cannot override the signed-in account.
  const override = resolveServiceMarket({
    available: BOTH,
    surface: "IN",
    account: { stored: null },
    choice: { market: "IN", cityId: "bengaluru", adultConfirmed: true },
    env: {},
  });
  assert.equal(override.reason, "wrong-market");
});

// ----------------------------------------------------------------- language

test("language is a preference: it picks words inside a market and never picks the market", () => {
  assert.deepEqual(resolveLanguage({ market: "IN" }), {
    kind: "tag",
    tag: "en-IN",
    pack: "en",
    source: "market-default",
  });
  assert.deepEqual(resolveLanguage({ market: "IN", preference: "kn" }), {
    kind: "tag",
    tag: "kn-IN",
    pack: "kn",
    source: "preference",
  });
  assert.deepEqual(resolveLanguage({ market: "IN", preference: "KN-in" }), {
    kind: "tag",
    tag: "kn-IN",
    pack: "kn",
    source: "preference",
  });
  assert.deepEqual(resolveLanguage({ market: "IN", preference: "en-CA" }), {
    kind: "tag",
    tag: "en-IN",
    pack: "en",
    source: "preference",
  });
  // Hindi, French and the other pending languages are not offered in India yet.
  for (const preference of ["hi", "hi-IN", "fr", "fr-CA", "ta", "pa", "xx"]) {
    assert.deepEqual(resolveLanguage({ market: "IN", preference }), {
      kind: "tag",
      tag: "en-IN",
      pack: "en",
      source: "market-default",
    });
  }
  assert.deepEqual(resolveLanguage({ market: "CA", preference: "kn" }), { kind: "app" });
  // A Kannada speaker with a Canadian account is still in Canada.
  const out = resolveServiceMarket({
    available: BOTH,
    surface: "CA",
    account: { stored: null },
    language: "kn-IN",
    locale: "kn",
  });
  assert.equal(out.market, "CA");
});

// ------------------------------------------------------------- capabilities

test("India feature switches: only the pilot scope is on; money, child data, photos, health and government features are off", () => {
  const allowed = CAPABILITIES.filter(
    (capability) =>
      marketAllows({ market: "IN", capability, available: BOTH, pause: OPEN }).allowed,
  );
  assert.deepEqual(allowed, [
    "browseListings",
    "signUp",
    "tourRequests",
    "providerTourReply",
    "support",
  ]);
  for (const capability of [
    "payments",
    "payouts",
    "subscriptions",
    "childProfiles",
    "childRecords",
    "photos",
    "healthData",
    "liveFeeds",
    "subsidies",
    "governmentFeatures",
    "messaging",
    "reviews",
    "waitlist",
  ]) {
    assert.deepEqual(marketAllows({ market: "IN", capability, available: BOTH, pause: OPEN }), {
      allowed: false,
      reason: "capability-off",
    });
    assert.ok(deniedCapabilities("IN").includes(capability));
  }
  assert.equal(deniedCapabilities("IN").length, CAPABILITIES.length - 5);
});

test("capabilities are denied by default: unknown market, market off, unknown capability", () => {
  assert.deepEqual(marketAllows({ market: "US", capability: "browseListings", available: BOTH }), {
    allowed: false,
    reason: "unknown-market",
  });
  assert.deepEqual(marketAllows({ market: null, capability: "support", available: BOTH }), {
    allowed: false,
    reason: "unknown-market",
  });
  for (const capability of CAPABILITIES) {
    assert.deepEqual(marketAllows({ market: "IN", capability, available: CA_ONLY, pause: OPEN }), {
      allowed: false,
      reason: "market-off",
    });
  }
  for (const capability of [
    "",
    "checkout",
    "PAYMENTS",
    "constructor",
    "__proto__",
    "toString",
    undefined,
    null,
  ]) {
    assert.deepEqual(marketAllows({ market: "IN", capability, available: BOTH, pause: OPEN }), {
      allowed: false,
      reason: "unknown-capability",
    });
  }
});

// -------------------------------------------------------------- pause drill

test("pause drill: India sign-ups and tour requests stop, support stays, Canada is untouched", () => {
  const paused = marketPause("IN", [
    { key: marketPauseKey("IN", "signUp"), value: "paused" },
    { key: marketPauseKey("IN", "tourRequests"), value: "paused" },
  ]);
  assert.deepEqual(paused, { signUp: true, tourRequests: true });
  assert.deepEqual(
    marketAllows({ market: "IN", capability: "signUp", available: BOTH, pause: paused }),
    { allowed: false, reason: "paused" },
  );
  assert.deepEqual(
    marketAllows({ market: "IN", capability: "tourRequests", available: BOTH, pause: paused }),
    { allowed: false, reason: "paused" },
  );
  // Existing users keep support, can still read listings, and a centre can still answer a request it already has.
  for (const capability of ["support", "browseListings", "providerTourReply"]) {
    assert.deepEqual(marketAllows({ market: "IN", capability, available: BOTH, pause: paused }), {
      allowed: true,
    });
  }
  // Canada: same answers with India paused, open, or unreadable.
  for (const pause of [paused, OPEN, allPaused(), null, undefined]) {
    for (const capability of CAPABILITIES) {
      assert.deepEqual(marketAllows({ market: "CA", capability, available: BOTH, pause }), {
        allowed: true,
      });
      assert.deepEqual(marketAllows({ market: "CA", capability, available: CA_ONLY, pause }), {
        allowed: true,
      });
    }
  }
  // One flow can be paused on its own.
  const toursOnly = marketPause("IN", [
    { key: marketPauseKey("IN", "signUp"), value: "open" },
    { key: marketPauseKey("IN", "tourRequests"), value: "1" },
  ]);
  assert.deepEqual(toursOnly, { signUp: false, tourRequests: true });
  // Reopen after the fix.
  assert.deepEqual(
    marketAllows({ market: "IN", capability: "tourRequests", available: BOTH, pause: OPEN }),
    { allowed: true },
  );
});

test("pause is closed by default: a missing row, an unreadable store or an odd value means paused", () => {
  assert.deepEqual(marketPause("IN", []), { signUp: true, tourRequests: true });
  assert.deepEqual(marketPause("IN", null), { signUp: true, tourRequests: true });
  assert.deepEqual(marketPause("IN", undefined), { signUp: true, tourRequests: true });
  assert.deepEqual(
    marketPause("IN", [
      { key: marketPauseKey("IN", "signUp"), value: "maybe" },
      { key: marketPauseKey("IN", "tourRequests"), value: null },
    ]),
    {
      signUp: true,
      tourRequests: true,
    },
  );
  assert.deepEqual(marketPause("ZZ", OPEN_ROWS), { signUp: true, tourRequests: true });
  assert.equal(flowPaused(null, "signUp"), true);
  assert.equal(flowPaused(undefined, "tourRequests"), true);
  assert.deepEqual(marketAllows({ market: "IN", capability: "signUp", available: BOTH }), {
    allowed: false,
    reason: "paused",
  });
  // Canada is never paused by this control, readable or not, and India's rows are not Canada's.
  assert.deepEqual(marketPause("CA", null), { signUp: false, tourRequests: false });
  assert.deepEqual(marketPause("CA", [{ key: marketPauseKey("CA", "signUp"), value: "paused" }]), {
    signUp: false,
    tourRequests: false,
  });
  assert.equal(marketPauseKey("IN", "tourRequests"), "market_pause:IN:tourRequests");
  // Support cannot be named as a pausable flow.
  assert.equal(PAUSABLE_FLOWS.includes("support"), false);
});

// --------------------------------------------------------- Canada unchanged

test("Canada regression: every Canadian answer is the same with India off or on", () => {
  const inputs = [
    { surface: "CA" },
    { surface: "CA", cityId: "winnipeg" },
    { surface: "CA", account: { stored: null } },
    { surface: "CA", account: { stored: null }, cityId: "montreal" },
    { surface: "CA", account: { stored: { market: "CA", cityId: null, confirmedBy: "adult" } } },
    { surface: "CA", choice: { market: "CA", adultConfirmed: true } },
  ];
  for (const input of inputs) {
    const off = resolveServiceMarket({
      ...input,
      available: availableMarkets(OFF, { remote: null }),
    });
    const on = resolveServiceMarket({
      ...input,
      available: availableMarkets(ON, { remote: null }),
    });
    assert.deepEqual(on, off);
    assert.equal(off.status, "ok");
    assert.equal(off.market, "CA");
    assert.equal(off.city, null);
    assert.equal(off.supportedCities, null);
  }
  assert.deepEqual(resolveLanguage({ market: "CA", preference: "fr" }), { kind: "app" });
  assert.deepEqual(resolveLanguage({ market: "CA", preference: "en" }), { kind: "app" });
  assert.deepEqual(deniedCapabilities("CA"), []);
});

test("Canada regression: only the server guard and India's own files import the market modules, and the only routes are the three India screens", () => {
  const dir = join(root, "src/lib/jurisdictions");
  const importers = walk(join(root, "src"))
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.startsWith(dir))
    .filter((file) => /from\s+["'][^"']*jurisdictions(\/|["'])/.test(readFileSync(file, "utf8")))
    .map((file) => relative(root, file).replaceAll("\\", "/"));
  // Relaxed on purpose when the server guard was wired in. The guard is the one
  // door: every other file reaches the market rules through it. Its closed
  // switch and its Canada regression are in scripts/jurisdictions-guard.test.mjs.
  // The India store (migration 0244) reads the country codes and the pause keys.
  // India's words ask the market rules which language applies and read the dialling code.
  assert.deepEqual(importers.sort(), [
    "src/lib/india/copy.ts",
    "src/lib/india/format.ts",
    "src/lib/india/surface.ts",
    "src/lib/server/india-fixture.server.ts",
    "src/lib/server/india-store.ts",
    "src/lib/server/india.ts",
    "src/lib/server/market-guard.server.ts",
  ]);
  // The guard is loaded from exactly two places, both on the server.
  const guardUsers = walk(join(root, "src"))
    .filter((file) => /\.(ts|tsx)$/.test(file))
    .filter((file) => /(from|import\()\s*["'][^"']*market-guard\.server/.test(readFileSync(file, "utf8")))
    .map((file) => relative(root, file).replaceAll("\\", "/"))
    .sort();
  // The two Canadian hooks, plus India's own server functions and its loopback fixture.
  assert.deepEqual(guardUsers, [
    "src/lib/auth/middleware.ts",
    "src/lib/server/india-fixture.server.ts",
    "src/lib/server/india.ts",
    "src/start.ts",
  ]);

  const flagUsers = walk(join(root, "src"))
    .filter((file) => /\.(ts|tsx)$/.test(file) && readFileSync(file, "utf8").includes(FLAG))
    .map((file) => relative(root, file).replaceAll("\\", "/"))
    .sort();
  assert.deepEqual(flagUsers, [
    "src/lib/admin-feature-registry.ts",
    "src/lib/flags.ts",
    "src/lib/jurisdictions/registry.ts",
    "src/lib/jurisdictions/switch.ts",
    "src/lib/jurisdictions/types.ts",
  ]);

  // Relaxed on purpose when the India screens were added: exactly these three
  // route files, each the normal 404 while the switch is closed
  // (scripts/india-screens.test.mjs). Still no legal page.
  assert.deepEqual(
    readdirSync(join(root, "src/routes"))
      .filter((name) => /^in(_?\.)/.test(name) || name.startsWith("legal."))
      .sort(),
    ["in.tsx", "in_.centres.$centreId.tsx", "in_.tours.tsx"],
  );
  // One market migration, India's own tables. It is additive and applied by
  // hand; scripts/india-rules.test.mjs and scripts/india-tables.test.mjs pin it.
  assert.deepEqual(
    readdirSync(join(root, "migrations")).filter((name) =>
      /jurisdiction|account_market|market_(pause|control)|india|(^|_)in_/i.test(name),
    ),
    ["0244_india_pilot_tables.sql"],
  );
});

test("the market modules hold no legal wording: owner and counsel items are placeholders only", () => {
  const dir = join(root, "src/lib/jurisdictions");
  const text = walk(dir)
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
  for (const banned of [
    /DPDP/i,
    /PIPEDA/i,
    /CASL/i,
    /POCSO/i,
    /CERT-?In/i,
    /\bIT Rules\b/i,
    /\bLaw 25\b/i,
    /\bs\.\s?\d/,
    /Grievance Officer/i,
    /\b72 hours?\b/i,
    /governing law/i,
  ]) {
    assert.equal(banned.test(text), false, String(banned));
  }
  const india = JSON.stringify(INDIA);
  assert.ok(india.includes(TODO_OWNER));
  for (const key of Object.keys(INDIA.launch.ownerFacts))
    assert.equal(INDIA.launch.ownerFacts[key], TODO_OWNER);
  for (const key of Object.keys(INDIA.notices)) assert.equal(INDIA.notices[key], TODO_OWNER);
});

test("FEATURE_JURISDICTION_IN is registered, off, and documented", () => {
  assert.equal(FLAG_DEFAULTS[FLAG], false);
  assert.equal(FEATURE_FLAG_CATALOG.find((row) => row.key === FLAG)?.defaultOn, false);
  assert.equal(FEATURE_FLAG_CATALOG.find((row) => row.key === FLAG)?.docs, "docs/jurisdictions.md");
  const row = productFlagRows().find((r) => r.key === FLAG);
  assert.equal(row?.category, "shared");
  assert.equal(row?.writable, false);
  assert.match(read(".env.example"), /^FEATURE_JURISDICTION_IN=0$/m);
  assert.match(read(".env.example"), /^INDIA_PILOT_CITY=$/m);
  assert.match(read("docs/flags.md"), /`FEATURE_JURISDICTION_IN` \| no \| Default \*\*off\*\*/);
  assert.match(read("docs/jurisdictions.md"), /FEATURE_JURISDICTION_IN/);
});
