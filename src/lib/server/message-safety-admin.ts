/**
 * Staff tools for message screening (no screens yet: the drafts need Kyle's OK).
 * Every function needs an admin and does nothing useful until
 * FEATURE_MESSAGE_SCREENING is on and migration 0247 is applied.
 *
 * - listScreeningQueue: open held / flagged events, child safety first. Metadata
 *   only; reading the thread goes through the audited thread open.
 * - reviewScreeningEvent: reviewed, dismissed, hidden (delivered message hidden), or
 *   overturned (revokes the strike).
 * - upholdChildSafetyReport: immediate suspension (recommendation 6).
 * - liftMessagingEnforcement: clear a pause / suspension and restore a listing
 *   the ladder hid.
 */

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import { messageScreeningEnabled } from "@/lib/message-screening";
import { requireAdmin } from "@/lib/server/roles";
import { MESSAGE_SAFETY_PAUSE_CODE, upholdChildSafety } from "@/lib/server/message-screening.server";

async function guard(userId: string): Promise<Sql> {
  const { blockViewAsSideEffect } = await import("@/lib/view-as-public");
  blockViewAsSideEffect("write");
  await requireAdmin(userId);
  if (!messageScreeningEnabled()) throw new Error("Message screening is off");
  return getSql();
}

export type ScreeningQueueRow = {
  id: string;
  conversationId: string;
  senderRole: string;
  stage: string;
  action: string;
  categories: string[];
  priority: string;
  createdAt: string;
};

export const listScreeningQueue = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ScreeningQueueRow[]> => {
    await requireAdmin(context.userId);
    if (!messageScreeningEnabled()) return [];
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      conversation_id: string;
      sender_role: string;
      stage: string;
      action: string;
      categories: string[] | null;
      priority: string;
      created_at: string | Date;
    }>`
      select id, conversation_id, sender_role, stage, action, categories, priority, created_at
      from message_screening_events
      where review_status = 'open' and action in ('flag', 'block')
      order by case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end, created_at asc
      limit 100
    `.catch(() => []);
    return rows.map((r) => ({
      id: r.id,
      conversationId: r.conversation_id,
      senderRole: r.sender_role,
      stage: r.stage,
      action: r.action,
      categories: r.categories ?? [],
      priority: r.priority,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  });

/** "hidden": upheld, and a delivered (flagged) message is hidden from the thread for both sides. */
const REVIEW_RESULTS = ["reviewed", "dismissed", "overturned", "hidden"] as const;
type ReviewResult = (typeof REVIEW_RESULTS)[number];

export const reviewScreeningEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; result: string; note?: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await guard(context.userId);
    if (!(REVIEW_RESULTS as readonly string[]).includes(data.result)) throw new Error("Choose a result");
    const result = data.result as ReviewResult;
    const note = (data.note || "").trim().slice(0, 1000) || null;
    const wrote = await sql<{ id: string }>`
      update message_screening_events
      set review_status = ${result}, reviewed_by = ${context.userId}, reviewed_at = now(), review_note = ${note}
      where id = ${data.id} and review_status = 'open'
      returning id
    `;
    if (!wrote[0]) throw new Error("Not found");
    if (result === "overturned") {
      await sql`
        update message_strikes set revoked_at = now(), revoked_by = ${context.userId}
        where screening_event_id = ${data.id} and revoked_at is null
      `;
    }
    return { ok: true as const };
  });

async function centreOwnerIds(sql: Sql, daycareId: string): Promise<string[]> {
  const rows = await sql<{ user_id: string }>`
    select user_id from provider_daycares where daycare_id = ${daycareId}
  `.catch(() => [] as { user_id: string }[]);
  return [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
}

/**
 * Staff upheld a child-safety report on a thread: the reported side is
 * suspended at once. A family is suspended by user id; for a centre, every
 * owner is suspended and the listing is hidden pending review.
 */
export const upholdChildSafetyReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { reportId: string; note?: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await guard(context.userId);
    const rows = await sql<{ id: string; target_kind: string; daycare_id: string | null; reported_user_id: string | null; conversation_id: string | null }>`
      select id, target_kind, daycare_id, reported_user_id, conversation_id from safety_reports
      where id = ${data.reportId} and status = 'open' and target_kind = 'thread'
      limit 1
    `;
    const report = rows[0];
    if (!report) throw new Error("Report not found");
    const targets: { userId: string; side: "parent" | "provider" }[] = report.reported_user_id
      ? [{ userId: report.reported_user_id, side: "parent" }]
      : report.daycare_id
        ? (await centreOwnerIds(sql, report.daycare_id)).map((userId) => ({ userId, side: "provider" as const }))
        : [];
    if (!targets.length) throw new Error("No one to suspend");
    for (const t of targets) {
      await upholdChildSafety(sql, { userId: t.userId, side: t.side, daycareId: report.daycare_id, reportId: report.id });
    }
    await sql`
      update safety_reports set status = 'reviewed', reviewed_at = now(), reviewed_by = ${context.userId}
      where id = ${report.id} and status = 'open'
    `;
    return { ok: true as const, suspended: targets.length };
  });

/** Clear a pause, review pause or suspension, and restore a listing the ladder hid. */
export const liftMessagingEnforcement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await guard(context.userId);
    const rows = await sql<{ listing_hold_daycare_id: string | null; listing_prior_active: number | null }>`
      select listing_hold_daycare_id, listing_prior_active from message_enforcement where user_id = ${data.userId} limit 1
    `;
    const row = rows[0];
    if (!row) throw new Error("Not found");
    if (row.listing_hold_daycare_id && Number(row.listing_prior_active ?? 1) !== 0) {
      await sql`
        update daycares
        set listing_active = 1, pause_code = null, pause_reason = null, paused_at = null, paused_by = null
        where id = ${row.listing_hold_daycare_id} and pause_code = ${MESSAGE_SAFETY_PAUSE_CODE}
      `;
    }
    await sql`
      update message_enforcement
      set paused_until = null, review_pause_at = null, listing_hold_at = null,
          listing_hold_daycare_id = null, listing_prior_active = null,
          suspended_at = null, suspended_reason = null, updated_at = now()
      where user_id = ${data.userId}
    `;
    return { ok: true as const };
  });
