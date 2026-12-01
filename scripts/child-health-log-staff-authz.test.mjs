// Staff with the default children grant must not read enrolled health notes.
// Runs listChildHealthLog against in-memory Postgres. Fails while the log
// treats role staff as enough and skips the children grant and email-code decision.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { evaluateSameSiteRequest, resolveRequiredUserId } from "../src/lib/access-control.ts";
import { canReadChildHealth, healthLogFields } from "../src/lib/child-health-access.ts";
import { openHealth, sealHealth } from "../src/lib/child-health-crypto.ts";
import { SHARED_IMMUNIZATION_RECORDS_SQL } from "../src/lib/immunization-share.ts";
import { isTwoFactorVerifiedAny, signTwoFactorCookie } from "../src/lib/two-factor-cookie.ts";
import * as staffPermissions from "../src/lib/staff-permissions.ts";
import * as centreRoles from "../src/lib/centre-roles.ts";

const PLACEHOLDER_HEALTH_KEY = "00".repeat(32);
const PLACEHOLDER_STEP_UP = "placeholder-not-a-real-secret";

const DAYCARE_A = "daycare-a";
const DAYCARE_B = "daycare-b";
const DAYCARE_C = "daycare-c";
const DAYCARE_D = "daycare-d";
const DAYCARE_E = "daycare-e";

const STAFF = "user-staff";
const STAFF_JSON = "user-staff-json";
const STAFF_LEGACY = "user-staff-legacy";
const STAFF_CUSTOM = "user-staff-custom";
const STAFF_SPLIT = "user-staff-split";
const LEAD = "user-lead";
const LEAD_LOCKED = "user-lead-locked";
const MANAGER = "user-manager";
const OWNER = "user-owner";
const OWNER_LOCKED = "user-owner-locked";
const PARENT = "user-parent";
const PARENT_STAFF = "user-parent-staff";
const STRANGER = "user-stranger";

const CHILD_A = "child-a";
const CHILD_B = "child-b";
const CHILD_C = "child-c";
const CHILD_C_WAIT = "child-c-wait";
const CHILD_D = "child-d";
const CHILD_E = "child-e";
const CHILD_P = "child-parent";
const CHILD_PS = "child-parent-staff";

const NOTES = {
  [CHILD_A]: { allergy: "allergy-centre-a", med: "med-centre-a", shot: "shot-centre-a" },
  [CHILD_B]: { allergy: "allergy-centre-b", med: "med-centre-b", shot: "shot-centre-b" },
  [CHILD_C]: { allergy: "allergy-centre-c", med: "med-centre-c", shot: "shot-centre-c" },
  [CHILD_C_WAIT]: { allergy: "allergy-waitlist-c", med: "med-waitlist-c", shot: "shot-waitlist-c" },
  [CHILD_D]: { allergy: "allergy-centre-d", med: "med-centre-d", shot: "shot-centre-d" },
  [CHILD_E]: { allergy: "allergy-centre-e", med: "med-centre-e", shot: "shot-centre-e" },
  [CHILD_P]: { allergy: "allergy-own-parent", med: "med-own-parent", shot: "shot-own-parent" },
  [CHILD_PS]: { allergy: "allergy-own-staff", med: "med-own-staff", shot: "shot-own-staff" },
};

const verifiedUsers = new Set([STAFF, STAFF_JSON, STAFF_SPLIT, LEAD, MANAGER, OWNER, PARENT, PARENT_STAFF]);

function sessionUserId(userId) {
  assert.equal(
    evaluateSameSiteRequest({
      secFetchSite: "same-origin",
      secFetchDest: "empty",
      secFetchMode: "cors",
      method: "POST",
    }),
    "allow",
  );
  const decided = resolveRequiredUserId({
    authConfigured: true,
    databaseConfigured: true,
    sessionUserId: userId,
  });
  assert.equal(decided.ok, true);
  assert.equal(decided.userId, userId);
  return decided.userId;
}

function stepUpCookie(userId) {
  if (!verifiedUsers.has(userId)) return null;
  return signTwoFactorCookie(userId, Date.now() + 60_000, PLACEHOLDER_STEP_UP);
}

function createServerFn() {
  let validate = (input) => input;
  const builder = {
    middleware() {
      return builder;
    },
    validator(fn) {
      validate = fn;
      return builder;
    },
    handler(fn) {
      return async (context, input) => fn({ context, data: await validate(input) });
    },
  };
  return builder;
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
  const source = readFileSync(new URL(`../src/lib/server/${file}.ts`, import.meta.url), "utf8");
  const exports = {};
  const requireMod = (name) => {
    if (Object.hasOwn(modules, name)) return modules[name];
    throw new Error(`Unexpected import ${name} from ${file}`);
  };
  new Function("require", "exports", transpile(source))(requireMod, exports);
  return exports;
}

let pg;
let listChildHealthLog;
let healthAccessDecision;
let sealed;

function bindSql() {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values) => run(text, values ?? []);
  return sql;
}

async function readLog(userId) {
  const actor = sessionUserId(userId);
  try {
    const result = await listChildHealthLog({ userId: actor });
    return { refused: false, result };
  } catch (error) {
    return { refused: true, result: { rows: [] }, error };
  }
}

function rowFor(result, childId) {
  return (result.rows || []).find((row) => row.id === childId);
}

function expectHidden(outcome, childId) {
  const notes = NOTES[childId];
  const packed = JSON.stringify(outcome.result);
  assert.equal(outcome.result.rows.some((row) => row.id === childId), false, childId);
  for (const plain of [notes.allergy, notes.med, notes.shot]) {
    assert.equal(packed.includes(plain), false, plain);
  }
  for (const cipher of [sealed[childId].allergy, sealed[childId].med, sealed[childId].shot]) {
    assert.equal(packed.includes(cipher), false, "ciphertext");
  }
}

function expectShown(outcome, childId) {
  assert.equal(outcome.refused, false);
  const row = rowFor(outcome.result, childId);
  const notes = NOTES[childId];
  assert.ok(row, childId);
  assert.equal(row.allergies, notes.allergy);
  assert.equal(row.medications, notes.med);
  assert.equal(row.immunizationNote, notes.shot);
  const packed = JSON.stringify(outcome.result);
  for (const cipher of [sealed[childId].allergy, sealed[childId].med, sealed[childId].shot]) {
    assert.equal(packed.includes(cipher), false);
  }
}

test.before(async () => {
  process.env.CHILD_HEALTH_KEY = PLACEHOLDER_HEALTH_KEY;
  delete process.env.VERCEL_ENV;
  sealed = {};
  for (const [id, notes] of Object.entries(NOTES)) {
    sealed[id] = {
      allergy: sealHealth(notes.allergy),
      med: sealHealth(notes.med),
      shot: sealHealth(notes.shot),
    };
    assert.match(sealed[id].allergy, /^ke1:/);
    assert.equal(openHealth(sealed[id].allergy), notes.allergy);
  }

  pg = new PGlite();
  await pg.exec(`
    create table daycares (id text primary key, name text);
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (
      id text primary key,
      daycare_id text not null,
      user_id text not null,
      role text not null,
      status text not null,
      permission_preset text,
      permissions jsonb
    );
    create table children (
      id text primary key,
      user_id text not null,
      name text not null,
      immunization_status text,
      immunization_note text,
      allergies text,
      medications text
    );
    create table bookings (
      id text primary key,
      child_id text,
      daycare_id text,
      status text,
      user_id text
    );
    create table profiles (user_id text primary key, role text);
    create table child_profile_shares (child_id text, daycare_id text, shared int, primary key (child_id, daycare_id));
    create table second_factor_prefs (
      user_id text primary key,
      parent_opt_in boolean not null default false,
      provider_grace_started_at timestamptz
    );
    create table immunization_files (
      id text primary key,
      child_id text,
      owner_user_id text,
      daycare_id text,
      kind text
    );
    create table family_document_shares (
      id text primary key,
      document_id text,
      daycare_id text,
      revoked_at timestamptz
    );
    create table family_documents (
      id text primary key,
      user_id text,
      kind text
    );
  `);

  const insertChild = async (id, ownerId, name) => {
    await pg.query(
      `insert into children (id, user_id, name, immunization_status, immunization_note, allergies, medications)
       values ($1, $2, $3, 'saved', $4, $5, $6)`,
      [id, ownerId, name, sealed[id].shot, sealed[id].allergy, sealed[id].med],
    );
  };
  await insertChild(CHILD_A, "parent-a", "Child A");
  await insertChild(CHILD_B, "parent-b", "Child B");
  await insertChild(CHILD_C, "parent-c", "Child C");
  await insertChild(CHILD_C_WAIT, "parent-c", "Child Wait");
  await insertChild(CHILD_D, "parent-d", "Child D");
  await insertChild(CHILD_E, "parent-e", "Child E");
  await insertChild(CHILD_P, PARENT, "Own Child");
  await insertChild(CHILD_PS, PARENT_STAFF, "Staff Own Child");

  await pg.exec(`
    insert into daycares values
      ('${DAYCARE_A}', 'Centre A'),
      ('${DAYCARE_B}', 'Centre B'),
      ('${DAYCARE_C}', 'Centre C'),
      ('${DAYCARE_D}', 'Centre D'),
      ('${DAYCARE_E}', 'Centre E');
    insert into bookings values
      ('book-a', '${CHILD_A}', '${DAYCARE_A}', 'accepted', 'parent-a'),
      ('book-b', '${CHILD_B}', '${DAYCARE_B}', 'active', 'parent-b'),
      ('book-c', '${CHILD_C}', '${DAYCARE_C}', 'accepted', 'parent-c'),
      ('book-c-wait', '${CHILD_C_WAIT}', '${DAYCARE_C}', 'waitlist', 'parent-c'),
      ('book-d', '${CHILD_D}', '${DAYCARE_D}', 'accepted', 'parent-d'),
      ('book-e', '${CHILD_E}', '${DAYCARE_E}', 'active', 'parent-e');
    -- With #1207 the health log also needs the parent's share with that centre. Every
    -- booking here is shared, so the grant and the email code stay the only variables.
    insert into child_profile_shares (child_id, daycare_id, shared)
      select child_id, daycare_id, 1 from bookings;
  `);

  const noneGrants = JSON.stringify({
    bills: "none",
    messages: "none",
    children: "none",
    listing: "none",
    calendar: "none",
    schedule: "none",
    requests: "none",
    documents: "none",
  });
  const forgedEdit = JSON.stringify({ children: "edit", documents: "edit" });
  const member = async (id, daycareId, userId, role, status, preset, permissions) => {
    await pg.query(
      `insert into centre_members (id, daycare_id, user_id, role, status, permission_preset, permissions)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [id, daycareId, userId, role, status, preset, permissions],
    );
  };
  await member("m-staff", DAYCARE_A, STAFF, "staff", "active", "staff", forgedEdit);
  await member("m-json", DAYCARE_A, STAFF_JSON, "staff", "active", "staff", forgedEdit);
  await member("m-legacy", DAYCARE_A, STAFF_LEGACY, "staff", "active", null, null);
  await member("m-custom", DAYCARE_A, STAFF_CUSTOM, "staff", "active", "custom", noneGrants);
  await member("m-split-a", DAYCARE_A, STAFF_SPLIT, "staff", "active", "staff", null);
  await member("m-split-b", DAYCARE_B, STAFF_SPLIT, "staff", "active", "lead", null);
  await member("m-lead", DAYCARE_C, LEAD, "staff", "active", "lead", null);
  await member("m-lead-locked", DAYCARE_C, LEAD_LOCKED, "staff", "active", "lead", null);
  await member("m-manager", DAYCARE_D, MANAGER, "manager", "active", null, null);
  await member("m-parent-staff", DAYCARE_A, PARENT_STAFF, "staff", "active", "staff", null);
  await member("m-revoked", DAYCARE_C, "user-revoked", "staff", "revoked", "lead", null);

  await pg.query(`insert into provider_daycares (user_id, daycare_id) values ($1, $2), ($3, $2)`, [
    OWNER,
    DAYCARE_E,
    OWNER_LOCKED,
  ]);
  const lockedAt = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
  await pg.query(
    `insert into second_factor_prefs (user_id, parent_opt_in, provider_grace_started_at) values
      ($1, false, $2), ($3, false, $2)`,
    [LEAD_LOCKED, lockedAt, OWNER_LOCKED],
  );
  await pg.query(`insert into profiles (user_id, role) values ($1, 'provider')`, [STAFF]);

  const sql = bindSql();
  const twoFactor = {
    isCurrentUserTwoFactorVerified(userId) {
      return isTwoFactorVerifiedAny(userId, [stepUpCookie(userId)], PLACEHOLDER_STEP_UP);
    },
  };
  const modules = {
    "@tanstack/react-start": { createServerFn },
    "@/lib/auth/middleware": { authMiddleware: {} },
    "@/lib/db": { getSql: async () => sql },
    "@/lib/immunization-share": { SHARED_IMMUNIZATION_RECORDS_SQL },
    "@/lib/child-health-crypto": { openHealth, sealHealth },
    "@/lib/child-health-access": { canReadChildHealth, healthLogFields },
    "@/lib/staff-permissions": staffPermissions,
    "@/lib/centre-roles": centreRoles,
    "@/lib/utils": { nid: () => "id" },
    "@/lib/access-control": { LISTING_NOT_YOURS: "Not your listing" },
    "@/lib/server/roles": { resolveAdminAccess: async () => ({ ok: false, role: "provider" }) },
    "@/lib/second-factor-policy": await import("../src/lib/second-factor-policy.ts"),
    "@/lib/server/two-factor.server": twoFactor,
  };
  modules["@/lib/server/second-factor"] = load("second-factor", modules);
  modules["@/lib/server/centre-access"] = load("centre-access", modules);
  // Combined with #1207: the health log reuses the shared-enrolment rule from request-health.
  modules["@/lib/review-gate"] = await import("../src/lib/review-gate.ts");
  modules["@/lib/server/request-health"] = load("request-health", modules);
  listChildHealthLog = load("child-health-log", modules).listChildHealthLog;
  healthAccessDecision = modules["@/lib/server/second-factor"].healthAccessDecision;
});

test.after(async () => {
  delete process.env.CHILD_HEALTH_KEY;
  if (pg) await pg.close();
});

test("default staff preset cannot read enrolled allergy, medication, or immunization notes", async () => {
  const decision = await healthAccessDecision(STAFF, "provider");
  assert.equal(decision.redact, false);
  const outcome = await readLog(STAFF);
  expectHidden(outcome, CHILD_A);
  expectHidden(outcome, CHILD_B);
});

test("a staff preset ignores a permissions blob that says children edit", async () => {
  expectHidden(await readLog(STAFF_JSON), CHILD_A);
});

test("a staff role with no preset keeps the staff children grant of none", async () => {
  expectHidden(await readLog(STAFF_LEGACY), CHILD_A);
});

test("custom children none cannot read notes even when the email-code decision would not redact", async () => {
  const decision = await healthAccessDecision(STAFF_CUSTOM, "provider");
  assert.equal(decision.redact, false);
  expectHidden(await readLog(STAFF_CUSTOM), CHILD_A);
});

test("children view at one centre does not reveal a centre where the grant is none", async () => {
  const outcome = await readLog(STAFF_SPLIT);
  expectShown(outcome, CHILD_B);
  expectHidden(outcome, CHILD_A);
});

test("a lead with children view and a verified email code can read that centre's enrolled notes", async () => {
  const outcome = await readLog(LEAD);
  expectShown(outcome, CHILD_C);
  expectHidden(outcome, CHILD_C_WAIT);
  expectHidden(outcome, CHILD_A);
});

test("a lead with children view still gets no notes when the provider email code says redact", async () => {
  const decision = await healthAccessDecision(LEAD_LOCKED, "provider");
  assert.equal(decision.redact, true);
  const outcome = await readLog(LEAD_LOCKED);
  expectHidden(outcome, CHILD_C);
});

test("a manager with the manager grant and a verified email code can read enrolled notes", async () => {
  expectShown(await readLog(MANAGER), CHILD_D);
});

test("an owner with a verified email code can read enrolled notes", async () => {
  expectShown(await readLog(OWNER), CHILD_E);
});

test("an owner gets no notes when the provider email code says redact", async () => {
  const decision = await healthAccessDecision(OWNER_LOCKED, "provider");
  assert.equal(decision.redact, true);
  expectHidden(await readLog(OWNER_LOCKED), CHILD_E);
});

test("a parent still reads their own child when they have no centre membership", async () => {
  const outcome = await readLog(PARENT);
  expectShown(outcome, CHILD_P);
  expectHidden(outcome, CHILD_A);
});

test("a staff parent reads their own child and not another family's enrolled notes", async () => {
  const outcome = await readLog(PARENT_STAFF);
  expectShown(outcome, CHILD_PS);
  expectHidden(outcome, CHILD_A);
});

test("a signed-in person with no centre tie gets no enrolled notes", async () => {
  const outcome = await readLog(STRANGER);
  expectHidden(outcome, CHILD_A);
  expectHidden(outcome, CHILD_C);
});

test("a revoked lead membership does not keep children view", async () => {
  expectHidden(await readLog("user-revoked"), CHILD_C);
});
