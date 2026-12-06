import type { Sql } from "@/lib/db";
import { BASE36, secureRandomString } from "../secure-random.ts";

/** Same value as SCREENING_GRANT_PREFIX in message-screening.server.ts. */
const SCREENING_GRANT_PREFIX = "scr:";

/**
 * Admin reads of a parent ↔ daycare thread (Kyle, 30 Nov 2026).
 * Only that parent and that daycare see their messages. Admin may open a
 * thread only while it has an open user report, or (with message screening on)
 * an open held or flagged message, and every opening writes one
 * `support_audit_log` row. If the audit row cannot be written, the thread
 * stays closed.
 */
export const ADMIN_THREAD_OPEN_ACTION = "admin_thread_open";

/** The open report on this thread, or null. Admin gets nothing without one. */
export async function openThreadReportId(sql: Sql, conversationId: string): Promise<string | null> {
  const id = String(conversationId || "").trim();
  if (!id) return null;
  const rows = await sql<{ id: string }>`
    select id from safety_reports
    where target_kind = 'thread' and conversation_id = ${id} and status = 'open'
    order by created_at asc
    limit 1
  `.catch(() => [] as { id: string }[]);
  if (rows[0]?.id) return rows[0].id;
  // Held or flagged by message screening (Kyle, 5 Dec 2026). Flag off: always null.
  const { openScreeningEventId } = await import("./message-screening.server.ts");
  return openScreeningEventId(sql, id);
}

export class AdminThreadAuditError extends Error {
  constructor() {
    super("Conversation not found");
    this.name = "AdminThreadAuditError";
  }
}

/** One row per opening. Holds ids and a count only, never message text. */
export async function recordAdminThreadOpen(
  sql: Sql,
  input: { adminUserId: string; conversationId: string; reportId: string | null; messageCount: number },
): Promise<void> {
  if (!input.reportId) throw new AdminThreadAuditError();
  const count = Math.max(0, Math.trunc(input.messageCount || 0));
  const meta = JSON.stringify(
    input.reportId.startsWith(SCREENING_GRANT_PREFIX)
      ? { grant: "screening", screeningEventId: input.reportId.slice(SCREENING_GRANT_PREFIX.length), messageCount: count }
      : { reportId: input.reportId, messageCount: count },
  );
  try {
    await sql`
      insert into support_audit_log (id, actor_user_id, action, target_type, target_id, meta)
      values (${`aud_${secureRandomString(BASE36, 12)}`}, ${input.adminUserId}, ${ADMIN_THREAD_OPEN_ACTION}, ${"conversation"}, ${input.conversationId}, ${meta}::jsonb)
    `;
  } catch (err) {
    console.error("[admin-thread] audit row failed; thread stays closed", err instanceof Error ? err.name : "error");
    throw new AdminThreadAuditError();
  }
}
