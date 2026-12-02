/**
 * Server guard for markets. The rules are in src/lib/jurisdictions/guard.ts;
 * this file only gathers what the server knows and applies them.
 *
 * While only Canada is switched on (every deployment today) each function
 * here returns at its first line: no session read, no query, no refusal. A
 * Canadian request runs exactly as it did before this file existed.
 *
 * The market comes from the account on file. Nothing here reads the URL, a
 * cookie, a header, the IP country or a device setting to pick a market.
 */
import { privateHttpUnavailableResponse } from "../gov/http-isolation.ts";
import {
  HOME_MARKET,
  availableMarkets,
  gatedEnvSwitchOn,
  gatedMarketOn,
  guardMarketRequest,
  type AccountMarket,
  type CountryCode,
  type MarketGuardRefusal,
  type MarketGuardStatus,
} from "../jurisdictions/index.ts";

/** A request the market rules refused. The message is the same for every reason. */
export class MarketUnavailableError extends Error {
  readonly status: MarketGuardStatus;
  readonly reason: MarketGuardRefusal;
  constructor(status: MarketGuardStatus, reason: MarketGuardRefusal) {
    super("Not available");
    this.name = "MarketUnavailableError";
    this.status = status;
    this.reason = reason;
  }
}

/** What the guard needs from the server. Tests pass their own; production uses the defaults. */
export type MarketGuardDeps = {
  available: () => readonly CountryCode[];
  storedMarket: (userId: string) => Promise<AccountMarket | null>;
  sessionUser: () => Promise<{ id: string } | null>;
};

/**
 * Markets on for this deployment. With no market's env switch set on, this is
 * one env read: no remote flag value and no refresh. If the switch cannot be
 * read, only Canada is on.
 */
export function marketsOn(): CountryCode[] {
  try {
    if (!gatedEnvSwitchOn()) return [HOME_MARKET];
    return availableMarkets();
  } catch {
    return [HOME_MARKET];
  }
}

/**
 * The market on file for an account, from India's own table (migration 0244).
 * No row = a Canadian account. Only ever called once another market is on, so
 * a deployment with India off never runs this query.
 */
export async function storedAccountMarket(userId: string): Promise<AccountMarket | null> {
  const [{ getSql }, { readAccountMarket }] = await Promise.all([
    import("@/lib/db"),
    import("./india-store.ts"),
  ]);
  return readAccountMarket(await getSql(), userId);
}

async function currentSessionUser(): Promise<{ id: string } | null> {
  const { getSessionUser } = await import("@/lib/auth/verify.server");
  return getSessionUser();
}

/**
 * authMiddleware hook for every existing (Canadian) private server function.
 * A no-op (no query) while only Canada is on. With another market on, an
 * account that belongs to it stops here, before any Canadian record is read.
 */
export async function enforceAccountMarket(
  userId: string,
  deps: Partial<MarketGuardDeps> = {},
): Promise<void> {
  const available = (deps.available ?? marketsOn)();
  if (!gatedMarketOn(available)) return;
  const stored = await (deps.storedMarket ?? storedAccountMarket)(userId);
  const decision = guardMarketRequest({ available, surface: HOME_MARKET, account: { stored } });
  if (!decision.ok) throw new MarketUnavailableError(decision.status, decision.reason);
}

/**
 * Canadian private HTTP APIs that are not server functions (documents,
 * invoices, admin). Returns null to continue. A no-op (no session read) while
 * only Canada is on. A guest continues to the endpoint's own sign-in check.
 * Once another market is on, a failed lookup closes the request.
 */
export async function blockOtherMarketOnPrivateHttp(
  deps: Partial<MarketGuardDeps> = {},
): Promise<Response | null> {
  const available = (deps.available ?? marketsOn)();
  if (!gatedMarketOn(available)) return null;
  try {
    const user = await (deps.sessionUser ?? currentSessionUser)();
    if (!user) return null;
    const stored = await (deps.storedMarket ?? storedAccountMarket)(user.id);
    const decision = guardMarketRequest({ available, surface: HOME_MARKET, account: { stored } });
    if (decision.ok) return null;
    return new Response("Not available", {
      status: decision.status,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex",
      },
    });
  } catch {
    return privateHttpUnavailableResponse();
  }
}
