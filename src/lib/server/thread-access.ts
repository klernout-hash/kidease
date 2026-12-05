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
import { centreAreaGrantSql, type StaffArea } from "@/lib/staff-permissions";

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

class CentreGrant {
  readonly daycare: string;
  readonly userId: string;
  readonly area: StaffArea;
  readonly need: "view" | "edit";

  constructor(daycare: string, userId: string, area: StaffArea, need: "view" | "edit") {
    this.daycare = daycare;
    this.userId = userId;
    this.area = area;
    this.need = need;
  }
}

/**
 * Condition for `sqlWithCentreGrant`: `userId` owns the centre in column
 * `daycare`, or is an active member whose grant for `area` meets `need`.
 * `daycare` must be a column reference, never caller text.
 */
export function centreGrant(daycare: string, userId: string, area: StaffArea, need: "view" | "edit"): CentreGrant {
  return new CentreGrant(daycare, userId, area, need);
}

const GRANT_USER = "\u0000grant_user\u0000";

/**
 * Tagged-template `sql` that expands each `centreGrant(...)` value into
 * `centreAreaGrantSql`, so the grant is read by the same statement that
 * reads or writes the guarded rows. Other values stay bound parameters.
 */
export function sqlWithCentreGrant(sql: Sql) {
  return <T = Record<string, unknown>>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> => {
    const parts = [strings[0]];
    const params: unknown[] = [];
    values.forEach((value, index) => {
      if (value instanceof CentreGrant) {
        const [head, ...rest] = centreAreaGrantSql({
          daycare: value.daycare,
          user: GRANT_USER,
          area: value.area,
          need: value.need,
        }).split(GRANT_USER);
        parts[parts.length - 1] += head;
        for (const segment of rest) {
          params.push(value.userId);
          parts.push(`::text${segment}`);
        }
        parts[parts.length - 1] += strings[index + 1];
        return;
      }
      params.push(value);
      parts.push(strings[index + 1]);
    });
    return sql<T>(Object.assign(parts, { raw: [...parts] }) as unknown as TemplateStringsArray, ...params);
  };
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
