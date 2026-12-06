import { randomBytes } from "node:crypto";
import { openHealth } from "../src/lib/child-health-crypto.ts";
/**
 * Staff daily-care writes must follow an enrolled booking at the caller's centre.
 * A parent id, child, or conversation supplied on the request must not place a
 * note or a system message into another family. These tests fail while the
 * handlers store those request fields after checking only centre write access.
 *
 * The booking row is changed after the first read in a call, so a second lookup
 * cannot become the family that is written.
 *
 * Run: node --experimental-strip-types --test scripts/daily-care-cross-family.test.mjs
 */
import assert from "node:assert/strict";
import { register } from "node:module";
import { describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

process.env.CHILD_HEALTH_KEY = randomBytes(32).toString("hex");

const DAY = "2026-11-29";
const NORTH = "centre-north";
const SOUTH = "centre-south";
const STAFF = "user-staff-north";
const READER = "user-reader-north";
const NORTH_PARENT = "user-parent-north";
const VICTIM = "user-parent-south";
const NORTH_CHILD = "child-north";
const VICTIM_CHILD = "child-south";
const NORTH_BOOKING = "book-north";
const VICTIM_BOOKING = "book-south";
const NORTH_THREAD = "convo-north";
const VICTIM_THREAD = "convo-south";
const NORTH_CHILD_NAME = "Quinn Dale";
const VICTIM_CHILD_NAME = "Rowan Hale";
const FORGED_CHILD = "Not Enrolled Child";
const NORTH_NAME = "North Room";
const SOUTH_NAME = "South Room";

globalThis.__kideaseViteEnv = { SSR: true, DEV: true, MODE: "test", PROD: false };
await register(new URL("./attendance-cross-family-loader.mjs", import.meta.url), import.meta.url);

const { attendanceSql } = await import("./attendance-cross-family-db.mjs");
const { listDailyJournals, logDailyCare, postDailyJournal } = await import("../src/lib/server/daily-care.ts");
const { logCareMedicationDose, saveCareMedication, submitCareIncident } = await import("../src/lib/server/care-ops.ts");
const { saveAttendance } = await import("../src/lib/server/ops.ts");
const { getThread } = await import("../src/lib/server/family.ts");

function toSql(pg) {
  const state = { swapBookingId: "", swaps: 0 };
  const run = async (text, params) => {
    const values = params.map((value) => (value === undefined ? null : value));
    let rows;
    try {
      rows = (await pg.query(text, values)).rows;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof Error) error.message = `${message}\nSQL: ${text.slice(0, 500)}`;
      throw error;
    }
    if (state.swapBookingId && /\bfrom\s+bookings\b/i.test(text) && values.includes(state.swapBookingId)) {
      state.swaps += 1;
      if (state.swaps === 1) {
        await pg.query(
          `update bookings set user_id = $1, conversation_id = $2, child_id = $3 where id = $4`,
          [VICTIM, VICTIM_THREAD, VICTIM_CHILD, state.swapBookingId],
        );
      }
    }
    return rows;
  };
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, params = []) => run(text, params);
  sql.armSwap = (bookingId) => {
    state.swapBookingId = bookingId;
    state.swaps = 0;
  };
  sql.disarmSwap = () => {
    state.swapBookingId = "";
  };
  sql.swapCount = () => state.swaps;
  return sql;
}

async function openDb() {
  const pg = new PGlite({
    parsers: {
      20: Number,
      1082: (value) => value,
      1186: (value) => value,
    },
  });
  await pg.waitReady;
  await pg.exec(`
    create table daycares (
      id text primary key,
      name text not null,
      slug text,
      photos text,
      phone text,
      contact_email text,
      province text,
      timezone text,
      address text,
      city text,
      postal_code text,
      lat double precision,
      lng double precision,
      facility_type text,
      amenities text,
      show_public_address boolean
    );
    create table children (
      id text primary key,
      user_id text not null,
      name text not null,
      preferred_name text,
      birthdate text,
      allergies text,
      epi_pen boolean,
      medical_notes text,
      medications text,
      doctor_name text,
      doctor_phone text,
      foods_like text,
      foods_avoid text,
      diet text,
      likes text,
      comfort_item text,
      nap_routine text,
      toilet text,
      home_language text,
      soothes text,
      fears text,
      emergency_name text,
      emergency_phone text,
      pickup_people text,
      photo_ok boolean,
      sunscreen_ok boolean,
      notes text,
      immunization_status text,
      immunization_note text,
      home_address text
    );
    -- Matches migrations/0145_child_profile.sql. Booking reads join it since the child-file gates (#1254).
    create table child_profile_shares (
      child_id text not null,
      daycare_id text not null,
      shared int not null default 0,
      primary key (child_id, daycare_id)
    );
    create table bookings (
      id text primary key,
      user_id text not null,
      daycare_id text not null references daycares(id),
      child_id text,
      status text not null,
      conversation_id text,
      parent_name text,
      start_date text,
      start_month text,
      schedule text,
      days text,
      parent_note text,
      monthly_amount int,
      age_group text,
      created_at timestamptz not null default now()
    );
    create table conversations (
      id text primary key,
      user_id text not null,
      daycare_id text not null references daycares(id),
      last_at timestamptz not null default now()
    );
    create table messages (
      id text primary key,
      conversation_id text not null references conversations(id),
      sender text not null,
      body text not null,
      kind text,
      created_at timestamptz not null default now()
    );
    create table payments (
      id text primary key,
      booking_id text,
      status text,
      created_at timestamptz not null default now()
    );
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (
      user_id text,
      daycare_id text,
      status text,
      role text,
      permission_preset text,
      permissions jsonb
    );
    create table profiles (
      user_id text primary key,
      role text,
      display_name text,
      phone text,
      city text
    );
    create table conversation_reads (
      conversation_id text,
      user_id text,
      last_read_at timestamptz,
      primary key (conversation_id, user_id)
    );
    create table conversation_user_state (
      conversation_id text,
      user_id text,
      marked_unread boolean,
      updated_at timestamptz
    );
    create table daily_journals (
      id text primary key,
      daycare_id text not null,
      booking_id text,
      conversation_id text,
      child_id text,
      child_name text not null,
      parent_user_id text,
      author_user_id text not null,
      day date not null,
      body text not null default '',
      photos jsonb not null default '[]'::jsonb,
      media_private boolean not null default false,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table attendance (
      id text primary key,
      daycare_id text not null,
      booking_id text,
      conversation_id text,
      child_name text not null,
      parent_user_id text,
      day date not null,
      drop_off text,
      pick_up text,
      status text not null,
      notes text,
      updated_by text
    );
    create unique index attendance_unlinked_idx
      on attendance (daycare_id, child_name, day) where booking_id is null;
    create table care_medications (
      id text primary key,
      daycare_id text not null,
      booking_id text,
      conversation_id text,
      child_id text,
      child_name text not null,
      parent_user_id text,
      name text not null,
      dosage text not null,
      instructions text not null default '',
      schedule_times jsonb not null default '[]'::jsonb,
      start_day date not null,
      end_day date,
      created_by text not null,
      archived_at timestamptz,
      created_at timestamptz not null default now()
    );
    create table care_medication_logs (
      id text primary key,
      medication_id text not null,
      daycare_id text not null,
      booking_id text,
      conversation_id text,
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
      child_id text,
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
      parent_notified_at timestamptz,
      created_at timestamptz not null default now()
    );
  `);
  await pg.exec(`
    insert into daycares (id, name, slug, photos, phone, province, timezone) values
      ('${NORTH}', '${NORTH_NAME}', 'north-room', '', null, 'MB', 'America/Winnipeg'),
      ('${SOUTH}', '${SOUTH_NAME}', 'south-room', '', null, 'MB', 'America/Winnipeg');
    insert into children (id, user_id, name, birthdate) values
      ('${NORTH_CHILD}', '${NORTH_PARENT}', '${NORTH_CHILD_NAME}', '2022-04-04'),
      ('${VICTIM_CHILD}', '${VICTIM}', '${VICTIM_CHILD_NAME}', '2021-08-08');
    insert into conversations (id, user_id, daycare_id) values
      ('${NORTH_THREAD}', '${NORTH_PARENT}', '${NORTH}'),
      ('${VICTIM_THREAD}', '${VICTIM}', '${SOUTH}');
    insert into bookings (
      id, user_id, daycare_id, child_id, status, conversation_id, parent_name,
      start_month, schedule, monthly_amount
    ) values
      ('${NORTH_BOOKING}', '${NORTH_PARENT}', '${NORTH}', '${NORTH_CHILD}', 'active', '${NORTH_THREAD}', 'North Parent', '2026-11', 'full-time', 0),
      ('${VICTIM_BOOKING}', '${VICTIM}', '${SOUTH}', '${VICTIM_CHILD}', 'active', '${VICTIM_THREAD}', 'South Parent', '2026-11', 'full-time', 0);
    insert into child_profile_shares (child_id, daycare_id, shared) values
      ('${NORTH_CHILD}', '${NORTH}', 1),
      ('${VICTIM_CHILD}', '${SOUTH}', 1);
    insert into centre_members (user_id, daycare_id, status, role) values
      ('${STAFF}', '${NORTH}', 'active', 'staff'),
      ('${READER}', '${NORTH}', 'active', 'read_only');
  `);
  return { pg, sql: toSql(pg) };
}

function withSql(sql, run) {
  return attendanceSql.run(sql, run);
}

function enableDailyLogs() {
  process.env.FEATURE_DAILY_LOGS = "1";
  process.env.FEATURE_PRIVATE_PHOTO_FEED = "0";
  process.env.FEATURE_PRIVATE_MEDIA = "0";
}

async function restoreNorthBooking(pg) {
  await pg.query(
    `update bookings set user_id = $1, conversation_id = $2, child_id = $3, status = 'active' where id = $4`,
    [NORTH_PARENT, NORTH_THREAD, NORTH_CHILD, NORTH_BOOKING],
  );
}

async function victimView(sql) {
  const listed = await withSql(sql, () =>
    listDailyJournals({ context: { userId: VICTIM }, data: { day: DAY } }),
  );
  const thread = await withSql(sql, () =>
    getThread({ context: { userId: VICTIM }, data: { conversationId: VICTIM_THREAD, markRead: false } }),
  );
  const stored = await sql`
    select parent_user_id, conversation_id, child_id, child_name, body
    from daily_journals
    where parent_user_id = ${VICTIM} or conversation_id = ${VICTIM_THREAD}
    order by id
  `;
  const messages = await sql`
    select sender, kind, body from messages
    where conversation_id = ${VICTIM_THREAD}
    order by created_at, id
  `;
  const incidents = await sql`
    select parent_user_id, conversation_id, child_name, description
    from care_incidents
    where parent_user_id = ${VICTIM} or conversation_id = ${VICTIM_THREAD}
  `;
  const meds = await sql`
    select parent_user_id, conversation_id, child_name, name
    from care_medications
    where parent_user_id = ${VICTIM} or conversation_id = ${VICTIM_THREAD}
  `;
  const attendance = await sql`
    select parent_user_id, conversation_id, child_name, notes
    from attendance
    where parent_user_id = ${VICTIM} or conversation_id = ${VICTIM_THREAD}
  `;
  return {
    journals: listed.items,
    threadMessages: thread?.messages ?? [],
    stored,
    messages,
    incidents,
    meds,
    attendance,
  };
}

function persistedThreadMessages(messages) {
  return messages.filter((message) => !String(message.id).endsWith("-sys") && !String(message.id).endsWith("-push"));
}

function assertVictimClear(view) {
  assert.deepEqual(view.journals, []);
  assert.deepEqual(persistedThreadMessages(view.threadMessages), []);
  assert.deepEqual(view.stored, []);
  assert.deepEqual(view.messages, []);
  assert.deepEqual(view.incidents, []);
  assert.deepEqual(view.meds, []);
  assert.deepEqual(view.attendance, []);
}

async function call(run) {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    return { ok: false, error };
  }
}

function assertRefused(result, label) {
  assert.equal(result.ok, false, `${label} was accepted`);
  assert.match(
    String(result.error?.message || ""),
    /enrolled|Not allowed|cannot change|not open|conversation|booking/i,
    String(result.error?.message || result.error),
  );
}

describe("daily care cannot be filed on another family", { concurrency: 1 }, () => {
  test("a staff journal with no enrolment is not stored and is not shown to another parent", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    try {
      const result = await call(() =>
        withSql(sql, () =>
          postDailyJournal({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              conversationId: VICTIM_THREAD,
              childId: VICTIM_CHILD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              day: DAY,
              body: "Blue cupcake at the other centre",
            },
          }),
        ),
      );
      const journals = await sql`select parent_user_id, conversation_id, child_name, body from daily_journals`;
      const messages = await sql`select conversation_id, sender, kind, body from messages`;
      assert.deepEqual(messages, []);
      assert.deepEqual(journals, []);
      assertVictimClear(await victimView(sql));
      assertRefused(result, "journal without an enrolment");
    } finally {
      await pg.close();
    }
  });

  test("a staff journal stays on the enrolment that was read, not a later row or the request ids", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    sql.armSwap(NORTH_BOOKING);
    try {
      const result = await call(() =>
        withSql(sql, () =>
          postDailyJournal({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              bookingId: NORTH_BOOKING,
              conversationId: VICTIM_THREAD,
              childId: VICTIM_CHILD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              day: DAY,
              body: "Blue cupcake at the other centre",
            },
          }),
        ),
      );
      assert.ok(sql.swapCount() >= 1, "the booking read did not run");
      await restoreNorthBooking(pg);
      sql.disarmSwap();
      assertVictimClear(await victimView(sql));
      const journals = await sql`
        select booking_id, conversation_id, child_id, child_name, parent_user_id, body
        from daily_journals order by id
      `;
      const messages = await sql`select conversation_id, sender, kind, body from messages order by id`;
      if (!result.ok) {
        assert.match(String(result.error?.message || ""), /enrolled|Not allowed|conversation|booking/i, String(result.error?.message || result.error));
      }
      if (result.ok) {
        assert.match(journals[0].body, /^ke1:/);
        assert.deepEqual(journals.map((row) => ({ ...row, body: openHealth(row.body) })), [
          {
            booking_id: NORTH_BOOKING,
            conversation_id: NORTH_THREAD,
            child_id: NORTH_CHILD,
            child_name: NORTH_CHILD_NAME,
            parent_user_id: NORTH_PARENT,
            body: "Blue cupcake at the other centre",
          },
        ]);
        assert.equal(messages.length, 1);
        assert.equal(messages[0].conversation_id, NORTH_THREAD);
        assert.equal(messages[0].sender, "system");
        assert.equal(messages[0].kind, "status");
        assert.match(messages[0].body, new RegExp(NORTH_CHILD_NAME));
        assert.doesNotMatch(messages[0].body, new RegExp(FORGED_CHILD));
        assert.doesNotMatch(messages[0].body, new RegExp(VICTIM_CHILD_NAME));
      } else {
        assert.deepEqual(journals, []);
        assert.deepEqual(messages, []);
      }
    } finally {
      sql.disarmSwap();
      await pg.close();
    }
  });

  test("a meal log and a nap log stay on the enrolment that was read", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    try {
      sql.armSwap(NORTH_BOOKING);
      const meal = await call(() =>
        withSql(sql, () =>
          logDailyCare({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              bookingId: NORTH_BOOKING,
              conversationId: VICTIM_THREAD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              day: DAY,
              kind: "meal",
              slot: "lunch",
              note: "Crackers from the other family",
            },
          }),
        ),
      );
      await restoreNorthBooking(pg);
      sql.disarmSwap();
      sql.armSwap(NORTH_BOOKING);
      const nap = await call(() =>
        withSql(sql, () =>
          logDailyCare({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              conversationId: VICTIM_THREAD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              day: DAY,
              kind: "nap",
              state: "asleep",
              minutes: 45,
            },
          }),
        ),
      );
      await restoreNorthBooking(pg);
      sql.disarmSwap();
      if (!meal.ok) {
        assert.match(String(meal.error?.message || ""), /enrolled|Not allowed|conversation|booking/i, String(meal.error?.message || meal.error));
      }
      assertVictimClear(await victimView(sql));
      assertRefused(nap, "nap without an enrolment");
      const journals = await sql`
        select booking_id, conversation_id, child_name, parent_user_id, body
        from daily_journals order by body
      `;
      const messages = await sql`select conversation_id, body from messages order by body`;
      if (meal.ok) {
        assert.match(journals[0].body, /^ke1:/);
        assert.deepEqual(journals.map((row) => ({ ...row, body: openHealth(row.body) })), [
          {
            booking_id: NORTH_BOOKING,
            conversation_id: NORTH_THREAD,
            child_name: NORTH_CHILD_NAME,
            parent_user_id: NORTH_PARENT,
            body: "Lunch: Crackers from the other family",
          },
        ]);
        assert.equal(messages.length, 1);
        assert.equal(messages[0].conversation_id, NORTH_THREAD);
        assert.match(messages[0].body, new RegExp(NORTH_CHILD_NAME));
      } else {
        assert.deepEqual(journals, []);
        assert.deepEqual(messages, []);
      }
    } finally {
      sql.disarmSwap();
      await pg.close();
    }
  });

  test("an incident stays on the enrolment that was read", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    sql.armSwap(NORTH_BOOKING);
    try {
      const incident = await call(() =>
        withSql(sql, () =>
          submitCareIncident({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              bookingId: NORTH_BOOKING,
              conversationId: VICTIM_THREAD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              kind: "fall",
              description: "Fell on the other family's thread",
            },
          }),
        ),
      );
      assert.ok(sql.swapCount() >= 1, "the booking read did not run");
      await restoreNorthBooking(pg);
      sql.disarmSwap();
      if (!incident.ok) {
        assert.match(String(incident.error?.message || ""), /enrolled|Not allowed|conversation|booking/i, String(incident.error?.message || incident.error));
      }
      assertVictimClear(await victimView(sql));
      const incidents = await sql`select conversation_id, child_name, parent_user_id from care_incidents`;
      const messages = await sql`select conversation_id, sender, kind, body from messages`;
      if (incident.ok) {
        assert.deepEqual(incidents, [
          { conversation_id: NORTH_THREAD, child_name: NORTH_CHILD_NAME, parent_user_id: NORTH_PARENT },
        ]);
        assert.equal(messages.length, 1);
        assert.equal(messages[0].conversation_id, NORTH_THREAD);
        assert.equal(messages[0].sender, "system");
        assert.equal(messages[0].kind, "status");
        assert.match(messages[0].body, new RegExp(NORTH_CHILD_NAME));
        assert.doesNotMatch(messages[0].body, new RegExp(FORGED_CHILD));
      } else {
        assert.deepEqual(incidents, []);
        assert.deepEqual(messages, []);
      }
    } finally {
      sql.disarmSwap();
      await pg.close();
    }
  });

  test("a medication without an enrolment is not saved and does not message another family", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    try {
      const added = await call(() =>
        withSql(sql, () =>
          saveCareMedication({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              conversationId: VICTIM_THREAD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              name: "Vitamin drops",
              dosage: "1 ml",
              times: ["08:00"],
              startDay: DAY,
            },
          }),
        ),
      );
      if (added.ok) {
        await call(() =>
          withSql(sql, () =>
            logCareMedicationDose({
              context: { userId: STAFF },
              data: { medicationId: added.value.id, scheduledTime: "08:00", status: "given", day: DAY },
            }),
          ),
        );
      }
      assert.deepEqual(await sql`select conversation_id, sender, kind, body from messages`, []);
      assert.deepEqual(await sql`select parent_user_id, conversation_id, child_name from care_medications`, []);
      assert.deepEqual(await sql`select parent_user_id, conversation_id from care_medication_logs`, []);
      assertVictimClear(await victimView(sql));
      assertRefused(added, "medication without an enrolment");
    } finally {
      await pg.close();
    }
  });

  test("an attendance save without an enrolment does not message another family", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    try {
      const attendance = await call(() =>
        withSql(sql, () =>
          saveAttendance({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              conversationId: VICTIM_THREAD,
              childName: FORGED_CHILD,
              parentUserId: VICTIM,
              day: DAY,
              dropOff: "09:00",
              pickUp: "16:00",
              status: "arrived",
              notes: "Arrived on the other thread",
            },
          }),
        ),
      );
      assert.deepEqual(await sql`select conversation_id, sender, kind, body from messages`, []);
      assert.deepEqual(
        await sql`select parent_user_id, conversation_id, child_name, notes from attendance`,
        [],
      );
      assertVictimClear(await victimView(sql));
      assertRefused(attendance, "attendance without an enrolment");
    } finally {
      await pg.close();
    }
  });

  test("the enrolled family still receives its own journal and system update", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    try {
      const posted = await withSql(sql, () =>
        postDailyJournal({
          context: { userId: STAFF },
          data: {
            daycareId: NORTH,
            bookingId: NORTH_BOOKING,
            conversationId: NORTH_THREAD,
            childId: NORTH_CHILD,
            childName: NORTH_CHILD_NAME,
            parentUserId: NORTH_PARENT,
            day: DAY,
            body: "Painting in the north room",
          },
        }),
      );
      assert.equal(posted.ok, true);
      const listed = await withSql(sql, () =>
        listDailyJournals({ context: { userId: NORTH_PARENT }, data: { day: DAY, daycareId: NORTH } }),
      );
      assert.equal(listed.items.length, 1);
      assert.equal(listed.items[0].body, "Painting in the north room");
      assert.equal(listed.items[0].childName, NORTH_CHILD_NAME);
      assert.equal(listed.items[0].parentUserId, NORTH_PARENT);
      const thread = await withSql(sql, () =>
        getThread({ context: { userId: NORTH_PARENT }, data: { conversationId: NORTH_THREAD, markRead: false } }),
      );
      assert.ok(thread);
      assert.equal(thread.messages.some((message) => message.sender === "system" && message.kind === "status" && message.body.includes(NORTH_CHILD_NAME)), true);
      assertVictimClear(await victimView(sql));
    } finally {
      await pg.close();
    }
  });

  test("a staff login cannot file a journal at a centre they do not work at", async () => {
    enableDailyLogs();
    const { pg, sql } = await openDb();
    try {
      const result = await call(() =>
        withSql(sql, () =>
          postDailyJournal({
            context: { userId: STAFF },
            data: {
              daycareId: SOUTH,
              bookingId: VICTIM_BOOKING,
              conversationId: VICTIM_THREAD,
              childName: VICTIM_CHILD_NAME,
              parentUserId: VICTIM,
              day: DAY,
              body: "Wrong centre",
            },
          }),
        ),
      );
      assert.equal(result.ok, false);
      assert.deepEqual(await sql`select id from daily_journals`, []);
      assert.deepEqual(await sql`select id from messages`, []);
    } finally {
      await pg.close();
    }
  });

  test("a read-only login and a closed daily-log flag leave no journal and no message", async () => {
    const { pg, sql } = await openDb();
    try {
      enableDailyLogs();
      const reader = await call(() =>
        withSql(sql, () =>
          postDailyJournal({
            context: { userId: READER },
            data: {
              daycareId: NORTH,
              bookingId: NORTH_BOOKING,
              conversationId: NORTH_THREAD,
              childName: NORTH_CHILD_NAME,
              parentUserId: NORTH_PARENT,
              day: DAY,
              body: "Reader note",
            },
          }),
        ),
      );
      process.env.FEATURE_DAILY_LOGS = "0";
      const closed = await call(() =>
        withSql(sql, () =>
          postDailyJournal({
            context: { userId: STAFF },
            data: {
              daycareId: NORTH,
              bookingId: NORTH_BOOKING,
              conversationId: NORTH_THREAD,
              childName: NORTH_CHILD_NAME,
              parentUserId: NORTH_PARENT,
              day: DAY,
              body: "Flag off",
            },
          }),
        ),
      );
      assert.equal(reader.ok, false);
      assert.equal(closed.ok, false);
      assert.match(String(closed.error?.message || ""), /not open/i);
      assert.deepEqual(await sql`select id from daily_journals`, []);
      assert.deepEqual(await sql`select id from messages`, []);
    } finally {
      await pg.close();
    }
  });
});
