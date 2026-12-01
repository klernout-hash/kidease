/**
 * Which country's rules apply. Pure; unit-tested in scripts/jurisdictions.test.mjs.
 *
 * Two questions, answered separately (the Airbnb pattern):
 *
 * 1. USER rules (their terms, privacy notice, cookie notice, marketing consent,
 *    email/SMS footer) follow the user's COUNTRY OF RESIDENCE:
 *      a. explicit legal page (/legal/<country>/...) for that page only
 *      b. profile residence country (chosen at sign-up, editable in Account)
 *      c. geo signal (Cloudflare / Vercel country header) - initial guess only
 *      d. domain (kidease.co.in -> IN, kidease.ca -> CA)
 *      e. Canada
 *
 * 2. LISTING rules (licence info, fee and subsidy badges, booking terms,
 *    payment currency and processor, daycare obligations) follow the
 *    LISTING'S country and state/province. A listing with no country is
 *    Canadian (every listing today). A booking follows its listing.
 *
 * Language and currency never choose a country, and a country never forces a
 * language: a Hindi speaker in Canada keeps Canadian rules.
 *
 * A country whose flag is off is not "available": it is skipped at every step,
 * so with FEATURE_JURISDICTION_IN off everything resolves to Canada exactly as
 * today.
 */
import {
  DEFAULT_COUNTRY,
  JURISDICTION_REGISTRY,
  countryCode,
  getJurisdiction,
  subdivisionCode,
} from "./registry.ts";
import type { CountryCode, CountryJurisdiction } from "./types.ts";

export type JurisdictionSource = "legal-page" | "profile" | "geo" | "domain" | "listing" | "default";

export type ResolvedJurisdiction = {
  country: CountryCode;
  subdivision: string | null;
  source: JurisdictionSource;
  jurisdiction: CountryJurisdiction;
};

/** Countries switched on for this request. Canada is always on. */
export type AvailableCountries = readonly CountryCode[];

export const PRECEDENCE_USER: readonly JurisdictionSource[] = ["legal-page", "profile", "geo", "domain", "default"];
export const PRECEDENCE_LISTING: readonly JurisdictionSource[] = ["listing", "default"];

/** Canada plus any country whose flag is on. */
export function availableCountries(flags: { FEATURE_JURISDICTION_IN?: boolean } = {}): CountryCode[] {
  const out: CountryCode[] = [];
  for (const j of Object.values(JURISDICTION_REGISTRY)) {
    if (j.flag === null || flags[j.flag] === true) out.push(j.code);
  }
  return out;
}

function pick(raw: unknown, available: AvailableCountries): CountryCode | null {
  const code = countryCode(raw);
  return code && available.includes(code) ? code : null;
}

export function countryFromHost(host?: string | null): CountryCode | null {
  const h = String(host ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (!h) return null;
  for (const j of Object.values(JURISDICTION_REGISTRY)) {
    if (j.domains.some((d) => h === d || h.endsWith(`.${d}`))) return j.code;
  }
  return null;
}

/** Country and region headers. Cloudflare first, then Vercel (same as Quebec auto-French). */
export function geoFromHeaders(headers: { get(name: string): string | null }): { country: string | null; region: string | null } {
  const country = headers.get("cf-ipcountry") || headers.get("x-vercel-ip-country");
  const region = headers.get("cf-region-code") || headers.get("x-vercel-ip-country-region");
  return { country: country || null, region: region || null };
}

function result(country: CountryCode, subdivisionRaw: unknown, source: JurisdictionSource): ResolvedJurisdiction {
  return {
    country,
    subdivision: subdivisionCode(country, subdivisionRaw),
    source,
    jurisdiction: getJurisdiction(country),
  };
}

export type UserJurisdictionInput = {
  available: AvailableCountries;
  /** /legal/<country>/... : the page the visitor asked for. Wins for that page only. */
  legalPageCountry?: string | null;
  /** profiles.residence_country */
  residenceCountry?: string | null;
  residenceSubdivision?: string | null;
  geoCountry?: string | null;
  geoRegion?: string | null;
  host?: string | null;
};

export function resolveUserJurisdiction(input: UserJurisdictionInput): ResolvedJurisdiction {
  const { available } = input;
  const page = pick(input.legalPageCountry, available);
  if (page) {
    const same = page === countryCode(input.residenceCountry);
    return result(page, same ? input.residenceSubdivision : null, "legal-page");
  }
  const profile = pick(input.residenceCountry, available);
  if (profile) return result(profile, input.residenceSubdivision, "profile");
  const geo = pick(input.geoCountry, available);
  if (geo) return result(geo, input.geoRegion, "geo");
  const domain = countryFromHost(input.host);
  if (domain && available.includes(domain)) return result(domain, null, "domain");
  return result(DEFAULT_COUNTRY, null, "default");
}

export type ListingJurisdictionInput = {
  available: AvailableCountries;
  /** Address country of the listing. Absent = Canada (all listings today). */
  country?: string | null;
  /** Province or state. */
  subdivision?: string | null;
};

export type ListingJurisdiction = ResolvedJurisdiction & {
  /** False when the listing's country is switched off: never show or book it. */
  visible: boolean;
};

export function resolveListingJurisdiction(input: ListingJurisdictionInput): ListingJurisdiction {
  const raw = String(input.country ?? "").trim();
  const code = raw ? countryCode(raw) : DEFAULT_COUNTRY;
  if (!code) return { ...result(DEFAULT_COUNTRY, null, "default"), visible: false };
  const visible = input.available.includes(code);
  return { ...result(code, input.subdivision, raw ? "listing" : "default"), visible };
}

/** A booking, its payment and its currency follow the listing, never the user. */
export const resolveBookingJurisdiction = resolveListingJurisdiction;

export type CrossBorderNotice = { listingCountry: CountryCode; userCountry: CountryCode } | null;

/**
 * "This booking is governed by India rules." Returned only when the listing's
 * country differs from the user's, so a Canadian booking at a Canadian
 * daycare looks exactly as it does today.
 */
export function crossBorderBooking(listing: ResolvedJurisdiction, user: ResolvedJurisdiction): CrossBorderNotice {
  if (listing.country === user.country) return null;
  return { listingCountry: listing.country, userCountry: user.country };
}

/** Display currency: the user's pick, else their residence currency. Charge currency is always the listing's. */
export function displayCurrency(input: { chosen?: string | null; user: ResolvedJurisdiction }): string {
  const chosen = String(input.chosen ?? "").trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(chosen)) return chosen;
  return input.user.jurisdiction.currency;
}

export type PriceDisplay = {
  /** Amount in the currency shown first. */
  shownMinor: number;
  shownCurrency: string;
  chargeMinor: number;
  chargeCurrency: string;
  /** True when the viewer sees a converted estimate. */
  converted: boolean;
  /** Currency for the "Charged in INR" line (UI copy translates it); null when shown == charged. */
  chargedIn: string | null;
};

/**
 * Show a price in the viewer's currency only when a real rate is passed in.
 * No rate: show the charge currency and say so. A rate is never guessed.
 */
export function priceDisplay(input: {
  chargeMinor: number;
  chargeCurrency: string;
  viewerCurrency: string;
  /** Units of viewer currency per unit of charge currency, from a real source. */
  rate?: number | null;
}): PriceDisplay {
  const same = input.viewerCurrency === input.chargeCurrency;
  const rate = typeof input.rate === "number" && Number.isFinite(input.rate) && input.rate > 0 ? input.rate : null;
  if (same || rate === null) {
    return {
      shownMinor: input.chargeMinor,
      shownCurrency: input.chargeCurrency,
      chargeMinor: input.chargeMinor,
      chargeCurrency: input.chargeCurrency,
      converted: false,
      chargedIn: same ? null : input.chargeCurrency,
    };
  }
  return {
    shownMinor: Math.round(input.chargeMinor * rate),
    shownCurrency: input.viewerCurrency,
    chargeMinor: input.chargeMinor,
    chargeCurrency: input.chargeCurrency,
    converted: true,
    chargedIn: input.chargeCurrency,
  };
}

/** Children's data age for this place (Quebec overrides Canada). */
export function childUnderAge(resolved: ResolvedJurisdiction): number | null {
  const sub = resolved.subdivision
    ? resolved.jurisdiction.subdivisions.find((s) => s.code === resolved.subdivision)
    : null;
  if (sub && typeof sub.childUnderAgeOverride === "number") return sub.childUnderAgeOverride;
  return resolved.jurisdiction.childData.childUnderAge;
}
