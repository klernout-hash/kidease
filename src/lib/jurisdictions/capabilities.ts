/**
 * May this market do this? The one question every server action for a gated
 * market asks before it runs. Pure. Default is no.
 *
 * Denied when: the market is unknown or switched off, the capability is not in
 * the list, the registry says false, or the flow is paused. India's registry
 * entry keeps payments, payouts, subscriptions, child profiles and records,
 * photos, health data, live feeds, subsidies and government features false.
 */
import { flowPaused, isPausableFlow, type MarketPause } from "./pause.ts";
import { countryCode, getMarket } from "./registry.ts";
import { CAPABILITIES, HOME_MARKET, type Capability, type CountryCode } from "./types.ts";

export type CapabilityRefusal =
  | "unknown-market"
  | "market-off"
  | "unknown-capability"
  | "capability-off"
  | "paused";

export type CapabilityDecision = { allowed: true } | { allowed: false; reason: CapabilityRefusal };

export function isCapability(value: unknown): value is Capability {
  return typeof value === "string" && (CAPABILITIES as readonly string[]).includes(value);
}

export function marketAllows(input: {
  market: unknown;
  capability: unknown;
  /** Markets switched on for this deployment (switch.ts availableMarkets). */
  available: readonly CountryCode[];
  /** Pause state for this market (pause.ts). Missing = paused, except in Canada. */
  pause?: MarketPause | null;
}): CapabilityDecision {
  const market = countryCode(input.market);
  if (!market) return { allowed: false, reason: "unknown-market" };
  if (!input.available.includes(market)) return { allowed: false, reason: "market-off" };
  if (!isCapability(input.capability)) return { allowed: false, reason: "unknown-capability" };
  if (getMarket(market).capabilities[input.capability] !== true)
    return { allowed: false, reason: "capability-off" };
  if (
    market !== HOME_MARKET &&
    isPausableFlow(input.capability) &&
    flowPaused(input.pause, input.capability)
  ) {
    return { allowed: false, reason: "paused" };
  }
  return { allowed: true };
}

/** The capabilities a market has switched off. For the feature-switch audit. */
export function deniedCapabilities(market: CountryCode): Capability[] {
  const entry = getMarket(market);
  return CAPABILITIES.filter((key) => entry.capabilities[key] !== true);
}
