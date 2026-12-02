/**
 * The one market registry: country → state → city, allowed languages, notice
 * pages, evidence sources and feature switches. Server-owned and pure; Node
 * tests load this file directly.
 *
 * Canada describes what is live today and changes nothing: no existing code
 * reads this file. India is a closed draft behind FEATURE_JURISDICTION_IN
 * (default off). See docs/jurisdictions.md.
 *
 * Never write a legal fact here. Owner and counsel items stay TODO_OWNER.
 */
import { JURISDICTIONS as CA_PROVINCES } from "../province-registry.ts";
import {
  CAPABILITIES,
  COUNTRY_CODES,
  TODO_OWNER,
  type Capability,
  type CountryCode,
  type Market,
  type MarketCity,
  type MarketLocale,
} from "./types.ts";

type EnvMap = Record<string, string | undefined>;

function capabilities(on: readonly Capability[]): Record<Capability, boolean> {
  const out = {} as Record<Capability, boolean>;
  for (const key of CAPABILITIES) out[key] = on.includes(key);
  return out;
}

/** Env name that picks India's one pilot city. Unset = Bengaluru. */
export const INDIA_PILOT_CITY_ENV = "INDIA_PILOT_CITY";

/**
 * Cities the pilot may be pointed at. Only the one named by INDIA_PILOT_CITY
 * is ever served; the rest are never shown as covered.
 */
const IN_CITY_CANDIDATES: readonly MarketCity[] = [
  { id: "bengaluru", name: { en: "Bengaluru" }, state: "KA" },
  { id: "pune", name: { en: "Pune" }, state: "MH" },
  { id: "chennai", name: { en: "Chennai" }, state: "TN" },
];

export const CANADA: Market = {
  code: "CA",
  name: { en: "Canada", fr: "Canada" },
  switch: null,
  states: CA_PROVINCES.map((p) => ({ code: p.code, name: { en: p.nameEn, fr: p.nameFr } })),
  serviceArea: { kind: "open" },
  locales: { kind: "app" },
  currency: "CAD",
  timeZone: null,
  callingCode: "+1",
  capabilities: capabilities(CAPABILITIES),
  notices: {
    terms: "/terms",
    privacy: "/privacy",
    support: "/contact",
    complaints: "/report",
    urgentSafety: "/trust-safety",
  },
  sources: { providerVerification: "src/lib/province-registry.ts", sourced: true },
  launch: { kind: "live" },
};

/**
 * India pilot: adults browse verified listings in one city and ask for a tour.
 * Everything else is off here and must stay off until it has its own approval.
 */
export const INDIA: Market = {
  code: "IN",
  name: { en: "India" },
  switch: "FEATURE_JURISDICTION_IN",
  states: [
    { code: "KA", name: { en: "Karnataka" } },
    { code: "MH", name: { en: "Maharashtra" } },
    { code: "TN", name: { en: "Tamil Nadu" } },
  ],
  serviceArea: {
    kind: "pilot-city",
    env: INDIA_PILOT_CITY_ENV,
    defaultCity: "bengaluru",
    candidates: IN_CITY_CANDIDATES,
  },
  locales: {
    kind: "list",
    defaultTag: "en-IN",
    allowed: [
      { tag: "en-IN", pack: "en" },
      { tag: "kn-IN", pack: "kn" },
    ],
  },
  currency: "INR",
  timeZone: "Asia/Kolkata",
  callingCode: "+91",
  capabilities: capabilities([
    "browseListings",
    "signUp",
    "tourRequests",
    "providerTourReply",
    "support",
  ]),
  notices: {
    terms: TODO_OWNER,
    privacy: TODO_OWNER,
    support: TODO_OWNER,
    complaints: TODO_OWNER,
    urgentSafety: TODO_OWNER,
  },
  sources: { providerVerification: TODO_OWNER, sourced: false },
  launch: {
    kind: "gated",
    ownerFacts: {
      contractingEntity: TODO_OWNER,
      supportContact: TODO_OWNER,
      complaintsContact: TODO_OWNER,
      urgentSafetyContact: TODO_OWNER,
    },
    signOffs: {
      operatingModelAndBrand: false,
      providerAndSafetyReadiness: false,
      privacyAndMarketIsolation: false,
      appStoreAndCoreFlow: false,
      canadaRegressionAndRollback: false,
    },
  },
};

export const MARKET_REGISTRY: Readonly<Record<CountryCode, Market>> = { CA: CANADA, IN: INDIA };

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && (COUNTRY_CODES as readonly string[]).includes(value);
}

/** Exact ISO alpha-2 codes only (any case, trimmed). Anything else is null. */
export function countryCode(value: unknown): CountryCode | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toUpperCase();
  return isCountryCode(v) ? v : null;
}

export function getMarket(code: CountryCode): Market {
  return MARKET_REGISTRY[code];
}

export function listMarkets(): Market[] {
  return COUNTRY_CODES.map((code) => MARKET_REGISTRY[code]);
}

function readEnv(env?: EnvMap): EnvMap {
  if (env) return env;
  if (typeof process !== "undefined" && process.env) return process.env as EnvMap;
  return {};
}

/**
 * The cities a market serves right now.
 * - open market: null (no city boundary).
 * - pilot-city market: the one configured city, or [] when the env value names
 *   a city that is not a candidate. A bad value closes the market; it never
 *   falls back to another city.
 */
export function servedCities(market: Market, env?: EnvMap): MarketCity[] | null {
  const area = market.serviceArea;
  if (area.kind === "open") return null;
  const raw = String(readEnv(env)[area.env] ?? "")
    .trim()
    .toLowerCase();
  const wanted = raw || area.defaultCity;
  const hit = area.candidates.find((city) => city.id === wanted);
  return hit ? [hit] : [];
}

/** The served city with this id, or null. Open markets have no city records here. */
export function servedCity(market: Market, cityId: unknown, env?: EnvMap): MarketCity | null {
  if (typeof cityId !== "string") return null;
  const id = cityId.trim().toLowerCase();
  if (!id) return null;
  return servedCities(market, env)?.find((city) => city.id === id) ?? null;
}

/** Language tags a market may show, or null when the existing app language system decides. */
export function allowedLocales(market: Market): readonly MarketLocale[] | null {
  return market.locales.kind === "list" ? market.locales.allowed : null;
}
