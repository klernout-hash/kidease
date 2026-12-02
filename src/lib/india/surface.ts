/**
 * The India surface: which paths belong to it and what a screen shows for each
 * answer of the market guard. Pure; tested in scripts/india-screens.test.mjs.
 *
 * A path only says which screen was asked for. It never switches India on and
 * never picks a market: the switch is server env, and the market comes from
 * the account. With the switch closed every India path is "not found".
 */
import type { MarketGuardDecision } from "../jurisdictions/guard.ts";

export const INDIA_BASE_PATH = "/in";

/**
 * True for /in and anything under /in/. False for /inbox, /invoices, /invite,
 * /fr/in and every other Canadian path.
 */
export function isIndiaSurfacePath(pathname: unknown): boolean {
  if (typeof pathname !== "string") return false;
  // The router matches static path parts in any letter case.
  const path = (pathname.split(/[?#]/)[0] ?? "").toLowerCase();
  return path === INDIA_BASE_PATH || path.startsWith(`${INDIA_BASE_PATH}/`);
}

/** The route ids of the India screens (see src/routes/in*.tsx). */
export const INDIA_ROUTE_IDS = ["/in", "/in_/centres/$centreId", "/in_/tours"] as const;

/** True only for an India screen's route id. Every Canadian route id is false. */
export function isIndiaRouteId(routeId: unknown): boolean {
  return typeof routeId === "string" && (INDIA_ROUTE_IDS as readonly string[]).includes(routeId);
}

/**
 * Is an India screen on show? True only when an India route matched AND its
 * loader finished. While the India switch is closed the loader answers "not
 * found", the match never reaches "success", and this stays false: the 404 at
 * /in is then drawn exactly like any other Canadian 404.
 */
export function indiaScreenShown(
  matches: readonly { routeId?: unknown; status?: unknown }[] | null | undefined,
): boolean {
  return Boolean(matches?.some((match) => match.status === "success" && isIndiaRouteId(match.routeId)));
}

/** The value of the India language choice in a link ("kn"), or null for Indian English. */
export function indiaLanguageParam(value: unknown): "kn" | null {
  return value === "kn" || value === "kn-IN" ? "kn" : null;
}

/** A link inside the India surface that keeps the chosen language. */
export function indiaHref(path: string, language?: unknown): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  const full = clean === "/" ? INDIA_BASE_PATH : `${INDIA_BASE_PATH}${clean}`;
  return indiaLanguageParam(language) ? `${full}?hl=kn` : full;
}

export function indiaCentreHref(centreId: string, language?: unknown): string {
  return indiaHref(`/centres/${encodeURIComponent(centreId)}`, language);
}

/** A centre id as it may appear in a link. Anything else is not a centre. */
export function indiaCentreId(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

/**
 * What a screen shows.
 * - ok: the page.
 * - not-found: the normal 404. India is off, the action is off, or the pilot
 *   city setting is wrong. Nothing says India exists.
 * - wrong-market: a signed-in account that belongs to another market.
 * - city-not-served: India is on but this city is not the pilot city.
 * - paused: new requests are paused. Earlier requests and help still work.
 * - sign-in: a guest who needs an account for this step.
 */
export type IndiaGateState =
  | "ok"
  | "not-found"
  | "wrong-market"
  | "city-not-served"
  | "paused"
  | "sign-in";

export function indiaGateState(decision: MarketGuardDecision): IndiaGateState {
  if (decision.ok) return "ok";
  switch (decision.reason) {
    case "wrong-market":
    case "inconsistent":
      return "wrong-market";
    case "city-not-served":
      return "city-not-served";
    case "paused":
      return "paused";
    case "confirmation-required":
      return "sign-in";
    default:
      return "not-found";
  }
}
