/**
 * Migration 0238 prepares kidease_app (no login, no row-security bypass) and
 * lets the 13 child and family read policies from #1152 apply to it. PGlite only.
 * These checks run queries AS kidease_app and prove that one family never sees
 * another family's rows, that no context sees nothing, and that writes are
 * still refused. The live login (table owner) is unchanged.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const rlsFile = (name) => readFileSync(new URL(`../migrations-rls/${name}`, import.meta.url), "utf8");
const migration = () => readFileSync(new URL("../migrations/0238_app_role_prep.sql", import.meta.url), "utf8");

const childTables = {
  bookings: "id text, user_id text, daycare_id text, child_id text",
  children: "id text, user_id text",
  child_care_people: "id text, child_id text",
  child_profile_access: "id text, child_id text",
  child_profile_shares: "daycare_id text, child_id text",
  child_pickup_checks: "id text, child_id text",
  immunization_files: "id text, child_id text, owner_user_id text",
  immunization_views: "id text, child_id text",
  care_medications: "id text, booking_id text, parent_user_id text, daycare_id text, child_id text",
  care_medication_logs: "id text, medication_id text, parent_user_id text, booking_id text, daycare_id text",
  attendance: "id text, booking_id text, parent_user_id text, daycare_id text",
  family_documents: "id text, user_id text",
  family_document_shares: "id text, document_id text",
};

const FAMILIES = ["ada", "lou"];

function rowFor(table, parent) {
  const child = `child-${parent}`;
  const id = `${table}-${parent}`;
  const booking = `bookings-${parent}`;
  switch (table) {
    case "bookings": return [id, parent, "centre", child];
    case "children": return [child, parent];
    case "child_profile_shares": return ["centre", child];
    case "immunization_files": return [id, child, parent];
    case "care_medications": return [id, booking, parent, "centre", child];
    case "care_medication_logs": return [id, `care_medications-${parent}`, parent, booking, "centre"];
    case "attendance": return [id, booking, parent, "centre"];
    case "family_documents": return [id, parent];
    case "family_document_shares": return [id, `family_documents-${parent}`];
    default: return [id, child];
  }
}

async function fixture({ withPolicies = true } = {}) {
  const pg = new PGlite();
  for (const [table, columns] of Object.entries(childTables)) {
    await pg.exec(`create table public.${table} (${columns})`);
    for (const parent of FAMILIES) {
      const row = rowFor(table, parent);
      const parameters = row.map((_, i) => `$${i + 1}`).join(", ");
      await pg.query(`insert into public.${table} values (${parameters})`, row);
    }
  }
  await pg.exec("create table public.profiles (id text primary key, user_id text, role text)");
  await pg.exec("create table public.daycares (id text primary key, name text)");
  await pg.exec("create table public.messages (id text primary key, conversation_id text, sender text, body text)");
  await pg.exec("insert into public.daycares values ('centre', 'Centre')");
  await pg.exec("insert into public.messages values ('m1', 'c1', 'parent', 'hello')");
  if (withPolicies) {
    await pg.exec(rlsFile("001_child_family_role.sql"));
    await pg.exec(rlsFile("002_child_family_policies.sql"));
  }
  return pg;
}

async function asApp(pg, userId, fn) {
  return pg.transaction(async (tx) => {
    await tx.exec("set local role kidease_app");
    if (userId != null) await tx.query("select set_config('app.user_id', $1, true)", [userId]);
    return fn(tx);
  });
}

test("0238 text: no login, no password, no bypass, no forced row security, no URL change", () => {
  const sql = migration().toLowerCase();
  const code = sql.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
  assert.match(code, /create role kidease_app/);
  assert.match(code, /nologin/);
  assert.match(code, /nobypassrls/);
  assert.doesNotMatch(code, /force row level security/);
  assert.doesNotMatch(code, /\bpassword\b/);
  assert.doesNotMatch(code, /alter role/);
  assert.doesNotMatch(code, /\bwith\s+login\b|\blogin\s+password/);
  assert.doesNotMatch(code, /(?<!no)bypassrls/);
  assert.doesNotMatch(code, /owner to/);
  assert.doesNotMatch(code, /revoke /);
  assert.doesNotMatch(code, /database_url/);
  assert.doesNotMatch(code, /drop /);
});

test("as kidease_app, each of the 13 policies shows one family only and never the other", async (t) => {
  const pg = await fixture();
  t.after(() => pg.close());
  await pg.exec(migration());

  const role = await pg.query(
    "select rolcanlogin, rolbypassrls, rolsuper, rolcreaterole from pg_roles where rolname = 'kidease_app'",
  );
  assert.deepEqual(role.rows[0], { rolcanlogin: false, rolbypassrls: false, rolsuper: false, rolcreaterole: false });
  const forced = await pg.query(`select count(*)::int as n from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relforcerowsecurity`);
  assert.equal(forced.rows[0].n, 0, "row security is not forced on any table");
  const policies = await pg.query(
    "select count(distinct tablename)::int as n from pg_policies where policyname = 'child_family_shadow_read'",
  );
  assert.equal(policies.rows[0].n, 13);

  for (const parent of FAMILIES) {
    const other = FAMILIES.find((name) => name !== parent);
    await asApp(pg, parent, async (tx) => {
      for (const table of Object.keys(childTables)) {
        const { rows } = await tx.query(`select * from public.${table}`);
        assert.equal(rows.length, 1, `${table}: ${parent} sees exactly their own row`);
        const text = JSON.stringify(rows);
        assert.ok(text.includes(parent), `${table}: the row is ${parent}'s`);
        assert.equal(text.includes(other), false, `${table}: ${parent} never sees ${other}`);
      }
      // A direct lookup of the other family's ids returns nothing.
      const crossChild = await tx.query("select id from public.children where id = $1", [`child-${other}`]);
      assert.equal(crossChild.rows.length, 0);
      const crossMeds = await tx.query("select id from public.care_medications where parent_user_id = $1", [other]);
      assert.equal(crossMeds.rows.length, 0);
      const crossDocs = await tx.query("select id from public.family_documents where user_id = $1", [other]);
      assert.equal(crossDocs.rows.length, 0);
    });
  }

  // No identity set, or an unknown one: nothing on any of the 13 tables.
  for (const who of [null, "", "stranger"]) {
    await asApp(pg, who, async (tx) => {
      for (const table of Object.keys(childTables)) {
        const { rows } = await tx.query(`select count(*)::int as n from public.${table}`);
        assert.equal(rows[0].n, 0, `${table}: context ${JSON.stringify(who)} sees nothing`);
      }
    });
  }

  // Context is transaction-local: it does not leak into the next transaction.
  await asApp(pg, "ada", async () => undefined);
  await asApp(pg, null, async (tx) => {
    const { rows } = await tx.query("select count(*)::int as n from public.children");
    assert.equal(rows[0].n, 0);
  });

  // There are no write policies yet, so writes as kidease_app are refused.
  for (const [statement, params] of [
    ["insert into public.children values ($1, $2)", ["child-new", "ada"]],
    ["insert into public.family_documents values ($1, $2)", ["doc-new", "ada"]],
  ]) {
    await assert.rejects(
      asApp(pg, "ada", (tx) => tx.query(statement, params)),
      /row-level security/,
    );
  }
  const update = await asApp(pg, "ada", (tx) => tx.query("update public.children set user_id = 'ada' where id = 'child-lou'"));
  assert.equal(update.affectedRows ?? 0, 0, "an update cannot reach another family's row");

  // Not under row security: ordinary tables still work for the new role.
  await asApp(pg, "ada", async (tx) => {
    const { rows } = await tx.query("select name from public.daycares where id = 'centre'");
    assert.equal(rows[0].name, "Centre");
    await tx.query("update public.messages set body = 'km1:x' where id = 'm1'");
  });

  // The current login (table owner, bypasses row security) still sees every family.
  for (const table of Object.keys(childTables)) {
    const { rows } = await pg.query(`select count(*)::int as n from public.${table}`);
    assert.equal(rows[0].n, 2, `${table}: owner unchanged`);
  }
});

test("0238 runs twice, and on a database without the #1152 policies", async (t) => {
  const pg = await fixture();
  t.after(() => pg.close());
  await pg.exec(migration());
  await pg.exec(migration());
  const members = await pg.query(`select m.inherit_option from pg_auth_members m
    join pg_roles g on g.oid = m.roleid join pg_roles r on r.oid = m.member
    where g.rolname = 'kidease_child_family_shadow' and r.rolname = 'kidease_app'`);
  assert.equal(members.rows.length, 1);
  assert.equal(members.rows[0].inherit_option, true);

  const bare = await fixture({ withPolicies: false });
  t.after(() => bare.close());
  await bare.exec(migration());
  const role = await bare.query("select rolbypassrls from pg_roles where rolname = 'kidease_app'");
  assert.equal(role.rows[0].rolbypassrls, false);
  // Row security was never enabled here, so the owner and the site are untouched.
  const { rows } = await bare.query("select count(*)::int as n from public.children");
  assert.equal(rows[0].n, 2);
});

test("the 0238 down script drops only kidease_app and keeps the policies and rows", async (t) => {
  const pg = await fixture();
  t.after(() => pg.close());
  await pg.exec(migration());
  const down = readFileSync(new URL("../migrations/down/0238_app_role_prep.sql", import.meta.url), "utf8");
  await pg.exec(down);
  await pg.exec(down);
  const gone = await pg.query("select count(*)::int as n from pg_roles where rolname = 'kidease_app'");
  assert.equal(gone.rows[0].n, 0);
  const shadow = await pg.query("select count(*)::int as n from pg_roles where rolname = 'kidease_child_family_shadow'");
  assert.equal(shadow.rows[0].n, 1);
  const policies = await pg.query("select count(*)::int as n from pg_policies where policyname = 'child_family_shadow_read'");
  assert.equal(policies.rows[0].n, 13);
  const { rows } = await pg.query("select count(*)::int as n from public.children");
  assert.equal(rows[0].n, 2);
});
