import type { Sql } from "@/lib/db";
import { centreCanWriteInbox } from "@/lib/centre-roles";
import { loadCentreRole } from "@/lib/server/centre-access";
import { resolveAdminAccess } from "@/lib/server/roles";
import { resolveThreadAccess, type ThreadAccess } from "@/lib/threads";

export type ConversationRow = {
  id: string;
  user_id: string;
  daycare_id: string;
  name: string;
  slug: string;
  photos: string;
  phone: string | null;
  contact_email: string | null;
};

export type ConversationAccess = ThreadAccess & {
  conversation: ConversationRow;
  /** Set only on the admin path: the open report that lets admin read this thread. */
  reportId?: string | null;
};

/**
 * Admin reads a thread only while it has an open report, with the second
 * factor done. Parent and daycare access does not change. The caller that
 * shows the messages writes the audit row (`recordAdminThreadOpen`).
 */
async function adminThreadGrant(sql: Sql, conversationId: string, userId: string): Promise<string | null> {
  const admin = await resolveAdminAccess(userId)
    .then((a) => a.ok)
    .catch(() => false);
  if (!admin) return null;
  try {
    const { isCurrentUserTwoFactorVerified } = await import("@/lib/server/two-factor.server");
    if (!isCurrentUserTwoFactorVerified(userId)) return null;
  } catch {
    return null;
  }
  const { openThreadReportId } = await import("@/lib/server/admin-thread-audit");
  return openThreadReportId(sql, conversationId);
}

export async function loadConversation(
  sql: Sql,
  conversationId: string,
): Promise<ConversationRow | null> {
  const rows = await sql<ConversationRow>`
    select c.id, c.user_id, c.daycare_id, d.name, d.slug, d.photos, d.phone, d.contact_email
    from conversations c
    join daycares d on d.id = c.daycare_id
    where c.id = ${conversationId}
    limit 1
  `;
  return rows[0] ?? null;
}

/** Active owner or employee — desk / inbox / leads. Not money. */
export async function isCentreOwner(sql: Sql, userId: string, daycareId: string): Promise<boolean> {
  return (await loadCentreRole(sql, userId, daycareId)) !== null;
}

export async function resolveConversationAccess(
  sql: Sql,
  conversationId: string,
  userId: string,
): Promise<ConversationAccess | null> {
  const conversation = await loadConversation(sql, conversationId);
  if (!conversation) return null;
  const [role, reportId, scope] = await Promise.all([
    loadCentreRole(sql, userId, conversation.daycare_id),
    userId === conversation.user_id ? Promise.resolve(null) : adminThreadGrant(sql, conversation.id, userId),
    import("@/lib/server/coparent").then((mod) => mod.familyScopeFor(userId)),
  ]);
  const admin = Boolean(reportId);
  const { explainStaffArea } = await import("@/lib/server/centre-access");
  const messages = role
    ? await explainStaffArea(sql, userId, conversation.daycare_id, "messages", "view")
    : { ok: false as const };
  if (role && !messages.ok) {
    const access = resolveThreadAccess({
      userId,
      parentUserId: conversation.user_id,
      isCentreOwner: false,
      isCentreReader: false,
      isAdmin: admin,
      householdParent: scope.access !== "owner" && scope.dataUserId === conversation.user_id && scope.dataUserId !== userId,
      householdCanWrite: scope.canWrite,
    });
    return { ...access, conversation, reportId: access.role === "admin" ? reportId : null };
  }
  const write = messages.ok && centreCanWriteInbox(role)
    ? (await explainStaffArea(sql, userId, conversation.daycare_id, "messages", "edit")).ok
    : false;
  const access = resolveThreadAccess({
    userId,
    parentUserId: conversation.user_id,
    isCentreOwner: write,
    isCentreReader: Boolean(role) && !write,
    isAdmin: admin,
    householdParent: scope.access !== "owner" && scope.dataUserId === conversation.user_id && scope.dataUserId !== userId,
    householdCanWrite: scope.canWrite,
  });
  return { ...access, conversation, reportId: access.role === "admin" ? reportId : null };
}

export async function requireConversationRead(
  sql: Sql,
  conversationId: string,
  userId: string,
): Promise<ConversationAccess> {
  const access = await resolveConversationAccess(sql, conversationId, userId);
  if (!access?.canRead) throw new Error("Conversation not found");
  return access;
}

export async function requireConversationWrite(
  sql: Sql,
  conversationId: string,
  userId: string,
): Promise<ConversationAccess> {
  const access = await resolveConversationAccess(sql, conversationId, userId);
  if (!access?.canWrite) throw new Error("Conversation not found");
  return access;
}

export async function markConversationRead(sql: Sql, conversationId: string, userId: string) {
  await sql`
    insert into conversation_reads (conversation_id, user_id, last_read_at)
    values (${conversationId}, ${userId}, now())
    on conflict (conversation_id, user_id) do update set last_read_at = now()
  `.catch(() => undefined);
  await sql`
    update conversation_user_state
    set marked_unread = false, updated_at = now()
    where conversation_id = ${conversationId} and user_id = ${userId}
  `.catch(() => undefined);
}

export async function listCentreOwnerEmails(
  sql: Sql,
  daycareId: string,
): Promise<Array<{ email: string; name: string | null; userId?: string }>> {
  const rows = await sql<{ id: string | null; email: string | null; name: string | null }>`
    select u.id, u.email, u.name
    from provider_daycares p
    join "user" u on u.id = p.user_id
    where p.daycare_id = ${daycareId}
  `.catch(() => []);
  const out: Array<{ email: string; name: string | null; userId?: string }> = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const email = (row.email || "").trim();
    if (!email || seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    out.push({ email, name: row.name, userId: row.id || undefined });
  }
  return out;
}
