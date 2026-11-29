/**
 * kidease_app is a future login. These checks use PGlite only.
 * They show the current owner still has parent, provider, staff, and admin
 * access, and that the new role would hide the 13 child and family tables.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const sqlFile = (name) => readFileSync(new URL(`../migrations-rls/${name}`, import.meta.url), "utf8");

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

async function count(db, table) {
  const { rows } = await db.query(`select count(*)::int as n from public.${table}`);
  return rows[0].n;
}

test("the migration text does not change the live login or force row security", () => {
  const sql = sqlFile("003_app_role.sql").toLowerCase();
  assert.match(sql, /create role kidease_app/);
  assert.match(sql, /nobypassrls/);
  assert.match(sql, /nologin/);
  assert.doesNotMatch(sql, /force row level security/);
  assert.doesNotMatch(sql, /alter role/);
  assert.doesNotMatch(sql, /revoke /);
  assert.doesNotMatch(sql, /owner to/);
  assert.doesNotMatch(sql, /database_url/);
  assert.match(sqlFile("APP_ROLE.md"), /DATABASE_URL_APP/);
  assert.match(sqlFile("APP_ROLE.md"), /would break/);
});

test("owner access stays, and kidease_app cannot see child rows yet", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  for (const [table, columns] of Object.entries(childTables)) {
    await pg.exec(`create table public.${table} (${columns})`);
    for (const parent of ["ada", "lou"]) {
      const row = rowFor(table, parent);
      const parameters = row.map((_, i) => `$${i + 1}`).join(", ");
      await pg.query(`insert into public.${table} values (${parameters})`, row);
    }
  }
  await pg.exec("create table public.profiles (id text primary key, user_id text, role text)");
  await pg.query("insert into public.profiles values ($1, $2, $3), ($4, $5, $6)", [
    "p-ada", "ada", "parent", "p-staff", "sam", "provider",
  ]);

  for (const name of ["001_child_family_role.sql", "002_child_family_policies.sql", "003_app_role.sql"]) {
    await pg.exec(sqlFile(name));
  }
  await pg.exec(sqlFile("003_app_role.sql"));

  const role = await pg.query(`select rolcanlogin, rolbypassrls, rolsuper from pg_roles where rolname = 'kidease_app'`);
  assert.deepEqual(role.rows[0], { rolcanlogin: false, rolbypassrls: false, rolsuper: false });
  const forced = await pg.query(`select count(*)::int as n from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relforcerowsecurity`);
  assert.equal(forced.rows[0].n, 0);

  // Current login (table owner, bypasses row security): parent, provider, staff, admin.
  assert.equal(await count(pg, "children"), 2);
  await pg.exec("update public.children set user_id = user_id");
  await pg.query("insert into public.child_pickup_checks values ($1, $2)", ["pickup-staff", "child-ada"]);
  await pg.query(
    "insert into public.care_medications values ($1, $2, $3, $4, $5)",
    ["med-staff", "bookings-ada", "ada", "centre", "child-ada"],
  );
  const adminView = await pg.query("select user_id from public.children order by user_id");
  assert.deepEqual(adminView.rows.map((row) => row.user_id), ["ada", "lou"]);

  await pg.transaction(async (tx) => {
    await tx.exec("set local role kidease_child_family_shadow");
    await tx.query("select set_config('app.user_id', $1, true)", ["ada"]);
    assert.equal(await count(tx, "children"), 1);
  });

  await pg.transaction(async (tx) => {
    await tx.exec("set local role kidease_app");
    await tx.query("select set_config('app.user_id', $1, true)", ["ada"]);
    assert.equal(await count(tx, "children"), 0, "parent context does not open a policy for kidease_app");
    assert.equal(await count(tx, "bookings"), 0);
    assert.equal(await count(tx, "care_medications"), 0);
    assert.equal(await count(tx, "attendance"), 0);
    assert.equal(await count(tx, "family_documents"), 0);
    const profiles = await tx.query("select role from public.profiles where user_id = $1", ["sam"]);
    assert.equal(profiles.rows[0].role, "provider");
    await tx.query("insert into public.profiles values ($1, $2, $3)", ["p-admin", "ada-admin", "admin"]);
  });
  for (const statement of [
    ["insert into public.children values ($1, $2)", ["child-new", "ada"]],
    ["insert into public.child_pickup_checks values ($1, $2)", ["pickup-new", "child-ada"]],
  ]) {
    await assert.rejects(
      pg.transaction(async (tx) => {
        await tx.exec("set local role kidease_app");
        await tx.query("select set_config('app.user_id', $1, true)", ["ada"]);
        await tx.query(statement[0], statement[1]);
      }),
      /row-level security/,
    );
  }

  assert.equal(await count(pg, "children"), 2, "owner still has both children");
  assert.equal(await count(pg, "profiles"), 3, "non-child write from the new role committed");

  await pg.exec(sqlFile("rollback_003.sql"));
  const gone = await pg.query("select count(*)::int as n from pg_roles where rolname = 'kidease_app'");
  assert.equal(gone.rows[0].n, 0);
  const policies = await pg.query("select count(*)::int as n from pg_policies where policyname = 'child_family_shadow_read'");
  assert.equal(policies.rows[0].n, 13);
  assert.equal(await count(pg, "children"), 2);
  await pg.transaction(async (tx) => {
    await tx.exec("set local role kidease_child_family_shadow");
    await tx.query("select set_config('app.user_id', $1, true)", ["lou"]);
    assert.equal(await count(tx, "children"), 1);
  });
  await pg.exec(sqlFile("rollback_003.sql"));
});
