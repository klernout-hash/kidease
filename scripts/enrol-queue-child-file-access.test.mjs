// Spec for the daycare enrolment-queue child file. These tests fail while a
// signed-in centre member without the children view grant can read a family's
// health notes, pickup list, or home address. They pass once that file is
// returned only for an owner or a membership that holds the children view grant
// on the same centre as the booking.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { evaluateSameSiteRequest, resolveRequiredUserId } from "../src/lib/access-control.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__enrolQueueChildFileAccess";
const prefix = "enrol-queue-child-file:";

delete process.env.FEATURE_CHILD_PORTFOLIO_GATE;
delete process.env.FEATURE_COPARENT_EMAIL;
delete process.env.FEATURE_COPARENT_LINK;
delete process.env.FEATURE_CHILD_CHECKIN;
delete process.env.KIDEASE_ATTENDANCE_PREVIEW;
delete process.env.POSTHOG_FLAGS_KEY;
delete process.env.POSTHOG_PROJECT_API_KEY;
// A test-only key. Not a deployed secret. sealHealth reads it at call time.
process.env.CHILD_HEALTH_KEY = randomBytes(32).toString("hex");

const virtual = {
  serverFn: `
    export function createServerFn() {
      let validate = (value) => value;
      const builder = {
        middleware() { return builder; },
        validator(fn) { validate = fn; return builder; },
        handler(extractedFn, serverFn) {
          const impl = serverFn || extractedFn;
          return ({ context, data }) => impl({ context, data: validate(data) });
        },
      };
      return builder;
    }
    export function createServerOnlyFn(fn) { return fn; }
  `,
  db: `
    export const getSql = async () => globalThis.${stateKey}.sql;
    export function getSqlWithin() { return getSql(); }
    export async function ensureDbReady() {}
    export async function getPglite() { throw new Error("getPglite is out of scope"); }
  `,
  auth: "export const authMiddleware = {}; export const govAuthMiddleware = {}; export const secondFactorMiddleware = {};",
  // Session lookup boots Better Auth. The handlers under test receive the user id
  // authMiddleware already resolved. requireUserId's decision is exercised below.
  verify: `
    export class UnauthorizedError extends Error { status = 401; }
    export const authConfigured = true;
    export async function getSessionUser() { return null; }
    export async function getVerifiedAuthSession() { return null; }
    export async function requireUserId() { throw new UnauthorizedError(); }
  `,
};

const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/middleware.ts", "auth"],
    ["src/lib/auth/gov-middleware.ts", "auth"],
    ["src/lib/auth/verify.server.ts", "verify"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);

function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find(existsSync) ?? null;
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") {
      return { url: `${prefix}serverFn`, shortCircuit: true };
    }
    const file = resolveSource(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    const url = pathToFileURL(file).href;
    return { url: mockFiles.has(url) ? `${prefix}${mockFiles.get(url)}` : url, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (url.startsWith(prefix)) {
      return { format: "module", source: virtual[url.slice(prefix.length)], shortCircuit: true };
    }
    if (url.startsWith("file:") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
      const source = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
        fileName: url,
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const originalFetch = globalThis.fetch;
globalThis.fetch = () => {
  throw new Error("Network is forbidden in enrolment queue fixtures");
};

const { sealHealth } = await import("../src/lib/child-health-crypto.ts");
const { childPortfolioGateEnabled, coparentEmailEnabled } = await import("../src/lib/features.ts");
const { listDaycareIncoming } = await import("../src/lib/server/enrol-queue.ts");
const { listChildHealthLog } = await import("../src/lib/server/child-health-log.ts");
const { listCareFloor } = await import("../src/lib/server/care-floor.ts");
const { getProvider, getThread } = await import("../src/lib/server/family.ts");
const { rejectGovernmentOnPrivateApi } = await import("../src/lib/server/gov-guard.server.ts");

assert.equal(childPortfolioGateEnabled(), false);
assert.equal(coparentEmailEnabled(), false);

const LOCKED_ALLERGY = "marker-locked-allergy";
const LOCKED_MEDS = "marker-locked-meds";
const LOCKED_NOTES = "marker-locked-notes";
const LOCKED_DOCTOR = "marker-locked-doctor";
const LOCKED_DOCTOR_PHONE = "marker-locked-doctor-phone";
const LOCKED_EMERGENCY = "marker-locked-emergency";
const LOCKED_EMERGENCY_PHONE = "marker-locked-emergency-phone";
const LOCKED_PICKUP = "marker-locked-pickup";
const LOCKED_ADDRESS = "marker-locked-address";
const STAFF_ALLERGY = "marker-staff-allergy";
const STAFF_MEDS = "marker-staff-meds";
const STAFF_PICKUP = "marker-staff-pickup";
const STAFF_ADDRESS = "marker-staff-address";
const STAFF_DOCTOR = "marker-staff-doctor";
const STAFF_EMERGENCY = "marker-staff-emergency";
const OWNER_ALLERGY = "marker-owner-allergy";
const OWNER_MEDS = "marker-owner-meds";
const OWNER_PICKUP = "marker-owner-pickup";
const OWNER_ADDRESS = "marker-owner-address";
const SPLIT_A_ALLERGY = "marker-split-a-allergy";
const SPLIT_A_PICKUP = "marker-split-a-pickup";
const SPLIT_B_ALLERGY = "marker-split-b-allergy";
const SPLIT_B_MEDS = "marker-split-b-meds";
const SPLIT_B_PICKUP = "marker-split-b-pickup";
const SPLIT_B_ADDRESS = "marker-split-b-address";
const SWAP_B_PICKUP = "marker-swap-b-pickup";
const SWAP_B_ALLERGY = "marker-swap-b-allergy";
const THREAD_ALLERGY = "marker-thread-allergy";
const THREAD_PICKUP = "marker-thread-pickup";
const THREAD_ADDRESS = "marker-thread-address";
const HEALTH_LOG_ALLERGY = "marker-healthlog-allergy";
const HEALTH_LOG_MEDS = "marker-healthlog-meds";
const FLOOR_PICKUP = "marker-floor-pickup";
const PROVIDER_ALLERGY = "marker-provider-allergy";

const LOCKED_SECRETS = [
  LOCKED_ALLERGY,
  LOCKED_MEDS,
  LOCKED_NOTES,
  LOCKED_DOCTOR,
  LOCKED_DOCTOR_PHONE,
  LOCKED_EMERGENCY,
  LOCKED_EMERGENCY_PHONE,
  LOCKED_PICKUP,
  LOCKED_ADDRESS,
];
const STAFF_SECRETS = [
  STAFF_ALLERGY,
  STAFF_MEDS,
  STAFF_PICKUP,
  STAFF_ADDRESS,
  STAFF_DOCTOR,
  STAFF_EMERGENCY,
];
const SPLIT_B_SECRETS = [SPLIT_B_ALLERGY, SPLIT_B_MEDS, SPLIT_B_PICKUP, SPLIT_B_ADDRESS];

const noneGrants = {
  bills: "none",
  messages: "none",
  children: "none",
  listing: "none",
  calendar: "none",
  schedule: "none",
  requests: "none",
  documents: "none",
};
const childrenViewGrants = { ...noneGrants, children: "view" };

const pg = new PGlite();
await pg.exec(`
  create table daycares (
    id text primary key,
    name text,
    slug text,
    province text,
    photos text,
    phone text,
    contact_email text,
    address text,
    city text,
    postal_code text,
    lat double precision,
    lng double precision,
    facility_type text,
    amenities text,
    show_public_address boolean,
    timezone text,
    name_fr text,
    tagline text,
    tagline_fr text,
    description text,
    description_fr text,
    hours text,
    hours_fr text,
    age_min_months int,
    age_max_months int,
    infant_monthly int,
    toddler_monthly int,
    preschool_monthly int,
    spots_infant int,
    spots_toddler int,
    spots_preschool int,
    waitlist int,
    rating_x10 int,
    review_count int,
    license_number text,
    languages text,
    verified int,
    listing_active int,
    is_test int,
    visibility text
  );
  create table "user" (
    id text primary key,
    name text,
    email text,
    "emailVerified" boolean
  );
  create table "account" ("userId" text, "providerId" text);
  create table profiles (
    user_id text primary key,
    role text,
    display_name text,
    phone text,
    city text,
    locale text,
    selected_plan text,
    selected_addons text,
    stripe_subscription_status text,
    featured_city_status text,
    featured_city_centre_id text,
    upgrade_card_dismissed_at timestamptz,
    created_at timestamptz
  );
  create table provider_daycares (user_id text, daycare_id text);
  create table centre_members (
    id text,
    daycare_id text,
    user_id text,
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
  create table bookings (
    id text primary key,
    user_id text,
    daycare_id text,
    child_id text,
    start_month text,
    start_date text,
    schedule text,
    days text,
    parent_note text,
    parent_name text,
    conversation_id text,
    age_group text,
    status text,
    monthly_amount int,
    created_at timestamptz
  );
  create table payments (
    id text,
    booking_id text,
    status text,
    created_at timestamptz
  );
  create table safety_blocks (
    id text,
    blocker_user_id text,
    blocked_user_id text,
    daycare_id text
  );
  create table second_factor_prefs (
    user_id text primary key,
    parent_opt_in boolean,
    provider_grace_started_at timestamptz
  );
  create table child_profile_access (
    id text,
    child_id text,
    actor_id text,
    action text,
    daycare_id text
  );
  create table conversations (
    id text primary key,
    user_id text,
    daycare_id text,
    last_at timestamptz
  );
  create table messages (
    id text primary key,
    conversation_id text,
    sender text,
    body text,
    created_at timestamptz,
    kind text
  );
  create table daycare_views (daycare_id text, count int, viewed_on date);
  create table child_profile_shares (child_id text, daycare_id text, shared int, primary key (child_id, daycare_id));
  create table care_floor_records (
    id text,
    daycare_id text,
    kind text,
    booking_id text,
    payload jsonb,
    created_at timestamptz,
    closed_at timestamptz
  );
`);

const state = {
  swap: false,
  swapped: false,
  inflight: 0,
  idle: null,
  sql: null,
};
globalThis[stateKey] = state;

function seal(value) {
  const sealed = sealHealth(value);
  assert.equal(typeof sealed, "string");
  assert.match(sealed, /^ke1:/);
  assert.equal(sealed.includes(value), false);
  return sealed;
}

async function run(text, values = []) {
  state.inflight += 1;
  try {
    const rows = (await pg.query(text, values)).rows;
    if (
      state.swap &&
      !state.swapped &&
      /from\s+centre_members/i.test(text) &&
      /permission/i.test(text) &&
      !/\bbookings\b/i.test(text) &&
      !/\bchildren\b/i.test(text)
    ) {
      state.swapped = true;
      await pg.query(
        `update centre_members set daycare_id = 'centre-b' where user_id = 'user-swap' and daycare_id = 'centre-a'`,
      );
    }
    return rows;
  } finally {
    state.inflight -= 1;
    if (state.inflight === 0 && state.idle) {
      const wake = state.idle;
      state.idle = null;
      wake();
    }
  }
}

state.sql = async (strings, ...values) => {
  let text = strings[0];
  for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
  return run(text, values);
};
state.sql.query = (text, values) => run(text, values ?? []);

async function drain() {
  while (state.inflight > 0) {
    await new Promise((resolve) => {
      state.idle = resolve;
    });
  }
}

async function signedIn(userId) {
  assert.equal(
    evaluateSameSiteRequest({
      secFetchSite: "same-origin",
      secFetchDest: "empty",
      secFetchMode: "cors",
      method: "GET",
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
  await rejectGovernmentOnPrivateApi(decided.userId);
  return decided.userId;
}

function dumped(value) {
  return JSON.stringify(value);
}

function assertSecretsAbsent(value, secrets) {
  const text = dumped(value);
  for (const secret of secrets) {
    assert.equal(text.includes(secret), false, `response included ${secret}`);
  }
}

function assertNoHealthFile(value, secrets) {
  assertSecretsAbsent(value, secrets);
  const text = dumped(value);
  assert.equal(text.includes('"epiPen":true'), false);
  assert.equal(text.includes("ke1:"), false);
}

async function accessRows(actorId, childId) {
  await drain();
  const params = childId ? [actorId, childId] : [actorId];
  const where = childId ? "actor_id = $1 and child_id = $2" : "actor_id = $1";
  return (
    await pg.query(`select child_id, action from child_profile_access where ${where}`, params)
  ).rows;
}

async function seed() {
  state.swap = false;
  state.swapped = false;
  await pg.exec(`
    truncate provider_daycares, centre_members, children, bookings, payments, safety_blocks,
      second_factor_prefs, child_profile_access, conversations, messages, daycare_views,
      care_floor_records, profiles, "user", "account", daycares, child_profile_shares;
  `);
  await pg.query(
    `insert into daycares (
      id, name, slug, province, photos, phone, contact_email, address, city, postal_code,
      languages, amenities, hours, hours_fr, spots_infant, spots_toddler, spots_preschool,
      waitlist, rating_x10, review_count, verified, listing_active, is_test
    ) values
      ('centre-locked', 'Locked Centre', 'locked-centre', 'ON', '', null, null, '1 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0),
      ('centre-staff', 'Staff Centre', 'staff-centre', 'ON', '', null, null, '2 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0),
      ('centre-owner', 'Owner Centre', 'owner-centre', 'ON', '', null, null, '3 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0),
      ('centre-a', 'Split A', 'split-a', 'ON', '', null, null, '4 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0),
      ('centre-b', 'Split B', 'split-b', 'ON', '', null, null, '5 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0),
      ('centre-floor', 'Floor Centre', 'floor-centre', 'ON', '', null, null, '6 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0),
      ('centre-thread', 'Thread Centre', 'thread-centre', 'ON', '', null, null, '7 Synthetic St', 'Ottawa', 'K1A 0A6', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 1, 0)`,
  );
  const kids = [
    [
      "child-locked",
      "centre-locked",
      LOCKED_ALLERGY,
      LOCKED_MEDS,
      LOCKED_NOTES,
      LOCKED_DOCTOR,
      LOCKED_DOCTOR_PHONE,
      LOCKED_EMERGENCY,
      LOCKED_EMERGENCY_PHONE,
      LOCKED_PICKUP,
      LOCKED_ADDRESS,
    ],
    [
      "child-staff",
      "centre-staff",
      STAFF_ALLERGY,
      STAFF_MEDS,
      "marker-staff-notes",
      STAFF_DOCTOR,
      "marker-staff-doctor-phone",
      STAFF_EMERGENCY,
      "marker-staff-emergency-phone",
      STAFF_PICKUP,
      STAFF_ADDRESS,
    ],
    [
      "child-owner",
      "centre-owner",
      OWNER_ALLERGY,
      OWNER_MEDS,
      "marker-owner-notes",
      "marker-owner-doctor",
      "marker-owner-doctor-phone",
      "marker-owner-emergency",
      "marker-owner-emergency-phone",
      OWNER_PICKUP,
      OWNER_ADDRESS,
    ],
    [
      "child-split-a",
      "centre-a",
      SPLIT_A_ALLERGY,
      "marker-split-a-meds",
      "marker-split-a-notes",
      "marker-split-a-doctor",
      "marker-split-a-doctor-phone",
      "marker-split-a-emergency",
      "marker-split-a-emergency-phone",
      SPLIT_A_PICKUP,
      "marker-split-a-address",
    ],
    [
      "child-split-b",
      "centre-b",
      SPLIT_B_ALLERGY,
      SPLIT_B_MEDS,
      "marker-split-b-notes",
      "marker-split-b-doctor",
      "marker-split-b-doctor-phone",
      "marker-split-b-emergency",
      "marker-split-b-emergency-phone",
      SPLIT_B_PICKUP,
      SPLIT_B_ADDRESS,
    ],
    [
      "child-swap-a",
      "centre-a",
      "marker-swap-a-allergy",
      "marker-swap-a-meds",
      "marker-swap-a-notes",
      "marker-swap-a-doctor",
      "marker-swap-a-doctor-phone",
      "marker-swap-a-emergency",
      "marker-swap-a-emergency-phone",
      "marker-swap-a-pickup",
      "marker-swap-a-address",
    ],
    [
      "child-swap-b",
      "centre-b",
      SWAP_B_ALLERGY,
      "marker-swap-b-meds",
      "marker-swap-b-notes",
      "marker-swap-b-doctor",
      "marker-swap-b-doctor-phone",
      "marker-swap-b-emergency",
      "marker-swap-b-emergency-phone",
      SWAP_B_PICKUP,
      "marker-swap-b-address",
    ],
    [
      "child-health",
      "centre-locked",
      HEALTH_LOG_ALLERGY,
      HEALTH_LOG_MEDS,
      "marker-healthlog-notes",
      "marker-healthlog-doctor",
      "marker-healthlog-doctor-phone",
      "marker-healthlog-emergency",
      "marker-healthlog-emergency-phone",
      "marker-healthlog-pickup",
      "marker-healthlog-address",
    ],
    [
      "child-floor",
      "centre-floor",
      "marker-floor-allergy",
      "marker-floor-meds",
      "marker-floor-notes",
      "marker-floor-doctor",
      "marker-floor-doctor-phone",
      "marker-floor-emergency",
      "marker-floor-emergency-phone",
      FLOOR_PICKUP,
      "marker-floor-address",
    ],
    [
      "child-thread",
      "centre-thread",
      THREAD_ALLERGY,
      "marker-thread-meds",
      "marker-thread-notes",
      "marker-thread-doctor",
      "marker-thread-doctor-phone",
      "marker-thread-emergency",
      "marker-thread-emergency-phone",
      THREAD_PICKUP,
      THREAD_ADDRESS,
    ],
    [
      "child-provider",
      "centre-staff",
      PROVIDER_ALLERGY,
      "marker-provider-meds",
      "marker-provider-notes",
      "marker-provider-doctor",
      "marker-provider-doctor-phone",
      "marker-provider-emergency",
      "marker-provider-emergency-phone",
      "marker-provider-pickup",
      "marker-provider-address",
    ],
  ];
  for (const [id, , allergy, meds, notes, doctor, doctorPhone, emergency, emergencyPhone] of kids) {
    await pg.query(
      `insert into children (
        id, user_id, name, birthdate, allergies, epi_pen, medical_notes, medications,
        doctor_name, doctor_phone, emergency_name, emergency_phone, pickup_people, home_address,
        immunization_status, notes
      ) values (
        $1, 'parent-synthetic', $2, '2022-04-04', $3, true, $4, $5, $6, $7, $8, $9, $10, $11, 'record', $4
      )`,
      [
        id,
        id,
        seal(allergy),
        seal(notes),
        seal(meds),
        seal(doctor),
        seal(doctorPhone),
        seal(emergency),
        seal(emergencyPhone),
        kids.find((row) => row[0] === id)[9],
        kids.find((row) => row[0] === id)[10],
      ],
    );
  }
  const bookings = [
    ["book-locked", "centre-locked", "child-locked", "conv-locked"],
    ["book-staff", "centre-staff", "child-staff", "conv-staff"],
    ["book-owner", "centre-owner", "child-owner", "conv-owner"],
    ["book-split-a", "centre-a", "child-split-a", "conv-split-a"],
    ["book-split-b", "centre-b", "child-split-b", "conv-split-b"],
    ["book-swap-a", "centre-a", "child-swap-a", "conv-swap-a"],
    ["book-swap-b", "centre-b", "child-swap-b", "conv-swap-b"],
    ["book-health", "centre-locked", "child-health", "conv-health"],
    ["book-floor", "centre-floor", "child-floor", "conv-floor"],
    ["book-thread", "centre-thread", "child-thread", "conv-thread"],
    ["book-provider", "centre-staff", "child-provider", "conv-provider"],
  ];
  for (const [id, daycareId, childId, conversationId] of bookings) {
    await pg.query(
      `insert into bookings (
        id, user_id, daycare_id, child_id, start_month, start_date, schedule, days,
        parent_note, parent_name, conversation_id, age_group, status, monthly_amount, created_at
      ) values (
        $1, 'parent-synthetic', $2, $3, '2026-12', '2026-12-01', 'full', '',
        '', 'Synthetic Parent', $4, 'toddler', 'accepted', 0, '2026-11-01T00:00:00Z'
      )`,
      [id, daycareId, childId, conversationId],
    );
    await pg.query(
      `insert into conversations (id, user_id, daycare_id, last_at) values ($1, 'parent-synthetic', $2, '2026-11-01T00:00:00Z')`,
      [conversationId, daycareId],
    );
    // Combined with #1207/#1208: a centre opens a child file only after the parent shares it.
    // Every enrolment here is shared, so the grant is the only thing these cases vary.
    await pg.query(`insert into child_profile_shares (child_id, daycare_id, shared) values ($1, $2, 1)`, [
      childId,
      daycareId,
    ]);
  }
  await pg.query(
    `insert into centre_members (id, daycare_id, user_id, role, status, permission_preset, permissions) values
      ('mem-locked', 'centre-locked', 'user-locked', 'staff', 'active', 'custom', $1::jsonb),
      ('mem-inactive', 'centre-locked', 'user-inactive', 'staff', 'invited', 'custom', $1::jsonb),
      ('mem-staff', 'centre-staff', 'user-staff', 'staff', 'active', 'staff', null),
      ('mem-split-a', 'centre-a', 'user-split', 'staff', 'active', 'custom', $2::jsonb),
      ('mem-split-b', 'centre-b', 'user-split', 'staff', 'active', 'custom', $1::jsonb),
      ('mem-swap', 'centre-a', 'user-swap', 'staff', 'active', 'custom', $2::jsonb),
      ('mem-floor', 'centre-floor', 'user-floor', 'staff', 'active', 'custom', $1::jsonb),
      ('mem-thread', 'centre-thread', 'user-thread', 'staff', 'active', 'staff', null)`,
    [JSON.stringify(noneGrants), JSON.stringify(childrenViewGrants)],
  );
  await pg.query(
    `insert into provider_daycares (user_id, daycare_id) values ('user-owner', 'centre-owner')`,
  );
  await pg.query(
    `insert into profiles (user_id, role) values
      ('user-locked', 'provider'),
      ('user-staff', 'provider'),
      ('user-split', 'provider'),
      ('user-swap', 'provider'),
      ('user-floor', 'provider'),
      ('user-thread', 'provider'),
      ('user-owner', 'provider'),
      ('user-outsider', 'parent'),
      ('user-inactive', 'provider'),
      ('user-government', 'government')`,
  );
}

before(async () => {
  await seed();
});

after(async () => {
  await pg.close();
  hooks.deregister();
  delete globalThis[stateKey];
  globalThis.fetch = originalFetch;
  delete process.env.CHILD_HEALTH_KEY;
});

test("a custom member with children and documents set to none does not receive the child file", async () => {
  await seed();
  const userId = await signedIn("user-locked");
  const rows = await listDaycareIncoming({ context: { userId } });
  assertNoHealthFile(rows, LOCKED_SECRETS);
  assert.deepEqual(await accessRows(userId, "child-locked"), []);
});

test("the staff preset, which has no children grant, does not receive the child file", async () => {
  await seed();
  const userId = await signedIn("user-staff");
  const rows = await listDaycareIncoming({ context: { userId } });
  assertNoHealthFile(rows, STAFF_SECRETS);
  assert.deepEqual(await accessRows(userId, "child-staff"), []);
});

test("children view on one centre does not open the child file at another centre", async () => {
  await seed();
  const userId = await signedIn("user-split");
  const rows = await listDaycareIncoming({ context: { userId } });
  const text = dumped(rows);
  assert.equal(text.includes(SPLIT_A_ALLERGY), true);
  assert.equal(text.includes(SPLIT_A_PICKUP), true);
  assertSecretsAbsent(rows, SPLIT_B_SECRETS);
  assert.deepEqual(await accessRows(userId, "child-split-b"), []);
});

test("a grant read must not be applied to a different centre than the one that was read", async () => {
  await seed();
  state.swap = true;
  const userId = await signedIn("user-swap");
  const rows = await listDaycareIncoming({ context: { userId } });
  assertSecretsAbsent(rows, [SWAP_B_ALLERGY, SWAP_B_PICKUP, "marker-swap-b-address"]);
  assert.deepEqual(await accessRows(userId, "child-swap-b"), []);
});

test("the centre owner still receives the decrypted child file for that centre", async () => {
  await seed();
  const userId = await signedIn("user-owner");
  const rows = await listDaycareIncoming({ context: { userId } });
  const text = dumped(rows);
  assert.equal(text.includes(OWNER_ALLERGY), true);
  assert.equal(text.includes(OWNER_MEDS), true);
  assert.equal(text.includes(OWNER_PICKUP), true);
  assert.equal(text.includes(OWNER_ADDRESS), true);
  assert.equal(text.includes("ke1:"), false);
});

test("a signed-in person who is not an active member receives no child file", async () => {
  await seed();
  for (const userId of ["user-outsider", "user-inactive"]) {
    const actor = await signedIn(userId);
    const rows = await listDaycareIncoming({ context: { userId: actor } });
    assertNoHealthFile(rows, [...LOCKED_SECRETS, ...STAFF_SECRETS, SPLIT_B_ALLERGY, OWNER_ALLERGY]);
    assert.deepEqual(await accessRows(actor), []);
  }
});

test("the health log does not decrypt allergies or medications without the children view grant", async () => {
  await seed();
  const userId = await signedIn("user-locked");
  const result = await listChildHealthLog({ context: { userId } });
  assertSecretsAbsent(result, [HEALTH_LOG_ALLERGY, HEALTH_LOG_MEDS, LOCKED_ALLERGY, LOCKED_MEDS]);
});

test("a lead with the children view grant can still read the health log for that centre", async () => {
  await seed();
  await pg.query(
    `update centre_members set permission_preset = 'lead', permissions = null
     where user_id = 'user-locked' and daycare_id = 'centre-locked'`,
  );
  const userId = await signedIn("user-locked");
  const result = await listChildHealthLog({ context: { userId } });
  const text = dumped(result);
  assert.equal(text.includes(HEALTH_LOG_ALLERGY), true);
  assert.equal(text.includes(HEALTH_LOG_MEDS), true);
});

test("the care floor does not return pickup names without the children view grant", async () => {
  await seed();
  const userId = await signedIn("user-floor");
  const result = await listCareFloor({ context: { userId }, data: { daycareId: "centre-floor" } });
  assertSecretsAbsent(result, [FLOOR_PICKUP]);
});

test("a member with the children view grant still sees pickup names on the care floor", async () => {
  await seed();
  await pg.query(
    `update centre_members set permission_preset = 'lead', permissions = null where user_id = 'user-floor'`,
  );
  const userId = await signedIn("user-floor");
  const result = await listCareFloor({ context: { userId }, data: { daycareId: "centre-floor" } });
  assert.equal(dumped(result).includes(FLOOR_PICKUP), true);
});

test("the provider desk request list does not decrypt allergies without the children view grant", async () => {
  await seed();
  const userId = await signedIn("user-staff");
  const result = await getProvider({ context: { userId } });
  assertNoHealthFile(result.requests, [PROVIDER_ALLERGY, STAFF_ALLERGY]);
});

test("the centre owner still receives decrypted allergies on the provider desk", async () => {
  await seed();
  const userId = await signedIn("user-owner");
  const result = await getProvider({ context: { userId } });
  const text = dumped(result.requests);
  assert.equal(text.includes(OWNER_ALLERGY), true);
  assert.equal(text.includes("ke1:"), false);
});

test("a message thread does not return the child file without the children view grant", async () => {
  await seed();
  const userId = await signedIn("user-thread");
  const result = await getThread({
    context: { userId },
    data: { conversationId: "conv-thread", markRead: false },
  });
  assertNoHealthFile(result, [THREAD_ALLERGY, THREAD_PICKUP, THREAD_ADDRESS]);
  assert.deepEqual(await accessRows(userId, "child-thread"), []);
});

test("a lead with the children view grant can still open the child file on a message thread", async () => {
  await seed();
  await pg.query(
    `update centre_members set permission_preset = 'lead', permissions = null where user_id = 'user-thread'`,
  );
  const userId = await signedIn("user-thread");
  const result = await getThread({
    context: { userId },
    data: { conversationId: "conv-thread", markRead: false },
  });
  const text = dumped(result);
  assert.equal(text.includes(THREAD_ALLERGY), true);
  assert.equal(text.includes(THREAD_PICKUP), true);
  assert.equal(text.includes(THREAD_ADDRESS), true);
});
