/**
 * The server guard: one answer for one request. Pure; tested in
 * scripts/jurisdictions-guard.test.mjs. The server side that feeds it is
 * src/lib/server/market-guard.server.ts.
 *
 * Every input is a fact the SERVER holds:
 *   - surface: a constant written in the calling code ("CA" for everything
 *     that exists today, "IN" for India's own functions and pages);
 *   - account: the market on file for the signed-in account (none = Canadian);
 *   - choice: a guest's pick that an adult confirmed, kept by the server;
 *   - capability: what the request wants to do;
 *   - pause: the market's stored pause state.
 * Nothing a visitor sends is an input. A URL value, cookie, header, IP country
 * or device setting can feed suggestMarket() and nothing else.
 *
 * The answer is closed unless every rule says yes.
 */
import { marketAllows, type CapabilityRefusal } from "./capabilities.ts";
import type { MarketPause } from "./pause.ts";
import {
  resolveServiceMarket,
  type ServiceMarketInput,
  type ServiceMarketSource,
  type UnavailableReason,
} from "./resolve.ts";
import { HOME_MARKET, type Capability, type CountryCode, type MarketCity } from "./types.ts";

/**
 * True when a market other than Canada is switched on. False on every
 * deployment today. While it is false the server guard reads nothing and
 * refuses nothing, so a Canadian request runs exactly as before.
 */
export function gatedMarketOn(available: readonly CountryCode[]): boolean {
  return available.some((code) => code !== HOME_MARKET);
}

/**
 * Actions on a gated market that need a market an adult confirmed (the
 * account's own, or a confirmed choice). Looking at public listings does not.
 */
export const CONFIRMED_ONLY_CAPABILITIES: readonly Capability[] = [
  "tourRequests",
  "providerTourReply",
];

export type MarketGuardRefusal = UnavailableReason | CapabilityRefusal | "confirmation-required";

/**
 * HTTP status for a refusal.
 * - 404: the market or city is not served. A switched-off market looks like it
 *   does not exist.
 * - 403: this account or this action is not allowed here.
 * - 503: the flow is paused. Try again later; support stays open.
 */
export type MarketGuardStatus = 403 | 404 | 503;

const REFUSAL_STATUS: Readonly<Record<MarketGuardRefusal, MarketGuardStatus>> = {
  "unknown-market": 404,
  "market-off": 404,
  "no-served-city": 404,
  "city-not-served": 404,
  "wrong-market": 403,
  inconsistent: 403,
  "unknown-capability": 403,
  "capability-off": 403,
  "confirmation-required": 403,
  paused: 503,
};

export type MarketGuardInput = ServiceMarketInput & {
  /**
   * What the request wants to do. Required on a gated market: without it the
   * answer is no. Canada's existing functions pass none and keep their own checks.
   */
  capability?: unknown;
  /** The market's stored pause state. Missing = paused, except in Canada. */
  pause?: MarketPause | null;
};

export type MarketGuardDecision =
  | {
      ok: true;
      market: CountryCode;
      /** The served city, or null (an open market, or no city asked for). */
      city: MarketCity | null;
      source: ServiceMarketSource;
      confirmed: boolean;
      /** Cities to offer. null = the market has no city boundary. */
      supportedCities: MarketCity[] | null;
    }
  | {
      ok: false;
      status: MarketGuardStatus;
      reason: MarketGuardRefusal;
      /** The market the answer is about. For "wrong-market" this is the account's own. */
      market: CountryCode | null;
      /** Cities to show instead, when the market is on but the city is not served. */
      supportedCities: MarketCity[];
    };

function refuse(
  reason: MarketGuardRefusal,
  market: CountryCode | null,
  supportedCities: MarketCity[] = [],
): MarketGuardDecision {
  return { ok: false, status: REFUSAL_STATUS[reason], reason, market, supportedCities };
}

/**
 * May this request go ahead? Asks, in order:
 *   1. which market and city apply (resolve.ts). Unknown, switched off, the
 *      other market's account, or a city outside the pilot: no;
 *   2. whether that market allows the action and it is not paused
 *      (capabilities.ts). A gated market with no named action: no;
 *   3. for a tour request or a centre's reply on a gated market, whether an
 *      adult confirmed the market. A guest who is only looking: no.
 */
export function guardMarketRequest(input: MarketGuardInput): MarketGuardDecision {
  const where = resolveServiceMarket(input);
  if (where.status !== "ok") return refuse(where.reason, where.market, where.supportedCities);

  const gated = where.market !== HOME_MARKET;
  if (gated || input.capability !== undefined) {
    const allowed = marketAllows({
      market: where.market,
      capability: input.capability,
      available: input.available,
      pause: input.pause,
    });
    if (!allowed.allowed) return refuse(allowed.reason, where.market, where.supportedCities ?? []);
  }
  if (
    gated &&
    !where.confirmed &&
    (CONFIRMED_ONLY_CAPABILITIES as readonly unknown[]).includes(input.capability)
  ) {
    return refuse("confirmation-required", where.market, where.supportedCities ?? []);
  }
  return {
    ok: true,
    market: where.market,
    city: where.city,
    source: where.source,
    confirmed: where.confirmed,
    supportedCities: where.supportedCities,
  };
}
