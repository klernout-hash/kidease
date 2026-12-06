import { openHealth } from "../src/lib/child-health-crypto.ts";
/**
 * Staff grants on the daily care list and the monthly care view.
 *
 * These calls are the signed-in handlers behind listCareOps and getLicensedMonth.
 * authMiddleware only resolves the session user id. It does not grant children or bills.
 * The handlers then run their SQL on Postgres. This file does that against PGLite.
 *
 * A staff preset has children "none" and bills "none". The list must withhold
 * medication name, dose, instructions, dose logs, incident write-ups, and day-note
 * photos unless the caller has children view for that centre. Fee splits need bills
 * view for that centre. A parent still sees only their own enrolled child.
 * An owner still sees their centre. A grant at one centre does not cover another.
 *
 * The assertions fail while any active membership is enough to read those records.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DAY = "2026-09-15";
const MONTH = "2026-09";

globalThis.__kideaseImportMetaEnv = { SSR: false, DEV: true };
await register(new URL("./test-alias-hook.mjs", import.meta.url), import.meta.url);

const { scopeFromLinks } = await import("../src/lib/coparent.ts");
const { coparentEmailEnabled, coparentLinkEnabled } = await import("../src/lib/features.ts");
const centreAccess = await import("../src/lib/server/centre-access.ts");
const dailyCare = await import("../src/lib/daily-care.ts");
const licensedDay = await import("../src/lib/licensed-day.ts");
const careMonthBill = await import("../src/lib/care-month-bill.ts");
const invoiceReadModel = await import("../src/lib/invoice-read-model.ts");
const centreRoles = await import("../src/lib/centre-roles.ts");

const ADA = ["fixture-med-ada", "fixture-instructions-ada", "fixture-dose-ada", "fixture-incident-ada", "fixture-photo-ada", "1111", "2222"];
const BO = ["fixture-med-bo", "fixture-instructions-bo", "fixture-dose-bo", "fixture-incident-bo", "fixture-photo-bo", "3333", "4444"];
const CY = ["fixture-med-cy", "fixture-instructions-cy", "fixture-dose-cy", "fixture-incident-cy", "fixture-photo-cy", "5555", "6666"];
const DEE = ["fixture-med-dee", "fixture-instructions-dee", "fixture-dose-dee", "fixture-incident-dee", "fixture-photo-dee", "7777", "8888"];
const HEALTH = [...ADA, ...BO, ...CY, ...DEE].filter((item) => item.startsWith("fixture-"));
const AMOUNTS = ["1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888"];
const ADA_HEALTH = ADA.filter((item) => item.startsWith("fixture-"));
const BO_HEALTH = BO.filter((item) => item.startsWith("fixture-"));
const A_HEALTH = [...ADA_HEALTH, ...BO_HEALTH];
const A_AMOUNTS = ["1111", "2222", "3333", "4444"];
const ADA_AMOUNTS = ["1111", "2222"];
const DEE_HEALTH = DEE.filter((item) => item.startsWith("fixture-"));
const DEE_AMOUNTS = ["7777", "8888"];

function found(payload, needles) {
  const text = JSON.stringify(payload);
  return needles.filter((needle) => text.includes(needle));
}

function createServerFn() {
  const api = {
    validate: (input) => input,
    middleware() {
      return api;
    },
    validator(validate) {
      api.validate = validate;
      return api;
    },
    handler(fn) {
      return async (input) => fn({ context: input.context, data: api.validate(input.data) });
    },
  };
  return api;
}

function familyScopeFor(userId) {
  const enabled = coparentLinkEnabled() || coparentEmailEnabled();
  if (enabled) throw new Error("coparent flags are on; load the real family scope before trusting a parent bill id");
  return scopeFromLinks(userId, [], false);
}

const pg = new PGlite();
const sql = async (parts, ...params) => {
  const statement = parts.reduce((out, part, index) => out + (index ? `$${index}` : "") + part, "");
  return (await pg.query(statement, params)).rows;
};
sql.query = async (statement, params = []) => (await pg.query(statement, params)).rows;

await pg.exec(`
  create table daycares (id text primary key, name text, province text);
  create table provider_daycares (daycare_id text, user_id text);
  create table centre_members (
    id text,
    daycare_id text,
    user_id text,
    status text,
    role text,
    permission_preset text,
    permissions jsonb
  );
  create table bookings (
    id text primary key,
    daycare_id text,
    user_id text,
    status text,
    parent_name text,
    child_id text
  );
  create table children (id text primary key, user_id text, name text);
  create table "user" (id text primary key, name text, email text, "emailVerified" boolean);
  create table profiles (user_id text primary key, role text, display_name text, phone text, city text);
  create table account ("userId" text, "providerId" text);
  create table care_rooms (
    id text primary key,
    daycare_id text not null,
    name text not null,
    capacity int not null default 8,
    sort_order int not null default 0,
    archived_at timestamptz,
    age_group text
  );
  create table care_child_room_assignments (
    id text primary key,
    daycare_id text not null,
    room_id text not null,
    booking_id text,
    child_name text not null,
    parent_user_id text,
    assigned_by text not null
  );
  create table care_roster_assignments (
    id text primary key,
    daycare_id text not null,
    room_id text not null,
    staff_user_id text not null,
    staff_name text not null,
    day date not null,
    assigned_by text not null
  );
  create table care_medications (
    id text primary key,
    daycare_id text not null,
    booking_id text,
    conversation_id text,
    child_name text not null,
    parent_user_id text,
    name text not null,
    dosage text not null,
    instructions text not null default '',
    schedule_times jsonb not null default '[]'::jsonb,
    start_day date not null,
    end_day date,
    created_by text not null,
    archived_at timestamptz
  );
  create table care_medication_logs (
    id text primary key,
    medication_id text not null,
    daycare_id text not null,
    child_name text not null,
    parent_user_id text,
    day date not null,
    scheduled_time text not null,
    status text not null,
    notes text not null default '',
    given_by text not null,
    given_by_name text not null default '',
    created_at timestamptz not null default now()
  );
  create table care_incidents (
    id text primary key,
    daycare_id text not null,
    booking_id text,
    conversation_id text,
    child_name text not null,
    parent_user_id text,
    day date not null,
    occurred_at timestamptz not null,
    location text not null default '',
    kind text not null,
    description text not null,
    action_taken text not null default '',
    first_aid boolean not null default false,
    author_user_id text not null,
    author_name text not null default '',
    created_at timestamptz not null default now()
  );
  create table care_day_notes (
    id text primary key,
    daycare_id text not null,
    booking_id text,
    child_name text not null,
    day date not null,
    food text not null default '',
    nap text not null default '',
    incident text not null default '',
    photo text not null default '',
    author_user_id text not null
  );
  create table care_enrolment_splits (
    booking_id text primary key,
    daycare_id text not null,
    child_name text not null,
    parent_daily_cents int not null,
    program_daily_cents int not null,
    program_kind text not null,
    program_label text not null default ''
  );
  create table attendance (
    daycare_id text,
    booking_id text,
    child_name text,
    day date,
    status text,
    parent_user_id text
  );
  create table child_check_events (
    booking_id text,
    daycare_id text,
    local_day date,
    action text,
    parent_user_id text
  );

  insert into daycares values ('centre-a', 'Fixture Maple', 'MB'), ('centre-b', 'Fixture Cedar', 'MB');
  insert into provider_daycares values ('centre-a', 'owner-a');
  insert into centre_members values
    ('m-staff', 'centre-a', 'staff-both', 'active', 'staff', 'staff', null),
    ('m-staff-b', 'centre-b', 'staff-both', 'active', 'staff', 'staff', null),
    ('m-lead', 'centre-a', 'lead-a', 'active', 'staff', 'lead', null),
    ('m-bills', 'centre-a', 'bills-a', 'active', 'staff', 'custom', '{"bills":"view"}'::jsonb),
    ('m-manager', 'centre-a', 'manager-a', 'active', 'manager', 'manager', null),
    ('m-mixed-a', 'centre-a', 'mixed-ab', 'active', 'manager', 'manager', null),
    ('m-mixed-b', 'centre-b', 'mixed-ab', 'active', 'staff', 'staff', null),
    ('m-reader', 'centre-a', 'reader-a', 'active', 'read_only', null, null),
    ('m-parent-staff', 'centre-a', 'parent-staff', 'active', 'staff', 'staff', null),
    ('m-revoked', 'centre-a', 'revoked-a', 'revoked', 'staff', 'staff', null);
  insert into children values
    ('child-ada', 'parent-ada', 'Ada'),
    ('child-bo', 'parent-bo', 'Bo'),
    ('child-cy', 'parent-cy', 'Cy'),
    ('child-dee', 'parent-staff', 'Dee');
  insert into bookings values
    ('book-ada', 'centre-a', 'parent-ada', 'active', 'Ada Parent', 'child-ada'),
    ('book-bo', 'centre-a', 'parent-bo', 'active', 'Bo Parent', 'child-bo'),
    ('book-cy', 'centre-b', 'parent-cy', 'active', 'Cy Parent', 'child-cy'),
    ('book-dee', 'centre-a', 'parent-staff', 'active', 'Dee Parent', 'child-dee');
  insert into care_medications values
    ('med-ada', 'centre-a', 'book-ada', null, 'Ada', 'parent-ada', 'fixture-med-ada', '5 ml', 'fixture-instructions-ada', '["08:00"]'::jsonb, '${DAY}', null, 'owner-a', null),
    ('med-bo', 'centre-a', 'book-bo', null, 'Bo', 'parent-bo', 'fixture-med-bo', '2 ml', 'fixture-instructions-bo', '["09:00"]'::jsonb, '${DAY}', null, 'owner-a', null),
    ('med-cy', 'centre-b', 'book-cy', null, 'Cy', 'parent-cy', 'fixture-med-cy', '1 ml', 'fixture-instructions-cy', '["10:00"]'::jsonb, '${DAY}', null, 'owner-b', null),
    ('med-dee', 'centre-a', 'book-dee', null, 'Dee', 'parent-staff', 'fixture-med-dee', '4 ml', 'fixture-instructions-dee', '["11:00"]'::jsonb, '${DAY}', null, 'owner-a', null);
  insert into care_medication_logs values
    ('log-ada', 'med-ada', 'centre-a', 'Ada', 'parent-ada', '${DAY}', '08:00', 'given', 'fixture-dose-ada', 'owner-a', 'Owner', '${DAY}T15:00:00Z'),
    ('log-bo', 'med-bo', 'centre-a', 'Bo', 'parent-bo', '${DAY}', '09:00', 'given', 'fixture-dose-bo', 'owner-a', 'Owner', '${DAY}T15:01:00Z'),
    ('log-cy', 'med-cy', 'centre-b', 'Cy', 'parent-cy', '${DAY}', '10:00', 'given', 'fixture-dose-cy', 'owner-b', 'Owner', '${DAY}T15:02:00Z'),
    ('log-dee', 'med-dee', 'centre-a', 'Dee', 'parent-staff', '${DAY}', '11:00', 'given', 'fixture-dose-dee', 'owner-a', 'Owner', '${DAY}T15:03:00Z');
  insert into care_incidents values
    ('inc-ada', 'centre-a', 'book-ada', null, 'Ada', 'parent-ada', '${DAY}', '${DAY}T15:00:00Z', 'yard', 'fall', 'fixture-incident-ada', '', false, 'owner-a', 'Owner', '${DAY}T15:00:00Z'),
    ('inc-bo', 'centre-a', 'book-bo', null, 'Bo', 'parent-bo', '${DAY}', '${DAY}T15:01:00Z', 'yard', 'fall', 'fixture-incident-bo', '', false, 'owner-a', 'Owner', '${DAY}T15:01:00Z'),
    ('inc-cy', 'centre-b', 'book-cy', null, 'Cy', 'parent-cy', '${DAY}', '${DAY}T15:02:00Z', 'yard', 'fall', 'fixture-incident-cy', '', false, 'owner-b', 'Owner', '${DAY}T15:02:00Z'),
    ('inc-dee', 'centre-a', 'book-dee', null, 'Dee', 'parent-staff', '${DAY}', '${DAY}T15:03:00Z', 'yard', 'fall', 'fixture-incident-dee', '', false, 'owner-a', 'Owner', '${DAY}T15:03:00Z');
  insert into care_day_notes values
    ('note-ada', 'centre-a', 'book-ada', 'Ada', '${DAY}', '', '', '', 'fixture-photo-ada', 'owner-a'),
    ('note-bo', 'centre-a', 'book-bo', 'Bo', '${DAY}', '', '', '', 'fixture-photo-bo', 'owner-a'),
    ('note-cy', 'centre-b', 'book-cy', 'Cy', '${DAY}', '', '', '', 'fixture-photo-cy', 'owner-b'),
    ('note-dee', 'centre-a', 'book-dee', 'Dee', '${DAY}', '', '', '', 'fixture-photo-dee', 'owner-a');
  insert into care_enrolment_splits values
    ('book-ada', 'centre-a', 'Ada', 1111, 2222, 'cwelcc', 'Fixture program'),
    ('book-bo', 'centre-a', 'Bo', 3333, 4444, 'cwelcc', 'Fixture program'),
    ('book-cy', 'centre-b', 'Cy', 5555, 6666, 'cwelcc', 'Fixture program'),
    ('book-dee', 'centre-a', 'Dee', 7777, 8888, 'cwelcc', 'Fixture program');
`);

let compiled = ts.transpileModule(readFileSync(join(root, "src/lib/server/care-ops.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
compiled = compiled.replaceAll("import.meta.env.SSR", "true");
assert.match(compiled, /require\("\.\/runtime-schema"\)/);
assert.match(compiled, /require\("\.\/coparent"\)/);
assert.match(compiled, /require\("\.\/centre-access"\)/);
const modules = {
  "@tanstack/react-start": { createServerFn },
  "@/lib/db": { getSql: async () => sql },
  "@/lib/auth/middleware": { authMiddleware: { name: "authMiddleware" } },
  "@/lib/centre-roles": centreRoles,
  "@/lib/server/centre-access": centreAccess,
  "@/lib/daily-care": dailyCare,
  "@/lib/child-health-crypto": { openHealth },
  "@/lib/features": { dailyLogsEnabled: () => false },
  "@/lib/utils": { nid: () => "unused" },
  "@/lib/invoice-read-model": invoiceReadModel,
  "@/lib/care-month-bill": careMonthBill,
  "@/lib/licensed-day": licensedDay,
  "./centre-access": centreAccess,
  "./daily-care": {
    insertCareStatusMessage: async () => false,
    loadEnrolledBooking: async () => null,
    requireEnrolledBooking: async () => {
      throw new Error("read path must not require a booking write");
    },
  },
  "./notify": {
    lookupUser: async () => ({ name: "Unused", email: null }),
  },
  "./runtime-schema": {
    ensureCareOps: async () => undefined,
  },
  "./coparent": { familyScopeFor },
};
const handlers = {};
new Function("require", "exports", compiled)((id) => {
  assert.ok(Object.prototype.hasOwnProperty.call(modules, id), `unexpected import ${id}`);
  return modules[id];
}, handlers);

async function listCare(userId, data) {
  return handlers.listCareOps({ context: { userId }, data });
}

async function monthCare(userId, data) {
  return handlers.getLicensedMonth({ context: { userId }, data });
}

test("owner and manager still receive health records and fee splits for their centre", async () => {
  for (const userId of ["owner-a", "manager-a"]) {
    const listed = await listCare(userId, { daycareId: "centre-a", day: DAY });
    assert.deepEqual(found(listed, [...A_HEALTH, ...DEE_HEALTH]).sort(), [...A_HEALTH, ...DEE_HEALTH].sort(), userId);
    assert.deepEqual(found(listed, [...A_AMOUNTS, ...DEE_AMOUNTS]).sort(), [...A_AMOUNTS, ...DEE_AMOUNTS].sort(), userId);
    assert.deepEqual(found(listed, CY), [], userId);
    const month = await monthCare(userId, { daycareId: "centre-a", month: MONTH });
    assert.deepEqual(found(month, [...A_AMOUNTS, ...DEE_AMOUNTS]).sort(), [...A_AMOUNTS, ...DEE_AMOUNTS].sort(), userId);
    assert.deepEqual(found(month, ["5555", "6666"]), [], userId);
  }
});

test("children view without bills view returns health records and withholds fee splits", async () => {
  for (const userId of ["lead-a", "reader-a"]) {
    const listed = await listCare(userId, { daycareId: "centre-a", day: DAY });
    const open = await listCare(userId, { day: DAY });
    for (const payload of [listed, open]) {
      assert.deepEqual(found(payload, [...A_HEALTH, ...DEE_HEALTH]).sort(), [...A_HEALTH, ...DEE_HEALTH].sort(), userId);
      assert.deepEqual(found(payload, [...A_AMOUNTS, ...DEE_AMOUNTS, ...CY]), [], userId);
    }
    const month = await monthCare(userId, { daycareId: "centre-a", month: MONTH });
    const monthOpen = await monthCare(userId, { month: MONTH });
    assert.deepEqual(found(month, [...A_AMOUNTS, ...DEE_AMOUNTS]), [], userId);
    assert.deepEqual(found(monthOpen, [...A_AMOUNTS, ...DEE_AMOUNTS, "5555", "6666"]), [], userId);
  }
});

test("bills view without children view returns fee splits and withholds health records", async () => {
  const listed = await listCare("bills-a", { daycareId: "centre-a", day: DAY });
  const open = await listCare("bills-a", { day: DAY });
  for (const payload of [listed, open]) {
    assert.deepEqual(found(payload, [...A_AMOUNTS, ...DEE_AMOUNTS]).sort(), [...A_AMOUNTS, ...DEE_AMOUNTS].sort());
    assert.deepEqual(found(payload, [...A_HEALTH, ...DEE_HEALTH, ...CY]), []);
  }
  const month = await monthCare("bills-a", { daycareId: "centre-a", month: MONTH });
  assert.deepEqual(found(month, [...A_AMOUNTS, ...DEE_AMOUNTS]).sort(), [...A_AMOUNTS, ...DEE_AMOUNTS].sort());
  assert.deepEqual(found(month, ["5555", "6666"]), []);
});

test("staff preset cannot read health records or fee splits, including when the daycare id is omitted", async () => {
  const listed = await listCare("staff-both", { daycareId: "centre-a", day: DAY });
  const other = await listCare("staff-both", { daycareId: "centre-b", day: DAY });
  const open = await listCare("staff-both", { day: DAY });
  for (const payload of [listed, other, open]) {
    assert.deepEqual(found(payload, [...HEALTH, ...AMOUNTS]), []);
  }
  const monthA = await monthCare("staff-both", { daycareId: "centre-a", month: MONTH });
  const monthB = await monthCare("staff-both", { daycareId: "centre-b", month: MONTH });
  const monthOpen = await monthCare("staff-both", { month: MONTH });
  for (const payload of [monthA, monthB, monthOpen]) {
    assert.deepEqual(found(payload, AMOUNTS), []);
  }
});

test("a grant at one centre does not authorize the other centre on the same call", async () => {
  const listed = await listCare("mixed-ab", { daycareId: "centre-b", day: DAY });
  const open = await listCare("mixed-ab", { day: DAY });
  assert.deepEqual(found(listed, [...HEALTH, ...AMOUNTS]), []);
  assert.deepEqual(found(open, [...A_HEALTH, ...DEE_HEALTH]).sort(), [...A_HEALTH, ...DEE_HEALTH].sort());
  assert.deepEqual(found(open, [...A_AMOUNTS, ...DEE_AMOUNTS]).sort(), [...A_AMOUNTS, ...DEE_AMOUNTS].sort());
  assert.deepEqual(found(open, CY), []);
  const monthB = await monthCare("mixed-ab", { daycareId: "centre-b", month: MONTH });
  const monthOpen = await monthCare("mixed-ab", { month: MONTH });
  assert.deepEqual(found(monthB, AMOUNTS), []);
  assert.deepEqual(found(monthOpen, [...A_AMOUNTS, ...DEE_AMOUNTS]).sort(), [...A_AMOUNTS, ...DEE_AMOUNTS].sort());
  assert.deepEqual(found(monthOpen, ["5555", "6666"]), []);
});

test("a parent sees only their enrolled child, even with a staff preset at that centre", async () => {
  const cases = [
    ["parent-ada", ADA, ADA_AMOUNTS, [...BO, ...CY, ...DEE]],
    ["parent-staff", DEE, DEE_AMOUNTS, [...ADA, ...BO, ...CY]],
  ];
  for (const [userId, own, ownAmounts, others] of cases) {
    const listed = await listCare(userId, { daycareId: "centre-a", day: DAY });
    const open = await listCare(userId, { day: DAY });
    for (const payload of [listed, open]) {
      assert.deepEqual(found(payload, own).sort(), [...own].sort(), userId);
      assert.deepEqual(found(payload, others), [], userId);
    }
    const month = await monthCare(userId, { daycareId: "centre-a", month: MONTH });
    const monthOpen = await monthCare(userId, { month: MONTH });
    const otherAmounts = AMOUNTS.filter((amount) => !ownAmounts.includes(amount));
    for (const payload of [month, monthOpen]) {
      assert.deepEqual(found(payload, ownAmounts).sort(), [...ownAmounts].sort(), userId);
      assert.deepEqual(found(payload, otherAmounts), [], userId);
    }
  }
});

test("a revoked membership and a stranger receive none of the care records", async () => {
  for (const userId of ["revoked-a", "stranger"]) {
    const listed = await listCare(userId, { daycareId: "centre-a", day: DAY });
    const open = await listCare(userId, { day: DAY });
    const month = await monthCare(userId, { month: MONTH });
    for (const payload of [listed, open, month]) {
      assert.deepEqual(found(payload, [...HEALTH, ...AMOUNTS]), [], userId);
    }
  }
});

test.after(async () => {
  await pg.close();
});
