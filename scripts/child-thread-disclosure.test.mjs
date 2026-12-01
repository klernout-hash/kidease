// Staff with the default preset can open a parent inquiry thread and receive
// the attached child's health record. These tests call the real handlers.
// They fail until that record stays off the response.
import assert from "node:assert/strict";
import { register } from "node:module";
import test, { after, before, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";

process.env.BETTER_AUTH_SECRET = "placeholder-not-a-secret";
process.env.CHILD_HEALTH_KEY = "0123456789abcdef".repeat(4);
delete process.env.DATABASE_URL;
delete process.env.VERCEL_ENV;
globalThis.__kideaseImportMetaEnv = new Proxy(process.env, {
  get(target, prop, receiver) {
    if (prop === "SSR") return true;
    return Reflect.get(target, prop, receiver);
  },
});

await register(new URL("./child-thread-disclosure-loader.mjs", import.meta.url), import.meta.url);

const { getThread } = await import("../src/lib/server/family.ts");
const { listDaycareIncoming } = await import("../src/lib/server/enrol-queue.ts");
const { sealHealth } = await import("../src/lib/child-health-crypto.ts");
const { signTwoFactorCookie } = await import("../src/lib/two-factor-cookie.ts");
const { TWO_FACTOR_COOKIE } = await import("../src/lib/auth/cookies.ts");

const PARENT = "parent-1";
const STAFF = "staff-default";
const LEAD = "staff-lead";
const CROSS = "staff-other-centre";
const STRANGER = "stranger-1";
const PINE = "daycare-pine";
const OAK = "daycare-oak";

const RECORD = {
  allergies: "allergy-pine-nut",
  medications: "med-daily-drop",
  medicalNotes: "note-medical-file",
  doctorName: "doctor-name-vale",
  doctorPhone: "doctor-phone-5550148",
  emergencyName: "emergency-name-vale",
  emergencyPhone: "emergency-phone-5550149",
  immunizationNote: "immune-note-file",
  homeAddress: "home-99-hidden-lane",
};

const OTHER_RECORD = {
  allergies: "allergy-other-oak",
  medications: "med-other-oak",
  medicalNotes: "note-other-oak",
  doctorName: "doctor-other-oak",
  doctorPhone: "doctor-phone-5550150",
  emergencyName: "emergency-other-oak",
  emergencyPhone: "emergency-phone-5550151",
  immunizationNote: "immune-other-oak",
  homeAddress: "home-other-oak-lane",
};

let pg;

function markersOf(record) {
  return Object.values(record);
}

function hits(value, record) {
  const text = JSON.stringify(value ?? null);
  return markersOf(record).filter((marker) => text.includes(marker));
}

function bindSql() {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    const rows = await run(text, values);
    const hook = globalThis.__childThreadOnBookingRead;
    if (hook && text.includes("from bookings b") && text.includes("where b.conversation_id =")) {
      await hook(rows);
    }
    return rows;
  };
  // Combined with #1207 the thread's booking is read through sql.query; the swap hook follows it.
  sql.query = async (text, values) => {
    const rows = await run(text, values ?? []);
    const hook = globalThis.__childThreadOnBookingRead;
    if (hook && text.includes("from bookings b") && text.includes("where b.conversation_id =")) {
      await hook(rows);
    }
    return rows;
  };
  globalThis.__childThreadSql = sql;
}

before(async () => {
  pg = new PGlite();
  await pg.exec(`
    create table daycares (
      id text primary key,
      name text,
      slug text,
      photos text,
      phone text,
      contact_email text,
      timezone text,
      province text,
      address text,
      city text,
      postal_code text,
      lat double precision,
      lng double precision,
      facility_type text,
      amenities text,
      show_public_address boolean
    );
    create table "user" (
      id text primary key,
      name text,
      email text,
      "emailVerified" boolean
    );
    create table profiles (
      user_id text primary key,
      role text,
      display_name text,
      phone text,
      city text,
      created_at timestamptz default now()
    );
    create table account (
      "userId" text,
      "providerId" text
    );
    create table provider_daycares (
      user_id text,
      daycare_id text
    );
    create table centre_members (
      user_id text,
      daycare_id text,
      role text,
      status text,
      permission_preset text,
      permissions jsonb
    );
    create table children (
      id text primary key,
      user_id text,
      name text,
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
    create table conversations (
      id text primary key,
      user_id text,
      daycare_id text,
      last_at timestamptz default now()
    );
    create table bookings (
      id text primary key,
      user_id text,
      daycare_id text,
      child_id text,
      conversation_id text,
      age_group text,
      status text,
      start_date text,
      start_month text,
      schedule text,
      days text,
      parent_note text,
      parent_name text,
      monthly_amount int,
      created_at timestamptz default now()
    );
    create table messages (
      id text primary key,
      conversation_id text,
      sender text,
      body text,
      created_at timestamptz default now(),
      kind text
    );
    create table payments (
      id text primary key,
      booking_id text,
      status text,
      created_at timestamptz default now()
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
      starred boolean,
      archived_at timestamptz,
      updated_at timestamptz
    );
    create table second_factor_prefs (
      user_id text primary key,
      parent_opt_in boolean,
      provider_grace_started_at timestamptz
    );
    create table child_profile_shares (
      child_id text,
      daycare_id text,
      shared int,
      primary key (child_id, daycare_id)
    );
  `);
  bindSql();
});

after(async () => {
  await pg.close();
});

beforeEach(async () => {
  globalThis.__childThreadCookies = {};
  globalThis.__childThreadOnBookingRead = null;
  await pg.exec(`
    truncate table daycares, "user", profiles, account, provider_daycares, centre_members,
      children, conversations, bookings, messages, payments, conversation_reads,
      conversation_user_state, second_factor_prefs, child_profile_shares;
  `);
  await pg.query(
    `insert into daycares (id, name, slug, photos, province) values
      ($1, 'Pine Centre', 'pine-centre', '', 'ON'),
      ($2, 'Oak Centre', 'oak-centre', '', 'ON')`,
    [PINE, OAK],
  );
  await pg.query(
    `insert into "user" (id, name, email, "emailVerified") values
      ($1, 'Parent One', 'parent@example.test', true),
      ($2, 'Floor Staff', 'staff@example.test', true),
      ($3, 'Lead Staff', 'lead@example.test', true),
      ($4, 'Cross Staff', 'cross@example.test', true),
      ($5, 'Stranger', 'stranger@example.test', true)`,
    [PARENT, STAFF, LEAD, CROSS, STRANGER],
  );
});

async function addMember(userId, daycareId, preset) {
  const role = preset === "lead" || preset === "staff" ? "staff" : preset;
  await pg.query(
    `insert into centre_members (user_id, daycare_id, role, status, permission_preset, permissions)
     values ($1, $2, $3, 'active', $4, null)`,
    [userId, daycareId, role, preset],
  );
}

async function addChild(childId, record) {
  await pg.query(
    `insert into children (
      id, user_id, name, preferred_name, birthdate, allergies, epi_pen, medical_notes, medications,
      doctor_name, doctor_phone, emergency_name, emergency_phone, immunization_status, immunization_note, home_address
    ) values (
      $1, $2, 'Sample Child', null, '2022-04-01', $3, true, $4, $5, $6, $7, $8, $9, 'record', $10, $11
    )`,
    [
      childId,
      PARENT,
      sealHealth(record.allergies),
      sealHealth(record.medicalNotes),
      sealHealth(record.medications),
      sealHealth(record.doctorName),
      sealHealth(record.doctorPhone),
      sealHealth(record.emergencyName),
      sealHealth(record.emergencyPhone),
      sealHealth(record.immunizationNote),
      record.homeAddress,
    ],
  );
}

async function addThread({
  conversationId,
  daycareId,
  childId,
  bookingId,
  status,
  createdAt,
  shared,
}) {
  await pg.query(`insert into conversations (id, user_id, daycare_id) values ($1, $2, $3)`, [
    conversationId,
    PARENT,
    daycareId,
  ]);
  await pg.query(
    `insert into bookings (
      id, user_id, daycare_id, child_id, conversation_id, status, start_month, schedule, monthly_amount, created_at
    ) values ($1, $2, $3, $4, $5, $6, '2026-12', 'full', 0, $7)`,
    [bookingId, PARENT, daycareId, childId, conversationId, status, createdAt],
  );
  await pg.query(
    `insert into messages (id, conversation_id, sender, body, kind) values ($1, $2, 'parent', $3, 'chat')`,
    [`msg-${conversationId}`, conversationId, `parent-inquiry-note-${conversationId}`],
  );
  if (shared) {
    await pg.query(
      `insert into child_profile_shares (child_id, daycare_id, shared) values ($1, $2, 1)`,
      [childId, daycareId],
    );
  }
}

function verifySecondFactor(userId) {
  const exp = Date.now() + 60 * 60 * 1000;
  globalThis.__childThreadCookies[TWO_FACTOR_COOKIE] = signTwoFactorCookie(
    userId,
    exp,
    process.env.BETTER_AUTH_SECRET,
  );
}

async function expireHealthGrace(userId) {
  await pg.query(
    `insert into second_factor_prefs (user_id, parent_opt_in, provider_grace_started_at)
     values ($1, false, now() - interval '30 days')`,
    [userId],
  );
}

async function openThread(userId, conversationId) {
  return getThread({ context: { userId }, data: conversationId });
}

function assertRecordHidden(value, record, label) {
  assert.deepEqual(hits(value, record), [], `${label}: ${JSON.stringify(value?.child ?? value)}`);
}

function assertRecordVisible(value, record) {
  assert.deepEqual(hits(value, record).sort(), markersOf(record).sort());
}

test("a parent still receives their own child's care record on the thread", async () => {
  await addChild("child-parent", RECORD);
  await addThread({
    conversationId: "cv-parent",
    daycareId: PINE,
    childId: "child-parent",
    bookingId: "bk-parent",
    status: "requested",
    createdAt: "2026-11-01T00:00:00Z",
    shared: false,
  });
  const thread = await openThread(PARENT, "cv-parent");
  assert.equal(thread?.id, "cv-parent");
  assertRecordVisible(thread, RECORD);
});

test("default staff can open an inquiry but not the child's health record or home address", async () => {
  await addMember(STAFF, PINE, "staff");
  await addChild("child-inquiry", RECORD);
  await addThread({
    conversationId: "cv-inquiry",
    daycareId: PINE,
    childId: "child-inquiry",
    bookingId: "bk-inquiry",
    status: "requested",
    createdAt: "2026-11-01T00:00:00Z",
    shared: false,
  });
  const thread = await openThread(STAFF, "cv-inquiry");
  assert.equal(thread?.viewerRole, "centre");
  assert.equal(thread?.canWrite, true);
  assert.ok(thread?.messages?.some((message) => message.body === "parent-inquiry-note-cv-inquiry"));
  const incoming = await listDaycareIncoming({ context: { userId: STAFF } });
  assert.ok(incoming.some((row) => row.id === "bk-inquiry"));
  assert.deepEqual(
    { thread: hits(thread, RECORD), incoming: hits(incoming, RECORD) },
    { thread: [], incoming: [] },
  );
});

test("children permission at another centre does not reveal this centre's child", async () => {
  await addMember(CROSS, OAK, "lead");
  await addMember(CROSS, PINE, "staff");
  verifySecondFactor(CROSS);
  await addChild("child-pine", RECORD);
  await addThread({
    conversationId: "cv-pine",
    daycareId: PINE,
    childId: "child-pine",
    bookingId: "bk-pine",
    status: "accepted",
    createdAt: "2026-11-02T00:00:00Z",
    shared: true,
  });
  const thread = await openThread(CROSS, "cv-pine");
  assert.equal(thread?.viewerRole, "centre");
  assertRecordHidden(thread, RECORD, "other centre permission");
});

test("a lead with children access still needs a parent share on this child", async () => {
  await addMember(LEAD, PINE, "lead");
  verifySecondFactor(LEAD);
  await addChild("child-unshared", RECORD);
  await addChild("child-shared-elsewhere", OTHER_RECORD);
  await addThread({
    conversationId: "cv-unshared",
    daycareId: PINE,
    childId: "child-unshared",
    bookingId: "bk-unshared",
    status: "requested",
    createdAt: "2026-11-03T00:00:00Z",
    shared: false,
  });
  await pg.query(
    `insert into child_profile_shares (child_id, daycare_id, shared) values ($1, $2, 1)`,
    ["child-shared-elsewhere", OAK],
  );
  const thread = await openThread(LEAD, "cv-unshared");
  assert.equal(thread?.viewerRole, "centre");
  assertRecordHidden(thread, RECORD, "unshared child");
  assertRecordHidden(thread, OTHER_RECORD, "other child");
});

test("a shared enrolled file stays hidden until the health-file second factor is satisfied", async () => {
  await addMember(LEAD, PINE, "lead");
  await expireHealthGrace(LEAD);
  await addChild("child-locked", RECORD);
  await addThread({
    conversationId: "cv-locked",
    daycareId: PINE,
    childId: "child-locked",
    bookingId: "bk-locked",
    status: "accepted",
    createdAt: "2026-11-04T00:00:00Z",
    shared: true,
  });
  const thread = await openThread(LEAD, "cv-locked");
  assert.equal(thread?.id, "cv-locked");
  const incoming = await listDaycareIncoming({ context: { userId: LEAD } });
  assert.ok(incoming.some((row) => row.id === "bk-locked"));
  assert.deepEqual(
    { thread: hits(thread, RECORD), incoming: hits(incoming, RECORD) },
    { thread: [], incoming: [] },
  );
});

test("the same lead receives the record when share, enrolment, and the second factor all match this child", async () => {
  await addMember(LEAD, PINE, "lead");
  verifySecondFactor(LEAD);
  await addChild("child-open", RECORD);
  await addThread({
    conversationId: "cv-open",
    daycareId: PINE,
    childId: "child-open",
    bookingId: "bk-open",
    status: "accepted",
    createdAt: "2026-11-05T00:00:00Z",
    shared: true,
  });
  const thread = await openThread(LEAD, "cv-open");
  assert.equal(thread?.viewerRole, "centre");
  assertRecordVisible(thread, RECORD);
  const incoming = await listDaycareIncoming({ context: { userId: LEAD } });
  const row = incoming.find((item) => item.id === "bk-open");
  assert.ok(row);
  assertRecordVisible(row, RECORD);
});

test("a stranger who cannot read the thread receives nothing", async () => {
  await addChild("child-private", RECORD);
  await addThread({
    conversationId: "cv-private",
    daycareId: PINE,
    childId: "child-private",
    bookingId: "bk-private",
    status: "requested",
    createdAt: "2026-11-06T00:00:00Z",
    shared: false,
  });
  const thread = await openThread(STRANGER, "cv-private");
  assert.equal(thread, null);
  const incoming = await listDaycareIncoming({ context: { userId: STRANGER } });
  assert.deepEqual(incoming, []);
});

test("authorizing one child does not return a child swapped onto the booking before the read", async () => {
  await addMember(LEAD, PINE, "lead");
  verifySecondFactor(LEAD);
  await addChild("child-able", RECORD);
  await addChild("child-baker", OTHER_RECORD);
  await addThread({
    conversationId: "cv-swap",
    daycareId: PINE,
    childId: "child-able",
    bookingId: "bk-swap",
    status: "accepted",
    createdAt: "2026-11-07T00:00:00Z",
    shared: true,
  });
  let swapped = false;
  globalThis.__childThreadOnBookingRead = async () => {
    if (swapped) return;
    swapped = true;
    await pg.query(`update bookings set child_id = $1 where id = $2`, ["child-baker", "bk-swap"]);
  };
  const thread = await openThread(LEAD, "cv-swap");
  assert.equal(swapped, true);
  assertRecordVisible(thread, RECORD);
  assertRecordHidden(thread, OTHER_RECORD, "swapped child");
  if (thread?.child) assert.notEqual(thread.child.id, "child-baker");
});
