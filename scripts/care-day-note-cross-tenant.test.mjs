// Cross-tenant day notes: listCareOps must not return another centre's food,
// nap, incident, or photo just because the child name matches.
// These tests fail while that name match is unconstrained.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after, before } from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { evaluateSameSiteRequest, resolveRequiredUserId } from "../src/lib/access-control.ts";
import * as centreRoles from "../src/lib/centre-roles.ts";
import * as careMonthBill from "../src/lib/care-month-bill.ts";
import * as invoiceReadModel from "../src/lib/invoice-read-model.ts";
import * as dailyCare from "../src/lib/daily-care.ts";
import * as features from "../src/lib/features.ts";
import * as licensedDay from "../src/lib/licensed-day.ts";
import * as privateMedia from "../src/lib/private-media.ts";
import * as privatePhotoFeed from "../src/lib/private-photo-feed.ts";
import * as staffPermissions from "../src/lib/staff-permissions.ts";
import * as utils from "../src/lib/utils.ts";
import * as accessControl from "../src/lib/access-control.ts";

const PARENT = "parent-emma";
const OTHER_PARENT = "parent-other-emma";
const STAFF = "staff-other";
const OWN = "centre-own";
const OTHER = "centre-other";
const THIRD = "centre-third";
const CHILD = "child-emma";
const OTHER_CHILD = "child-other-emma";
const BOOKING = "booking-emma";
const OTHER_BOOKING = "booking-other-emma";
const THIRD_BOOKING = "booking-third-emma";
const SHARED_NAME = "Emma";
const OTHER_NAME = "Noah";
const DAY = "2026-11-27";
const OTHER_DAY = "2026-11-26";

const OWN_NOTE = {
  food: "Own centre apples",
  nap: "Own centre nap from 13:00 to 14:00",
  incident: "Own centre bumped a shelf",
  photo: "/photos/own-centre-emma.jpg",
};
const OTHER_NOTE = {
  food: "Other centre oatmeal",
  nap: "Other centre nap from 12:30 to 14:30",
  incident: "Other centre scraped a knee on the playground",
  photo: "/photos/other-centre-emma.jpg",
};
const THIRD_NOTE = {
  food: "Third centre rice",
  nap: "Third centre nap from 13:15 to 14:15",
  incident: "Third centre bit a lip at lunch",
  photo: "/photos/third-centre-emma.jpg",
};
const NOAH_NOTE = {
  food: "Other centre Noah pasta",
  nap: "Other centre Noah nap",
  incident: "Other centre Noah splinter",
  photo: "/photos/other-centre-noah.jpg",
};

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
    const serverName = name.startsWith("./") ? `@/lib/server/${name.slice(2)}` : "";
    if (serverName && modules[serverName]) return modules[serverName];
    throw new Error(`Unexpected import ${name} from ${file}`);
  };
  new Function("require", "exports", transpile(serverSource(file)))(requireMod, exports);
  return exports;
}

function createServerFn() {
  // @tanstack/react-start createServerFn runs the validator, then the handler
  // with the middleware context. authMiddleware puts the session user id on
  // context before this handler runs (src/lib/auth/middleware.ts).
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

function signedInParent(userId) {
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

let pg;
let sql;
let api;
const dayNoteLog = { queries: 0, errors: [] };

function bindSql() {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = async (text, values) => {
    if (String(text).includes("from care_day_notes")) {
      dayNoteLog.queries += 1;
      try {
        return await run(text, values ?? []);
      } catch (error) {
        dayNoteLog.errors.push(error);
        throw error;
      }
    }
    return run(text, values ?? []);
  };
}

before(async () => {
  pg = new PGlite();
  await pg.exec(`
    create table daycares (id text primary key, name text, province text);
    create table "user" (id text primary key, name text, email text);
    create table profiles (user_id text primary key, role text);
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (
      user_id text, daycare_id text, role text, status text,
      permission_preset text, permissions jsonb
    );
    create table children (id text primary key, user_id text, name text);
    create table bookings (
      id text primary key, daycare_id text, user_id text, status text,
      conversation_id text, child_id text, parent_name text
    );
    create table care_rooms (
      id text primary key, daycare_id text, name text, capacity int, age_group text,
      sort_order int, archived_at timestamptz
    );
    create table care_child_room_assignments (
      id text, daycare_id text, room_id text, booking_id text, child_name text,
      parent_user_id text, assigned_by text
    );
    create table care_roster_assignments (
      id text, daycare_id text, room_id text, staff_user_id text, staff_name text,
      day date, assigned_by text
    );
    create table care_medications (
      id text primary key, daycare_id text not null, booking_id text, conversation_id text,
      child_id text, child_name text not null, parent_user_id text, name text not null,
      dosage text not null, instructions text not null default '', schedule_times jsonb not null,
      start_day date not null, end_day date, created_by text not null, archived_at timestamptz,
      created_at timestamptz not null default now()
    );
    create table care_medication_logs (
      id text primary key, medication_id text not null, daycare_id text not null,
      booking_id text, conversation_id text, child_name text not null, parent_user_id text,
      day date not null, scheduled_time text not null, status text not null,
      notes text not null default '', given_by text not null, given_by_name text not null default '',
      created_at timestamptz not null default now()
    );
    create table care_incidents (
      id text primary key, daycare_id text, booking_id text, conversation_id text,
      child_name text, parent_user_id text, day date, occurred_at timestamptz, location text,
      kind text, description text, action_taken text, first_aid boolean, author_name text,
      author_user_id text, created_at timestamptz not null default now()
    );
    create table care_day_notes (
      id text primary key, daycare_id text not null, booking_id text, child_name text not null,
      day date not null, food text not null default '', nap text not null default '',
      incident text not null default '', photo text not null default '',
      author_user_id text not null, updated_at timestamptz not null default now()
    );
    create unique index care_day_notes_child_day on care_day_notes (daycare_id, child_name, day);
    create table care_enrolment_splits (
      booking_id text, daycare_id text, child_name text, parent_daily_cents int,
      program_daily_cents int, program_kind text, program_label text
    );
  `);
  bindSql();
  const modules = {
    "@tanstack/react-start": { createServerFn },
    "@/lib/db": { getSql: async () => sql },
    "@/lib/auth/middleware": { authMiddleware: {} },
    "@/lib/centre-roles": centreRoles,
    "@/lib/staff-permissions": staffPermissions,
    "@/lib/access-control": accessControl,
    "@/lib/features": features,
    "@/lib/utils": utils,
    "@/lib/daily-care": dailyCare,
    "@/lib/licensed-day": licensedDay,
    "@/lib/private-media": privateMedia,
    "@/lib/private-photo-feed": privatePhotoFeed,
    "@/lib/invoice-read-model": invoiceReadModel,
    "@/lib/care-month-bill": careMonthBill,
    "@/lib/server/notify": {
      lookupUser: async () => {
        throw new Error("day note read must not look up a user");
      },
    },
    "@/lib/server/daily-care": {
      insertCareStatusMessage: async () => {
        throw new Error("day note read must not send a message");
      },
      loadEnrolledBooking: async () => {
        throw new Error("day note read must not load a booking through the journal module");
      },
    },
  };
  modules["@/lib/server/centre-access"] = load("centre-access", modules);
  api = load("care-ops", modules);
});

after(async () => {
  await pg.close();
});

async function reset() {
  dayNoteLog.queries = 0;
  dayNoteLog.errors = [];
  await pg.exec(`
    truncate care_day_notes, care_enrolment_splits, care_medication_logs, care_medications,
      care_incidents, care_child_room_assignments, care_roster_assignments, care_rooms,
      bookings, children, centre_members, provider_daycares, profiles, "user", daycares;
  `);
  await pg.query(
    `insert into daycares (id, name, province) values ($1, 'Own Centre', 'ON'), ($2, 'Other Centre', 'ON'), ($3, 'Third Centre', 'BC')`,
    [OWN, OTHER, THIRD],
  );
  await pg.query(
    `insert into "user" (id, name, email) values
      ($1, 'Emma Parent', 'emma.parent@example.invalid'),
      ($2, 'Other Parent', 'other.parent@example.invalid'),
      ($3, 'Other Staff', 'other.staff@example.invalid')`,
    [PARENT, OTHER_PARENT, STAFF],
  );
  await pg.query(`insert into profiles (user_id, role) values ($1, 'parent'), ($2, 'parent'), ($3, 'provider')`, [
    PARENT,
    OTHER_PARENT,
    STAFF,
  ]);
  await pg.query(
    `insert into centre_members (user_id, daycare_id, role, status) values ($1, $2, 'staff', 'active')`,
    [STAFF, OTHER],
  );
}

async function insertBooking({ id, daycareId, userId, status, childId, parentName }) {
  await pg.query(
    `insert into bookings (id, daycare_id, user_id, status, conversation_id, child_id, parent_name)
     values ($1, $2, $3, $4, null, $5, $6)`,
    [id, daycareId, userId, status, childId, parentName],
  );
}

async function insertChild(id, userId, name) {
  await pg.query(`insert into children (id, user_id, name) values ($1, $2, $3)`, [id, userId, name]);
}

async function insertNote({ id, daycareId, bookingId, childName, day, note }) {
  await pg.query(
    `insert into care_day_notes (
      id, daycare_id, booking_id, child_name, day, food, nap, incident, photo, author_user_id
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, daycareId, bookingId, childName, day, note.food, note.nap, note.incident, note.photo, STAFF],
  );
}

async function noteCount() {
  const rows = await pg.query(`select count(*)::int as n from care_day_notes`);
  return Number(rows.rows[0].n);
}

async function parentCare(data) {
  const before = dayNoteLog.queries;
  const countBefore = await noteCount();
  const payload = await api.listCareOps({
    context: { userId: signedInParent(PARENT) },
    data,
  });
  assert.ok(dayNoteLog.queries > before, "listCareOps did not query care_day_notes");
  assert.deepEqual(dayNoteLog.errors, []);
  assert.equal(await noteCount(), countBefore);
  return payload;
}

function notesFor(payload, daycareId) {
  return payload.dayNotes.filter((note) => note.daycareId === daycareId);
}

function paintedNote(payload, attendance) {
  // Same lookup the care desk uses for the row it draws.
  return payload.dayNotes.find((note) => note.daycareId === attendance.daycareId && note.childName === attendance.childName) ?? null;
}

test("a parent care request without a daycare id keeps another centre's same-name note out", async () => {
  await reset();
  await insertChild(CHILD, PARENT, SHARED_NAME);
  await insertChild(OTHER_CHILD, OTHER_PARENT, SHARED_NAME);
  await insertBooking({
    id: BOOKING,
    daycareId: OWN,
    userId: PARENT,
    status: "accepted",
    childId: CHILD,
    parentName: "Emma Parent",
  });
  await insertBooking({
    id: OTHER_BOOKING,
    daycareId: OTHER,
    userId: OTHER_PARENT,
    status: "active",
    childId: OTHER_CHILD,
    parentName: "Other Parent",
  });
  await insertBooking({
    id: THIRD_BOOKING,
    daycareId: THIRD,
    userId: OTHER_PARENT,
    status: "active",
    childId: OTHER_CHILD,
    parentName: "Other Parent",
  });
  await insertNote({ id: "dn-own", daycareId: OWN, bookingId: BOOKING, childName: SHARED_NAME, day: DAY, note: OWN_NOTE });
  await insertNote({
    id: "dn-other",
    daycareId: OTHER,
    bookingId: OTHER_BOOKING,
    childName: SHARED_NAME,
    day: DAY,
    note: OTHER_NOTE,
  });
  await insertNote({
    id: "dn-third",
    daycareId: THIRD,
    bookingId: THIRD_BOOKING,
    childName: SHARED_NAME,
    day: DAY,
    note: THIRD_NOTE,
  });
  await insertNote({ id: "dn-noah", daycareId: OTHER, bookingId: null, childName: OTHER_NAME, day: DAY, note: NOAH_NOTE });
  await insertNote({
    id: "dn-old",
    daycareId: OTHER,
    bookingId: OTHER_BOOKING,
    childName: SHARED_NAME,
    day: OTHER_DAY,
    note: { ...OTHER_NOTE, incident: "Yesterday at the other centre" },
  });

  const payload = await parentCare({ day: DAY });
  assert.equal(payload.role, "parent");
  assert.deepEqual(notesFor(payload, OWN), [
    {
      daycareId: OWN,
      bookingId: BOOKING,
      childName: SHARED_NAME,
      day: DAY,
      ...OWN_NOTE,
    },
  ]);
  assert.deepEqual(notesFor(payload, OTHER), []);
  assert.deepEqual(notesFor(payload, THIRD), []);
  const attendance = { daycareId: OWN, childName: SHARED_NAME, bookingId: BOOKING };
  assert.deepEqual(paintedNote(payload, attendance), {
    daycareId: OWN,
    bookingId: BOOKING,
    childName: SHARED_NAME,
    day: DAY,
    ...OWN_NOTE,
  });
});

test("a parent care request that names another centre still keeps that centre's same-name note out", async () => {
  await reset();
  await insertChild(CHILD, PARENT, SHARED_NAME);
  await insertChild(OTHER_CHILD, OTHER_PARENT, SHARED_NAME);
  await insertBooking({
    id: BOOKING,
    daycareId: OWN,
    userId: PARENT,
    status: "active",
    childId: CHILD,
    parentName: "Emma Parent",
  });
  await insertBooking({
    id: OTHER_BOOKING,
    daycareId: OTHER,
    userId: OTHER_PARENT,
    status: "accepted",
    childId: OTHER_CHILD,
    parentName: "Other Parent",
  });
  await insertNote({
    id: "dn-other",
    daycareId: OTHER,
    bookingId: OTHER_BOOKING,
    childName: SHARED_NAME,
    day: DAY,
    note: OTHER_NOTE,
  });
  await insertNote({ id: "dn-own", daycareId: OWN, bookingId: BOOKING, childName: SHARED_NAME, day: DAY, note: OWN_NOTE });

  const payload = await parentCare({ daycareId: OTHER, day: DAY });
  assert.equal(payload.role, "parent");
  assert.deepEqual(payload.dayNotes, []);
});

test("an unlinked note at another centre is not returned for the same child name", async () => {
  await reset();
  await insertChild(CHILD, PARENT, SHARED_NAME);
  await insertBooking({
    id: BOOKING,
    daycareId: OWN,
    userId: PARENT,
    status: "accepted",
    childId: CHILD,
    parentName: "Emma Parent",
  });
  await insertNote({ id: "dn-own", daycareId: OWN, bookingId: BOOKING, childName: SHARED_NAME, day: DAY, note: OWN_NOTE });
  await insertNote({ id: "dn-loose", daycareId: OTHER, bookingId: null, childName: SHARED_NAME, day: DAY, note: OTHER_NOTE });

  const payload = await parentCare({ day: DAY });
  assert.deepEqual(notesFor(payload, OWN).map((note) => note.bookingId), [BOOKING]);
  assert.deepEqual(notesFor(payload, OTHER), []);
});

test("the Child name fallback does not return another centre's note", async () => {
  await reset();
  await insertBooking({
    id: BOOKING,
    daycareId: OWN,
    userId: PARENT,
    status: "accepted",
    childId: null,
    parentName: null,
  });
  await insertBooking({
    id: OTHER_BOOKING,
    daycareId: OTHER,
    userId: OTHER_PARENT,
    status: "active",
    childId: null,
    parentName: "Other Parent",
  });
  const childSentinel = {
    food: "Own centre fallback snack",
    nap: "Own centre fallback nap",
    incident: "Own centre fallback note",
    photo: "/photos/own-centre-child.jpg",
  };
  const foreignSentinel = {
    food: "Other centre fallback snack",
    nap: "Other centre fallback nap",
    incident: "Other centre fallback health note",
    photo: "/photos/other-centre-child.jpg",
  };
  await insertNote({ id: "dn-own-child", daycareId: OWN, bookingId: BOOKING, childName: "Child", day: DAY, note: childSentinel });
  await insertNote({
    id: "dn-other-child",
    daycareId: OTHER,
    bookingId: OTHER_BOOKING,
    childName: "Child",
    day: DAY,
    note: foreignSentinel,
  });

  const payload = await parentCare({ day: DAY });
  assert.deepEqual(notesFor(payload, OWN), [
    {
      daycareId: OWN,
      bookingId: BOOKING,
      childName: "Child",
      day: DAY,
      ...childSentinel,
    },
  ]);
  assert.deepEqual(notesFor(payload, OTHER), []);
});

test("a blank daycare id is the same parent request and still hides the other centre", async () => {
  await reset();
  await insertChild(CHILD, PARENT, SHARED_NAME);
  await insertBooking({
    id: BOOKING,
    daycareId: OWN,
    userId: PARENT,
    status: "accepted",
    childId: CHILD,
    parentName: "Emma Parent",
  });
  await insertNote({ id: "dn-own", daycareId: OWN, bookingId: BOOKING, childName: SHARED_NAME, day: DAY, note: OWN_NOTE });
  await insertNote({
    id: "dn-other",
    daycareId: OTHER,
    bookingId: null,
    childName: SHARED_NAME,
    day: DAY,
    note: OTHER_NOTE,
  });

  const payload = await parentCare({ daycareId: "  ", day: DAY });
  assert.equal(payload.role, "parent");
  assert.equal(notesFor(payload, OWN).length, 1);
  assert.deepEqual(notesFor(payload, OTHER), []);
});

test("asking for the parent's own centre still returns that booking's note and not another centre", async () => {
  await reset();
  await insertChild(CHILD, PARENT, SHARED_NAME);
  await insertBooking({
    id: BOOKING,
    daycareId: OWN,
    userId: PARENT,
    status: "accepted",
    childId: CHILD,
    parentName: "Emma Parent",
  });
  await insertNote({ id: "dn-own", daycareId: OWN, bookingId: BOOKING, childName: SHARED_NAME, day: DAY, note: OWN_NOTE });
  await insertNote({
    id: "dn-other",
    daycareId: OTHER,
    bookingId: null,
    childName: SHARED_NAME,
    day: DAY,
    note: OTHER_NOTE,
  });

  const payload = await parentCare({ daycareId: OWN, day: DAY });
  assert.deepEqual(payload.dayNotes.map((note) => note.daycareId), [OWN]);
  assert.equal(payload.dayNotes[0].incident, OWN_NOTE.incident);
  assert.equal(payload.dayNotes[0].photo, OWN_NOTE.photo);
});

test("staff at a centre still receive that centre's day notes", async () => {
  await reset();
  await insertChild(OTHER_CHILD, OTHER_PARENT, SHARED_NAME);
  await insertBooking({
    id: OTHER_BOOKING,
    daycareId: OTHER,
    userId: OTHER_PARENT,
    status: "active",
    childId: OTHER_CHILD,
    parentName: "Other Parent",
  });
  await insertNote({
    id: "dn-other",
    daycareId: OTHER,
    bookingId: OTHER_BOOKING,
    childName: SHARED_NAME,
    day: DAY,
    note: OTHER_NOTE,
  });
  await insertNote({ id: "dn-noah", daycareId: OTHER, bookingId: null, childName: OTHER_NAME, day: DAY, note: NOAH_NOTE });
  await insertNote({ id: "dn-third", daycareId: THIRD, bookingId: null, childName: SHARED_NAME, day: DAY, note: THIRD_NOTE });

  const payload = await api.listCareOps({
    context: { userId: signedInParent(STAFF) },
    data: { daycareId: OTHER, day: DAY },
  });
  assert.equal(payload.role, "provider");
  assert.deepEqual(
    payload.dayNotes.map((note) => note.childName).sort(),
    [SHARED_NAME, OTHER_NAME],
  );
  assert.deepEqual(notesFor(payload, THIRD), []);
  const emma = payload.dayNotes.find((note) => note.childName === SHARED_NAME);
  assert.equal(emma.incident, OTHER_NOTE.incident);
  assert.equal(emma.photo, OTHER_NOTE.photo);
});

test("parent desk and daily feed call care without a daycare id", () => {
  const desk = readFileSync(new URL("../src/components/daily-care-desk.tsx", import.meta.url), "utf8");
  const parentDesk = readFileSync(new URL("../src/components/parent-desk.tsx", import.meta.url), "utf8");
  const dailyFeed = readFileSync(new URL("../src/routes/parent.daily-feed.tsx", import.meta.url), "utf8");
  assert.match(desk, /listCareOps\(\{ data: \{ daycareId, day \} \}\)/);
  assert.match(parentDesk, /<DailyCareDesk role="parent" \/>/);
  assert.match(dailyFeed, /<DailyCareDesk role="parent" \/>/);
  assert.match(
    desk,
    /dayNotes\.find\(\(n\) => n\.daycareId === row\.daycareId && n\.childName === row\.childName\)/,
  );
});
