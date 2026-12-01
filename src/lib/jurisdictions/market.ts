/**
 * Market isolation. Pure. "Don't mix up Canada and India."
 *
 * - Every daycare has ONE market: its address country (absent = Canada).
 * - Every user has ONE residence country (their legal market) - separate from
 *   their language and display currency.
 * - Search defaults to the user's market; typing a place in another country
 *   (or the explicit country switch) searches that market. Results are never
 *   mixed: one market per result set, labelled with a country chip.
 * - Fee and subsidy badges, booking, payment and currency only ever appear in
 *   their own market.
 * - Email/SMS use the RECIPIENT's market rules (CASL for CA, DPDP for IN).
 */
import { DEFAULT_COUNTRY, countryCode, getJurisdiction } from "./registry.ts";
import { launchBlockers } from "./launch.ts";
import type { AvailableCountries } from "./resolve.ts";
import type { CountryCode } from "./types.ts";

export type Market = CountryCode;

/** A listing's market is its address country. No country = Canada (every listing today). */
export function listingMarket(listing: { country?: string | null }): Market | null {
  const raw = String(listing.country ?? "").trim();
  if (!raw) return DEFAULT_COUNTRY;
  return countryCode(raw);
}

/** Keep only listings in `market`. A listing with an unknown country is dropped. */
export function scopeToMarket<T extends { country?: string | null }>(items: T[], market: Market): T[] {
  let mixed = false;
  for (const item of items) {
    if (listingMarket(item) !== market) {
      mixed = true;
      break;
    }
  }
  // Same array back when nothing is filtered, so Canada results are untouched.
  return mixed ? items.filter((item) => listingMarket(item) === market) : items;
}

export type SearchMarketSource = "switch" | "typed-place" | "user";

/**
 * Which market a search shows.
 * 1. explicit country switch, 2. country of the place the user typed, 3. the user's market.
 * A market that is switched off falls back to the user's market.
 */
export function searchMarket(input: {
  available: AvailableCountries;
  userMarket: Market;
  switchCountry?: string | null;
  typedPlaceCountry?: string | null;
}): { market: Market; source: SearchMarketSource } {
  const sw = countryCode(input.switchCountry);
  if (sw && input.available.includes(sw)) return { market: sw, source: "switch" };
  const typed = countryCode(input.typedPlaceCountry);
  if (typed && input.available.includes(typed)) return { market: typed, source: "typed-place" };
  return { market: input.userMarket, source: "user" };
}

/** True when every item is in one market. Search and map must never return false here. */
export function isSingleMarket(items: { country?: string | null }[]): boolean {
  const seen = new Set(items.map((i) => listingMarket(i)));
  return seen.size <= 1 && !seen.has(null);
}

/** Fee/subsidy badge families allowed in a market ("ten", "cwelcc", ...). */
export function subsidyBadgeAllowed(badge: string, country?: string | null): boolean {
  const market = String(country ?? "").trim() ? countryCode(country) : DEFAULT_COUNTRY;
  if (!market) return false;
  return getJurisdiction(market).subsidyBadges.includes(badge);
}

/** Any fee/subsidy programme pill at all in this market (India: none sourced). */
export function marketHasSubsidyBadges(country?: string | null): boolean {
  const market = String(country ?? "").trim() ? countryCode(country) : DEFAULT_COUNTRY;
  return market ? getJurisdiction(market).subsidyBadges.length > 0 : false;
}

/** Booking and checkout: only where the listing's market has a live payment rail. */
export function checkoutAvailable(market: Market): boolean {
  return getJurisdiction(market).payments.available;
}

export type MessagingRules = {
  market: Market;
  regime: "CASL" | "DPDP";
  /** Commercial messages need stored express consent. */
  commercialNeedsExpressConsent: boolean;
  /** Footer pack to use (legal-packs.ts). */
  footerKey: string;
  /** False until this market can launch: nothing is sent to its recipients. */
  sendAllowed: boolean;
};

/** Email/SMS rules follow the RECIPIENT's market. Unknown -> Canada. */
export function messagingRules(recipientCountry?: string | null): MessagingRules {
  const market = countryCode(recipientCountry) ?? DEFAULT_COUNTRY;
  const j = getJurisdiction(market);
  return {
    market,
    regime: j.marketingConsent.regime,
    commercialNeedsExpressConsent: j.marketingConsent.expressOptIn,
    footerKey: `${market.toLowerCase()}.footer`,
    sendAllowed: j.launch && launchBlockers(j).length === 0,
  };
}

export type MarketChangeInput = {
  current: Market;
  next: string;
  actorRole: "admin" | "owner" | "parent" | "system" | null;
  /** Country of the verified street address on file. */
  verifiedAddressCountry?: string | null;
  reason?: string | null;
};

/**
 * A daycare's market cannot change casually. Only an admin, only to the
 * country of its verified address, with a written reason. The database
 * trigger in migrations/0241 enforces the same rule.
 */
export function canChangeListingMarket(input: MarketChangeInput): { ok: boolean; why: string } {
  const next = countryCode(input.next);
  if (!next) return { ok: false, why: "unknown-country" };
  if (next === input.current) return { ok: true, why: "unchanged" };
  if (input.actorRole !== "admin") return { ok: false, why: "admin-only" };
  if (countryCode(input.verifiedAddressCountry) !== next) return { ok: false, why: "address-mismatch" };
  if (String(input.reason ?? "").trim().length < 10) return { ok: false, why: "reason-required" };
  return { ok: true, why: "approved" };
}
