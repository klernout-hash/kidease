/**
 * Is a market switched on? Server-owned. Canada is always on.
 *
 * A gated market (India) is on only when ALL of these hold:
 *   1. its env switch is set on for this deployment (FEATURE_JURISDICTION_IN=1);
 *   2. no remote value and no admin kill switch says off. A remote value can
 *      force the market OFF. It can never turn it on;
 *   3. on Vercel Production, the launch gate has no blockers (launch.ts).
 *
 * Nothing a visitor controls is read here: no URL, cookie, header, IP or
 * device setting. A browser has no env, so the answer there is always off.
 */
import { describeFeatureFlag, envFlagOn, envMap, type EnvMap } from "../flags.ts";
import { launchBlockers } from "./launch.ts";
import { countryCode, getMarket } from "./registry.ts";
import { COUNTRY_CODES, type CountryCode } from "./types.ts";

export type MarketSwitchReason =
  | "always-on"
  | "env-on"
  | "env-off"
  | "remote-forced-off"
  | "killed"
  | "launch-blockers"
  | "unknown-market";

export type MarketSwitchState = {
  market: CountryCode | null;
  on: boolean;
  reason: MarketSwitchReason;
};

export type MarketSwitchOptions = {
  /** Remote flag values, for tests. Omitted = the live remote snapshot, as for every flag. */
  remote?: Partial<Record<string, boolean>> | null;
};

function isProduction(env?: EnvMap): boolean {
  return (
    String(envMap(env).VERCEL_ENV ?? "")
      .trim()
      .toLowerCase() === "production"
  );
}

export function marketSwitch(
  code: unknown,
  env?: EnvMap,
  options?: MarketSwitchOptions,
): MarketSwitchState {
  const market = countryCode(code);
  if (!market) return { market: null, on: false, reason: "unknown-market" };
  const entry = getMarket(market);
  if (entry.switch === null) return { market, on: true, reason: "always-on" };
  const flag = describeFeatureFlag(entry.switch, env, options);
  if (!flag.envSet || !flag.envEnabled) return { market, on: false, reason: "env-off" };
  if (flag.remoteValue === false) return { market, on: false, reason: "remote-forced-off" };
  if (flag.source === "kill") return { market, on: false, reason: "killed" };
  if (isProduction(env) && launchBlockers(entry, envMap(env)).length > 0) {
    return { market, on: false, reason: "launch-blockers" };
  }
  return { market, on: true, reason: "env-on" };
}

export function marketOn(code: unknown, env?: EnvMap, options?: MarketSwitchOptions): boolean {
  return marketSwitch(code, env, options).on;
}

/** Canada plus every gated market that is switched on. */
export function availableMarkets(env?: EnvMap, options?: MarketSwitchOptions): CountryCode[] {
  return COUNTRY_CODES.filter((code) => marketOn(code, env, options));
}

/**
 * Rule 1 on its own: is any gated market's env switch set on? Reads the env
 * and nothing else: no remote value, no kill list, no refresh. False means
 * every gated market is off for certain, because nothing else can turn one on.
 * The server guard asks this first, so a deployment with India off does no
 * extra work at all.
 */
export function gatedEnvSwitchOn(env?: EnvMap): boolean {
  const mapped = envMap(env);
  return COUNTRY_CODES.some((code) => {
    const key = getMarket(code).switch;
    return key !== null && envFlagOn(mapped[key]);
  });
}
