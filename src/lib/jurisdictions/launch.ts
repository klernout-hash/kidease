/**
 * Launch gate. A gated market can go live only when every owner fact, notice
 * page, evidence source and sign-off is in, and its pilot city is a real
 * candidate. Pure. scripts/jurisdictions.test.mjs lists India's blockers.
 *
 * Payments are not a blocker: the pilot has no checkout on purpose.
 */
import { servedCities } from "./registry.ts";
import { NOTICE_KINDS, OWNER_FACT_KEYS, SIGN_OFF_KEYS, TODO_OWNER, type Market } from "./types.ts";

type EnvMap = Record<string, string | undefined>;

export type LaunchBlocker = { field: string; why: string };

export function isOwnerPlaceholder(value: string | null | undefined): boolean {
  const v = String(value ?? "").trim();
  return !v || v.includes(TODO_OWNER);
}

export function launchBlockers(market: Market, env?: EnvMap): LaunchBlocker[] {
  if (market.launch.kind === "live") return [];
  const out: LaunchBlocker[] = [];
  for (const key of OWNER_FACT_KEYS) {
    if (isOwnerPlaceholder(market.launch.ownerFacts[key])) {
      out.push({ field: `ownerFacts.${key}`, why: "The owner has not supplied this yet." });
    }
  }
  for (const key of NOTICE_KINDS) {
    if (isOwnerPlaceholder(market.notices[key])) {
      out.push({ field: `notices.${key}`, why: "This page is not published yet." });
    }
  }
  if (!market.sources.sourced || isOwnerPlaceholder(market.sources.providerVerification)) {
    out.push({
      field: "sources.providerVerification",
      why: "The provider evidence source is not set.",
    });
  }
  for (const key of SIGN_OFF_KEYS) {
    if (market.launch.signOffs[key] !== true) {
      out.push({ field: `signOffs.${key}`, why: "This sign-off is not recorded." });
    }
  }
  const cities = servedCities(market, env);
  if (cities !== null && cities.length !== 1) {
    out.push({
      field: "serviceArea.pilotCity",
      why: "The pilot city setting does not name a known city.",
    });
  }
  return out;
}

export function launchReady(market: Market, env?: EnvMap): boolean {
  return launchBlockers(market, env).length === 0;
}
