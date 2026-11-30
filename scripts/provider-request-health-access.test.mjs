// Staff with the default preset must not receive child health from provider
// request lists. These assertions fail until that disclosure is removed.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";

// Obvious fixture key. Not a deployed secret.
process.env.CHILD_HEALTH_KEY = "00".repeat(32);
delete process.env.FEATURE_CHILD_PORTFOLIO_GATE;
delete process.env.FEATURE_COPARENT_EMAIL;
delete process.env.FEATURE_COPARENT_LINK;
delete process.env.POSTHOG_FLAGS_KEY;
delete process.env.VERCEL_ENV;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__providerRequestHealthAccess";
const prefix = "provider-request-health:";
const virtual = {
  serverFn: `
    export function createServerFn() {
      let validate = (value) => value;
      const builder = {
        middleware() { return builder; },
        validator(fn) { validate = fn; return builder; },
        handler(fn) {
          return async (input = {}) => fn({ context: input.context, data: await validate(input.data) });
        },
      };
      return builder;
    }
    export function createServerOnlyFn(fn) { return fn; }
    export function createMiddleware() {
      const api = {
        client() { return api; },
        server() { return api; },
        middleware() { return api; },
        inputValidator() { return api; },
      };
      return api;
    }
    export function createStart() { return {}; }
  `,
  db: `
    export const dbSource = "pglite";
    export const getSql = async () => globalThis.${stateKey}.sql;
    export const getSqlWithin = async () => globalThis.${stateKey}.sql;
    export function ensureDbReady() { return Promise.resolve(); }
    export function getPglite() { return Promise.reject(new Error("fixture queries use getSql")); }
  `,
};
const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);

function isFile(candidate) {
  return existsSync(candidate) && statSync(candidate).isFile();
}

function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:")) file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  const candidates = [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`, `${file}.js`, join(file, "index.ts"), join(file, "index.tsx")];
  return candidates.find(isFile) ?? null;
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: `${prefix}serverFn`, shortCircuit: true };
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
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        fileName: url,
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const originalFetch = globalThis.fetch;
globalThis.fetch = () => {
  throw new Error("Network is forbidden in provider request health fixtures");
};

const { sealHealth } = await import("../src/lib/child-health-crypto.ts");
const { getProvider, getThread } = await import("../src/lib/server/family.ts");
const { listDaycareIncoming } = await import("../src/lib/server/enrol-queue.ts");
const { listChildHealthLog } = await import("../src/lib/server/child-health-log.ts");

const CENTRE_A = "centre-a";
const CENTRE_B = "centre-b";
const OWNER = "owner-a";
const STAFF = "staff-floor";
const SPLIT = "staff-split";
const CUSTOM = "staff-custom";
const REVOKED = "staff-revoked";
const STRANGER = "stranger";
const PARENT = "parent-ada";

const CASES = {
  inquiry: {
    bookingId: "booking-inquiry",
    childId: "child-inquiry",
    conversationId: "conv-inquiry",
    daycareId: CENTRE_A,
    name: "Inquiry Child",
    birth: "2019-04-02",
    allergy: "fixture-allergy-inquiry",
    medical: "fixture-medical-inquiry",
    status: "requested",
    shared: false,
  },
  declined: {
    bookingId: "booking-declined",
    childId: "child-declined",
    conversationId: "conv-declined",
    daycareId: CENTRE_A,
    name: "Declined Child",
    birth: "2019-05-03",
    allergy: "fixture-allergy-declined",
    medical: "fixture-medical-declined",
    status: "declined",
    shared: false,
  },
  private: {
    bookingId: "booking-private",
    childId: "child-private",
    conversationId: "conv-private",
    daycareId: CENTRE_A,
    name: "Private Child",
    birth: "2019-06-04",
    allergy: "fixture-allergy-private",
    medical: "fixture-medical-private",
    status: "accepted",
    shared: false,
  },
  shared: {
    bookingId: "booking-shared",
    childId: "child-shared",
    conversationId: "conv-shared",
    daycareId: CENTRE_A,
    name: "Shared Child",
    birth: "2019-07-05",
    allergy: "fixture-allergy-shared",
    medical: "fixture-medical-shared",
    status: "accepted",
    shared: true,
  },
  active: {
    bookingId: "booking-active",
    childId: "child-active",
    conversationId: "conv-active",
    daycareId: CENTRE_A,
    name: "Active Child",
    birth: "2019-08-06",
    allergy: "fixture-allergy-active",
    medical: "fixture-medical-active",
    status: "active",
    shared: true,
  },
  otherCentre: {
    bookingId: "booking-other",
    childId: "child-other",
    conversationId: "conv-other",
    daycareId: CENTRE_B,
    name: "Other Centre Child",
    birth: "2019-09-07",
    allergy: "fixture-allergy-other",
    medical: "fixture-medical-other",
    status: "accepted",
    shared: true,
  },
};

const pg = new PGlite();
await pg.exec(`
  create table daycares (
    id text primary key, name text, slug text, province text, city text, address text,
    postal_code text, photos text, phone text, contact_email text, claim_status text,
    claimed_at timestamptz, is_test int, listing_active int, lat double precision, lng double precision,
    facility_type text, amenities text, show_public_address boolean, hours text, languages text,
    license_photo text, visibility text
  );
  create table "user" (id text primary key, name text, email text, "emailVerified" boolean);
  create table account ("userId" text, "providerId" text);
  create table profiles (
    user_id text primary key, role text, display_name text, phone text, city text,
    selected_plan text, selected_addons text, stripe_subscription_status text,
    featured_city_status text, featured_city_centre_id text, upgrade_card_dismissed_at timestamptz
  );
  create table provider_daycares (user_id text, daycare_id text);
  create table centre_members (
    user_id text, daycare_id text, role text, status text,
    permission_preset text, permissions jsonb
  );
  create table children (
    id text primary key, user_id text, name text, preferred_name text, birthdate text,
    allergies text, epi_pen boolean, medical_notes text, medications text,
    doctor_name text, doctor_phone text, foods_like text, foods_avoid text, diet text,
    likes text, comfort_item text, nap_routine text, toilet text, home_language text,
    soothes text, fears text, emergency_name text, emergency_phone text, pickup_people text,
    photo_ok boolean, sunscreen_ok boolean, notes text, immunization_status text,
    immunization_note text, home_address text, created_at timestamptz default now()
  );
  create table bookings (
    id text primary key, user_id text, daycare_id text, child_id text, start_month text,
    start_date text, schedule text, days text, parent_note text, parent_name text,
    conversation_id text, age_group text, status text, monthly_amount int,
    created_at timestamptz default now(), share_consent_at timestamptz
  );
  create table conversations (id text primary key, user_id text, daycare_id text, last_at timestamptz, staff_note text);
  create table messages (id text primary key, conversation_id text, sender text, body text, kind text, created_at timestamptz default now());
  create table payments (id text primary key, booking_id text, status text, created_at timestamptz default now());
  create table daycare_views (daycare_id text, count int, viewed_on date);
  create table listing_claims (daycare_id text, license_photo text, created_at timestamptz);
  create table tour_requests (
    id text primary key, daycare_id text, conversation_id text, user_id text, created_at timestamptz, status text
  );
  create table child_profile_shares (child_id text, daycare_id text, shared int, primary key (child_id, daycare_id));
  create table second_factor_prefs (
    user_id text primary key, parent_opt_in boolean, provider_grace_started_at timestamptz
  );
  create table child_profile_access (id text primary key, child_id text, actor_id text, action text, daycare_id text);
  create table safety_blocks (blocker_user_id text, blocked_user_id text, daycare_id text);
  create table conversation_reads (conversation_id text, user_id text, last_read_at timestamptz, primary key (conversation_id, user_id));
  create table conversation_user_state (
    conversation_id text, user_id text, marked_unread boolean, updated_at timestamptz
  );
`);

function bindSql() {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values) => run(text, values ?? []);
  globalThis[stateKey] = { sql };
}

bindSql();

async function seed() {
  const custom = JSON.stringify({
    bills: "none",
    messages: "edit",
    children: "none",
    listing: "view",
    calendar: "edit",
    schedule: "edit",
    requests: "edit",
    documents: "view",
  });
  await pg.exec(`
    insert into daycares (id, name, slug, province, city, address, photos, phone, listing_active, lat, lng) values
      ('${CENTRE_A}', 'Centre A', 'centre-a', 'ON', 'Ottawa', '1 Fixture Street', '', '613-555-0100', 1, 45.4, -75.7),
      ('${CENTRE_B}', 'Centre B', 'centre-b', 'ON', 'Ottawa', '2 Fixture Street', '', '613-555-0101', 1, 45.4, -75.7);
    insert into "user" (id, name, email, "emailVerified") values
      ('${OWNER}', 'Centre Owner', 'owner@example.invalid', true),
      ('${STAFF}', 'Floor Staff', 'staff@example.invalid', true),
      ('${SPLIT}', 'Split Staff', 'split@example.invalid', true),
      ('${CUSTOM}', 'Custom Staff', 'custom@example.invalid', true),
      ('${REVOKED}', 'Revoked Staff', 'revoked@example.invalid', true),
      ('${STRANGER}', 'Stranger', 'stranger@example.invalid', true),
      ('${PARENT}', 'Ada Parent', 'ada@example.invalid', true);
    insert into profiles (user_id, role) values
      ('${OWNER}', 'provider'),
      ('${STAFF}', 'provider'),
      ('${SPLIT}', 'provider'),
      ('${CUSTOM}', 'provider'),
      ('${REVOKED}', 'provider'),
      ('${STRANGER}', 'parent'),
      ('${PARENT}', 'parent');
    insert into provider_daycares values ('${OWNER}', '${CENTRE_A}');
    insert into centre_members (user_id, daycare_id, role, status, permission_preset, permissions) values
      ('${STAFF}', '${CENTRE_A}', 'staff', 'active', 'staff', null),
      ('${STAFF}', '${CENTRE_B}', 'staff', 'active', 'staff', null),
      ('${SPLIT}', '${CENTRE_A}', 'staff', 'active', 'lead', null),
      ('${SPLIT}', '${CENTRE_B}', 'staff', 'active', 'staff', null),
      ('${CUSTOM}', '${CENTRE_A}', 'staff', 'active', 'custom', '${custom}'::jsonb),
      ('${REVOKED}', '${CENTRE_A}', 'staff', 'revoked', 'staff', null);
  `);
  let minute = 0;
  for (const row of Object.values(CASES)) {
    minute += 1;
    const sealedAllergy = sealHealth(row.allergy);
    const sealedMedical = sealHealth(row.medical);
    assert.ok(sealedAllergy?.startsWith("ke1:"));
    assert.ok(sealedMedical?.startsWith("ke1:"));
    await pg.query(
      `insert into children (
         id, user_id, name, birthdate, allergies, epi_pen, medical_notes
       ) values ($1, $2, $3, $4, $5, true, $6)`,
      [row.childId, PARENT, row.name, row.birth, sealedAllergy, sealedMedical],
    );
    await pg.query(
      `insert into conversations (id, user_id, daycare_id, last_at) values ($1, $2, $3, now())`,
      [row.conversationId, PARENT, row.daycareId],
    );
    await pg.query(
      `insert into bookings (
         id, user_id, daycare_id, child_id, start_month, start_date, schedule, days,
         parent_note, parent_name, conversation_id, age_group, status, monthly_amount,
         created_at, share_consent_at
       ) values (
         $1, $2, $3, $4, '2026-12', '2026-12-01', 'full', 'mon',
         'Please contact us', 'Ada Parent', $5, 'toddler', $6, 0,
         timestamptz '2026-11-01 00:00:00+00' + ($7::text || ' minutes')::interval, now()
       )`,
      [row.bookingId, PARENT, row.daycareId, row.childId, row.conversationId, row.status, String(minute)],
    );
    if (row.shared) {
      await pg.query(
        `insert into child_profile_shares (child_id, daycare_id, shared) values ($1, $2, 1)`,
        [row.childId, row.daycareId],
      );
    }
  }
}

await seed();

function calls(userId) {
  return {
    provider: () => getProvider({ context: { userId } }),
    incoming: () => listDaycareIncoming({ context: { userId } }),
    thread: (conversationId) => getThread({ context: { userId }, data: { conversationId, markRead: false } }),
    healthLog: () => listChildHealthLog({ context: { userId } }),
  };
}

function logBlob(result) {
  return JSON.stringify(result ?? null);
}

function rowFrom(list, bookingId) {
  return (list ?? []).find((row) => row?.id === bookingId || row?.booking?.id === bookingId) ?? null;
}

function leaked(value, child) {
  const blob = JSON.stringify(value ?? null);
  return (
    blob.includes(child.allergy) ||
    blob.includes(child.medical) ||
    blob.includes(child.birth) ||
    blob.includes("ke1:") ||
    blob.includes('"epiPen":true')
  );
}

function assertHidden(value, child, label) {
  const listed = rowFrom(value.requests ?? value, child.bookingId);
  assert.ok(listed || value?.child || value?.booking, `${label} did not return the request row`);
  const subject = listed ?? value;
  assert.equal(subject.childName ?? subject.booking?.childName ?? subject.child?.name, child.name);
  assert.equal(leaked(subject, child), false, `${label} disclosed child health`);
}

function assertVisible(value, child, label) {
  const listed = rowFrom(value.requests ?? value, child.bookingId);
  const subject = listed ?? value;
  assert.ok(subject, `${label} dropped an enrolled shared child`);
  const blob = JSON.stringify(subject);
  assert.equal(blob.includes(child.allergy), true, `${label} hid a shared enrolled allergy`);
  assert.equal(blob.includes(child.birth), true, `${label} hid a shared enrolled birth date`);
  assert.equal(blob.includes('"epiPen":true'), true, `${label} hid a shared enrolled epi-pen flag`);
  assert.equal(blob.includes("ke1:"), false, `${label} returned sealed health text`);
}

describe("provider request health access", { concurrency: 1 }, () => {
  test("default staff getProvider hides health on every booking", async () => {
    const desk = await calls(STAFF).provider();
    for (const child of Object.values(CASES)) {
      assertHidden({ requests: desk.requests }, child, `getProvider ${child.bookingId}`);
    }
  });

  test("default staff incoming list hides health, including during the email-code grace", async () => {
    const rows = await calls(STAFF).incoming();
    for (const child of Object.values(CASES)) {
      assertHidden(rows, child, `listDaycareIncoming ${child.bookingId}`);
    }
  });

  test("portfolio gate still hides health for an unaccepted request", async () => {
    process.env.FEATURE_CHILD_PORTFOLIO_GATE = "1";
    try {
      const rows = await calls(STAFF).incoming();
      assertHidden(rows, CASES.inquiry, "portfolio gate inquiry");
      const lead = await calls(SPLIT).incoming();
      assertHidden(lead, CASES.inquiry, "lead portfolio inquiry");
      assertHidden(lead, CASES.private, "lead portfolio unshared enrolment");
      assertVisible(lead, CASES.shared, "lead portfolio shared enrolment");
    } finally {
      delete process.env.FEATURE_CHILD_PORTFOLIO_GATE;
    }
  });

  test("children view at one centre does not reveal another centre", async () => {
    const desk = await calls(SPLIT).provider();
    assertHidden({ requests: desk.requests }, CASES.inquiry, "split inquiry");
    assertHidden({ requests: desk.requests }, CASES.declined, "split declined");
    assertHidden({ requests: desk.requests }, CASES.private, "split unshared");
    assertHidden({ requests: desk.requests }, CASES.otherCentre, "split other centre");
    assertVisible({ requests: desk.requests }, CASES.shared, "split shared");
    assertVisible({ requests: desk.requests }, CASES.active, "split active");
    const rows = await calls(SPLIT).incoming();
    assertHidden(rows, CASES.otherCentre, "split incoming other centre");
    assertVisible(rows, CASES.shared, "split incoming shared");
    const nested = rows.find((row) => row.id === CASES.otherCentre.bookingId);
    assert.equal(JSON.stringify(nested?.child ?? {}).includes(CASES.otherCentre.medical), false);
  });

  test("custom children none matches the default staff preset", async () => {
    const desk = await calls(CUSTOM).provider();
    assertHidden({ requests: desk.requests }, CASES.inquiry, "custom getProvider");
    assert.equal(rowFrom(desk.requests, CASES.otherCentre.bookingId), null);
    const rows = await calls(CUSTOM).incoming();
    assertHidden(rows, CASES.shared, "custom incoming shared");
  });

  test("owner and lead still receive health only for a shared accepted or active enrolment", async () => {
    const owner = await calls(OWNER).provider();
    assertHidden({ requests: owner.requests }, CASES.inquiry, "owner inquiry");
    assertHidden({ requests: owner.requests }, CASES.declined, "owner declined");
    assertHidden({ requests: owner.requests }, CASES.private, "owner unshared");
    assertVisible({ requests: owner.requests }, CASES.shared, "owner shared");
    assertVisible({ requests: owner.requests }, CASES.active, "owner active");
    assert.equal(rowFrom(owner.requests, CASES.otherCentre.bookingId), null);
    const lead = await calls(SPLIT).incoming();
    assertHidden(lead, CASES.declined, "lead declined");
    assertVisible(lead, CASES.active, "lead active");
  });

  test("revoked staff and a stranger do not receive the request", async () => {
    for (const userId of [REVOKED, STRANGER]) {
      const desk = await calls(userId).provider();
      assert.equal(rowFrom(desk.requests, CASES.inquiry.bookingId), null, userId);
      const rows = await calls(userId).incoming();
      assert.equal(rowFrom(rows, CASES.shared.bookingId), null, userId);
    }
  });

  test("child health log follows the same children permission and share rule", async () => {
    const staff = logBlob(await calls(STAFF).healthLog());
    assert.equal(staff.includes(CASES.inquiry.allergy), false);
    assert.equal(staff.includes(CASES.private.allergy), false);
    assert.equal(staff.includes(CASES.shared.allergy), false);
    assert.equal(staff.includes(CASES.shared.birth), false);
    const lead = logBlob(await calls(SPLIT).healthLog());
    assert.equal(lead.includes(CASES.inquiry.allergy), false);
    assert.equal(lead.includes(CASES.private.allergy), false);
    assert.equal(lead.includes(CASES.otherCentre.allergy), false);
    assert.equal(lead.includes(CASES.shared.allergy), true);
    assert.equal(lead.includes(CASES.active.allergy), true);
  });

  test("opening the inquiry thread does not reveal health to default staff", async () => {
    const thread = await calls(STAFF).thread(CASES.inquiry.conversationId);
    assert.ok(thread?.id, "staff could not open the inquiry thread");
    assert.equal(leaked(thread, CASES.inquiry), false, "getThread disclosed child health");
    const owner = await calls(OWNER).thread(CASES.inquiry.conversationId);
    assert.ok(owner?.id);
    assert.equal(leaked(owner, CASES.inquiry), false, "owner thread disclosed an unaccepted child's health");
    const shared = await calls(OWNER).thread(CASES.shared.conversationId);
    assert.ok(shared?.id);
    const sharedBlob = JSON.stringify(shared);
    assert.equal(sharedBlob.includes(CASES.shared.allergy), true, "owner thread hid a shared enrolled allergy");
    assert.equal(sharedBlob.includes(CASES.shared.birth), true, "owner thread hid a shared enrolled birth date");
    assert.equal(sharedBlob.includes('"epiPen":true'), true, "owner thread hid a shared enrolled epi-pen flag");
  });
});

after(async () => {
  await pg.close();
  hooks.deregister();
  delete globalThis[stateKey];
  globalThis.fetch = originalFetch;
});
