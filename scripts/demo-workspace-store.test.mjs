import { randomBytes } from "node:crypto";
/**
 * Admin > Demo workspace against the real schema (every migration, PGLite).
 * Load and reset write only demo rows, never touch a non-demo user, centre,
 * child, bill or message, and are idempotent.
 *
 * Run: node --experimental-strip-types --no-warnings --test scripts/demo-workspace-store.test.mjs
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

process.env.CHILD_HEALTH_KEY = randomBytes(32).toString("hex");
import {
  clearDemoWorkspace,
  markDemoAccount,
  readDemoWorkspace,
  rebuildDemoWorkspace,
} from "../src/lib/server/demo-workspace-store.ts";
import { PUBLIC_LISTING_SQL, SUPPRESSED_CATALOG_SQL } from "../src/lib/listing-visibility.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let pg;
let sql;

function toSql(db) {
  const run = async (text, params = []) => (await db.query(text, params)).rows;
  const tagged = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  tagged.query = run;
  return tagged;
}

const centreCols = `id, slug, name, name_fr, tagline, tagline_fr, description, description_fr, address, city,
  province, postal_code, lat, lng, hours, hours_fr, age_min_months, age_max_months, photos`;
const centre = (id, slug, extra = "") =>
  `insert into daycares (${centreCols}${extra ? ", is_demo, visibility, is_test" : ""}) values
   ('${id}', '${slug}', 'Real ${id}', 'Real ${id}', 't', 't', 'd', 'd', '1 Main St', 'Winnipeg', 'MB', 'R3C 0A1',
    49.9, -97.1, 'Mon-Fri', 'Lun-Ven', 0, 72, ''${extra});`;

const user = (id, email, isDemo = 0) =>
  `insert into "user" (id, name, email, "emailVerified", is_demo) values ('${id}', '${id}', '${email}', true, ${isDemo});
   insert into profiles (user_id, role) values ('${id}', 'parent') on conflict (user_id) do nothing;`;

before(async () => {
  pg = new PGlite({ parsers: { 20: Number, 1082: (v) => v, 1186: (v) => v } });
  await pg.waitReady;
  const names = readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    // Same rule as preview (src/lib/server/pglite-sql.ts): PostGIS is Neon-only.
    if (name.includes("geography") || name.includes("postgis")) continue;
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  }
  sql = toSql(pg);

  // Real data that must survive every load and reset untouched.
  await pg.exec(`
    ${user("real-parent", "parent@example.com")}
    ${user("real-owner", "owner@example.com")}
    ${user("real-kidease", "colleague@kidease.ca", 1)}
    ${centre("real-centre", "real-centre-winnipeg")}
    ${centre("qa-reviewer-demo", "qa-reviewer-demo-centre", ", 1, 'admin_only', 1")}
    insert into provider_daycares (user_id, daycare_id) values ('real-owner', 'real-centre');
    insert into children (id, user_id, name, birthdate) values ('real-child', 'real-parent', 'Ava', '2024-01-01');
    insert into children (id, user_id, name, birthdate) values ('real-colleague-child', 'real-kidease', 'Sam', '2023-05-01');
    insert into bookings (id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount)
      values ('real-booking', 'real-parent', 'real-centre', 'real-child', '2027-01', 'full', 'toddler', 'accepted', 217);
    insert into conversations (id, user_id, daycare_id) values ('real-convo', 'real-parent', 'real-centre');
    insert into messages (id, conversation_id, sender, body) values ('real-msg', 'real-convo', 'parent', 'Hello');
    insert into invoices (id, number, booking_id, parent_user_id, daycare_id, period, status, total, amount_cents)
      values ('real-bill', 'KE-REAL-1', 'real-booking', 'real-parent', 'real-centre', '2027-01', 'sent', 217, 21700);
    insert into reviews (id, daycare_id, author, rating, body, body_fr, user_id, status)
      values ('real-review', 'real-centre', 'Ava''s dad', 5, 'Great', 'Super', 'real-parent', 'pending');
    insert into safety_reports (id, target_kind, daycare_id, reporter_user_id, reason)
      values ('real-safety', 'listing', 'real-centre', 'real-parent', 'other');
    insert into listing_claims (id, daycare_id, user_id, code) values ('real-claim', 'real-centre', 'real-owner', '111111');
    insert into attendance (id, daycare_id, booking_id, child_name, parent_user_id, day, status)
      values ('real-att', 'real-centre', 'real-booking', 'Ava', 'real-parent', '2026-12-04', 'departed');
    insert into user_notifications (id, user_id, kind, title_key, href, source_key)
      values ('real-bell', 'real-parent', 'inbox', 'notifInbox', '/inbox', 'real-bell');
  `);
});

after(async () => {
  await pg?.close();
});

const WATCHED = [
  ["\"user\"", "id"],
  ["daycares", "id"],
  ["provider_daycares", "user_id"],
  ["children", "id"],
  ["bookings", "id"],
  ["conversations", "id"],
  ["messages", "id"],
  ["invoices", "id"],
  ["reviews", "id"],
  ["safety_reports", "id"],
  ["listing_claims", "id"],
  ["attendance", "id"],
  ["user_notifications", "id"],
];

/** Every row that is not demo: real-*, the store-review sample, and its links. */
async function snapshot() {
  const out = {};
  for (const [table, key] of WATCHED) {
    out[table] = (
      await pg.query(`select * from ${table} where ${key} like 'real-%' or ${key} like 'qa-%' order by ${key}`)
    ).rows;
  }
  return out;
}

async function signUpDemoAccounts() {
  await pg.exec(`
    ${user("demo-owner-id", "demo-daycare@kidease.ca")}
    ${user("demo-staff-id", "demo-staff@kidease.ca")}
    ${user("demo-parent-id", "demo-parent@kidease.ca")}
  `);
}

test("marking accepts only @kidease.ca accounts, never Kyle or staff", async () => {
  await signUpDemoAccounts();
  await pg.exec(`
    ${user("kyle-id", "kyle@kidease.ca")}
    ${user("support-id", "support@kidease.ca")}
    update profiles set role = 'support' where user_id = 'support-id';
  `);
  assert.deepEqual(await markDemoAccount(sql, { email: "parent@example.com", on: true }), { ok: false, code: "domain" });
  assert.deepEqual(await markDemoAccount(sql, { email: "kyle@kidease.ca", on: true }), { ok: false, code: "operator" });
  assert.deepEqual(await markDemoAccount(sql, { email: "support@kidease.ca", on: true }), { ok: false, code: "staff" });
  assert.deepEqual(await markDemoAccount(sql, { email: "nobody@kidease.ca", on: true }), { ok: false, code: "missing" });
  assert.deepEqual(await markDemoAccount(sql, { email: "not an email", on: true }), { ok: false, code: "email" });
  const flags = (await pg.query(`select id, is_demo from "user" where id in ('real-parent', 'kyle-id', 'support-id') order by id`)).rows;
  assert.ok(flags.every((row) => row.is_demo === 0));
});

test("load refuses until all three demo accounts are flagged", async () => {
  const before = await snapshot();
  assert.deepEqual(await markDemoAccount(sql, { email: " Demo-Daycare@KidEase.ca ", on: true }), {
    ok: true,
    email: "demo-daycare@kidease.ca",
    flagged: true,
  });
  const refused = await rebuildDemoWorkspace(sql, { now: new Date("2026-12-07T15:30:00Z") });
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.missing, ["demo-staff@kidease.ca", "demo-parent@kidease.ca"]);
  assert.deepEqual(await snapshot(), before);
});

test("load and reset write only demo rows and never touch non-demo rows", async () => {
  await markDemoAccount(sql, { email: "demo-staff@kidease.ca", on: true });
  await markDemoAccount(sql, { email: "demo-parent@kidease.ca", on: true });
  const before = await snapshot();

  const first = await rebuildDemoWorkspace(sql, { now: new Date("2026-12-07T15:30:00Z") });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.deepEqual(await snapshot(), before, "load changed a non-demo row");

  const state = await readDemoWorkspace(sql);
  assert.equal(state.loaded, true);
  assert.match(state.centreSlug, /^maple-grove-early-learning-centre-[a-f0-9]{20}$/);
  assert.deepEqual(state.otherFlagged, ["colleague@kidease.ca"]);

  // A real family that found the demo link keeps its thread through a reset.
  const demoCentre = (await pg.query(`select id from daycares where slug = $1`, [state.centreSlug])).rows[0].id;
  await pg.query(`insert into conversations (id, user_id, daycare_id) values ('real-at-demo', 'real-parent', $1)`, [demoCentre]);
  await pg.query(`insert into messages (id, conversation_id, sender, body) values ('real-at-demo-msg', 'real-at-demo', 'parent', 'Hi')`);
  const withVisitor = await snapshot();

  // Every row the plan wrote is demo-flagged or sits under a demo centre.
  for (const table of ["children", "bookings", "conversations", "messages", "invoices", "reviews", "safety_reports", "listing_claims", "attendance", "spot_offers", "tour_requests"]) {
    const rows = (await pg.query(`select id, is_demo from ${table} where id like 'demo-ws-%' or id like 'ab_demo-ws-%'`)).rows;
    assert.ok(rows.length > 0, `${table} has demo rows`);
    assert.ok(rows.every((row) => row.is_demo === 1), `${table} rows are flagged`);
  }

  const reset = await rebuildDemoWorkspace(sql, { now: new Date("2026-12-07T16:45:00Z") });
  assert.equal(reset.ok, true);
  assert.equal(reset.inserted, first.inserted, "reset rebuilds the same set");
  assert.deepEqual(await snapshot(), withVisitor, "reset changed a non-demo row");
  const visitor = (await pg.query(`select id from conversations where id = 'real-at-demo'`)).rows;
  assert.equal(visitor.length, 1, "a non-demo user's thread at the demo centre survives");
  assert.equal((await readDemoWorkspace(sql)).centreSlug, state.centreSlug, "the private link stays the same");

  // Idempotent: counts are identical after another reset.
  const count = async () =>
    (await pg.query(`select (select count(*) from messages)::int as m, (select count(*) from invoices)::int as i,
      (select count(*) from children)::int as c, (select count(*) from daycares)::int as d`)).rows[0];
  const once = await count();
  await rebuildDemoWorkspace(sql, { now: new Date("2026-12-07T17:00:00Z") });
  assert.deepEqual(await count(), once);
});

test("demo centres stay out of every public catalogue query", async () => {
  const visible = (await pg.query(`select id from daycares where ${PUBLIC_LISTING_SQL} order by id`)).rows.map((r) => r.id);
  assert.deepEqual(visible, ["real-centre"]);
  const suppressed = (await pg.query(`select id from daycares where ${SUPPRESSED_CATALOG_SQL} order by id`)).rows.map((r) => r.id);
  assert.ok(suppressed.filter((id) => id.startsWith("demo-ws-")).length === 2);
  const demo = (await pg.query(`select visibility, is_test, is_demo, photos, fee_program, timezone from daycares where id like 'demo-ws-centre-%'`)).rows[0];
  assert.deepEqual(demo, {
    visibility: "admin_only",
    is_test: 1,
    is_demo: 1,
    photos: "",
    fee_program: "mb-10-day",
    timezone: "America/Winnipeg",
  });
});

test("clearing removes demo rows only and leaves the reviewer sample", async () => {
  const before = await snapshot();
  const counts = await clearDemoWorkspace(sql);
  assert.ok(counts.messages > 0 || counts.conversations > 0);
  assert.deepEqual(await snapshot(), before);
  const left = (await pg.query(`select count(*)::int as n from children where id like 'demo-ws-%'`)).rows[0].n;
  assert.equal(left, 0);
  const colleague = (await pg.query(`select id from children where id = 'real-colleague-child'`)).rows;
  assert.equal(colleague.length, 1, "a flagged account outside the three demo mailboxes keeps its children");
});
