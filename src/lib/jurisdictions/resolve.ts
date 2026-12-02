/**
 * Which market, city and language apply. Pure; tested in scripts/jurisdictions.test.mjs.
 *
 * Three separate decisions:
 *   1. Store country (Apple or Google account country) decides downloads only.
 *      It is one input to suggestMarket() and nothing else.
 *   2. Service market + city: resolveServiceMarket(). Read from the account, or
 *      from a choice an adult confirmed. Never from location.
 *   3. Language: resolveLanguage(). A preference. It never picks a market.
 *
 * Rules that must not bend:
 * - Location (IP country, GPS, device region, store country) may only SUGGEST
 *   a market. An adult confirms it. resolveServiceMarket() has no location input.
 * - An account's market never moves on its own. A Canadian account abroad stays
 *   Canadian (see canChangeAccountMarket).
 * - Unknown, switched-off or mismatched answers are "unavailable". Nothing here
 *   falls back to Canadian listings on another market's pages.
 */
import { countryCode, getMarket, servedCities, servedCity } from "./registry.ts";
import { HOME_MARKET, type AccountMarket, type CountryCode, type MarketCity } from "./types.ts";

type EnvMap = Record<string, string | undefined>;

export type ServiceMarketSource =
  /** The market stored on the signed-in account. */
  | "account"
  /** An account from before markets existed. It is Canadian and stays Canadian. */
  | "legacy-account"
  /** A guest's choice that an adult confirmed. */
  | "confirmed-choice"
  /** A guest on the Canadian site, as today. */
  | "home"
  /** A guest looking at another market's public pages. Not confirmed yet. */
  | "surface";

export type UnavailableReason =
  | "unknown-market"
  | "market-off"
  | "wrong-market"
  | "inconsistent"
  | "no-served-city"
  | "city-not-served";

export type ServiceMarketDecision =
  | {
      status: "ok";
      market: CountryCode;
      /** The served city. null = an open market, or a pilot market with no city picked yet. */
      city: MarketCity | null;
      source: ServiceMarketSource;
      /** True when an adult confirmed this market (or it is the home market). */
      confirmed: boolean;
      /** Cities to offer. null = the market has no city boundary. */
      supportedCities: MarketCity[] | null;
    }
  | {
      status: "unavailable";
      reason: UnavailableReason;
      /** The market the answer is about. For "wrong-market" this is the account's own, unchanged. */
      market: CountryCode | null;
      supportedCities: MarketCity[];
    };

export type ServiceMarketInput = {
  /** Markets switched on for this deployment (switch.ts availableMarkets). */
  available: readonly CountryCode[];
  /**
   * The part of the site being served: a constant written in the route file
   * ("CA" for every page today, "IN" under /in). Never a query value, cookie
   * or header.
   */
  surface: unknown;
  /** The signed-in account. `stored: null` = no market on file: a Canadian account. */
  account?: { stored: AccountMarket | null } | null;
  /** A guest's own pick, kept on the server for the session. */
  choice?: { market: unknown; cityId?: unknown; adultConfirmed: boolean } | null;
  /** The city being asked for (search or a centre page). */
  cityId?: unknown;
  env?: EnvMap;
};

function unavailable(
  reason: UnavailableReason,
  market: CountryCode | null,
  supportedCities: MarketCity[] = [],
): ServiceMarketDecision {
  return { status: "unavailable", reason, market, supportedCities };
}

function cleanId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim().toLowerCase();
  return id || null;
}

export function resolveServiceMarket(input: ServiceMarketInput): ServiceMarketDecision {
  const surface = countryCode(input.surface);
  if (!surface) return unavailable("unknown-market", null);

  let market: CountryCode;
  let source: ServiceMarketSource;
  let confirmed: boolean;
  let wantedCity = cleanId(input.cityId);

  if (input.account) {
    const stored = input.account.stored;
    const own = stored ? countryCode(stored.market) : HOME_MARKET;
    if (!own) return unavailable("inconsistent", null);
    // The account keeps its market wherever the person is and whatever page they open.
    if (own !== surface) return unavailable("wrong-market", own);
    market = own;
    source = stored ? "account" : "legacy-account";
    confirmed = true;
    wantedCity = wantedCity ?? cleanId(stored?.cityId);
  } else {
    const choice = input.choice?.adultConfirmed === true ? input.choice : null;
    if (choice) {
      const picked = countryCode(choice.market);
      if (!picked || picked !== surface) return unavailable("inconsistent", null);
      wantedCity = wantedCity ?? cleanId(choice.cityId);
    }
    market = surface;
    source = choice ? "confirmed-choice" : surface === HOME_MARKET ? "home" : "surface";
    confirmed = Boolean(choice) || surface === HOME_MARKET;
  }

  if (!input.available.includes(market)) return unavailable("market-off", market);

  const entry = getMarket(market);
  const served = servedCities(entry, input.env);
  if (served === null) {
    return { status: "ok", market, city: null, source, confirmed, supportedCities: null };
  }
  if (served.length === 0) return unavailable("no-served-city", market);
  if (!wantedCity) {
    return { status: "ok", market, city: null, source, confirmed, supportedCities: served };
  }
  const city = servedCity(entry, wantedCity, input.env);
  if (!city) return unavailable("city-not-served", market, served);
  return { status: "ok", market, city, source, confirmed, supportedCities: served };
}

/** Signals that may hint at a market. None of them can choose one. */
export type MarketSignals = {
  /** Country from the network edge (IP). */
  geoCountry?: string | null;
  /** Apple or Google account country. */
  storeCountry?: string | null;
  /** Device or browser region setting. */
  deviceRegion?: string | null;
};

export type MarketSuggestion = { market: CountryCode; needsAdultConfirmation: true };

/**
 * A first-launch hint: "It looks like you are in India. Is that right?"
 * Returns null (no hint) when the person already has an account, when the
 * signals disagree or are unknown, or when the market is switched off.
 * The result is never a decision: pass it through confirmMarketChoice().
 */
export function suggestMarket(input: {
  available: readonly CountryCode[];
  signals: MarketSignals;
  hasAccount?: boolean;
}): MarketSuggestion | null {
  if (input.hasAccount) return null;
  const seen = new Set<string>();
  for (const raw of [
    input.signals.geoCountry,
    input.signals.storeCountry,
    input.signals.deviceRegion,
  ]) {
    const value = String(raw ?? "")
      .trim()
      .toUpperCase();
    if (value) seen.add(value);
  }
  if (seen.size !== 1) return null;
  const market = countryCode([...seen][0]);
  if (!market || !input.available.includes(market)) return null;
  return { market, needsAdultConfirmation: true };
}

export type MarketChoiceRefusal =
  | "adult-confirmation-required"
  | "unknown-market"
  | "market-off"
  | "no-served-city"
  | "city-required"
  | "city-not-served";

/**
 * Turn a pick into the record stored on a new account. Only an adult's own
 * confirmation makes one; a suggestion alone is refused.
 */
export function confirmMarketChoice(input: {
  available: readonly CountryCode[];
  market: unknown;
  cityId?: unknown;
  adultConfirmed: boolean;
  env?: EnvMap;
}):
  | { ok: true; account: AccountMarket }
  | { ok: false; reason: MarketChoiceRefusal; supportedCities: MarketCity[] } {
  const refuse = (reason: MarketChoiceRefusal, supportedCities: MarketCity[] = []) =>
    ({ ok: false, reason, supportedCities }) as const;
  if (input.adultConfirmed !== true) return refuse("adult-confirmation-required");
  const market = countryCode(input.market);
  if (!market) return refuse("unknown-market");
  if (!input.available.includes(market)) return refuse("market-off");
  const entry = getMarket(market);
  const served = servedCities(entry, input.env);
  if (served === null) return { ok: true, account: { market, cityId: null, confirmedBy: "adult" } };
  if (served.length === 0) return refuse("no-served-city");
  const wanted = cleanId(input.cityId);
  if (!wanted) return refuse("city-required", served);
  const city = servedCity(entry, wanted, input.env);
  if (!city) return refuse("city-not-served", served);
  return { ok: true, account: { market, cityId: city.id, confirmedBy: "adult" } };
}

/**
 * An account's market does not move because someone travels, changes a device
 * setting or opens a link. Only an admin can move it, with a written reason.
 * `current: null` is an account with no market on file: Canada.
 */
export function canChangeAccountMarket(input: {
  current: AccountMarket | null;
  next: unknown;
  actor: "self" | "admin" | "system" | "location";
  reason?: string | null;
}): {
  ok: boolean;
  why: "unchanged" | "unknown-market" | "admin-only" | "reason-required" | "approved";
} {
  const next = countryCode(input.next);
  if (!next) return { ok: false, why: "unknown-market" };
  const current = input.current ? countryCode(input.current.market) : HOME_MARKET;
  if (next === current) return { ok: true, why: "unchanged" };
  if (input.actor !== "admin") return { ok: false, why: "admin-only" };
  if (String(input.reason ?? "").trim().length < 10) return { ok: false, why: "reason-required" };
  return { ok: true, why: "approved" };
}

export type LanguageDecision =
  /** The existing KidEase language system decides (Canada, unchanged). */
  | { kind: "app" }
  | { kind: "tag"; tag: string; pack: string; source: "preference" | "market-default" };

/**
 * The language for a market that lists its languages. The preference is the
 * person's saved or chosen language; a language the market does not offer
 * reads the market default. The market is an input and is never changed here.
 */
export function resolveLanguage(input: {
  market: CountryCode;
  preference?: string | null;
}): LanguageDecision {
  const locales = getMarket(input.market).locales;
  if (locales.kind === "app") return { kind: "app" };
  const fallback = locales.allowed.find((l) => l.tag === locales.defaultTag) ?? locales.allowed[0];
  const want = String(input.preference ?? "")
    .trim()
    .toLowerCase();
  if (want) {
    const primary = want.split(/[-_]/)[0];
    const hit =
      locales.allowed.find((l) => l.tag.toLowerCase() === want) ??
      locales.allowed.find((l) => l.pack === primary);
    if (hit) return { kind: "tag", tag: hit.tag, pack: hit.pack, source: "preference" };
  }
  return { kind: "tag", tag: fallback.tag, pack: fallback.pack, source: "market-default" };
}
