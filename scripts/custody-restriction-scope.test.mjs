// Staff custody notes must not blank or overwrite a parent's own health file.
// These tests fail while saveCustodyRestriction accepts a child or guardian
// who is not enrolled or requested at that daycare, and while the family home
// hides that parent's file for any open custody row.
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { evaluateSameSiteRequest, resolveRequiredUserId } from "../src/lib/access-control.ts";
import { childBirthdateProblem } from "../src/lib/child-birthdate.ts";
import { openHealth } from "../src/lib/child-health-crypto.ts";
import { resetRemoteFlagsForTests, setFlagKillsForTests } from "../src/lib/flags.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const nativeRequire = createRequire(join(root, "package.json"));
const sqlStore = new AsyncLocalStorage();

const DAYCARE = "daycare-north";
const STAFF = "staff-north";
const PARENT = "parent-ada";
const CHILD = "child-sam";
const ENROLLED_PARENT = "parent-bea";
const ENROLLED_CHILD = "child-kim";
const BIRTHDATE = "2022-04-04";
const HEALTH = {
  allergies: "peanuts",
  medications: "blue inhaler",
  doctorName: "Dr Lee",
  doctorPhone: "6045550100",
  immunizationStatus: "record",
  immunizationNote: "shots up to date",
};

const savedHealthKey = process.env.CHILD_HEALTH_KEY;
process.env.CHILD_HEALTH_KEY = randomBytes(32).toString("hex");
const savedFlag = process.env.FEATURE_COPARENT_EMAIL;
const savedPostHogKey = process.env.POSTHOG_FLAGS_KEY;
delete process.env.POSTHOG_FLAGS_KEY;
process.env.FEATURE_COPARENT_EMAIL = "1";
resetRemoteFlagsForTests();
setFlagKillsForTests([]);

function createServerFn() {
  // @tanstack/start-client-core 1.170.39 execValidator runs a function
  // validator on the server payload (opts.data), then the server handler
  // receives that value. authMiddleware replaces context with the session user.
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

const tanstackMock = {
  createServerFn,
  createServerOnlyFn: (fn) => fn,
  createMiddleware() {
    const api = {
      client() {
        return api;
      },
      server() {
        return api;
      },
    };
    return api;
  },
};

const database = {
  dbSource: "pglite",
  async getSql() {
    const current = sqlStore.getStore();
    if (!current) throw new Error("database used outside a test");
    return current;
  },
  getSqlWithin() {
    return this.getSql();
  },
  async ensureDbReady() {},
  async getPglite() {
    throw new Error("this test does not open a second database");
  },
};

function isDbModule(spec, absPath) {
  if (spec === "@/lib/db" || spec === "@/lib/db.ts") return true;
  return absPath.endsWith("/src/lib/db.ts");
}

const moduleCache = new Map();

function resolveFile(spec, fromFile) {
  const raw = spec.startsWith("@/")
    ? join(root, "src", spec.slice(2))
    : spec.startsWith("./") || spec.startsWith("../")
      ? resolve(dirname(fromFile), spec)
      : "";
  if (!raw) return "";
  const candidates = [raw, `${raw}.ts`, `${raw}.tsx`, `${raw}.js`, `${raw}.mjs`, join(raw, "index.ts")];
  return candidates.find((path) => existsSync(path) && !path.endsWith("/")) || "";
}

function transpile(source) {
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  return js
    .replace(/import\((['"])([^'"]+)\1\)/g, "Promise.resolve(require($1$2$1))")
    .replaceAll("import.meta.env", "({SSR:false,DEV:true,MODE:'test'})")
    .replaceAll("import.meta.url", "''")
    .replaceAll("import.meta", "({})");
}

function loadModule(absPath) {
  if (moduleCache.has(absPath)) return moduleCache.get(absPath);
  if (absPath.endsWith(".json")) {
    const data = JSON.parse(readFileSync(absPath, "utf8"));
    moduleCache.set(absPath, data);
    return data;
  }
  const exports = {};
  const module = { exports };
  moduleCache.set(absPath, exports);
  const requireFromHere = (spec) => {
    if (spec === "@tanstack/react-start" || spec === "@tanstack/react-start/server") return tanstackMock;
    const local = resolveFile(spec, absPath);
    if (isDbModule(spec, local)) return database;
    if (local) return loadModule(local);
    return nativeRequire(spec);
  };
  const source = readFileSync(absPath, "utf8");
  try {
    new Function("require", "exports", "module", transpile(source))(requireFromHere, exports, module);
  } catch (error) {
    moduleCache.delete(absPath);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${reason}\nwhile loading ${absPath}`);
  }
  if (module.exports !== exports) {
    moduleCache.set(absPath, module.exports);
    return module.exports;
  }
  return exports;
}

function server(file) {
  return loadModule(join(root, "src/lib/server", file));
}

let api;

function sessionContext(userId) {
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
    databaseConfigured: false,
    sessionUserId: userId,
  });
  assert.equal(decided.ok, true);
  return { userId: decided.userId };
}

function makeSql(pg) {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values) => run(text, values ?? []);
  return sql;
}

async function schema(pg) {
  await pg.exec(`
    create table daycares (id text primary key, name text, slug text, province text);
    create table "user" (id text primary key, name text, email text, "emailVerified" boolean);
    create table account ("userId" text, "providerId" text);
    create table profiles (
      user_id text primary key, role text, display_name text, phone text, city text,
      locale text, upgrade_card_dismissed_at timestamptz
    );
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (
      id text primary key, daycare_id text, user_id text, role text, status text,
      permission_preset text, permissions jsonb, revoked_at timestamptz, revoked_by text
    );
    create table children (
      id text primary key, user_id text, name text, preferred_name text, birthdate text,
      allergies text, epi_pen boolean, medical_notes text, medications text,
      doctor_name text, doctor_phone text, foods_like text, foods_avoid text, diet text,
      likes text, comfort_item text, nap_routine text, toilet text, home_language text,
      soothes text, fears text, emergency_name text, emergency_phone text, pickup_people text,
      photo_ok boolean, sunscreen_ok boolean, notes text, immunization_status text,
      immunization_note text, home_address text, created_at timestamptz not null default now()
    );
    create table bookings (
      id text primary key, daycare_id text, user_id text, child_id text, status text,
      start_month text, start_date text, schedule text, days text, parent_note text,
      parent_name text, conversation_id text, age_group text, monthly_amount int,
      created_at timestamptz not null default now()
    );
    create table lead_requests (
      id text primary key, kind text, status text, user_id text, parent_first_name text,
      parent_last_name text, parent_phone text, contact_email text, daycare_id text,
      message text, reply_note text, source_kind text, source_id text, conversation_id text,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      responded_at timestamptz
    );
    create table tour_requests (
      id text primary key, status text, created_at timestamptz, hold_expires_at timestamptz,
      daycare_id text, user_id text
    );
    create table saved_daycares (
      user_id text, daycare_id text, track_status text, call_note text, tour_note text,
      created_at timestamptz not null default now()
    );
    create table shortlist_shares (owner_user_id text, accepted_user_id text, accepted_at timestamptz);
    create table payments (
      id text primary key, daycare_id text, user_id text, booking_id text, amount int,
      method text, status text, reference text, created_at timestamptz not null default now(),
      invoice_id text
    );
    create table conversations (id text primary key, user_id text, daycare_id text);
    create table messages (id text primary key, conversation_id text, sender text, body text, kind text);
    create table custody_restrictions (
      id text primary key, daycare_id text not null, child_id text not null,
      guardian_user_id text not null, mode text not null, note text not null default '',
      document_ref text, document_name text, document_mime text, created_by text not null,
      created_at timestamptz not null default now(), lifted_at timestamptz, lifted_by text
    );
    create table coparent_audit (
      id text primary key, link_id text, daycare_id text, child_id text,
      actor_user_id text not null, action text not null, detail text not null default '',
      created_at timestamptz not null default now()
    );
    create table coparent_links (
      id text primary key, owner_user_id text not null, member_user_id text,
      access text not null default 'view', status text not null default 'pending',
      invite_token text not null, created_at timestamptz not null default now(),
      accepted_at timestamptz, removed_at timestamptz, invite_email text, expires_at timestamptz
    );
    create table coparent_verifications (
      id text primary key, link_id text not null, daycare_id text not null,
      status text not null default 'pending', actor_user_id text,
      created_at timestamptz not null default now(), verified_at timestamptz
    );
    create table child_profile_access (
      id text primary key, child_id text, actor_id text, action text, daycare_id text
    );
    create table second_factor_prefs (
      user_id text primary key, parent_opt_in boolean, provider_grace_started_at timestamptz
    );
    create table safety_blocks (blocker_user_id text, blocked_user_id text, daycare_id text);
  `);
}

async function seed(sql) {
  await sql`
    insert into daycares (id, name, slug, province) values (${DAYCARE}, ${"North Centre"}, ${"north-centre"}, ${"BC"})
  `;
  await sql`
    insert into "user" (id, name, email, "emailVerified") values
      (${STAFF}, ${"North Staff"}, ${"staff.north@example.test"}, ${true}),
      (${PARENT}, ${"Ada Parent"}, ${"ada.parent@example.test"}, ${true}),
      (${ENROLLED_PARENT}, ${"Bea Parent"}, ${"bea.parent@example.test"}, ${true})
  `;
  await sql`
    insert into profiles (user_id, role) values
      (${STAFF}, ${"provider"}),
      (${PARENT}, ${"parent"}),
      (${ENROLLED_PARENT}, ${"parent"})
  `;
  await sql`
    insert into centre_members (id, daycare_id, user_id, role, status, permission_preset)
    values (${"member-north"}, ${DAYCARE}, ${STAFF}, ${"staff"}, ${"active"}, ${"staff"})
  `;
  await sql`
    insert into children (
      id, user_id, name, birthdate, allergies, medications, doctor_name, doctor_phone,
      immunization_status, immunization_note, epi_pen, photo_ok, sunscreen_ok
    ) values
      (${CHILD}, ${PARENT}, ${"Sam Parent"}, ${BIRTHDATE}, ${HEALTH.allergies}, ${HEALTH.medications},
       ${HEALTH.doctorName}, ${HEALTH.doctorPhone}, ${HEALTH.immunizationStatus}, ${HEALTH.immunizationNote},
       ${false}, ${false}, ${true}),
      (${ENROLLED_CHILD}, ${ENROLLED_PARENT}, ${"Kim Parent"}, ${BIRTHDATE}, ${"milk"}, ${"none"},
       ${"Dr Kay"}, ${"6045550199"}, ${"record"}, ${"clinic card"}, ${false}, ${false}, ${true})
  `;
  await sql`
    insert into bookings (
      id, daycare_id, user_id, child_id, status, start_month, schedule, age_group, monthly_amount, parent_name
    ) values (
      ${"booking-kim"}, ${DAYCARE}, ${ENROLLED_PARENT}, ${ENROLLED_CHILD}, ${"requested"},
      ${"2026-09"}, ${"full"}, ${"toddler"}, ${0}, ${"Bea Parent"}
    )
  `;
  await sql`
    insert into lead_requests (
      id, kind, status, user_id, daycare_id, message, parent_first_name, parent_last_name
    ) values (
      ${"lead-ada"}, ${"tour"}, ${"received"}, ${PARENT}, ${DAYCARE}, ${"Can we visit?"}, ${"Ada"}, ${"Parent"}
    )
  `;
}

async function withFamily(run) {
  const pg = new PGlite();
  try {
    await schema(pg);
    const sql = makeSql(pg);
    await seed(sql);
    await sqlStore.run(sql, () => run(sql));
  } finally {
    await pg.close();
  }
}

async function counts(sql) {
  const restrictions = await sql`select id, daycare_id, child_id, guardian_user_id, mode from custody_restrictions order by id`;
  const audits = await sql`select id, action, child_id, actor_user_id from coparent_audit order by id`;
  return { restrictions, audits };
}

async function refuseRestriction(staff, data) {
  let refused = false;
  try {
    const result = await api.saveCustodyRestriction({ context: staff, data });
    refused = result?.ok !== true;
  } catch {
    refused = true;
  }
  return refused;
}

function formSavePayload(shown) {
  // ChildProfileForm blocks submit until name and birthdate pass, then sends the draft.
  const birthdate = childBirthdateProblem(shown.birthdate) ? BIRTHDATE : shown.birthdate;
  assert.equal(childBirthdateProblem(shown.name ? birthdate : ""), null);
  return { ...shown, id: shown.id, birthdate };
}

async function storedHealth(sql, childId) {
  const rows = await sql`
    select allergies, medications, doctor_name, doctor_phone, immunization_status, immunization_note
    from children where id = ${childId}
  `;
  const row = rows[0];
  for (const value of Object.values(row)) assert.match(value, /^ke1:/);
  return {
    allergies: openHealth(row.allergies),
    medications: openHealth(row.medications),
    doctorName: openHealth(row.doctor_name),
    doctorPhone: openHealth(row.doctor_phone),
    immunizationStatus: openHealth(row.immunization_status),
    immunizationNote: openHealth(row.immunization_note),
  };
}

async function homeChild(userId, childId) {
  const home = await api.getFamily({ context: sessionContext(userId) });
  const child = home.children.find((row) => row.id === childId);
  assert.ok(child);
  return child;
}

api = {
  saveCustodyRestriction: server("coparent-email.ts").saveCustodyRestriction,
  listLeadRequests: server("lead-requests.ts").listLeadRequests,
  getFamily: server("family.ts").getFamily,
  updateChild: server("family.ts").updateChild,
};

test("daycare staff cannot file a custody restriction for a parent or child outside that centre", async () => {
  await withFamily(async (sql) => {
    const before = await counts(sql);
    const staff = sessionContext(STAFF);
    const leads = await api.listLeadRequests({ context: staff, data: { desk: "centre" } });
    const lead = leads.find((row) => row.id === "lead-ada");
    assert.ok(lead);
    assert.equal(lead.userId, PARENT);

    const attempts = [
      { daycareId: DAYCARE, childId: CHILD, guardianUserId: lead.userId, mode: "restrict" },
      { daycareId: DAYCARE, childId: CHILD, guardianUserId: lead.userId, mode: "block" },
      { daycareId: DAYCARE, childId: "child-not-on-file", guardianUserId: lead.userId, mode: "restrict" },
      { daycareId: DAYCARE, childId: ENROLLED_CHILD, guardianUserId: lead.userId, mode: "block" },
      { daycareId: DAYCARE, childId: CHILD, guardianUserId: ENROLLED_PARENT, mode: "restrict" },
    ];
    const refused = [];
    for (const data of attempts) refused.push(await refuseRestriction(staff, data));
    const after = await counts(sql);
    assert.deepEqual(after.restrictions, before.restrictions);
    assert.deepEqual(after.audits, before.audits);
    assert.deepEqual(refused, attempts.map(() => true));
  });
});

test("a centre custody note does not blank or overwrite the parent's own health file", async () => {
  await withFamily(async (sql) => {
    await sql`
      insert into custody_restrictions (
        id, daycare_id, child_id, guardian_user_id, mode, note, created_by
      ) values (
        ${"cus-ada"}, ${DAYCARE}, ${CHILD}, ${PARENT}, ${"restrict"}, ${"note"}, ${STAFF}
      )
    `;
    const shown = await homeChild(PARENT, CHILD);
    await api.updateChild({ context: sessionContext(PARENT), data: formSavePayload(shown) });
    assert.deepEqual(
      {
        shown: {
          allergies: shown.allergies,
          medications: shown.medications,
          doctorName: shown.doctorName,
          doctorPhone: shown.doctorPhone,
          immunizationStatus: shown.immunizationStatus,
          immunizationNote: shown.immunizationNote,
        },
        stored: await storedHealth(sql, CHILD),
      },
      { shown: HEALTH, stored: HEALTH },
    );
  });
});

test("a restriction for a child requested at that centre still leaves the parent's health file intact", async () => {
  await withFamily(async (sql) => {
    const staff = sessionContext(STAFF);
    const saved = await api.saveCustodyRestriction({
      context: staff,
      data: {
        daycareId: DAYCARE,
        childId: ENROLLED_CHILD,
        guardianUserId: ENROLLED_PARENT,
        mode: "block",
      },
    });
    assert.equal(saved.ok, true);
    const rows = await sql`
      select child_id, guardian_user_id, daycare_id from custody_restrictions
    `;
    assert.deepEqual(rows, [{ child_id: ENROLLED_CHILD, guardian_user_id: ENROLLED_PARENT, daycare_id: DAYCARE }]);

    const shown = await homeChild(ENROLLED_PARENT, ENROLLED_CHILD);
    assert.equal(shown.allergies, "milk");
    assert.equal(shown.medications, "none");
    assert.equal(shown.doctorName, "Dr Kay");
    assert.equal(shown.immunizationNote, "clinic card");
    await api.updateChild({ context: sessionContext(ENROLLED_PARENT), data: formSavePayload(shown) });
    assert.equal((await storedHealth(sql, ENROLLED_CHILD)).allergies, "milk");
    assert.equal((await storedHealth(sql, ENROLLED_CHILD)).medications, "none");
    assert.equal((await storedHealth(sql, ENROLLED_CHILD)).immunizationNote, "clinic card");
  });
});

test.after(() => {
  if (savedHealthKey === undefined) delete process.env.CHILD_HEALTH_KEY;
  else process.env.CHILD_HEALTH_KEY = savedHealthKey;
  if (savedFlag === undefined) delete process.env.FEATURE_COPARENT_EMAIL;
  else process.env.FEATURE_COPARENT_EMAIL = savedFlag;
  if (savedPostHogKey === undefined) delete process.env.POSTHOG_FLAGS_KEY;
  else process.env.POSTHOG_FLAGS_KEY = savedPostHogKey;
  resetRemoteFlagsForTests();
  setFlagKillsForTests(null);
});
