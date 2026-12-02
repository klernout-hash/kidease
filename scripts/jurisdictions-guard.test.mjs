import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CAPABILITIES,
  CONFIRMED_ONLY_CAPABILITIES,
  PAUSABLE_FLOWS,
  availableMarkets,
  deniedCapabilities,
  gatedEnvSwitchOn,
  gatedMarketOn,
  guardMarketRequest,
  marketPause,
  marketPauseKey,
} from "../src/lib/jurisdictions/index.ts";
import {
  MarketUnavailableError,
  blockOtherMarketOnPrivateHttp,
  enforceAccountMarket,
  marketsOn,
} from "../src/lib/server/market-guard.server.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const FLAG = "FEATURE_JURISDICTION_IN";
const ON = { [FLAG]: "1" };
const OFF = {};
const BOTH = ["CA", "IN"];
const CA_ONLY = ["CA"];

const CA_ACCOUNT = { stored: { market: "CA", cityId: null, confirmedBy: "adult" } };
const LEGACY_ACCOUNT = { stored: null };
const IN_ACCOUNT = { stored: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" } };

const OPEN = marketPause(
  "IN",
  PAUSABLE_FLOWS.map((flow) => ({ key: marketPauseKey("IN", flow), value: "open" })),
);

/** Everything a visitor could send or set. None of it is an input to the guard. */
const VISITOR_NOISE = {
  geoCountry: "IN",
  storeCountry: "IN",
  deviceRegion: "IN",
  region: "in",
  market: "IN",
  country: "IN",
  url: "https://kidease.ca/parent?market=IN&region=in&country=IN",
  query: "?region=in&country=IN&market=IN",
  cookie: "kidease-region=in; market=IN",
  acceptLanguage: "kn-IN,hi-IN;q=0.9",
  timeZone: "Asia/Kolkata",
  headers: { "x-vercel-ip-country": "IN", "cf-ipcountry": "IN", "x-market": "IN" },
};

/** Guard dependencies that count every read, so "no query" is a measured fact. */
function deps({ available, stored = null, user = { id: "u1" }, fail = null }) {
  const calls = { available: 0, storedMarket: 0, sessionUser: 0 };
  return {
    calls,
    deps: {
      available: () => {
        calls.available++;
        return available;
      },
      storedMarket: async (userId) => {
        calls.storedMarket++;
        if (fail === "storedMarket") throw new Error("database detail that must not leak");
        return typeof stored === "function" ? stored(userId) : stored;
      },
      sessionUser: async () => {
        calls.sessionUser++;
        if (fail === "sessionUser") throw new Error("session detail that must not leak");
        return user;
      },
    },
  };
}

// ------------------------------------------------------------ India off

test("India off: the guard is a no-op for Canadian server functions and reads nothing", async () => {
  assert.equal(gatedMarketOn(CA_ONLY), false);
  assert.equal(gatedMarketOn(availableMarkets(OFF, { remote: null })), false);

  // Even a store that would say "India", or a store that is down, is never asked.
  for (const stored of [null, CA_ACCOUNT.stored, IN_ACCOUNT.stored]) {
    for (const fail of [null, "storedMarket"]) {
      const d = deps({ available: CA_ONLY, stored, fail });
      await assert.doesNotReject(enforceAccountMarket("u1", d.deps));
      assert.deepEqual(d.calls, { available: 1, storedMarket: 0, sessionUser: 0 });
    }
  }
});

test("India off: Canadian private HTTP APIs continue without a session read", async () => {
  for (const fail of [null, "sessionUser", "storedMarket"]) {
    const d = deps({ available: CA_ONLY, stored: IN_ACCOUNT.stored, fail });
    assert.equal(await blockOtherMarketOnPrivateHttp(d.deps), null);
    assert.deepEqual(d.calls, { available: 1, storedMarket: 0, sessionUser: 0 });
  }
});

test("India off: this process's own switch read says Canada only, from the env alone", () => {
  // With no India switch in the env, like Production.
  const before = process.env[FLAG];
  delete process.env[FLAG];
  try {
    assert.deepEqual(marketsOn(), ["CA"]);
  } finally {
    if (before !== undefined) process.env[FLAG] = before;
  }

  // gatedEnvSwitchOn() false always means "only Canada", whatever a remote value says.
  for (const raw of [undefined, "", " ", "0", "off", "false", "no", "maybe", "2"]) {
    const env = raw === undefined ? {} : { [FLAG]: raw };
    assert.equal(gatedEnvSwitchOn(env), false, String(raw));
    for (const remote of [null, {}, { [FLAG]: true }, { [FLAG]: false }]) {
      assert.deepEqual(availableMarkets(env, { remote }), ["CA"], `${raw} ${JSON.stringify(remote)}`);
    }
  }
  for (const raw of ["1", "true", "on", "yes", " ON "]) {
    assert.equal(gatedEnvSwitchOn({ [FLAG]: raw }), true, raw);
  }
  // The env switch is necessary, not sufficient: Production stays closed.
  assert.equal(gatedEnvSwitchOn({ ...ON, VERCEL_ENV: "production" }), true);
  assert.deepEqual(availableMarkets({ ...ON, VERCEL_ENV: "production" }, { remote: null }), ["CA"]);
});

test("India off: India's own surface is not found for every action, account or guest", () => {
  for (const capability of [undefined, ...CAPABILITIES]) {
    for (const account of [undefined, LEGACY_ACCOUNT, CA_ACCOUNT, IN_ACCOUNT]) {
      const decision = guardMarketRequest({
        available: CA_ONLY,
        surface: "IN",
        account,
        capability,
        cityId: "bengaluru",
        pause: OPEN,
      });
      assert.equal(decision.ok, false);
      // A Canadian account is told "wrong market"; everyone else sees a market that is not there.
      const canadian = account === LEGACY_ACCOUNT || account === CA_ACCOUNT;
      assert.equal(decision.reason, canadian ? "wrong-market" : "market-off");
      assert.equal(decision.status, canadian ? 403 : 404);
      assert.deepEqual(decision.supportedCities, []);
    }
  }
});

// ------------------------------------------------- Canada is unchanged

test("Canada regression: every Canadian request gets the same answer with India off or on", () => {
  const requests = [
    {},
    { cityId: "winnipeg" },
    { account: LEGACY_ACCOUNT },
    { account: LEGACY_ACCOUNT, cityId: "montreal" },
    { account: CA_ACCOUNT },
    { choice: { market: "CA", adultConfirmed: true } },
    ...CAPABILITIES.map((capability) => ({ account: LEGACY_ACCOUNT, capability })),
    ...CAPABILITIES.map((capability) => ({ capability })),
  ];
  for (const request of requests) {
    const off = guardMarketRequest({ ...request, surface: "CA", available: CA_ONLY });
    const on = guardMarketRequest({ ...request, surface: "CA", available: BOTH });
    assert.deepEqual(on, off);
    assert.equal(off.ok, true, JSON.stringify(request));
    assert.equal(off.market, "CA");
    assert.equal(off.city, null);
    assert.equal(off.supportedCities, null);
    assert.equal(off.confirmed, true);
  }
  // Canada is never paused by this control, even when the pause store is unreadable.
  for (const pause of [undefined, null, marketPause("IN", null)]) {
    const decision = guardMarketRequest({
      surface: "CA",
      available: BOTH,
      account: LEGACY_ACCOUNT,
      capability: "tourRequests",
      pause,
    });
    assert.equal(decision.ok, true);
  }
  assert.deepEqual(deniedCapabilities("CA"), []);
});

test("India on: a Canadian account still passes the Canadian guard", async () => {
  for (const stored of [null, CA_ACCOUNT.stored]) {
    const d = deps({ available: BOTH, stored });
    await assert.doesNotReject(enforceAccountMarket("u1", d.deps));
    assert.equal(d.calls.storedMarket, 1);
    assert.equal(await blockOtherMarketOnPrivateHttp(d.deps), null);
  }
});

// ------------------------------------------------ the two markets stay apart

test("India on: an India account is refused on Canadian server functions before any record is read", async () => {
  const d = deps({ available: BOTH, stored: IN_ACCOUNT.stored });
  await assert.rejects(enforceAccountMarket("in-parent", d.deps), (err) => {
    assert.ok(err instanceof MarketUnavailableError);
    assert.equal(err.status, 403);
    assert.equal(err.reason, "wrong-market");
    // One message for every reason. It names no market and no record.
    assert.equal(err.message, "Not available");
    return true;
  });
  // The store is asked about the signed-in account and nobody else.
  const seen = [];
  const mine = deps({
    available: BOTH,
    stored: (userId) => {
      seen.push(userId);
      return null;
    },
  });
  await enforceAccountMarket("ca-parent", mine.deps);
  assert.deepEqual(seen, ["ca-parent"]);

  // A market on file that is not a known country is refused, not read as Canada.
  for (const market of ["US", "", "india", null, 91]) {
    const odd = deps({ available: BOTH, stored: { market, cityId: null, confirmedBy: "adult" } });
    await assert.rejects(enforceAccountMarket("u1", odd.deps), (err) => {
      assert.equal(err.reason, "inconsistent");
      assert.equal(err.status, 403);
      return true;
    });
  }
  // With another market on, a store that cannot be read stops the request.
  const down = deps({ available: BOTH, fail: "storedMarket" });
  await assert.rejects(enforceAccountMarket("u1", down.deps));
});

test("India on: Canadian private HTTP APIs refuse an India account and fail closed", async () => {
  const blocked = await blockOtherMarketOnPrivateHttp(
    deps({ available: BOTH, stored: IN_ACCOUNT.stored }).deps,
  );
  assert.equal(blocked.status, 403);
  assert.equal(await blocked.text(), "Not available");
  assert.equal(blocked.headers.get("cache-control"), "private, no-store");
  assert.equal(blocked.headers.get("x-robots-tag"), "noindex");

  // A guest continues to the endpoint's own sign-in check; the market store is not asked.
  const guest = deps({ available: BOTH, user: null, stored: IN_ACCOUNT.stored });
  assert.equal(await blockOtherMarketOnPrivateHttp(guest.deps), null);
  assert.equal(guest.calls.storedMarket, 0);

  for (const fail of ["sessionUser", "storedMarket"]) {
    const response = await blockOtherMarketOnPrivateHttp(deps({ available: BOTH, fail }).deps);
    assert.equal(response.status, 503);
    const body = await response.text();
    assert.equal(body, "Authorization is temporarily unavailable.");
    assert.doesNotMatch(body, /detail/);
  }
});

test("India on: a Canadian account is refused on India's surface and keeps its own market", () => {
  for (const account of [LEGACY_ACCOUNT, CA_ACCOUNT]) {
    for (const capability of ["browseListings", "tourRequests", "providerTourReply", "support"]) {
      const decision = guardMarketRequest({
        available: BOTH,
        surface: "IN",
        account,
        capability,
        cityId: "bengaluru",
        pause: OPEN,
      });
      assert.equal(decision.ok, false);
      assert.equal(decision.reason, "wrong-market");
      assert.equal(decision.status, 403);
      assert.equal(decision.market, "CA");
    }
  }
});

// ------------------------------------- what a visitor sends decides nothing

test("a URL value, cookie, header, IP country or device setting changes no guard answer", async () => {
  const cases = [
    { surface: "CA", available: CA_ONLY },
    { surface: "CA", available: BOTH, account: LEGACY_ACCOUNT },
    { surface: "CA", available: BOTH, account: IN_ACCOUNT },
    { surface: "IN", available: CA_ONLY, capability: "browseListings" },
    { surface: "IN", available: BOTH, capability: "browseListings" },
    { surface: "IN", available: BOTH, capability: "tourRequests", pause: OPEN },
    { surface: "IN", available: BOTH, account: IN_ACCOUNT, capability: "tourRequests", pause: OPEN },
    { surface: "IN", available: BOTH, account: CA_ACCOUNT, capability: "tourRequests", pause: OPEN },
    { surface: "IN", available: BOTH, capability: "payments" },
  ];
  for (const input of cases) {
    assert.deepEqual(guardMarketRequest({ ...VISITOR_NOISE, ...input }), guardMarketRequest(input));
  }
  // India off: all of it together cannot open India or move a Canadian request.
  const closed = guardMarketRequest({
    ...VISITOR_NOISE,
    surface: "IN",
    available: availableMarkets({ ...OFF, ...VISITOR_NOISE }, { remote: null }),
    capability: "browseListings",
  });
  assert.equal(closed.ok, false);
  assert.equal(closed.reason, "market-off");

  // An unconfirmed pick is a suggestion. It does not unlock a tour request.
  const hinted = guardMarketRequest({
    surface: "IN",
    available: BOTH,
    choice: { market: "IN", cityId: "bengaluru", adultConfirmed: false },
    capability: "tourRequests",
    pause: OPEN,
  });
  assert.equal(hinted.ok, false);
  assert.equal(hinted.reason, "confirmation-required");

  // The server wrapper takes the account from the session and nothing from the request.
  const guard = read("src/lib/server/market-guard.server.ts");
  for (const banned of [
    /request\.url/,
    /searchParams/,
    /headers\.get\(/,
    /getRequest/,
    /x-vercel-ip/i,
    /cf-ipcountry/i,
    /accept-language/i,
    /geolocation/i,
    /document\.cookie/,
    /parseCookies|getCookie/,
  ]) {
    assert.doesNotMatch(guard, banned, String(banned));
  }
  assert.match(guard, /surface: HOME_MARKET, account: \{ stored \}/);
});

// ------------------------------------------------ India's own surface, on

test("India on: a guest can look at listings in the pilot city and nowhere else", () => {
  const browse = guardMarketRequest({
    available: BOTH,
    surface: "IN",
    capability: "browseListings",
    cityId: "bengaluru",
  });
  assert.equal(browse.ok, true);
  assert.equal(browse.market, "IN");
  assert.equal(browse.city.id, "bengaluru");
  assert.equal(browse.confirmed, false);
  assert.deepEqual(
    browse.supportedCities.map((c) => c.id),
    ["bengaluru"],
  );

  for (const cityId of ["pune", "mumbai", "toronto", "*"]) {
    const out = guardMarketRequest({
      available: BOTH,
      surface: "IN",
      capability: "browseListings",
      cityId,
    });
    assert.equal(out.ok, false);
    assert.equal(out.reason, "city-not-served");
    assert.equal(out.status, 404);
    // The page can show where KidEase does serve. It never shows a Canadian list.
    assert.deepEqual(
      out.supportedCities.map((c) => c.id),
      ["bengaluru"],
    );
  }
  // A pilot city setting that names no known city closes India.
  const typo = guardMarketRequest({
    available: BOTH,
    surface: "IN",
    capability: "browseListings",
    env: { INDIA_PILOT_CITY: "bangalore" },
  });
  assert.equal(typo.ok, false);
  assert.equal(typo.reason, "no-served-city");
  assert.equal(typo.status, 404);
});

test("India on: a tour request needs a confirmed India market, an open flow and a named action", () => {
  assert.deepEqual([...CONFIRMED_ONLY_CAPABILITIES], ["tourRequests", "providerTourReply"]);
  const base = { available: BOTH, surface: "IN", cityId: "bengaluru" };

  const ok = guardMarketRequest({ ...base, account: IN_ACCOUNT, capability: "tourRequests", pause: OPEN });
  assert.equal(ok.ok, true);
  assert.equal(ok.source, "account");
  assert.equal(ok.confirmed, true);

  // A guest who is only looking cannot send one.
  const guest = guardMarketRequest({ ...base, capability: "tourRequests", pause: OPEN });
  assert.equal(guest.ok, false);
  assert.equal(guest.reason, "confirmation-required");
  assert.equal(guest.status, 403);

  // A guest whose pick an adult confirmed can.
  const confirmed = guardMarketRequest({
    ...base,
    choice: { market: "IN", cityId: "bengaluru", adultConfirmed: true },
    capability: "tourRequests",
    pause: OPEN,
  });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.source, "confirmed-choice");

  // Paused is the default: no pause state, an unreadable store, or a paused row.
  for (const pause of [undefined, null, marketPause("IN", null), marketPause("IN", [])]) {
    const paused = guardMarketRequest({ ...base, account: IN_ACCOUNT, capability: "tourRequests", pause });
    assert.equal(paused.ok, false);
    assert.equal(paused.reason, "paused");
    assert.equal(paused.status, 503);
  }
  // A pause stops new requests only. Support, listings and a centre's reply keep working.
  for (const capability of ["support", "browseListings", "providerTourReply"]) {
    const still = guardMarketRequest({
      ...base,
      account: IN_ACCOUNT,
      capability,
      pause: marketPause("IN", null),
    });
    assert.equal(still.ok, true, capability);
  }

  // No named action on a gated market is a no, and so is a made-up one.
  for (const capability of [undefined, null, "", "everything", "tourrequests"]) {
    const out = guardMarketRequest({ ...base, account: IN_ACCOUNT, capability, pause: OPEN });
    assert.equal(out.ok, false);
    assert.equal(out.reason, "unknown-capability");
    assert.equal(out.status, 403);
  }
});

test("India on: payments, subscriptions, child data and the rest stay refused for an India account", () => {
  const off = deniedCapabilities("IN");
  for (const must of [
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
    assert.ok(off.includes(must), must);
  }
  for (const capability of off) {
    const decision = guardMarketRequest({
      available: BOTH,
      surface: "IN",
      account: IN_ACCOUNT,
      capability,
      cityId: "bengaluru",
      pause: OPEN,
    });
    assert.equal(decision.ok, false, capability);
    assert.equal(decision.reason, "capability-off");
    assert.equal(decision.status, 403);
  }
});

// ----------------------------------------------------------- source pins

test("the guard is wired into authMiddleware and the request chain, behind the closed switch", () => {
  const middleware = read("src/lib/auth/middleware.ts");
  const auth = middleware.slice(
    middleware.indexOf("export const authMiddleware"),
    middleware.indexOf("export const secondFactorMiddleware"),
  );
  assert.match(auth, /await import\("@\/lib\/server\/market-guard\.server"\)/);
  assert.match(auth, /await enforceAccountMarket\(userId\);/);
  // After the sign-in check and before the function body runs.
  assert.ok(auth.indexOf("requireUserId(") < auth.indexOf("enforceAccountMarket(userId)"));
  assert.ok(
    auth.indexOf("enforceAccountMarket(userId)") < auth.indexOf("return next({ context: { userId } })"),
  );
  // The existing checks are still there, in the same order.
  assert.ok(auth.indexOf("assertSameSiteRequest()") < auth.indexOf("requireUserId("));
  assert.ok(auth.indexOf("rejectGovernmentOnPrivateApi(userId)") < auth.indexOf("enforceDeskSecondFactor(userId)"));
  // The caller's own sign-in code step belongs to no market.
  const second = middleware.slice(middleware.indexOf("export const secondFactorMiddleware"));
  assert.doesNotMatch(second, /enforceAccountMarket/);

  const start = read("src/start.ts");
  assert.match(start, /const marketHttpIsolation = createMiddleware\(\{ type: "request" \}\)/);
  const chain = start.slice(start.indexOf("requestMiddleware: ["), start.indexOf("functionMiddleware:"));
  assert.match(chain, /govHttpIsolation,\s*marketHttpIsolation,\s*\]/);
  const body = start.slice(start.indexOf("const marketHttpIsolation"), start.indexOf("export const startInstance"));
  // Only private API paths are looked at. Every page and public API falls straight through.
  assert.ok(body.indexOf("if (!zone) return next();") < body.indexOf("market-guard.server"));
  assert.match(body, /privateHttpZoneForPath\(new URL\(request\.url\)\.pathname\)/);
  assert.doesNotMatch(body, /searchParams|cookie|headers/);

  const guard = read("src/lib/server/market-guard.server.ts");
  // The closed switch is asked first, in both hooks, before any read.
  for (const name of ["enforceAccountMarket", "blockOtherMarketOnPrivateHttp"]) {
    const fn = guard.slice(guard.indexOf(`export async function ${name}`));
    const gate = fn.indexOf("if (!gatedMarketOn(available)) return");
    assert.ok(gate > 0, name);
    assert.ok(gate < fn.indexOf("storedMarket ?? storedAccountMarket"), name);
  }
  assert.match(guard, /if \(!gatedEnvSwitchOn\(\)\) return \[HOME_MARKET\];/);
  // The guard never names the flag itself: switch.ts owns that read.
  assert.doesNotMatch(guard, new RegExp(FLAG));
  assert.doesNotMatch(guard, /evaluateFeatureFlag/);
});

test("the market on file comes from India's own table, and only once another market is on", () => {
  const guard = read("src/lib/server/market-guard.server.ts");
  const reader = guard.slice(
    guard.indexOf("export async function storedAccountMarket"),
    guard.indexOf("async function currentSessionUser"),
  );
  // The one statement that reads it lives in the India store, not here.
  assert.match(reader, /import\("\.\/india-store\.ts"\)/);
  assert.match(reader, /return readAccountMarket\(await getSql\(\), userId\);/);
  assert.doesNotMatch(guard, /\bselect\b[^\n]*\bfrom\b/i);
  // The database is loaded inside the reader only, so the closed switch comes first.
  assert.equal(guard.split('import("@/lib/db")').length, 2);
  assert.ok(guard.indexOf('import("@/lib/db")') > guard.indexOf("export async function storedAccountMarket"));
  assert.doesNotMatch(guard, /^import [^;]*@\/lib\/db/m);
  for (const name of ["enforceAccountMarket", "blockOtherMarketOnPrivateHttp"]) {
    const fn = guard.slice(guard.indexOf(`export async function ${name}`));
    assert.ok(fn.indexOf("if (!gatedMarketOn(available)) return") < fn.indexOf("storedAccountMarket"), name);
  }
});
