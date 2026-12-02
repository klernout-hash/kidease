/**
 * Call notes in the thread and the caller card for an incoming call.
 * Rules live in src/lib/call-notes.ts. Every write here is best-effort: a failed
 * note must never break the call webhook or the ring.
 */

import type { getSql } from "@/lib/db";
import {
  CALL_NOTE_KIND,
  callNoteBody,
  callNoteMessageId,
  callNoteSender,
  callerCardFor,
  voiceCallOutcome,
  type CallNoteMedia,
  type CallNoteOutcome,
  type CallerCard,
} from "@/lib/call-notes";
import { splitPhotoList } from "@/lib/listing-photo";
import { sealMessageBody } from "@/lib/message-crypto";
import { userIdFromVoiceIdentity } from "@/lib/voice";

type Sql = Awaited<ReturnType<typeof getSql>>;

async function writeCallNote(
  sql: Sql,
  input: {
    ref: string;
    conversationId: string;
    callerUserId: string | null;
    callerIsAdmin: boolean;
    media: CallNoteMedia;
    outcome: CallNoteOutcome;
    seconds?: unknown;
  },
): Promise<boolean> {
  const id = callNoteMessageId(input.ref);
  const conversationId = String(input.conversationId || "").trim();
  if (!id || !conversationId) return false;
  const conv = await sql<{ user_id: string }>`
    select user_id from conversations where id = ${conversationId} limit 1
  `;
  if (!conv[0]) return false;
  const sender = callNoteSender({
    outcome: input.outcome,
    callerUserId: input.callerUserId,
    parentUserId: conv[0].user_id,
    callerIsAdmin: input.callerIsAdmin,
  });
  const body = callNoteBody({ media: input.media, outcome: input.outcome, seconds: input.seconds });
  const inserted = await sql<{ id: string }>`
    insert into messages (id, conversation_id, sender, body, kind)
    values (${id}, ${conversationId}, ${sender}, ${sealMessageBody(body)}, ${CALL_NOTE_KIND})
    on conflict (id) do nothing
    returning id
  `;
  if (!inserted[0]) return false;
  await sql`update conversations set last_at = now() where id = ${conversationId}`.catch(() => null);
  // The caller has seen their own missed call: only the other side gets the unread mark.
  if (sender !== "system" && input.callerUserId) {
    await sql`
      insert into conversation_reads (conversation_id, user_id, last_read_at)
      values (${conversationId}, ${input.callerUserId}, now())
      on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at
    `.catch(() => null);
  }
  return true;
}

/**
 * Called by the signed /api/voice/status webhook when an in-app voice call ends.
 * Twilio repeats webhooks, so the note id comes from the CallSid.
 */
export async function postVoiceCallNote(
  sql: Sql,
  input: { callSid: string; dialStatus: string | null | undefined; durationSeconds: unknown },
): Promise<boolean> {
  const callSid = String(input.callSid || "").trim();
  if (!callSid) return false;
  try {
    const rows = await sql<{ conversation_id: string | null; user_id: string | null; identity: string | null }>`
      select conversation_id, user_id, identity from media_sessions
      where kind = 'voice' and twilio_sid = ${callSid}
      order by created_at
      limit 1
    `;
    const row = rows[0];
    if (!row?.conversation_id) return false;
    return await writeCallNote(sql, {
      ref: callSid,
      conversationId: row.conversation_id,
      callerUserId: row.user_id,
      callerIsAdmin: userIdFromVoiceIdentity(row.identity || "")?.kind === "admin",
      media: "voice",
      outcome: voiceCallOutcome(input.dialStatus),
      seconds: input.durationSeconds,
    });
  } catch (error) {
    console.error("[kidease-call-note] voice note failed", error instanceof Error ? error.message : "unknown");
    return false;
  }
}

/** A video ring that ended without an answer (timed out, or the caller gave up). */
export async function postMissedVideoNote(
  sql: Sql,
  input: { ringId: string; conversationId: string; callerUserId: string },
): Promise<boolean> {
  try {
    return await writeCallNote(sql, {
      ref: input.ringId,
      conversationId: input.conversationId,
      callerUserId: input.callerUserId,
      callerIsAdmin: false,
      media: "video",
      outcome: "missed",
    });
  } catch (error) {
    console.error("[kidease-call-note] video note failed", error instanceof Error ? error.message : "unknown");
    return false;
  }
}

/**
 * The card for the other side of a thread, for the incoming-call banner.
 * Null unless the reader is the thread's parent or has the centre's desk.
 * `fromIdentity` is the Twilio client identity of the caller, when the banner has it.
 */
export async function loadCallerCard(
  sql: Sql,
  input: { userId: string; conversationId: string; fromIdentity?: string | null },
): Promise<CallerCard | null> {
  const conversationId = String(input.conversationId || "").trim();
  if (!conversationId || !input.userId) return null;
  const rows = await sql<{
    user_id: string;
    daycare_id: string;
    daycare_name: string | null;
    photos: string | null;
    parent_name: string | null;
    parent_image: string | null;
  }>`
    select c.user_id, c.daycare_id, d.name as daycare_name, d.photos, u.name as parent_name, u.image as parent_image
    from conversations c
    join daycares d on d.id = c.daycare_id
    left join "user" u on u.id = c.user_id
    where c.id = ${conversationId}
    limit 1
  `;
  const row = rows[0];
  if (!row) return null;
  const viewerIsParent = row.user_id === input.userId;
  if (!viewerIsParent) {
    const { hasCentreDeskAccess } = await import("@/lib/server/centre-access");
    if (!(await hasCentreDeskAccess(sql, input.userId, row.daycare_id))) return null;
  }
  return callerCardFor({
    viewerIsParent,
    callerIsAdmin: userIdFromVoiceIdentity(String(input.fromIdentity || ""))?.kind === "admin",
    parentName: row.parent_name,
    parentImage: row.parent_image,
    centreName: row.daycare_name,
    centreImage: splitPhotoList(row.photos)[0] || null,
  });
}
