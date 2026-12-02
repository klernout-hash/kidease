/**
 * Market pause: stop NEW sign-ups or tour requests in one gated market without
 * a deploy. Pure. The stored rows and the admin control come in a later change;
 * this file only decides.
 *
 * - Support is not pausable here. Existing users keep help while a market is paused.
 * - Canada is never paused by this control and is not affected when another
 *   market's rows cannot be read. Canada keeps its own runtime switches.
 * - A gated market is closed until told otherwise: a flow is open only when its
 *   row says so. A missing row, an unreadable store or an odd value means paused.
 */
import { countryCode } from "./registry.ts";
import { HOME_MARKET, PAUSABLE_FLOWS, type CountryCode, type PausableFlow } from "./types.ts";

/** true = paused. */
export type MarketPause = Readonly<Record<PausableFlow, boolean>>;

export type PauseRow = { key: string; value: string | null };

export function marketPauseKey(market: CountryCode, flow: PausableFlow): string {
  return `market_pause:${market}:${flow}`;
}

export function isPausableFlow(value: unknown): value is PausableFlow {
  return typeof value === "string" && (PAUSABLE_FLOWS as readonly string[]).includes(value);
}

const OPEN_VALUES = new Set(["open", "0", "off", "false", "no"]);

function build(paused: (flow: PausableFlow) => boolean): MarketPause {
  const out = {} as Record<PausableFlow, boolean>;
  for (const flow of PAUSABLE_FLOWS) out[flow] = paused(flow);
  return out;
}

/** Every pausable flow paused. The answer whenever the pause state is not known. */
export function allPaused(): MarketPause {
  return build(() => true);
}

/**
 * Read one market's pause state from stored rows.
 * `rows` null or undefined = the store could not be read.
 */
export function marketPause(
  market: unknown,
  rows: readonly PauseRow[] | null | undefined,
): MarketPause {
  const code = countryCode(market);
  if (code === HOME_MARKET) return build(() => false);
  if (!code || !rows) return allPaused();
  const values = new Map<string, string>();
  for (const row of rows)
    values.set(
      row.key,
      String(row.value ?? "")
        .trim()
        .toLowerCase(),
    );
  return build((flow) => !OPEN_VALUES.has(values.get(marketPauseKey(code, flow)) ?? ""));
}

export function flowPaused(pause: MarketPause | null | undefined, flow: PausableFlow): boolean {
  if (!pause) return true;
  return pause[flow] !== false;
}
