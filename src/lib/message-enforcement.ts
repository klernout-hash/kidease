/**
 * Messaging enforcement ladder (Kyle approved 5 Dec 2026, recommendation 6).
 *
 * Strikes come from blocked messages (payment outside KidEase, personal numbers
 * after booking, threats, child-safety patterns). Strikes older than 12 months
 * do not count.
 *   1st strike  → warning
 *   2nd strike  → messaging paused for 7 days
 *   3rd strike+ → listing hidden pending review (daycare side); a family's
 *                 messaging stays paused until staff review it
 * An upheld child-safety case (staff decision) suspends the account at once,
 * whatever the strike count.
 *
 * Records tied to a report or a held / blocked message are kept for 2 years
 * (recommendation 7); normal chat keeps the existing 30-day account-delete rule.
 *
 * Pure: scripts/message-screening.test.mjs loads this in Node.
 */

export const STRIKE_WINDOW_MS = 365 * 24 * 60 * 60 * 1000;
export const PAUSE_MS = 7 * 24 * 60 * 60 * 1000;
export const SAFETY_RETENTION_YEARS = 2;

export type EnforcementStep = "warning" | "pause_7d" | "listing_hold" | "review_pause" | "suspended";
export type EnforcementSide = "parent" | "provider";

export type EnforcementState = {
  pausedUntil: string | null;
  listingHoldAt: string | null;
  reviewPauseAt: string | null;
  suspendedAt: string | null;
};

export function emptyEnforcement(): EnforcementState {
  return { pausedUntil: null, listingHoldAt: null, reviewPauseAt: null, suspendedAt: null };
}

/** Strikes inside the last 12 months, counting the new one. */
export function activeStrikeCount(strikeTimes: readonly (string | Date)[], now: Date = new Date()): number {
  const floor = now.getTime() - STRIKE_WINDOW_MS;
  return strikeTimes.filter((t) => {
    const ms = new Date(t).getTime();
    return Number.isFinite(ms) && ms >= floor && ms <= now.getTime() + 60_000;
  }).length;
}

/** Step for the Nth active strike. */
export function stepForStrike(count: number, side: EnforcementSide): EnforcementStep {
  if (count <= 1) return "warning";
  if (count === 2) return "pause_7d";
  return side === "provider" ? "listing_hold" : "review_pause";
}

/** New state after a strike at `step`. Never shortens an existing pause. */
export function applyStep(state: EnforcementState, step: EnforcementStep, now: Date = new Date()): EnforcementState {
  const next = { ...state };
  const iso = now.toISOString();
  if (step === "pause_7d") {
    const until = new Date(now.getTime() + PAUSE_MS);
    const current = state.pausedUntil ? new Date(state.pausedUntil) : null;
    next.pausedUntil = current && current > until ? state.pausedUntil : until.toISOString();
  }
  if (step === "listing_hold") {
    next.listingHoldAt = state.listingHoldAt || iso;
    next.reviewPauseAt = state.reviewPauseAt || iso;
  }
  if (step === "review_pause") next.reviewPauseAt = state.reviewPauseAt || iso;
  if (step === "suspended") next.suspendedAt = state.suspendedAt || iso;
  return next;
}

export type MessagingGate =
  | { allowed: true }
  | { allowed: false; reason: "suspended" | "review" | "paused"; until: string | null };

/** Can this person send a message right now? */
export function messagingGate(state: EnforcementState | null | undefined, now: Date = new Date()): MessagingGate {
  if (!state) return { allowed: true };
  if (state.suspendedAt) return { allowed: false, reason: "suspended", until: null };
  if (state.reviewPauseAt) return { allowed: false, reason: "review", until: null };
  if (state.pausedUntil && new Date(state.pausedUntil).getTime() > now.getTime()) {
    return { allowed: false, reason: "paused", until: state.pausedUntil };
  }
  return { allowed: true };
}

/** When a report / held-message record may be deleted. */
export function safetyRetainUntil(from: Date = new Date()): string {
  const d = new Date(from.getTime());
  d.setUTCFullYear(d.getUTCFullYear() + SAFETY_RETENTION_YEARS);
  return d.toISOString();
}
