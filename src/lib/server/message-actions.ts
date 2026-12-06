import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import { requireConversationWrite } from "@/lib/server/thread-access";
import { assertChatNotBlocked } from "@/lib/server/safety";
import { assertRuntimeSwitch } from "@/lib/runtime-switches";
import { blockViewAsSideEffect } from "@/lib/view-as-public";
import { openMessageBody, sealMessageBody } from "@/lib/message-crypto";
import { chatBodyWithoutSmsFooter } from "@/lib/sms-copy";
import { EDIT_WINDOW_MS, MAX_MESSAGE_EDITS, UNSEND_WINDOW_MS, messagePermissions, nextReaction } from "@/lib/message-actions";

export function messageActionsEnabled() {
  return process.env.FEATURE_MESSAGE_ACTIONS === "1";
}

export async function isMessageLocked(sql: Sql, conversationId: string) {
  // Existing reports are conversation-wide. Add the message screening event lookup after 0247 lands.
  const [row] = await sql<{ locked: boolean }>`
    select exists(select 1 from safety_reports where conversation_id = ${conversationId}) as locked
  `;
  return row.locked;
}

export async function readMessageActions(sql: Sql, conversationId: string) {
  const rows = await sql<{
    id: string; edited_at: string | null; deleted_at: string | null; edit_count: number;
    sender_user_id: string | null; reactions: { userId: string; emoji: string }[];
  }>`
    select m.id, m.edited_at, m.deleted_at, m.edit_count, m.sender_user_id,
      coalesce((select jsonb_agg(jsonb_build_object('userId', r.user_id, 'emoji', r.emoji) order by r.created_at)
        from message_reactions r where r.message_id = m.id), '[]'::jsonb) as reactions
    from messages m where m.conversation_id = ${conversationId}
  `;
  return new Map(rows.map((row) => [row.id, row]));
}

type Change = {
  conversationId: string;
  messageId: string;
} & ({ action: "react" | "unreact"; emoji: string } | { action: "edit"; body: string } | { action: "unsend" });

async function screenEditedMessage(_input: { conversationId: string; userId: string; body: string }) {
  // Wire to the screening PR's pre/post send checks before enabling edits in production.
  return process.env.E2E_ROLE_FIXTURE === "1" && !process.env.DATABASE_URL && !process.env.VERCEL;
}

export const changeMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: Change) => input)
  .handler(async ({ context, data }) => {
    const denied = { ok: false as const };
    if (!messageActionsEnabled() || !data?.messageId || !data.conversationId) return denied;
    assertRuntimeSwitch("FEATURE_INBOX");
    blockViewAsSideEffect("message");
    const { assertFacebookContactEmail } = await import("@/lib/server/facebook-contact");
    await assertFacebookContactEmail(context.userId);
    const { assertActionAllowed } = await import("@/lib/server/abuse-limit");
    await assertActionAllowed("message_send", { userId: context.userId });
    const sql = await getSql();
    const { conversation, role } = await requireConversationWrite(sql, data.conversationId, context.userId);
    try {
      await assertChatNotBlocked(sql, {
        senderId: context.userId, parentUserId: conversation.user_id, daycareId: conversation.daycare_id,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "safety_blocked") return denied;
      throw error;
    }
    const [message] = await sql<{
      id: string; sender: string; sender_user_id: string | null; body: string; kind: string;
      created_at: string; deleted_at: string | null; edit_count: number;
    }>`
      select id, sender, sender_user_id, body, kind, created_at, deleted_at, edit_count
      from messages where id = ${data.messageId} and conversation_id = ${conversation.id}
    `;
    if (!message) return denied;
    const mine = message.sender_user_id === context.userId ||
      (!message.sender_user_id && role === "parent" && message.sender === "parent" && conversation.user_id === context.userId);
    const permissions = messagePermissions({
      kind: message.kind, createdAt: new Date(message.created_at).toISOString(), mine,
      deleted: Boolean(message.deleted_at), editCount: message.edit_count,
      locked: data.action === "unsend" && await isMessageLocked(sql, conversation.id),
    });
    if ((data.action === "react" || data.action === "unreact") && permissions.react && nextReaction(undefined, data.emoji)) {
      if (data.action === "unreact") {
        await sql`delete from message_reactions where message_id = ${message.id} and user_id = ${context.userId} and emoji = ${data.emoji}`;
      } else {
        await sql`
          insert into message_reactions (message_id, user_id, emoji)
          select id, ${context.userId}, ${data.emoji}
          from messages where id = ${message.id} and deleted_at is null for update
          on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now()
        `;
      }
      return { ok: true as const };
    }
    const editing = data.action === "edit";
    if (!(editing ? permissions.edit : data.action === "unsend" && permissions.unsend)) return denied;
    const body = editing && typeof data.body === "string" ? chatBodyWithoutSmsFooter(data.body).trim() : "";
    if (editing && (!body || body.length > 5000 || !await screenEditedMessage({
      conversationId: conversation.id, userId: context.userId, body,
    }))) return denied;
    const seal = sealMessageBody(body);
    const previous = sealMessageBody(openMessageBody(message.body));
    const changed = await sql`
      with updated as (
        update messages set
          body = ${editing ? seal : ""},
          edited_at = case when ${editing} then now() else edited_at end,
          deleted_at = case when ${editing} then null else now() end,
          edit_count = edit_count + ${editing ? 1 : 0}
        where id = ${message.id} and deleted_at is null and edit_count = ${message.edit_count}
          and body = ${message.body}
          and created_at > now() - ${editing ? EDIT_WINDOW_MS : UNSEND_WINDOW_MS} * interval '1 millisecond'
          and ((${editing} and edit_count < ${MAX_MESSAGE_EDITS}) or
            (not ${editing} and not exists(select 1 from safety_reports where conversation_id = ${conversation.id})))
        returning id
      )
      insert into message_edits (message_id, revision, body_sealed)
      select id, ${message.edit_count}, ${previous} from updated returning message_id
    `;
    return changed.length ? { ok: true as const } : denied;
  });
