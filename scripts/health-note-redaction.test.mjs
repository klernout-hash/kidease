import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { signTwoFactorCookie } from "../src/lib/two-factor-cookie.ts";
import { setHealthRedactionDb } from "./health-redaction-db.mjs";
import { setHealthRedactionCookies } from "./health-redaction-tanstack.mjs";

if (!process.env.DATABASE_URL?.trim()) {
  process.env.DATABASE_URL = "postgres://placeholder.invalid/kidease";
}
register("./health-redaction-loader.mjs", { parentURL: import.meta.url });

const { getFamily, getProvider } = await import("../src/lib/server/family.ts");
const { listDaycareIncoming } = await import("../src/lib/server/enrol-queue.ts");
const { listChildHealthLog } = await import("../src/lib/server/child-health-log.ts");

const PARENT = "parent-ada";
const STAFF = "staff-centre";
const CHILD = "child-ada";
const DAYCARE = "daycare-1";
const SIGNING_PLACEHOLDER = "placeholder-not-a-real-secret";
const TWO_FACTOR_COOKIE = "__Host-kidease.2fa";

const CHILD_ROW = {
  id: CHILD,
  name: "Ada",
  preferred_name: null,
  birthdate: "2022-04-01",
  allergies: "peanuts",
  epi_pen: true,
  medical_notes: "asthma",
  medications: "inhaler at lunch",
  doctor_name: "Dr Lee",
  doctor_phone: "5550100",
  foods_like: "apples",
  foods_avoid: "peanuts and dairy",
  diet: "lactose-free",
  likes: "blocks",
  comfort_item: "blanket",
  nap_routine: "after lunch",
  toilet: "training",
  home_language: "English",
  soothes: "a song",
  fears: "dogs",
  emergency_name: "Sam",
  emergency_phone: "5550199",
  pickup_people: "Sam",
  photo_ok: false,
  sunscreen_ok: true,
  notes: "extra care note",
  immunization_status: "on file",
  immunization_note: "clinic visit in March",
  home_address: "1 Example Street",
};

const INCOMING = {
  id: "booking-1",
  user_id: PARENT,
  daycare_id: DAYCARE,
  daycare_name: "Example Centre",
  name: "Example Centre",
  slug: "example-centre",
  province: "ON",
  child_id: CHILD,
  child_name: "Ada",
  birthdate: "2022-04-01",
  allergies: "peanuts",
  epi_pen: true,
  start_month: "2026-12",
  start_date: "2026-12-01",
  schedule: "full",
  days: null,
  parent_note: "Allergies: peanuts · Carries an EpiPen · Medical: asthma",
  parent_name: "Parent",
  conversation_id: "cv-1",
  age_group: "toddler",
  // Combined with #1207: a centre sees care fields only on a shared, accepted enrolment.
  status: "accepted",
  health_ok: true,
  monthly_amount: 0,
  created_at: "2026-11-01T00:00:00.000Z",
  payment_status: null,
};

const HEALTH_ROW = {
  id: CHILD,
  name: "Ada",
  owner_id: PARENT,
  enrolled: true,
  immunization_status: "on file",
  immunization_note: "clinic visit in March",
  allergies: "peanuts",
  medications: "inhaler at lunch",
};

let chain = Promise.resolve();

function serial(name, fn) {
  test(name, () => {
    const run = chain.then(fn);
    chain = run.then(
      () => {},
      () => {},
    );
    return run;
  });
}

function prefs(optedIn, graceStartedAt) {
  return {
    parent_opt_in: optedIn,
    provider_grace_started_at: graceStartedAt,
  };
}

function loadChild(optedIn, graceStartedAt) {
  setHealthRedactionDb({
    prefs: prefs(optedIn, graceStartedAt),
    ownedDaycareIds: [DAYCARE],
    familyChildren: [CHILD_ROW],
    fullChildren: [CHILD_ROW],
    healthRows: [HEALTH_ROW],
    incoming: [INCOMING],
    shareOwner: PARENT,
    shareDaycare: DAYCARE,
  });
}

function unsignedSession() {
  setHealthRedactionCookies({});
}

function signedSession(userId) {
  const proof = signTwoFactorCookie(userId, Date.now() + 60 * 60 * 1000, SIGNING_PLACEHOLDER);
  setHealthRedactionCookies({ [TWO_FACTOR_COOKIE]: proof });
}

function assertCareHidden(child) {
  assert.equal(child.name, "Ada");
  assert.equal(child.birthdate, "2022-04-01");
  assert.equal(child.allergies, "");
  assert.equal(child.medicalNotes, "");
  assert.equal(child.medications, "");
  assert.equal(child.notes, "");
  assert.equal(child.immunizationNote, "");
  assert.equal(child.epiPen, false);
  assert.equal(child.foodsAvoid, "");
  assert.equal(child.diet, "");
  assert.equal(child.fears, "");
}

function assertCareVisible(child) {
  assert.equal(child.epiPen, true);
  assert.equal(child.foodsAvoid, "peanuts and dairy");
  assert.equal(child.diet, "lactose-free");
  assert.equal(child.fears, "dogs");
  assert.equal(child.allergies, "peanuts");
}

serial(
  "a parent who turned on the email code still receives epi-pen, foods to avoid, diet, and fears before the code",
  async () => {
    process.env.BETTER_AUTH_SECRET = SIGNING_PLACEHOLDER;
    loadChild(true, null);
    unsignedSession();
    const family = await getFamily({ context: { userId: PARENT } });
    assert.equal(family.children.length, 1);
    assertCareHidden(family.children[0]);
    const log = await listChildHealthLog({ context: { userId: PARENT } });
    assert.equal(log.rows.length, 1);
    assert.equal(log.rows[0].name, "Ada");
    assert.equal(log.rows[0].allergies, "");
    assert.equal(log.rows[0].medications, "");
    assert.equal(log.rows[0].immunizationNote, "");
  },
);

serial("the same parent sees those care fields after the email code is entered", async () => {
  process.env.BETTER_AUTH_SECRET = SIGNING_PLACEHOLDER;
  loadChild(true, null);
  signedSession(PARENT);
  const family = await getFamily({ context: { userId: PARENT } });
  assertCareVisible(family.children[0]);
  const log = await listChildHealthLog({ context: { userId: PARENT } });
  assert.equal(log.rows[0].allergies, "peanuts");
  assert.equal(log.rows[0].medications, "inhaler at lunch");
});

serial("a parent who has not turned on the email code still sees the care fields", async () => {
  process.env.BETTER_AUTH_SECRET = SIGNING_PLACEHOLDER;
  loadChild(false, null);
  unsignedSession();
  const family = await getFamily({ context: { userId: PARENT } });
  assertCareVisible(family.children[0]);
});

serial(
  "staff past the health grace period still receive epi-pen, foods to avoid, diet, and fears",
  async () => {
    process.env.BETTER_AUTH_SECRET = SIGNING_PLACEHOLDER;
    const started = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    loadChild(false, started);
    unsignedSession();
    const queue = await listDaycareIncoming({ context: { userId: STAFF } });
    assert.equal(queue.length, 1);
    assert.equal(queue[0].allergies, "");
    assert.equal(queue[0].epiPen, false);
    const note = String(queue[0].parentNote ?? "");
    assert.equal(note.includes("peanuts"), false);
    assert.equal(note.includes("EpiPen"), false);
    assert.equal(note.includes("asthma"), false);
    assert.ok(queue[0].child);
    assertCareHidden(queue[0].child);
    const desk = await getProvider({ context: { userId: STAFF } });
    assert.equal(desk.requests.length, 1);
    assert.equal(desk.requests[0].allergies, "");
    assert.equal(desk.requests[0].epiPen, false);
    const log = await listChildHealthLog({ context: { userId: STAFF } });
    assert.equal(log.rows[0].allergies, "");
    assert.equal(log.rows[0].medications, "");
    assert.equal(log.rows[0].immunizationNote, "");
  },
);

serial(
  "staff who entered the email code still see the care fields after the grace period",
  async () => {
    process.env.BETTER_AUTH_SECRET = SIGNING_PLACEHOLDER;
    const started = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    loadChild(false, started);
    signedSession(STAFF);
    const queue = await listDaycareIncoming({ context: { userId: STAFF } });
    assert.equal(queue[0].epiPen, true);
    assert.equal(queue[0].allergies, "peanuts");
    assert.equal(queue[0].child.foodsAvoid, "peanuts and dairy");
    assert.equal(queue[0].child.diet, "lactose-free");
    assert.equal(queue[0].child.fears, "dogs");
    const desk = await getProvider({ context: { userId: STAFF } });
    assert.equal(desk.requests[0].epiPen, true);
    assert.equal(desk.requests[0].allergies, "peanuts");
  },
);
