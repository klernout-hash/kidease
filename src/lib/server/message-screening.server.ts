/**
 * Server side of message screening (P1). Everything here is a no-op unless
 * FEATURE_MESSAGE_SCREENING is on, and needs migration 0247 applied first.
 *
 * - screenOutgoing: run the rules before a message is stored, record anything
 *   that was not simply allowed, and apply a strike for a blocked message.
 * - messagingGateFor: is the sender paused or suspended?
 * - snapshotReportedThread: sealed copy of a reported thread (messages plus
 *   held / blocked attempts), kept 2 years.
 * - openScreeningEventId: lets staff open a thread with an open held or flagged
 *   event (the caller writes the audit row, same as for reports).
 * - upholdChildSafety: immediate suspension after staff uphold a child-safety case.
 *
 * Takes an injected Sql so tests can run it on PGlite.
 */

import type { Sql } from "../db.ts";
import { openMessageBody, sealMessageBody } from "../message-crypto.ts";
import {
  messageScreeningEnabled,
  screenMessage,
  type BookingStage,
  type ScreenResult,
} from "../message-screening.ts";
import {
  activeStrikeCount,
  applyStep,
  emptyEnforcement,
  messagingGate,
  safetyRetainUntil,
  stepForStrike,
  type EnforcementSide,
  type EnforcementState,
  type EnforcementStep,
  type MessagingGate,
} from "../message-enforcement.ts";
import { BASE36, secureRandomString } from "../secure-random.ts";

const nid = (prefix: string) => `${prefix}_${secureRandomString(BASE36, 16)}`;

/** Listing pause code the ladder writes on daycares (existing 0015 columns). */
export const MESSAGE_SAFETY_PAUSE_CODE = "message_safety";
/** Prefix on the grant id when staff open a thread because of a screening event. */
export const SCREENING_GRANT_PREFIX = "scr:";

const BOOKED_STATUSES = ["accepted", "active", "confirmed", "enrolled"];

/**
 * "post" once the centre accepted a spot or an enrolment / attendance link exists.
 * A tour alone is still "pre". Any query error means "pre" (the stricter rules).
 */
export async function bookingStageFor(
  sql: Sql,
  input: { parentUserId: string; daycareId: string; conversationId: string },
): Promise<BookingStage> {
  try {
    const bookings = await sql<{ status: string }>`
      select status from bookings
      where (user_id = ${input.parentUserId} and daycare_id = ${input.daycareId})
         or conversation_id = ${input.conversationId}
      order by created_at desc
      limit 20
    `;
    if (bookings.some((b) => BOOKED_STATUSES.includes(String(b.status || "").trim().toLowerCase()))) return "post";
    const handoff = await sql<{ one: number }>`
      select 1 as one from enrolment_handoffs
      where parent_user_id = ${input.parentUserId} and daycare_id = ${input.daycareId}
      limit 1
    `.catch(() => [] as { one: number }[]);
    if (handoff.length) return "post";
    const attendance = await sql<{ one: number }>`
      select 1 as one from attendance
      where parent_user_id = ${input.parentUserId} and daycare_id = ${input.daycareId}
      limit 1
    `.catch(() => [] as { one: number }[]);
    return attendance.length ? "post" : "pre";
  } catch {
    return "pre";
  }
}

type EnforcementRow = {
  paused_until: string | Date | null;
  review_pause_at: string | Date | null;
  listing_hold_at: string | Date | null;
  suspended_at: string | Date | null;
};

const iso = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString() : null);

export async function loadEnforcement(sql: Sql, userId: string): Promise<EnforcementState> {
  const rows = await sql<EnforcementRow>`
    select paused_until, review_pause_at, listing_hold_at, suspended_at
    from message_enforcement where user_id = ${userId} limit 1
  `;
  const row = rows[0];
  if (!row) return emptyEnforcement();
  return {
    pausedUntil: iso(row.paused_until),
    reviewPauseAt: iso(row.review_pause_at),
    listingHoldAt: iso(row.listing_hold_at),
    suspendedAt: iso(row.suspended_at),
  };
}

/** Flag off, or no row: allowed. A read error while on is allowed too (screening still runs). */
export async function messagingGateFor(sql: Sql, userId: string, env?: Record<string, string | undefined>): Promise<MessagingGate> {
  if (!messageScreeningEnabled(env)) return { allowed: true };
  try {
    return messagingGate(await loadEnforcement(sql, userId));
  } catch {
    return { allowed: true };
  }
}

async function saveEnforcement(
  sql: Sql,
  userId: string,
  state: EnforcementState,
  extra: { daycareId?: string | null; priorActive?: number | null; suspendedReason?: string | null } = {},
) {
  await sql`
    insert into message_enforcement (user_id, paused_until, review_pause_at, listing_hold_at, listing_hold_daycare_id, listing_prior_active, suspended_at, suspended_reason, updated_at)
    values (${userId}, ${state.pausedUntil}, ${state.reviewPauseAt}, ${state.listingHoldAt}, ${extra.daycareId ?? null}, ${extra.priorActive ?? null}, ${state.suspendedAt}, ${extra.suspendedReason ?? null}, now())
    on conflict (user_id) do update set
      paused_until = excluded.paused_until,
      review_pause_at = excluded.review_pause_at,
      listing_hold_at = excluded.listing_hold_at,
      listing_hold_daycare_id = coalesce(message_enforcement.listing_hold_daycare_id, excluded.listing_hold_daycare_id),
      listing_prior_active = coalesce(message_enforcement.listing_prior_active, excluded.listing_prior_active),
      suspended_at = excluded.suspended_at,
      suspended_reason = coalesce(excluded.suspended_reason, message_enforcement.suspended_reason),
      updated_at = now()
  `;
}

/**
 * Hide a listing pending review with the existing operator pause columns
 * (migration 0015). Only an active listing is touched, and its prior state is
 * kept on message_enforcement so staff can restore it.
 */
async function holdListing(sql: Sql, daycareId: string): Promise<number | null> {
  const rows = await sql<{ listing_active: number | null }>`
    select listing_active from daycares where id = ${daycareId} limit 1
  `;
  if (!rows[0]) return null;
  const prior = Number(rows[0].listing_active ?? 1);
  if (prior !== 0) {
    await sql`
      update daycares
      set listing_active = 0,
          pause_code = ${MESSAGE_SAFETY_PAUSE_CODE},
          pause_reason = ${"Hidden pending a messaging safety review"},
          paused_at = now(),
          paused_by = ${"message-safety"}
      where id = ${daycareId} and coalesce(listing_active, 1) <> 0
    `;
  }
  return prior;
}

export type StrikeOutcome = { step: EnforcementStep; strikes: number; state: EnforcementState };

/** Add one strike and move the person up the ladder. */
export async function applyStrike(
  sql: Sql,
  input: {
    userId: string;
    side: EnforcementSide;
    daycareId?: string | null;
    screeningEventId?: string | null;
    reportId?: string | null;
    kind?: "blocked_message" | "child_safety_upheld";
    now?: Date;
  },
): Promise<StrikeOutcome> {
  const now = input.now ?? new Date();
  const kind = input.kind ?? "blocked_message";
  const history = await sql<{ created_at: string | Date }>`
    select created_at from message_strikes
    where user_id = ${input.userId} and revoked_at is null and kind = 'blocked_message'
  `;
  const strikes = kind === "child_safety_upheld" ? history.length : activeStrikeCount([...history.map((h) => h.created_at), now], now);
  const step: EnforcementStep = kind === "child_safety_upheld" ? "suspended" : stepForStrike(strikes, input.side);
  const before = await loadEnforcement(sql, input.userId);
  const state = applyStep(before, step, now);
  let priorActive: number | null = null;
  const holdDaycare = (step === "listing_hold" || step === "suspended") && input.side === "provider" ? input.daycareId || null : null;
  if (holdDaycare) {
    priorActive = await holdListing(sql, holdDaycare);
    if (priorActive !== null) state.listingHoldAt = state.listingHoldAt || now.toISOString();
  }
  await sql`
    insert into message_strikes (id, user_id, daycare_id, screening_event_id, report_id, kind, step, retain_until, created_at)
    values (${nid("stk")}, ${input.userId}, ${input.daycareId ?? null}, ${input.screeningEventId ?? null}, ${input.reportId ?? null}, ${kind}, ${step}, ${safetyRetainUntil(now)}, ${now.toISOString()})
  `;
  await saveEnforcement(sql, input.userId, state, {
    daycareId: holdDaycare,
    priorActive,
    suspendedReason: step === "suspended" ? "child_safety_upheld" : null,
  });
  return { step, strikes, state };
}

export type ScreenOutgoingResult =
  | { checked: false }
  | {
      checked: true;
      result: ScreenResult;
      eventId: string | null;
      enforcement: StrikeOutcome | null;
    };

/**
 * Screen one outgoing chat message. Returns `checked: false` when the flag is off.
 * For `edit` and `block` the caller must not store or deliver the message.
 * A `flag` event is written without a message id; the caller links it with
 * `linkFlaggedMessage` after the insert.
 */
export async function screenOutgoing(
  sql: Sql,
  input: {
    body: string;
    senderUserId: string;
    side: EnforcementSide;
    conversationId: string;
    parentUserId: string;
    daycareId: string;
    env?: Record<string, string | undefined>;
    now?: Date;
  },
): Promise<ScreenOutgoingResult> {
  if (!messageScreeningEnabled(input.env)) return { checked: false };
  const now = input.now ?? new Date();
  const stage = await bookingStageFor(sql, input);
  const phones = await sql<{ phone: string | null }>`
    select phone from daycares where id = ${input.daycareId} limit 1
  `.catch(() => [] as { phone: string | null }[]);
  // The centre's own public listing number is not a personal number.
  const allowedPhoneDigits = phones.map((p) => String(p.phone || "")).filter(Boolean);
  const result = screenMessage({ text: input.body, stage, allowedPhoneDigits });
  if (result.action === "allow") return { checked: true, result, eventId: null, enforcement: null };
  const eventId = nid("mse");
  const retain = result.action === "edit" ? null : safetyRetainUntil(now);
  try {
    await sql`
      insert into message_screening_events (
        id, conversation_id, sender_user_id, sender_role, stage, action, categories, priority,
        body_sealed, strike, retain_until, created_at
      ) values (
        ${eventId}, ${input.conversationId}, ${input.senderUserId}, ${input.side}, ${stage}, ${result.action},
        ${result.categories}, ${result.priority}, ${sealMessageBody(input.body)}, ${result.strike}, ${retain}, ${now.toISOString()}
      )
    `;
  } catch (err) {
    // Not recorded (for example 0247 not applied yet). The decision still stands:
    // an edit or block is never delivered.
    console.error("[message-screening] event not recorded", err instanceof Error ? err.name : "error");
    return { checked: true, result, eventId: null, enforcement: null };
  }
  let enforcement: StrikeOutcome | null = null;
  if (result.strike) {
    enforcement = await applyStrike(sql, {
      userId: input.senderUserId,
      side: input.side,
      daycareId: input.daycareId,
      screeningEventId: eventId,
      now,
    }).catch((err) => {
      console.error("[message-screening] strike not recorded", err instanceof Error ? err.name : "error");
      return null;
    });
  }
  return { checked: true, result, eventId, enforcement };
}

export async function linkFlaggedMessage(sql: Sql, eventId: string, messageId: string): Promise<void> {
  await sql`update message_screening_events set message_id = ${messageId} where id = ${eventId} and message_id is null`.catch(() => undefined);
}

/**
 * Sealed copy of the thread when it is reported: every message plus held and
 * blocked attempts. Kept 2 years; the thread's screening events get the same
 * retention. No-op when the flag is off.
 */
export async function snapshotReportedThread(
  sql: Sql,
  input: { reportId: string; conversationId: string; env?: Record<string, string | undefined>; now?: Date },
): Promise<boolean> {
  if (!messageScreeningEnabled(input.env)) return false;
  const now = input.now ?? new Date();
  const retain = safetyRetainUntil(now);
  try {
    const messages = await sql<{ id: string; sender: string; body: string | null; kind: string | null; created_at: string | Date }>`
      select id, sender, body, kind, created_at from messages
      where conversation_id = ${input.conversationId}
      order by created_at asc
      limit 2000
    `;
    const events = await sql<{ id: string; sender_role: string; action: string; categories: string[] | null; body_sealed: string | null; created_at: string | Date }>`
      select id, sender_role, action, categories, body_sealed, created_at from message_screening_events
      where conversation_id = ${input.conversationId}
      order by created_at asc
      limit 2000
    `.catch(() => []);
    const payload = JSON.stringify({
      v: 1,
      reportId: input.reportId,
      conversationId: input.conversationId,
      takenAt: now.toISOString(),
      messages: messages.map((m) => ({ id: m.id, sender: m.sender, kind: m.kind, at: iso(m.created_at), body: openMessageBody(m.body) })),
      screening: events.map((e) => ({ id: e.id, sender: e.sender_role, action: e.action, categories: e.categories ?? [], at: iso(e.created_at), body: openMessageBody(e.body_sealed) })),
    });
    await sql`
      insert into safety_report_snapshots (report_id, conversation_id, snapshot_sealed, message_count, screening_count, retain_until, created_at)
      values (${input.reportId}, ${input.conversationId}, ${sealMessageBody(payload)}, ${messages.length}, ${events.length}, ${retain}, ${now.toISOString()})
      on conflict (report_id) do nothing
    `;
    await sql`
      update message_screening_events
      set retain_until = greatest(coalesce(retain_until, ${retain}::timestamptz), ${retain}::timestamptz)
      where conversation_id = ${input.conversationId}
    `.catch(() => undefined);
    return true;
  } catch (err) {
    console.error("[message-screening] report snapshot failed", err instanceof Error ? err.name : "error");
    return false;
  }
}

/**
 * Open held / flagged event on this thread, as a grant id ("scr:<id>"), or null.
 * Lets staff open the thread (recommendation 1). Flag off: always null.
 */
export async function openScreeningEventId(sql: Sql, conversationId: string, env?: Record<string, string | undefined>): Promise<string | null> {
  if (!messageScreeningEnabled(env)) return null;
  const rows = await sql<{ id: string }>`
    select id from message_screening_events
    where conversation_id = ${conversationId}
      and action in ('flag', 'block')
      and review_status = 'open'
    order by case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, created_at asc
    limit 1
  `.catch(() => [] as { id: string }[]);
  return rows[0] ? `${SCREENING_GRANT_PREFIX}${rows[0].id}` : null;
}

/**
 * Staff upheld a child-safety case: suspend the person at once and hide the
 * centre's listing when the person is on the daycare side.
 */
export async function upholdChildSafety(
  sql: Sql,
  input: { userId: string; side: EnforcementSide; daycareId?: string | null; reportId?: string | null; now?: Date },
): Promise<StrikeOutcome> {
  return applyStrike(sql, { ...input, kind: "child_safety_upheld" });
}

/**
 * Message ids staff hid on this thread after reviewing a flagged message.
 * Empty when the flag is off, before 0247 is applied, or on any error.
 */
export async function hiddenMessageIds(sql: Sql, conversationId: string, env?: Record<string, string | undefined>): Promise<Set<string>> {
  if (!messageScreeningEnabled(env)) return new Set();
  const rows = await sql<{ message_id: string | null }>`
    select message_id from message_screening_events
    where conversation_id = ${conversationId} and review_status = 'hidden' and message_id is not null
  `.catch(() => [] as { message_id: string | null }[]);
  return new Set(rows.map((r) => r.message_id).filter((id): id is string => Boolean(id)));
}

/** Contract with the messaging UI: one reason code for a send that was not delivered. */
export type SendBlockedReason =
  | "needs_edit"
  | "contact_details"
  | "off_platform_payment"
  | "threat"
  | "child_safety"
  | "paused"
  | "review"
  | "suspended";

export function blockedReasonFor(result: Pick<ScreenResult, "action" | "categories">): SendBlockedReason {
  const has = (c: string) => result.categories.includes(c as never);
  if (has("child_safety")) return "child_safety";
  if (has("threat")) return "threat";
  if (has("payment")) return "off_platform_payment";
  if (result.action === "block") return "contact_details";
  return "needs_edit";
}

/** Which of these message ids staff hid. Empty when the flag is off or on any error. */
export async function hiddenAmong(sql: Sql, messageIds: readonly (string | null | undefined)[], env?: Record<string, string | undefined>): Promise<Set<string>> {
  const ids = [...new Set(messageIds.filter((id): id is string => Boolean(id)))];
  if (!ids.length || !messageScreeningEnabled(env)) return new Set();
  const rows = await sql<{ message_id: string | null }>`
    select message_id from message_screening_events
    where review_status = 'hidden' and message_id = any(${ids})
  `.catch(() => [] as { message_id: string | null }[]);
  return new Set(rows.map((r) => r.message_id).filter((id): id is string => Boolean(id)));
}
