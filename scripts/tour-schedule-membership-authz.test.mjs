/**
 * Tour schedule writes must follow the centre calendar grant.
 *
 * setDaycareTimezone, saveTourWindows, and deleteTourWindow are the signed-in
 * server functions behind the tour desk. authMiddleware only resolves the
 * session user. These tests then run the real handlers against PGLite.
 *
 * A read-only member, and a staff login whose calendar grant is view or none,
 * must not move the centre clock, add a visit time, or delete a slot a parent
 * booked. A person who may edit one centre must not change another. The grant
 * has to be true on the same statement that writes: dropping it after the
 * handler has already looked the caller up must not leave a change behind.
 *
 * Owners, managers, and staff or lead logins with calendar edit keep the write
 * on their own centre. Read-only and calendar view may still list that centre.
 *
 * These tests fail while any active membership is treated as ownership.
 *
 * Run: node --experimental-strip-types --test scripts/tour-schedule-membership-authz.test.mjs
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
globalThis.__kideaseImportMetaEnv = { SSR: false, DEV: true };
await register(new URL("./test-alias-hook.mjs", import.meta.url), import.meta.url);

const centreRoles = await import("../src/lib/centre-roles.ts");
const staffPermissions = await import("../src/lib/staff-permissions.ts");
const calendar = await import("../src/lib/tour-calendar.ts");

const SLOT_DATE = "2027-06-15";
const BOOKED_START = "11:00";
const BOOKED_END = "11:30";
const OPEN_START = "10:00";
const OPEN_END = "10:30";
const EXTRA_START = "12:00";
const EXTRA_END = "12:30";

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

function compile(relativePath, modules) {
  const source = readFileSync(join(root, relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((id) => {
    assert.ok(Object.prototype.hasOwnProperty.call(modules, id), `unexpected import ${id} from ${relativePath}`);
    return modules[id];
  }, exports);
  return exports;
}

const pg = new PGlite();
let revokeUserId = null;

async function revoke(userId) {
  await pg.query(`delete from provider_daycares where user_id = $1`, [userId]);
  await pg.query(`update centre_members set status = 'revoked' where user_id = $1`, [userId]);
}

const sql = async (parts, ...params) => {
  const statement = parts.reduce((out, part, index) => out + (index ? `$${index}` : "") + part, "");
  if (revokeUserId && /^\s*(insert|update|delete)\b/i.test(statement)) {
    const userId = revokeUserId;
    revokeUserId = null;
    await revoke(userId);
  }
  return (await pg.query(statement, params)).rows;
};

function stamp(start, end, zone) {
  const draft = { date: SLOT_DATE, startTime: start, endTime: end, capacity: 1 };
  const startAt = calendar.windowStartAt(draft, zone);
  const endAt = calendar.windowEndAt(draft, zone);
  assert.ok(startAt && endAt);
  return { startAt: startAt.toISOString(), endAt: endAt.toISOString() };
}

const winnipegOpen = stamp(OPEN_START, OPEN_END, "America/Winnipeg");
const winnipegBooked = stamp(BOOKED_START, BOOKED_END, "America/Winnipeg");
const winnipegExtra = stamp(EXTRA_START, EXTRA_END, "America/Winnipeg");

await pg.exec(`
  create table daycares (
    id text primary key,
    name text,
    slug text,
    timezone text,
    province text,
    address text,
    city text,
    contact_email text
  );
  create table provider_daycares (user_id text not null, daycare_id text not null);
  create table centre_members (
    id text primary key,
    daycare_id text not null,
    user_id text not null,
    role text not null,
    status text not null,
    permission_preset text,
    permissions jsonb
  );
  create table tour_windows (
    id text primary key,
    daycare_id text not null,
    window_date date not null,
    start_time text not null,
    end_time text not null,
    capacity int not null,
    timezone text not null,
    start_at timestamptz not null,
    end_at timestamptz,
    updated_at timestamptz,
    unique (daycare_id, window_date, start_time)
  );
  create table tour_requests (
    id text primary key,
    conversation_id text,
    user_id text,
    daycare_id text,
    child_id text,
    child_name text,
    preferred_times text,
    parent_note text,
    status text,
    window_id text,
    parent_first_name text,
    parent_last_name text,
    parent_phone text,
    contact_email text,
    hold_expires_at timestamptz,
    created_at timestamptz default now()
  );
`);

async function seed() {
  revokeUserId = null;
  await pg.exec(`
    delete from tour_requests;
    delete from tour_windows;
    delete from centre_members;
    delete from provider_daycares;
    delete from daycares;
    insert into daycares (id, name, slug, timezone, province) values
      ('centre-a', 'Fixture Maple', 'fixture-maple', 'America/Winnipeg', 'MB'),
      ('centre-b', 'Fixture Cedar', 'fixture-cedar', 'America/Halifax', 'NS');
    insert into provider_daycares (user_id, daycare_id) values
      ('owner-a', 'centre-a'),
      ('owner-b', 'centre-b');
    insert into centre_members (id, daycare_id, user_id, role, status, permission_preset, permissions) values
      ('m-reader', 'centre-a', 'reader-a', 'read_only', 'active', null, null),
      ('m-owner-b', 'centre-b', 'owner-a', 'read_only', 'active', null, null),
      ('m-viewer', 'centre-a', 'viewer-a', 'staff', 'active', 'custom', '{"calendar":"view"}'::jsonb),
      ('m-blind', 'centre-a', 'blind-a', 'staff', 'active', 'custom', '{"calendar":"none"}'::jsonb),
      ('m-staff', 'centre-a', 'staff-a', 'staff', 'active', 'staff', null),
      ('m-lead', 'centre-a', 'lead-a', 'staff', 'active', 'lead', null),
      ('m-manager', 'centre-a', 'manager-a', 'manager', 'active', 'manager', null),
      ('m-revoked', 'centre-a', 'revoked-a', 'staff', 'revoked', 'staff', null);
    insert into tour_windows (id, daycare_id, window_date, start_time, end_time, capacity, timezone, start_at, end_at) values
      ('w-a', 'centre-a', '${SLOT_DATE}', '${OPEN_START}', '${OPEN_END}', 2, 'America/Winnipeg', '${winnipegOpen.startAt}', '${winnipegOpen.endAt}'),
      ('w-a-booked', 'centre-a', '${SLOT_DATE}', '${BOOKED_START}', '${BOOKED_END}', 1, 'America/Winnipeg', '${winnipegBooked.startAt}', '${winnipegBooked.endAt}'),
      ('w-a-extra', 'centre-a', '${SLOT_DATE}', '${EXTRA_START}', '${EXTRA_END}', 1, 'America/Winnipeg', '${winnipegExtra.startAt}', '${winnipegExtra.endAt}'),
      ('w-b', 'centre-b', '${SLOT_DATE}', '${OPEN_START}', '${OPEN_END}', 1, 'America/Halifax', '${stamp(OPEN_START, OPEN_END, "America/Halifax").startAt}', '${stamp(OPEN_START, OPEN_END, "America/Halifax").endAt}');
    insert into tour_requests (id, user_id, daycare_id, window_id, status, hold_expires_at) values
      ('tr-booked', 'parent-1', 'centre-a', 'w-a-booked', 'pending', now() + interval '2 days');
  `);
}

function iso(value) {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

async function snapshot() {
  const daycares = await pg.query(
    `select id, timezone from daycares order by id`,
  );
  const windows = await pg.query(
    `select id, daycare_id, window_date::text as window_date, start_time, end_time, capacity, timezone, start_at, end_at
     from tour_windows order by id`,
  );
  const requests = await pg.query(
    `select id, daycare_id, window_id, status from tour_requests order by id`,
  );
  return {
    daycares: daycares.rows,
    windows: windows.rows.map((row) => ({
      ...row,
      start_at: iso(row.start_at),
      end_at: iso(row.end_at),
    })),
    requests: requests.rows,
  };
}

const rolesStub = {
  resolveAdminAccess: async () => ({ ok: false, role: "parent", bootstrapped: false }),
};

const centreAccess = compile("src/lib/server/centre-access.ts", {
  "@/lib/access-control": { LISTING_NOT_YOURS: "Not your listing" },
  "@/lib/centre-roles": centreRoles,
  "@/lib/staff-permissions": staffPermissions,
  "@/lib/utils": { nid: (prefix) => `${prefix}-unused` },
  "@/lib/server/roles": rolesStub,
  "@/lib/server/second-factor": { healthAccessDecision: async () => ({ redact: true }) },
});

const threadAccess = compile("src/lib/server/thread-access.ts", {
  "@/lib/centre-roles": centreRoles,
  "@/lib/server/centre-access": centreAccess,
  "@/lib/server/roles": rolesStub,
  "@/lib/threads": { resolveThreadAccess: () => ({ canRead: false, canWrite: false, role: "none" }) },
  "@/lib/notification-routing": {
    recipientLocale: () => "en",
    selectCentreRecipients: () => [],
  },
  "@/lib/staff-permissions": staffPermissions,
});

let ids = 0;
const handlers = compile("src/lib/server/tour-calendar.ts", {
  "@tanstack/react-start": { createServerFn },
  "@/lib/db": { getSql: async () => sql },
  "@/lib/auth/middleware": { authMiddleware: { name: "authMiddleware" } },
  "@/lib/features": { tourCalendarEnabled: () => true },
  "@/lib/utils": { nid: (prefix) => `${prefix}-new-${++ids}` },
  "@/lib/catalog": { catalogByIdGet: async () => null },
  "@/lib/listing-visibility": { isAdminOnlyListing: () => false },
  "@/lib/parent-listing": {
    guestInfoUserId: (email) => `guest:${email}`,
    normalizeInfoContact: (contact) => ({ ok: true, ...contact }),
  },
  "@/lib/server/public-listing": { callerMayUseAdminOnlyListing: async () => false },
  "@/lib/qa-tour-access": { isQaTourCentre: () => false, qaTourEmailAllowed: () => false },
  "@/lib/server/seed": { upsertDaycare: async () => {} },
  "@/lib/server/actor-user": { resolveActorUserId: async () => null },
  "@/lib/server/parent-notice": { saveParentInAppNotice: async () => {} },
  "@/lib/server/provider-entitlements": { centreCanAcceptInquiry: async () => ({ ok: true }) },
  "@/lib/server/notify": {
    lookupUser: async () => ({ email: null, name: null }),
    notifyPlatform: async () => {},
    notifyThreadParty: async () => {},
  },
  "@/lib/server/thread-access": threadAccess,
  "@/lib/threads": {},
  "@/lib/tour-hold": { holdExpiresAtIso: () => "2027-06-16T00:00:00.000Z" },
  "@/lib/tour-calendar": calendar,
  "@/lib/message-crypto": { sealMessageBody: (body) => body },
});

function call(fn, userId, data) {
  return fn({ context: { userId }, data });
}

async function calendarEdit(userId, daycareId) {
  const decision = await centreAccess.explainStaffArea(sql, userId, daycareId, "calendar", "edit");
  return decision.ok === true;
}

async function calendarView(userId, daycareId) {
  const decision = await centreAccess.explainStaffArea(sql, userId, daycareId, "calendar", "view");
  return decision.ok === true;
}

async function refused(label, run) {
  const before = await snapshot();
  await assert.rejects(run(), label);
  assert.deepEqual(await snapshot(), before, label);
}

test("calendar edit grant matches the centre permission table", async () => {
  await seed();
  assert.equal(await calendarEdit("owner-a", "centre-a"), true);
  assert.equal(await calendarEdit("manager-a", "centre-a"), true);
  assert.equal(await calendarEdit("staff-a", "centre-a"), true);
  assert.equal(await calendarEdit("lead-a", "centre-a"), true);
  assert.equal(await calendarEdit("reader-a", "centre-a"), false);
  assert.equal(await calendarEdit("viewer-a", "centre-a"), false);
  assert.equal(await calendarEdit("blind-a", "centre-a"), false);
  assert.equal(await calendarEdit("revoked-a", "centre-a"), false);
  assert.equal(await calendarEdit("stranger", "centre-a"), false);
  assert.equal(await calendarEdit("owner-a", "centre-b"), false);
  assert.equal(await calendarEdit("staff-a", "centre-b"), false);
  assert.equal(await calendarView("reader-a", "centre-a"), true);
  assert.equal(await calendarView("viewer-a", "centre-a"), true);
  assert.equal(await calendarView("blind-a", "centre-a"), false);
});

test("read-only and under-granted staff cannot move the centre clock", async () => {
  await seed();
  for (const userId of ["reader-a", "viewer-a", "blind-a", "revoked-a", "stranger", "owner-b"]) {
    await refused(userId, () =>
      call(handlers.setDaycareTimezone, userId, { daycareId: "centre-a", timezone: "America/Vancouver" }),
    );
  }
  await refused("owner-a on centre-b", () =>
    call(handlers.setDaycareTimezone, "owner-a", { daycareId: "centre-b", timezone: "America/Vancouver" }),
  );
});

test("the owner timezone write rewrites only that centre's visit clocks", async () => {
  await seed();
  const before = await snapshot();
  const result = await call(handlers.setDaycareTimezone, "owner-a", {
    daycareId: "centre-a",
    timezone: "America/Vancouver",
  });
  assert.equal(result.ok, true);
  assert.equal(result.timezone, "America/Vancouver");
  const after = await snapshot();
  assert.equal(after.daycares.find((row) => row.id === "centre-a").timezone, "America/Vancouver");
  assert.deepEqual(
    after.daycares.find((row) => row.id === "centre-b"),
    before.daycares.find((row) => row.id === "centre-b"),
  );
  const expected = stamp(OPEN_START, OPEN_END, "America/Vancouver");
  const open = after.windows.find((row) => row.id === "w-a");
  assert.equal(open.timezone, "America/Vancouver");
  assert.equal(open.start_at, expected.startAt);
  assert.equal(open.end_at, expected.endAt);
  const booked = after.windows.find((row) => row.id === "w-a-booked");
  assert.equal(booked.start_at, stamp(BOOKED_START, BOOKED_END, "America/Vancouver").startAt);
  assert.deepEqual(
    after.windows.find((row) => row.id === "w-b"),
    before.windows.find((row) => row.id === "w-b"),
  );
  assert.deepEqual(after.requests, before.requests);
});

test("a grant that disappears before the clock update does not rewrite visit times", async () => {
  await seed();
  const before = await snapshot();
  revokeUserId = "owner-a";
  await assert.rejects(() =>
    call(handlers.setDaycareTimezone, "owner-a", { daycareId: "centre-a", timezone: "America/Vancouver" }),
  );
  assert.deepEqual(await snapshot(), before);
});

test("read-only and under-granted staff cannot add or rewrite visit slots", async () => {
  await seed();
  const write = (userId, daycareId) =>
    call(handlers.saveTourWindows, userId, {
      daycareId,
      date: SLOT_DATE,
      startTime: OPEN_START,
      endTime: OPEN_END,
      capacity: 9,
      repeatWeekly: true,
    });
  for (const userId of ["reader-a", "viewer-a", "blind-a", "revoked-a", "stranger"]) {
    await refused(userId, () => write(userId, "centre-a"));
  }
  await refused("staff-a on centre-b", () => write("staff-a", "centre-b"));
  await refused("owner-a on centre-b", () => write("owner-a", "centre-b"));
});

test("staff with calendar edit can post a visit time only on their centre", async () => {
  await seed();
  for (const userId of ["staff-a", "lead-a", "manager-a"]) {
    await seed();
    const before = await snapshot();
    const result = await call(handlers.saveTourWindows, userId, {
      daycareId: "centre-a",
      date: "2027-06-16",
      startTime: "15:00",
      endTime: "15:30",
      capacity: 3,
      repeatWeekly: false,
    });
    assert.equal(result.ok, true, userId);
    assert.equal(result.ids.length, 1, userId);
    const after = await snapshot();
    const added = after.windows.filter((row) => !before.windows.some((old) => old.id === row.id));
    assert.equal(added.length, 1, userId);
    assert.equal(added[0].daycare_id, "centre-a");
    assert.equal(added[0].capacity, 3);
    assert.deepEqual(
      after.windows.find((row) => row.id === "w-b"),
      before.windows.find((row) => row.id === "w-b"),
    );
    assert.deepEqual(after.requests, before.requests);
    assert.equal(after.daycares.find((row) => row.id === "centre-b").timezone, "America/Halifax");
  }
});

test("a grant that disappears before the visit insert does not create a slot", async () => {
  await seed();
  const before = await snapshot();
  revokeUserId = "staff-a";
  await assert.rejects(() =>
    call(handlers.saveTourWindows, "staff-a", {
      daycareId: "centre-a",
      date: "2027-06-16",
      startTime: "15:00",
      endTime: "15:30",
      capacity: 3,
    }),
  );
  assert.deepEqual(await snapshot(), before);
});

test("read-only and under-granted staff cannot delete a booked visit slot", async () => {
  await seed();
  for (const userId of ["reader-a", "viewer-a", "blind-a", "revoked-a", "stranger", "staff-b", "owner-b"]) {
    await refused(userId, () => call(handlers.deleteTourWindow, userId, { windowId: "w-a-booked" }));
  }
  await refused("staff-a on centre-b", () => call(handlers.deleteTourWindow, "staff-a", { windowId: "w-b" }));
  await refused("owner-a on centre-b", () => call(handlers.deleteTourWindow, "owner-a", { windowId: "w-b" }));
});

test("staff with calendar edit can remove a slot on their centre and the booked slot stays when it was not the one removed", async () => {
  await seed();
  const before = await snapshot();
  const result = await call(handlers.deleteTourWindow, "staff-a", { windowId: "w-a-extra" });
  assert.equal(result.ok, true);
  const after = await snapshot();
  assert.equal(after.windows.some((row) => row.id === "w-a-extra"), false);
  assert.ok(after.windows.some((row) => row.id === "w-a-booked"));
  assert.ok(after.windows.some((row) => row.id === "w-b"));
  assert.deepEqual(after.requests, before.requests);
  assert.deepEqual(after.daycares, before.daycares);
});

test("a grant that disappears before the delete does not remove the booked slot", async () => {
  await seed();
  const before = await snapshot();
  revokeUserId = "manager-a";
  await assert.rejects(() => call(handlers.deleteTourWindow, "manager-a", { windowId: "w-a-booked" }));
  assert.deepEqual(await snapshot(), before);
});

test("listing visit times follows calendar view, and a view does not include the other centre", async () => {
  await seed();
  for (const userId of ["reader-a", "viewer-a", "staff-a", "owner-a", "manager-a"]) {
    const listed = await call(handlers.listCentreTourWindows, userId, { daycareId: "centre-a" });
    assert.ok(listed.slots.length >= 1, userId);
    assert.ok(listed.slots.every((slot) => slot.daycareId === "centre-a"), userId);
    assert.equal(listed.slots.some((slot) => slot.id === "w-b"), false, userId);
  }
  const before = await snapshot();
  for (const userId of ["blind-a", "revoked-a", "stranger", "owner-b"]) {
    await assert.rejects(() => call(handlers.listCentreTourWindows, userId, { daycareId: "centre-a" }));
  }
  await assert.rejects(() => call(handlers.listCentreTourWindows, "reader-a", { daycareId: "centre-b" }));
  await assert.rejects(() => call(handlers.listCentreTourWindows, "staff-a", { daycareId: "centre-b" }));
  assert.deepEqual(await snapshot(), before);
});
