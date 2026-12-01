/**
 * Notice-period authorization.
 *
 * A centre's withdrawal notice is money settings: it decides the earliest last
 * day a parent can give. In live mode that last day frees a published spot and
 * drafts the family's final bill.
 *
 * These tests are the spec. They fail while staff, read-only, or a manager
 * without a bills edit grant can upsert daycare_notice_terms. They pass when
 * only the owner of that same centre, or a manager of that same centre whose
 * grants include bills edit, can change it — and a refusal writes nothing.
 *
 * Run: node --experimental-strip-types --test scripts/withdrawal-notice-authorization.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";
import { evaluateSameSiteRequest, resolveRequiredUserId } from "../src/lib/access-control.ts";
import { LISTING_NOT_YOURS } from "../src/lib/access-control.ts";
import * as centreRoles from "../src/lib/centre-roles.ts";
import { evaluateFeatureFlag } from "../src/lib/flags.ts";
import * as pipeline from "../src/lib/pipeline-features.ts";
import { guardPrivatePath, navRoleForSession } from "../src/lib/role-access.ts";
import * as staffPermissions from "../src/lib/staff-permissions.ts";
import * as stripeMethods from "../src/lib/stripe-methods.ts";
import * as connectPayments from "../src/lib/connect-payments.ts";
import * as templates from "../src/lib/notification-templates.ts";
import * as wiringCommon from "../src/lib/wiring/common.ts";
import * as wiringWithdrawal from "../src/lib/wiring/withdrawal.ts";

const NORTH = "centre-north";
const SOUTH = "centre-south";
const OWNER = "user-owner";
const OTHER_OWNER = "user-owner-south";
const STAFF = "user-staff";
const LEAD = "user-lead";
const READER = "user-reader";
const MANAGER = "user-manager";
const MANAGER_VIEW = "user-manager-view";
const STAFF_BILLS = "user-staff-bills";
const READER_BILLS = "user-reader-bills";
const CROSS = "user-cross";
const SPLIT = "user-split";
const PARENT = "user-parent";
const STRANGER = "user-stranger";
const REVOKED = "user-revoked";
const REQUESTED = "2026-12-01";
const NEXT_DAY = "2026-12-02";

const savedEnv = {};
const ids = [];
let seq = 0;
let pg;
let sql;
let api;
let gov;
const waitlist = [];

function serverSource(file) {
  return readFileSync(new URL(`../src/lib/server/${file}.ts`, import.meta.url), "utf8")
    .replaceAll("import.meta.env?.SSR", "false")
    .replaceAll("import.meta.env.SSR", "false");
}

function transpile(source) {
  return ts
    .transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    })
    .outputText.replace(/import\((['"])([^'"]+)\1\)/g, "Promise.resolve(require($1$2$1))");
}

function load(file, modules) {
  const exports = {};
  const requireMod = (name) => {
    if (modules[name]) return modules[name];
    throw new Error(`Unexpected import ${name} from ${file}`);
  };
  new Function("require", "exports", transpile(serverSource(file)))(requireMod, exports);
  return exports;
}

function createServerFn() {
  // @tanstack/start-client-core 1.170.39 execValidator calls a function
  // validator with the raw input on the server. The server fn middleware then
  // runs the handler with that data and the middleware context.
  let validate = (value) => value;
  const api = {
    middleware() {
      return api;
    },
    validator(fn) {
      validate = fn;
      return api;
    },
    handler(fn) {
      return async (input = {}) => fn({ context: input.context, data: await validate(input.data) });
    },
  };
  return api;
}

function bindSql() {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values) => run(text, values ?? []);
}

async function sessionUser(userId) {
  // Same-origin POST from the notice page. authMiddleware calls this before
  // the handler and does not look at the centre role.
  const site = evaluateSameSiteRequest({
    secFetchSite: "same-origin",
    secFetchDest: "empty",
    secFetchMode: "cors",
    method: "POST",
  });
  if (site !== "allow") throw new Error("same-site blocked");
  const decided = resolveRequiredUserId({
    authConfigured: true,
    databaseConfigured: true,
    sessionUserId: userId,
  });
  if (!decided.ok) throw new Error(decided.error);
  await gov.rejectGovernmentOnPrivateApi(decided.userId);
  return decided.userId;
}

async function call(fn, userId, data) {
  const id = await sessionUser(userId);
  return fn({ context: { userId: id }, data });
}

async function attempt(fn, userId, data) {
  try {
    return { threw: false, result: await call(fn, userId, data) };
  } catch (error) {
    return { threw: true, error };
  }
}

async function member(userId, daycareId, role, preset, permissions) {
  await pg.query(
    `insert into centre_members (user_id, daycare_id, role, status, permission_preset, permissions)
     values ($1, $2, $3, 'active', $4, $5::jsonb)`,
    [userId, daycareId, role, preset, permissions ? JSON.stringify(permissions) : null],
  );
}

async function setNotice(daycareId, days) {
  await pg.query(
    `insert into daycare_notice_terms (daycare_id, notice_days) values ($1, $2)
     on conflict (daycare_id) do update set notice_days = excluded.notice_days, updated_at = now()`,
    [daycareId, days],
  );
}

function isoDay(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value || "").slice(0, 10);
}

async function snapshot() {
  const terms = await sql`select daycare_id, notice_days from daycare_notice_terms order by daycare_id`;
  const spots = await sql`select id, spots_preschool from daycares order by id`;
  const drafts = await sql`select daycare_id, status, parent_user_id, amount_cents from invoices order by daycare_id`;
  const withdrawals = await sql`select daycare_id, parent_user_id, last_day, space_freed from withdrawals order by daycare_id`;
  const days = Object.fromEntries(terms.map((row) => [row.daycare_id, Number(row.notice_days)]));
  const open = Object.fromEntries(spots.map((row) => [row.id, Number(row.spots_preschool)]));
  return {
    days,
    open,
    drafts: drafts.map((row) => ({
      daycareId: row.daycare_id,
      status: row.status,
      parentUserId: row.parent_user_id,
      amountCents: Number(row.amount_cents),
    })),
    withdrawals: withdrawals.map((row) => ({
      daycareId: row.daycare_id,
      parentUserId: row.parent_user_id,
      lastDay: isoDay(row.last_day),
      spaceFreed: Number(row.space_freed),
    })),
  };
}

function bills(level) {
  return {
    bills: level,
    messages: "none",
    children: "none",
    listing: "none",
    calendar: "none",
    schedule: "none",
    requests: "none",
    documents: "none",
  };
}

async function save(userId, daycareId, noticeDays) {
  return attempt(api.saveNoticePeriod, userId, { daycareId, noticeDays });
}

async function withdraw(userId, daycareId, lastDay) {
  return attempt(api.requestWithdrawal, userId, {
    daycareId,
    ageGroup: "preschool",
    requestedOn: REQUESTED,
    lastDay,
    reason: "",
  });
}

before(async () => {
  for (const key of ["FEATURE_WITHDRAWAL", "FEATURE_WITHDRAWAL_LIVE", "VITE_FEATURE_WITHDRAWAL", "VITE_FEATURE_WITHDRAWAL_LIVE"]) {
    savedEnv[key] = process.env[key];
  }
  process.env.FEATURE_WITHDRAWAL = "1";
  process.env.FEATURE_WITHDRAWAL_LIVE = "1";
  delete process.env.VITE_FEATURE_WITHDRAWAL;
  delete process.env.VITE_FEATURE_WITHDRAWAL_LIVE;
  // Co-parent linking is off, so familyScopeFor returns the caller unchanged
  // and does not read coparent_links. The stub below matches that branch.
  assert.equal(evaluateFeatureFlag("FEATURE_COPARENT_LINK"), false);
  assert.equal(evaluateFeatureFlag("FEATURE_COPARENT_EMAIL"), false);
  assert.equal(wiringWithdrawal.withdrawalEnabled(), true);
  assert.equal(wiringWithdrawal.withdrawalMode(), "live");

  pg = new PGlite();
  await pg.exec(`
    create table daycares (
      id text primary key,
      name text,
      province text,
      spots_updated_at timestamptz,
      infant_monthly int,
      toddler_monthly int,
      preschool_monthly int,
      spots_infant int,
      spots_toddler int,
      spots_preschool int
    );
    create table "user" (id text primary key, name text, email text);
    create table profiles (user_id text primary key, role text);
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (
      user_id text,
      daycare_id text,
      role text,
      status text,
      permission_preset text,
      permissions jsonb
    );
    create table children (id text primary key, name text);
    create table bookings (
      id text primary key,
      daycare_id text,
      user_id text,
      status text,
      age_group text,
      child_id text,
      created_at timestamptz
    );
    create table daycare_notice_terms (
      daycare_id text primary key,
      notice_days int not null,
      updated_at timestamptz not null default now(),
      check (notice_days between 1 and 90)
    );
    create table withdrawals (
      id text primary key,
      daycare_id text not null,
      parent_user_id text not null,
      age_group text,
      requested_on date not null,
      last_day date not null,
      invoice_id text,
      space_freed int not null default 0,
      created_at timestamptz not null default now()
    );
    create table invoices (
      id text primary key,
      number text,
      parent_user_id text,
      daycare_id text,
      period text,
      status text,
      currency text,
      subtotal int,
      platform_fee int,
      total int,
      amount_cents int,
      platform_fee_cents int,
      net_cents int,
      issued_by text,
      memo text,
      created_by text
    );
    create table wiring_notices (
      id text primary key,
      feature text,
      user_id text,
      channel text,
      mode text,
      body text,
      created_at timestamptz not null default now()
    );
  `);
  const people = [
    [OWNER, "North Owner"],
    [OTHER_OWNER, "South Owner"],
    [STAFF, "Floor Staff"],
    [LEAD, "Floor Lead"],
    [READER, "Read Only"],
    [MANAGER, "Centre Manager"],
    [MANAGER_VIEW, "View Bills"],
    [STAFF_BILLS, "Staff With Bills"],
    [READER_BILLS, "Reader With Bills"],
    [CROSS, "Owner And Staff"],
    [SPLIT, "Manager And Staff"],
    [PARENT, "Parent Ada"],
    [STRANGER, "Stranger"],
    [REVOKED, "Former Staff"],
  ];
  for (const [id, name] of people) {
    await pg.query(`insert into "user" (id, name, email) values ($1, $2, $3)`, [id, name, `${id}@example.test`]);
    await pg.query(`insert into profiles (user_id, role) values ($1, 'parent')`, [id]);
  }
  await pg.query(`insert into children (id, name) values ('child-1', 'Ada Child')`);
  await pg.query(
    `insert into daycares (
      id, name, province, spots_updated_at, infant_monthly, toddler_monthly, preschool_monthly,
      spots_infant, spots_toddler, spots_preschool
    ) values
      ($1, 'North Centre', 'MB', '2026-11-01T00:00:00Z', 800, 900, 1200, 1, 1, 4),
      ($2, 'South Centre', 'MB', '2026-11-01T00:00:00Z', 800, 900, 1200, 1, 1, 4)`,
    [NORTH, SOUTH],
  );
  await pg.query(`insert into provider_daycares (user_id, daycare_id) values ($1, $2), ($3, $4)`, [
    OWNER,
    NORTH,
    OTHER_OWNER,
    SOUTH,
  ]);
  bindSql();
  const modules = {
    "@tanstack/react-start": { createServerFn },
    "@/lib/db": { getSql: async () => sql },
    "@/lib/auth/middleware": { authMiddleware: {} },
    "@/lib/access-control": { LISTING_NOT_YOURS },
    "@/lib/centre-roles": centreRoles,
    "@/lib/staff-permissions": staffPermissions,
    "@/lib/pipeline-features": pipeline,
    "@/lib/stripe-methods": stripeMethods,
    "@/lib/connect-payments": connectPayments,
    "@/lib/notification-templates": templates,
    "@/lib/wiring/common": wiringCommon,
    "@/lib/wiring/withdrawal": wiringWithdrawal,
    "@/lib/utils": { nid: (prefix) => `${prefix}-unused` },
    // Non-operator sessions are not admins (roles.ts returns ok: false).
    "@/lib/server/roles": {
      resolveAdminAccess: async () => ({ ok: false, role: "parent", bootstrapped: false }),
    },
    "@/lib/server/wiring/runtime": {
      newId(prefix) {
        seq += 1;
        const id = `${prefix}-test-${seq}`;
        ids.push(id);
        return id;
      },
      async daycareUserIds(daycareId) {
        const rows = await sql`
          select user_id from provider_daycares where daycare_id = ${daycareId}
          union
          select user_id from centre_members
          where daycare_id = ${daycareId} and status = 'active' and role in ('owner', 'manager')
        `;
        return [...new Set(rows.map((row) => row.user_id).filter(Boolean))];
      },
      async deliverNotice(input) {
        return { mode: input.mode, channels: ["in_app"] };
      },
    },
    "@/lib/server/coparent": {
      async familyScopeFor(userId) {
        return { actorId: userId, dataUserId: userId, access: "owner", canWrite: true, linked: false };
      },
    },
    "@/lib/server/area-waitlist-job": {
      queueAreaWaitlistMatch(daycareId) {
        waitlist.push(daycareId);
      },
    },
    "@/lib/gov/access": {},
    "@/lib/gov/http-isolation": {},
  };
  modules["@/lib/server/centre-access"] = load("centre-access", modules);
  gov = load("gov-guard.server", modules);
  api = load("wiring/withdrawal", modules);
});

after(async () => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await pg?.close();
});

beforeEach(async () => {
  waitlist.length = 0;
  await pg.exec(`
    delete from withdrawals;
    delete from invoices;
    delete from daycare_notice_terms;
    delete from centre_members;
    delete from bookings;
    update daycares set spots_preschool = 4, spots_updated_at = '2026-11-01T00:00:00Z', preschool_monthly = 1200;
  `);
  await pg.query(
    `insert into bookings (id, daycare_id, user_id, status, age_group, child_id, created_at)
     values ('bk-north', $1, $2, 'active', 'preschool', 'child-1', '2026-10-01T00:00:00Z')`,
    [NORTH, PARENT],
  );
  await setNotice(NORTH, 30);
  await setNotice(SOUTH, 30);
});

describe("withdrawal notice period authorization", { concurrency: 1 }, () => {
  test("an active staff login can open the provider notice page", () => {
    const role = navRoleForSession({ role: "parent", ownsCentre: false, activeMember: true });
    assert.equal(role, "provider");
    assert.deepEqual(guardPrivatePath({ pathname: "/provider/withdrawal", signedIn: true, role }), { kind: "allow" });
  });

  test("the owner of that centre can set the notice, and a one-day last day frees only that centre's spot and drafts the bill", async () => {
    const saved = await save(OWNER, NORTH, 1);
    assert.equal(saved.threw, false);
    assert.deepEqual(saved.result, { ok: true });
    const parent = await withdraw(PARENT, NORTH, NEXT_DAY);
    assert.equal(parent.threw, false, parent.error && parent.error.stack);
    assert.equal(parent.result.ok, true);
    assert.equal(parent.result.mode, "live");
    assert.equal(parent.result.plan.freeSpace, true);
    assert.equal(parent.result.plan.invoiceCents, 120000);
    const state = await snapshot();
    assert.equal(state.days[NORTH], 1);
    assert.equal(state.days[SOUTH], 30);
    assert.equal(state.open[NORTH], 5);
    assert.equal(state.open[SOUTH], 4);
    assert.deepEqual(state.drafts, [{ daycareId: NORTH, status: "draft", parentUserId: PARENT, amountCents: 120000 }]);
    assert.equal(state.withdrawals.length, 1);
    assert.equal(state.withdrawals[0].spaceFreed, 1);
    assert.deepEqual(waitlist, [NORTH]);
  });

  test("a manager of that centre with bills edit can change the notice", async () => {
    await member(MANAGER, NORTH, "manager", "manager", null);
    const saved = await save(MANAGER, NORTH, 21);
    assert.equal(saved.threw, false);
    assert.deepEqual(saved.result, { ok: true });
    const state = await snapshot();
    assert.equal(state.days[NORTH], 21);
    assert.equal(state.days[SOUTH], 30);
    assert.equal(state.open[NORTH], 4);
    assert.deepEqual(state.drafts, []);
  });

  test("a manager whose role is manager and whose preset is empty keeps the manager bills grant", async () => {
    await member(MANAGER, NORTH, "manager", null, null);
    const saved = await save(MANAGER, NORTH, 10);
    assert.equal(saved.threw, false);
    assert.deepEqual(saved.result, { ok: true });
    assert.equal((await snapshot()).days[NORTH], 10);
  });

  test("staff cannot shorten the notice, so a one-day last day does not free a spot or draft a bill", async () => {
    await member(STAFF, NORTH, "staff", null, null);
    const saved = await save(STAFF, NORTH, 1);
    const parent = await withdraw(PARENT, NORTH, NEXT_DAY);
    const state = await snapshot();
    assert.deepEqual(
      {
        saveAccepted: saved.result?.ok === true,
        parentAccepted: parent.result?.ok === true,
        days: state.days[NORTH],
        south: state.days[SOUTH],
        spots: state.open[NORTH],
        drafts: state.drafts,
        withdrawals: state.withdrawals,
      },
      {
        saveAccepted: false,
        parentAccepted: false,
        days: 30,
        south: 30,
        spots: 4,
        drafts: [],
        withdrawals: [],
      },
    );
  });

  test("staff cannot lengthen the notice either", async () => {
    await member(STAFF, NORTH, "staff", "staff", null);
    const saved = await save(STAFF, NORTH, 90);
    const state = await snapshot();
    assert.notEqual(saved.result?.ok, true);
    assert.equal(state.days[NORTH], 30);
    assert.equal(state.open[NORTH], 4);
    assert.deepEqual(state.drafts, []);
  });

  test("a lead preset is staff and cannot change the notice", async () => {
    await member(LEAD, NORTH, "staff", "lead", null);
    const saved = await save(LEAD, NORTH, 1);
    assert.notEqual(saved.result?.ok, true);
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("a read-only member cannot change the notice", async () => {
    await member(READER, NORTH, "read_only", null, null);
    const saved = await save(READER, NORTH, 1);
    const state = await snapshot();
    assert.notEqual(saved.result?.ok, true);
    assert.equal(state.days[NORTH], 30);
    assert.equal(state.open[NORTH], 4);
    assert.deepEqual(state.drafts, []);
    assert.deepEqual(state.withdrawals, []);
  });

  test("a staff member with an explicit bills edit grant still cannot change the notice", async () => {
    await member(STAFF_BILLS, NORTH, "staff", "custom", bills("edit"));
    const saved = await save(STAFF_BILLS, NORTH, 1);
    assert.notEqual(saved.result?.ok, true);
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("a read-only member with an explicit bills edit grant still cannot change the notice", async () => {
    await member(READER_BILLS, NORTH, "read_only", "custom", bills("edit"));
    const saved = await save(READER_BILLS, NORTH, 90);
    assert.notEqual(saved.result?.ok, true);
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("a manager with bills view cannot change the notice", async () => {
    await member(MANAGER_VIEW, NORTH, "manager", "custom", bills("view"));
    const saved = await save(MANAGER_VIEW, NORTH, 1);
    const parent = await withdraw(PARENT, NORTH, NEXT_DAY);
    const state = await snapshot();
    assert.notEqual(saved.result?.ok, true);
    assert.notEqual(parent.result?.ok, true);
    assert.equal(state.days[NORTH], 30);
    assert.equal(state.open[NORTH], 4);
    assert.deepEqual(state.drafts, []);
  });

  test("a manager with no bills grant cannot change the notice", async () => {
    await member(MANAGER_VIEW, NORTH, "manager", "custom", bills("none"));
    const saved = await save(MANAGER_VIEW, NORTH, 7);
    assert.notEqual(saved.result?.ok, true);
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("the centre that is written is the centre that was authorized", async () => {
    await pg.query(`insert into provider_daycares (user_id, daycare_id) values ($1, $2)`, [CROSS, NORTH]);
    await member(CROSS, SOUTH, "staff", "staff", null);
    const south = await save(CROSS, SOUTH, 1);
    const north = await save(CROSS, NORTH, 7);
    const state = await snapshot();
    assert.notEqual(south.result?.ok, true);
    assert.equal(south.threw || south.result?.ok === false, true);
    assert.deepEqual(north.result, { ok: true });
    assert.equal(state.days[SOUTH], 30);
    assert.equal(state.days[NORTH], 7);
    assert.equal(state.open[SOUTH], 4);
    assert.deepEqual(state.drafts, []);
  });

  test("bills edit at one centre does not authorize a staff centre", async () => {
    await member(SPLIT, NORTH, "manager", "manager", null);
    await member(SPLIT, SOUTH, "staff", null, null);
    const south = await save(SPLIT, SOUTH, 1);
    const north = await save(SPLIT, NORTH, 12);
    const state = await snapshot();
    assert.notEqual(south.result?.ok, true);
    assert.deepEqual(north.result, { ok: true });
    assert.equal(state.days[SOUTH], 30);
    assert.equal(state.days[NORTH], 12);
  });

  test("a revoked membership cannot change the notice", async () => {
    await pg.query(
      `insert into centre_members (user_id, daycare_id, role, status, permission_preset, permissions)
       values ($1, $2, 'manager', 'revoked', 'manager', null)`,
      [REVOKED, NORTH],
    );
    const saved = await save(REVOKED, NORTH, 1);
    assert.notEqual(saved.result?.ok, true);
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("a signed-in person with no centre cannot change the notice", async () => {
    const saved = await save(STRANGER, NORTH, 1);
    assert.notEqual(saved.result?.ok, true);
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("a refused save does not insert a notice row for an unknown centre", async () => {
    await member(STAFF, NORTH, "staff", null, null);
    const saved = await save(STAFF, "centre-missing", 1);
    const rows = await sql`select daycare_id from daycare_notice_terms where daycare_id = ${"centre-missing"}`;
    assert.notEqual(saved.result?.ok, true);
    assert.deepEqual(rows, []);
  });

  test("days outside 1 to 90 do not write, including for the owner", async () => {
    for (const noticeDays of [0, 91, 1.5, Number.NaN]) {
      const saved = await save(OWNER, NORTH, noticeDays);
      assert.notEqual(saved.result?.ok, true, String(noticeDays));
    }
    assert.equal((await snapshot()).days[NORTH], 30);
  });

  test("the feature flag off refuses the save before any write", async () => {
    await member(STAFF, NORTH, "staff", null, null);
    const previous = process.env.FEATURE_WITHDRAWAL;
    const previousVite = process.env.VITE_FEATURE_WITHDRAWAL;
    delete process.env.FEATURE_WITHDRAWAL;
    delete process.env.VITE_FEATURE_WITHDRAWAL;
    try {
      assert.equal(wiringWithdrawal.withdrawalEnabled(), false);
      const saved = await save(STAFF, NORTH, 1);
      assert.deepEqual(saved.result, { ok: false, error: "off" });
      assert.equal((await snapshot()).days[NORTH], 30);
    } finally {
      process.env.FEATURE_WITHDRAWAL = previous;
      if (previousVite === undefined) delete process.env.VITE_FEATURE_WITHDRAWAL;
      else process.env.VITE_FEATURE_WITHDRAWAL = previousVite;
    }
  });
});
