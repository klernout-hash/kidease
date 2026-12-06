import { sealHealth } from "../child-health-crypto.ts";
/**
 * Admin > Demo workspace storage. Takes the shared `Sql` surface so the
 * PGLite test can run the real statements against every migration.
 *
 * Isolation rules (scripts/demo-workspace-store.test.mjs proves them):
 *  - A demo account is a "user" row with is_demo = 1 whose email is one of
 *    the three DEMO_ACCOUNTS mailboxes. Load and reset touch no other user.
 *  - A demo centre is a daycares row with is_demo = 1 and a `demo-ws-` id.
 *    The store-review sample (qa-reviewer-demo) is is_demo too and is never touched.
 *  - Reset deletes a row only when it sits at a demo centre and is flagged
 *    is_demo or belongs to a demo account, or (bell rows, children) when it
 *    belongs to a demo account. A real family's row is never deleted, even
 *    at the demo centre.
 *  - Centre upserts only update a row that is already is_demo = 1.
 */

import type { Sql } from "../db.ts";
import {
  DEMO_ACCOUNTS,
  DEMO_ID_PREFIX,
  DEMO_ROLES,
  buildDemoPlan,
  checkDemoMarkEmail,
  demoCentreIds,
  demoFlagOn,
  tokenFromDemoCentreId,
  type DemoCentreRow,
  type DemoPlan,
  type DemoRole,
  type DemoUsers,
} from "../demo-workspace.ts";

export type DemoAccountState = {
  role: DemoRole;
  email: string;
  name: string;
  signedUp: boolean;
  flagged: boolean;
  userId: string | null;
};

export type DemoWorkspaceState = {
  accounts: DemoAccountState[];
  /** Other @kidease.ca accounts flagged demo (sends suppressed, not loaded). */
  otherFlagged: string[];
  loaded: boolean;
  centreSlug: string | null;
  claimCentreSlug: string | null;
};

const DEMO_EMAILS = DEMO_ROLES.map((role) => DEMO_ACCOUNTS[role].email);
const STAFF_ROLES = new Set(["admin", "support", "support_lead", "government"]);

export async function readDemoAccounts(sql: Sql): Promise<DemoAccountState[]> {
  const rows = await sql.query<{ id: string; email: string; name: string | null; is_demo: number | boolean | null }>(
    `select id, lower(email) as email, name, is_demo from "user" where lower(email) = any($1::text[])`,
    [DEMO_EMAILS],
  );
  return DEMO_ROLES.map((role) => {
    const want = DEMO_ACCOUNTS[role];
    const row = rows.find((r) => r.email === want.email);
    return {
      role,
      email: want.email,
      name: want.name,
      signedUp: Boolean(row),
      flagged: demoFlagOn(row?.is_demo),
      userId: row?.id ?? null,
    };
  });
}

/** Ids of the flagged demo accounts among the three mailboxes. */
async function demoUserIds(sql: Sql): Promise<string[]> {
  const accounts = await readDemoAccounts(sql);
  return accounts.filter((a) => a.flagged && a.userId).map((a) => a.userId as string);
}

async function demoCentres(sql: Sql): Promise<Array<{ id: string; slug: string }>> {
  return sql.query<{ id: string; slug: string }>(
    `select id, slug from daycares where coalesce(is_demo, 0) = 1 and id like $1 order by id`,
    [`${DEMO_ID_PREFIX}%`],
  );
}

export async function readDemoWorkspace(sql: Sql): Promise<DemoWorkspaceState> {
  const accounts = await readDemoAccounts(sql);
  const others = await sql.query<{ email: string }>(
    `select lower(email) as email from "user"
     where coalesce(is_demo, 0) = 1 and not (lower(email) = any($1::text[]))
     order by 1 limit 20`,
    [DEMO_EMAILS],
  );
  const centres = await demoCentres(sql);
  const main = centres.find((c) => tokenFromDemoCentreId(c.id));
  const token = tokenFromDemoCentreId(main?.id);
  const claim = token ? centres.find((c) => c.id === demoCentreIds(token).claimCentreId) : undefined;
  let loaded = false;
  if (main) {
    const convo = await sql.query<{ n: number }>(
      `select count(*)::int as n from conversations where daycare_id = $1 and coalesce(is_demo, 0) = 1`,
      [main.id],
    );
    loaded = Number(convo[0]?.n ?? 0) > 0;
  }
  return {
    accounts,
    otherFlagged: others.map((r) => r.email),
    loaded,
    centreSlug: main?.slug ?? null,
    claimCentreSlug: claim?.slug ?? null,
  };
}

export type MarkResult =
  | { ok: true; email: string; flagged: boolean }
  | { ok: false; code: "email" | "domain" | "operator" | "missing" | "staff" };

/** Flag or unflag one @kidease.ca account. Never Kyle's admin mailbox, never a staff role. */
export async function markDemoAccount(sql: Sql, input: { email: string; on: boolean }): Promise<MarkResult> {
  const check = checkDemoMarkEmail(input.email);
  if (!check.ok) return check;
  const found = await sql.query<{ id: string; role: string | null }>(
    `select u.id, p.role from "user" u left join profiles p on p.user_id = u.id
     where lower(u.email) = $1 limit 1`,
    [check.email],
  );
  const row = found[0];
  if (!row) return { ok: false, code: "missing" };
  if (STAFF_ROLES.has(String(row.role || "").toLowerCase())) return { ok: false, code: "staff" };
  await sql.query(`update "user" set is_demo = $2 where id = $1 and lower(email) = $3`, [
    row.id,
    input.on ? 1 : 0,
    check.email,
  ]);
  return { ok: true, email: check.email, flagged: input.on };
}

type Scope = { centres: string[]; users: string[] };

/**
 * One delete per table, each limited to demo centres and demo accounts.
 * Order follows foreign keys (offers before waitlist, bills before bookings).
 */
export function demoDeleteStatements(): Array<{ table: string; sql: string }> {
  const atCentre = (col = "daycare_id") => `${col} = any($1::text[])`;
  const ofUser = (col: string) => `${col} = any($2::text[])`;
  const flaggedOrUser = (col: string) => `(coalesce(is_demo, 0) = 1 or ${ofUser(col)})`;
  const centreRow = (table: string, userCol: string) => ({
    table,
    sql: `delete from ${table} where ${atCentre()} and ${flaggedOrUser(userCol)}`,
  });
  // `$2` is named in every statement so both parameters always have a type.
  const centreOnly = (table: string) => ({
    table,
    sql: `delete from ${table} where ${atCentre()} and $2::text[] is not null`,
  });
  return [
    centreRow("spot_offers", "user_id"),
    centreRow("daycare_waitlist", "user_id"),
    centreRow("payments", "user_id"),
    centreRow("invoices", "parent_user_id"),
    centreRow("daily_journals", "parent_user_id"),
    centreRow("child_check_events", "parent_user_id"),
    centreRow("absence_reports", "parent_user_id"),
    centreRow("attendance", "parent_user_id"),
    centreRow("lead_requests", "user_id"),
    centreRow("tour_requests", "user_id"),
    // Messages, reads and thread files cascade with the conversation.
    centreRow("conversations", "user_id"),
    centreRow("bookings", "user_id"),
    centreRow("reviews", "user_id"),
    centreRow("safety_reports", "reporter_user_id"),
    centreRow("listing_claims", "user_id"),
    centreRow("centre_members", "user_id"),
    {
      table: "provider_daycares",
      sql: `delete from provider_daycares where ${atCentre()} and ${ofUser("user_id")}`,
    },
    centreRow("ece_certificates", "created_by"),
    // Centre furniture: rooms, rosters, shifts, spaces and open spots belong to the demo centre itself.
    centreOnly("care_roster_assignments"),
    centreOnly("care_child_room_assignments"),
    centreOnly("care_rooms"),
    centreOnly("staff_shifts"),
    centreOnly("listing_spaces"),
    centreOnly("availability"),
    // Bell rows and children belong to the demo accounts, wherever they point.
    { table: "user_notifications", sql: `delete from user_notifications where ${ofUser("user_id")} and $1::text[] is not null` },
    { table: "children", sql: `delete from children where ${ofUser("user_id")} and $1::text[] is not null` },
  ];
}

async function tableExists(sql: Sql, table: string): Promise<boolean> {
  const rows = await sql.query<{ name: string | null }>(`select to_regclass($1)::text as name`, [`public.${table}`]);
  return Boolean(rows[0]?.name);
}

/** Remove every demo row. Returns rows deleted per table. Safe to run twice. */
export async function clearDemoWorkspace(sql: Sql, scope?: Scope): Promise<Record<string, number>> {
  const users = scope?.users ?? (await demoUserIds(sql));
  const centres = scope?.centres ?? (await demoCentres(sql)).map((c) => c.id);
  const counts: Record<string, number> = {};
  if (!centres.length && !users.length) return counts;
  for (const step of demoDeleteStatements()) {
    if (!(await tableExists(sql, step.table))) continue;
    const gone = await sql.query<{ n: number }>(
      `with gone as (${step.sql} returning 1) select count(*)::int as n from gone`,
      [centres, users],
    );
    counts[step.table] = Number(gone[0]?.n ?? 0);
  }
  return counts;
}

function insertSql(table: string, values: Record<string, unknown>) {
  const cols = Object.keys(values);
  const params = cols.map((_, i) => `$${i + 1}`).join(", ");
  return {
    text: `insert into ${table} (${cols.join(", ")}) values (${params})`,
    params: cols.map((c) => values[c]),
  };
}

/** Insert or refresh a demo centre. A non-demo row with this id is never changed. */
async function upsertDemoCentre(sql: Sql, row: DemoCentreRow) {
  const { text, params } = insertSql("daycares", row);
  const cols = Object.keys(row).filter((c) => c !== "id");
  const updates = cols.map((c) => `${c} = excluded.${c}`).join(", ");
  const saved = await sql.query<{ id: string }>(
    `${text} on conflict (id) do update set ${updates} where daycares.is_demo = 1 returning id`,
    params,
  );
  if (!saved[0]) throw new Error("A non-demo centre already uses the demo id. Nothing was changed.");
}

export type LoadResult =
  | { ok: true; plan: DemoPlan["summary"]; inserted: number; cleared: Record<string, number> }
  | { ok: false; code: "accounts"; missing: string[] };

function freshToken(): string {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function claimCode(): string {
  const bytes = new Uint32Array(1);
  globalThis.crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}

/**
 * Load and Reset are the same rebuild: clear every demo row, then write the
 * fresh set with times relative to `now`. The centre keeps its id and link.
 */
export async function rebuildDemoWorkspace(sql: Sql, input: { now?: Date } = {}): Promise<LoadResult> {
  const accounts = await readDemoAccounts(sql);
  const missing = accounts.filter((a) => !a.flagged || !a.userId).map((a) => a.email);
  if (missing.length) return { ok: false, code: "accounts", missing };
  const users = Object.fromEntries(accounts.map((a) => [a.role, a.userId as string])) as DemoUsers;

  const existing = await demoCentres(sql);
  const token = existing.map((c) => tokenFromDemoCentreId(c.id)).find(Boolean) ?? freshToken();
  const plan = buildDemoPlan({ now: input.now ?? new Date(), token, users, claimCode: claimCode() });

  const cleared = await clearDemoWorkspace(sql, {
    centres: [...new Set([...existing.map((c) => c.id), plan.centre.id, plan.claimCentre.id])],
    users: Object.values(users),
  });
  await upsertDemoCentre(sql, plan.centre);
  await upsertDemoCentre(sql, plan.claimCentre);

  for (const role of DEMO_ROLES) {
    const who = DEMO_ACCOUNTS[role];
    await sql.query(`update "user" set name = $2 where id = $1 and is_demo = 1`, [users[role], who.name]);
    // Only parent and provider profiles change. Plan and billing columns are left alone.
    await sql.query(
      `insert into profiles (user_id, role, display_name, city)
       values ($1, $2, $3, 'Winnipeg')
       on conflict (user_id) do update set
         role = excluded.role, display_name = excluded.display_name, city = excluded.city
       where profiles.role in ('parent', 'provider')`,
      [users[role], who.profileRole, who.name],
    );
  }

  let inserted = 0;
  for (const row of plan.rows) {
    const values = { ...row.values };
    if (row.table === "daily_journals" && typeof values.body === "string") {
      values.body = sealHealth(values.body) ?? "";
    }
    if ((row.table === "children" || row.table === "attendance") && typeof values.notes === "string") {
      values.notes = sealHealth(values.notes);
    }
    const { text, params } = insertSql(row.table, values);
    await sql.query(text, params);
    inserted += 1;
  }
  return { ok: true, plan: plan.summary, inserted, cleared };
}
