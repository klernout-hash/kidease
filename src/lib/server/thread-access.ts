import type { Sql } from "@/lib/db";
import { centreCanWriteInbox } from "@/lib/centre-roles";
import { loadCentreRole } from "@/lib/server/centre-access";
import { resolveAdminAccess } from "@/lib/server/roles";
import { resolveThreadAccess, type ThreadAccess } from "@/lib/threads";
import {
  recipientLocale,
  selectCentreRecipients,
  type CentreRecipient,
  type CentreRecipientRow,
  type RouteLocale,
} from "@/lib/notification-routing";
import type { StaffArea } from "@/lib/staff-permissions";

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
};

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
  const [role, admin, scope] = await Promise.all([
    loadCentreRole(sql, userId, conversation.daycare_id),
    resolveAdminAccess(userId)
      .then((a) => a.ok)
      .catch(() => false),
    import("@/lib/server/coparent").then((mod) => mod.familyScopeFor(userId)),
  ]);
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
    return { ...access, conversation };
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
  return { ...access, conversation };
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

/**
 * Everyone at a centre who should hear about work in one area: owners, plus
 * managers and staff whose grant covers that area (blueprint: "owner AND named
 * staff who manage it"). Each recipient carries their own saved language.
 * The actor is never in the list.
 */
export async function listCentreRecipients(
  sql: Sql,
  daycareId: string,
  input: {
    area: StaffArea;
    need?: "view" | "edit";
    actorUserId?: string | null;
    actorEmail?: string | null;
  },
): Promise<CentreRecipient[]> {
  const owners = await sql<{
    id: string | null;
    email: string | null;
    name: string | null;
    locale: string | null;
    locale_chosen: unknown;
  }>`
    select u.id, u.email, u.name, pr.locale, pr.locale_chosen
    from provider_daycares p
    join "user" u on u.id = p.user_id
    left join profiles pr on pr.user_id = u.id
    where p.daycare_id = ${daycareId}
  `.catch(async () => {
    const plain = await listCentreOwnerEmails(sql, daycareId);
    return plain.map((row) => ({
      id: row.userId ?? null,
      email: row.email,
      name: row.name,
      locale: null,
      locale_chosen: null,
    }));
  });
  const members = await sql<{
    id: string | null;
    email: string | null;
    name: string | null;
    role: string;
    permission_preset: string | null;
    permissions: unknown;
    locale: string | null;
    locale_chosen: unknown;
  }>`
    select u.id, u.email, u.name, m.role, m.permission_preset, m.permissions,
           pr.locale, pr.locale_chosen
    from centre_members m
    join "user" u on u.id = m.user_id
    left join profiles pr on pr.user_id = u.id
    where m.daycare_id = ${daycareId} and m.status = 'active'
  `.catch(() =>
    sql<{
      id: string | null;
      email: string | null;
      name: string | null;
      role: string;
      permission_preset: string | null;
      permissions: unknown;
      locale: string | null;
      locale_chosen: unknown;
    }>`
      select u.id, u.email, u.name, m.role, null as permission_preset, null as permissions,
             null as locale, null as locale_chosen
      from centre_members m
      join "user" u on u.id = m.user_id
      where m.daycare_id = ${daycareId} and m.status = 'active'
    `.catch(() => []),
  );
  const rows: CentreRecipientRow[] = [
    ...owners.map((row) => ({
      userId: row.id,
      email: row.email,
      name: row.name,
      role: "owner",
      locale: row.locale,
      localeChosen: row.locale_chosen,
    })),
    ...members.map((row) => ({
      userId: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      preset: row.permission_preset,
      permissions: row.permissions,
      locale: row.locale,
      localeChosen: row.locale_chosen,
    })),
  ];
  return selectCentreRecipients(rows, input);
}

/** One person's saved language, for any alert sent to them. */
export async function recipientLocaleFor(sql: Sql, userId: string | null | undefined): Promise<RouteLocale> {
  const id = String(userId || "").trim();
  if (!id || id.startsWith("guest:")) return "en";
  const rows = await sql<{ locale: string | null; locale_chosen: unknown }>`
    select locale, locale_chosen from profiles where user_id = ${id} limit 1
  `.catch(() =>
    sql<{ locale: string | null; locale_chosen: unknown }>`
      select locale from profiles where user_id = ${id} limit 1
    `.catch(() => []),
  );
  return recipientLocale(rows[0] ? { locale: rows[0].locale, localeChosen: rows[0].locale_chosen } : null);
}
