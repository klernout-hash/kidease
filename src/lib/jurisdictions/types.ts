/**
 * Market (country) model. Pure types and constants: no imports, safe in Node tests.
 *
 * One KidEase app, one registry. Three decisions are kept apart in code:
 *   1. Store country: where the app can be downloaded. It selects nothing here.
 *   2. Service market + centre city: listings, rules and feature access.
 *   3. Language: the words on screen. A preference only.
 *
 * Nothing in this folder holds legal text. Owner and counsel items are named
 * as placeholders (TODO_OWNER) and block launch until they are filled.
 */

/** An owner-supplied fact that is not known yet. Never shown to a visitor. */
export const TODO_OWNER = "TODO_OWNER" as const;
export type OwnerFact = string;

export const COUNTRY_CODES = ["CA", "IN"] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

/** The market every existing account, listing and page belongs to today. */
export const HOME_MARKET: CountryCode = "CA";

/** Env switch that must be on before a market exists at all. null = always on. */
export type MarketSwitchKey = "FEATURE_JURISDICTION_IN";

export type Localized = { en: string } & Partial<Record<string, string>>;

export type MarketState = { code: string; name: Localized };

export type MarketCity = {
  /** Stable id used in records and links, e.g. "bengaluru". */
  id: string;
  name: Localized;
  /** MarketState.code */
  state: string;
};

/**
 * Where a market serves families.
 * - open: every listed centre in the market (Canada today).
 * - pilot-city: exactly one city, picked by an env value from `candidates`.
 */
export type ServiceArea =
  | { kind: "open" }
  | {
      kind: "pilot-city";
      /** Env name that picks the pilot city id. */
      env: string;
      /** Used when the env value is unset. */
      defaultCity: string;
      candidates: readonly MarketCity[];
    };

export type MarketLocale = {
  /** Page tag, e.g. "en-IN". */
  tag: string;
  /** Copy pack the tag reads ("en", "kn"). */
  pack: string;
};

/**
 * Languages a market may show.
 * - app: the existing KidEase language system decides (Canada today, unchanged).
 * - list: only these tags, with one default.
 */
export type MarketLocales =
  | { kind: "app" }
  | { kind: "list"; defaultTag: string; allowed: readonly MarketLocale[] };

/**
 * Everything a market can switch on. A capability that is not listed here is
 * denied (capabilities.ts). New markets start with every value false.
 */
export const CAPABILITIES = [
  "browseListings",
  "signUp",
  "tourRequests",
  "providerTourReply",
  "support",
  "messaging",
  "reviews",
  "waitlist",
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
] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** New flows a market pause can stop. Support is deliberately not in this list. */
export const PAUSABLE_FLOWS = ["signUp", "tourRequests"] as const;
export type PausableFlow = (typeof PAUSABLE_FLOWS)[number];

export const NOTICE_KINDS = ["terms", "privacy", "support", "complaints", "urgentSafety"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** Facts only the owner or counsel can supply. Names only; no legal wording. */
export const OWNER_FACT_KEYS = [
  "contractingEntity",
  "supportContact",
  "complaintsContact",
  "urgentSafetyContact",
] as const;
export type OwnerFactKey = (typeof OWNER_FACT_KEYS)[number];

/** The five rows of the launch sign-off sheet. */
export const SIGN_OFF_KEYS = [
  "operatingModelAndBrand",
  "providerAndSafetyReadiness",
  "privacyAndMarketIsolation",
  "appStoreAndCoreFlow",
  "canadaRegressionAndRollback",
] as const;
export type SignOffKey = (typeof SIGN_OFF_KEYS)[number];

export type Market = {
  code: CountryCode;
  name: Localized;
  switch: MarketSwitchKey | null;
  states: readonly MarketState[];
  serviceArea: ServiceArea;
  locales: MarketLocales;
  currency: "CAD" | "INR";
  /** One zone for the whole market, or null when each listing carries its own. */
  timeZone: string | null;
  callingCode: string;
  capabilities: Readonly<Record<Capability, boolean>>;
  /** Site path of each notice page, or TODO_OWNER until it exists. */
  notices: Readonly<Record<NoticeKind, string>>;
  /** Where provider evidence is checked. `sourced: false` blocks launch. */
  sources: { providerVerification: string; sourced: boolean };
  launch: MarketLaunch;
};

/**
 * - live: already serving families (Canada). The launch gate does not apply.
 * - gated: a new market. Every owner fact and sign-off must be in before launch.
 */
export type MarketLaunch =
  | { kind: "live" }
  | {
      kind: "gated";
      ownerFacts: Readonly<Record<OwnerFactKey, OwnerFact>>;
      signOffs: Readonly<Record<SignOffKey, boolean>>;
    };

/** The market an account belongs to. Written once, after an adult confirms it. */
export type AccountMarket = {
  market: CountryCode;
  cityId: string | null;
  confirmedBy: "adult" | "admin";
};
