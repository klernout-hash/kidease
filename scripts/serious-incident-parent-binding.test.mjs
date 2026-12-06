import { randomBytes } from "node:crypto";
import { openHealth } from "../src/lib/child-health-crypto.ts";
// Serious-incident parent binding.
// These tests fail while saveIncident stores a caller-supplied parent id
// that is not an accepted or active enrolment at the daycare.
// They pass once that id is rejected and the stored parent is the enrolment.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after, before, beforeEach } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { fromJSON, toJSONAsync } from "seroval";
import ts from "typescript";
import { evaluateSameSiteRequest, resolveRequiredUserId } from "../src/lib/access-control.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcRoot = join(root, "src");

const DAYCARE = "daycare-harbour";
const OTHER_DAYCARE = "daycare-other";
const MANAGER = "user-manager";
const LEAD = "user-lead";
const ENROLLED = "user-enrolled";
const ACTIVE = "user-active";
const REQUESTED = "user-requested";
const VICTIM = "user-victim";
const ENROLLED_EMAIL = "enrolled-parent@example.com";
const ACTIVE_EMAIL = "active-parent@example.com";
const VICTIM_EMAIL = "unrelated-parent@example.com";
const ENROLLED_PHONE = "+12045550121";
const ACTIVE_PHONE = "+12045550122";
const VICTIM_PHONE = "+12045550123";
const BOOKING_ACCEPTED = "booking-accepted";
const BOOKING_ACTIVE = "booking-active";
const BOOKING_REQUESTED = "booking-requested";
const BOOKING_OTHER = "booking-other";
const CHILD_ENROLLED = "child-enrolled";
const CHILD_ACTIVE = "child-active";
const SUMMARY = "Child fell on the playground and needed ice.";

const savedEnv = {};
const envKeys = [
  "CHILD_HEALTH_KEY",
  "FEATURE_INCIDENTS",
  "FEATURE_INCIDENTS_LIVE",
  "FEATURE_SMS",
  "RESEND_API_KEY",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
];

let pg;
let sql;
let api;
let fetches = [];
let originalFetch;

function resolveExisting(abs) {
  const cleaned = abs.replace(/[?#].*$/, "");
  const tries = [cleaned, `${cleaned}.ts`, `${cleaned}.tsx`, `${cleaned}.mts`, `${cleaned}.js`, `${cleaned}.mjs`, join(cleaned, "index.ts")];
  for (const file of tries) {
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

function transpile(file, source) {
  const prepared = source
    .replaceAll("import.meta.url", JSON.stringify(pathToFileURL(file).href))
    .replaceAll("import.meta.env", "({ SSR: true, DEV: false, PROD: true })")
    .replaceAll("import.meta", "({ url: '' })");
  return ts
    .transpileModule(prepared, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        jsx: ts.JsxEmit.React,
      },
      fileName: file,
    })
    .outputText.replace(/import\((['"])([^'"]+)\1\)/g, "Promise.resolve(require($1$2$1))");
}

const cache = new Map();

function loadFile(abs) {
  const file = resolveExisting(abs);
  if (!file) throw new Error(`Cannot resolve ${abs}`);
  if (cache.has(file)) return cache.get(file);
  if (!file.endsWith(".ts") && !file.endsWith(".tsx") && !file.endsWith(".mts")) {
    const loaded = createRequire(file)(file);
    cache.set(file, loaded);
    return loaded;
  }
  const module = { exports: {} };
  cache.set(file, module.exports);
  try {
    const js = `${transpile(file, readFileSync(file, "utf8"))}\n//# sourceURL=${file}`;
    new Function("require", "exports", "module", js)(requireFrom(file), module.exports, module);
  } catch (error) {
    cache.delete(file);
    throw new Error(`${file}: ${error && error.stack ? error.stack : error}`);
  }
  cache.set(file, module.exports);
  return module.exports;
}

function requireFrom(parent) {
  const localRequire = createRequire(parent);
  return (spec) => {
    if (spec === "@tanstack/react-start" || spec === "@tanstack/react-start/server") return tanstackStub;
    if (spec === "@/lib/db") return { getSql: async () => sql };
    if (spec === "@/lib/server/roles") return rolesStub;
    if (spec === "@/lib/auth/middleware") return authStub;
    if (spec === "@/lib/auth/gov-middleware") return { govAuthMiddleware: { name: "gov" } };
    if (spec.startsWith("node:") || (!spec.startsWith(".") && !spec.startsWith("@/"))) return localRequire(spec);
    const base = spec.startsWith("@/") ? join(srcRoot, spec.slice(2)) : join(dirname(parent), spec);
    return loadFile(base);
  };
}

// @tanstack/start-client-core 1.170.39 execValidator. A function validator's
// return value is the handler data. start-server-core 1.169.45
// handleServerAction passes payload.data through after seroval fromJSON.
async function execValidator(validator, input) {
  if (validator == null) return {};
  if (typeof validator === "object" && validator && "~standard" in validator) {
    const result = await validator["~standard"].validate(input);
    if (result.issues) throw new Error(JSON.stringify(result.issues, undefined, 2));
    return result.value;
  }
  if (typeof validator === "object" && validator && "parse" in validator && typeof validator.parse === "function") {
    return validator.parse(input);
  }
  if (typeof validator === "function") return validator(input);
  throw new Error("Invalid validator type!");
}

function createServerFn(options = {}) {
  const method = options.method || "GET";
  let validator = null;
  const apiFn = {
    middleware() {
      return apiFn;
    },
    validator(fn) {
      validator = fn;
      return apiFn;
    },
    handler(userFn) {
      const action = async (opts = {}) => {
        if ((opts.method || method) !== method) {
          const error = new Error(`expected ${method} method`);
          error.status = 405;
          throw error;
        }
        // authMiddleware sets context.userId from requireUserId, which uses
        // the verified session. A user id in the request body is not the actor.
        const decided = resolveRequiredUserId({
          authConfigured: true,
          databaseConfigured: true,
          sessionUserId: opts.sessionUserId,
        });
        if (!decided.ok) {
          const error = new Error(decided.code === "unauthorized" ? "Unauthorized" : decided.error);
          error.status = decided.code === "unauthorized" ? 401 : 403;
          throw error;
        }
        const data = await execValidator(validator, opts.data);
        return userFn({ context: { userId: decided.userId }, data });
      };
      action.method = method;
      return action;
    },
  };
  return apiFn;
}

const tanstackStub = {
  createServerFn,
  createMiddleware() {
    return { client() { return this; }, server() { return this; } };
  },
  createServerOnlyFn(fn) {
    return fn;
  },
};

const rolesStub = {
  // A non-operator manager is not an admin (roles.ts resolveAdminAccess).
  resolveAdminAccess: async () => ({ ok: false, role: "parent", bootstrapped: false }),
  requireAdmin: async () => {
    throw new Error("admin desk is outside this test");
  },
};

const authStub = {
  authMiddleware: { name: "auth" },
  sessionBearerMiddleware: { name: "session" },
  secondFactorMiddleware: { name: "second" },
};

function bindSql() {
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values) => run(text, values ?? []);
}

async function wirePayload(data) {
  // Client serializePayload then server JSON parse + fromJSON (seroval 1.6.11).
  const encoded = JSON.parse(JSON.stringify(await toJSONAsync({ data, context: { userId: "spoofed-session" } })));
  return fromJSON(encoded);
}

async function postIncident(sessionUserId, data) {
  assert.equal(
    evaluateSameSiteRequest({
      secFetchSite: "same-origin",
      secFetchDest: "empty",
      secFetchMode: "cors",
      method: "POST",
    }),
    "allow",
  );
  const decoded = await wirePayload(data);
  assert.equal(decoded.data.parentUserId, data.parentUserId);
  assert.equal(decoded.data.bookingId, data.bookingId);
  assert.equal(decoded.data.childId, data.childId);
  return api.saveIncident({
    data: decoded.data,
    context: decoded.context,
    method: "POST",
    sessionUserId,
  });
}

async function parentList(sessionUserId) {
  assert.equal(api.loadParentIncidents.method, "GET");
  return api.loadParentIncidents({
    data: undefined,
    context: { userId: "spoofed-session" },
    method: "GET",
    sessionUserId,
  });
}

async function incidentRows() {
  return sql`select id, daycare_id, parent_user_id, summary, created_by, child_label from serious_incidents order by id`;
}

function messageText(call) {
  const body = call.body;
  const raw = typeof body === "string" ? body : body && typeof body.toString === "function" ? body.toString() : "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function messagesTo(address) {
  return fetches.filter((call) => messageText(call).includes(address));
}

before(async () => {
  for (const key of envKeys) savedEnv[key] = process.env[key];
  process.env.CHILD_HEALTH_KEY = randomBytes(32).toString("hex");
  process.env.FEATURE_INCIDENTS = "1";
  process.env.FEATURE_INCIDENTS_LIVE = "1";
  process.env.FEATURE_SMS = "1";
  process.env.RESEND_API_KEY = "placeholder-not-a-real-key";
  process.env.TWILIO_ACCOUNT_SID = "ACplaceholder";
  process.env.TWILIO_AUTH_TOKEN = "placeholder-not-a-secret";
  process.env.TWILIO_FROM_NUMBER = "+12045550100";

  pg = new PGlite();
  await pg.exec(`
    create table daycares (
      id text primary key,
      name text,
      province text,
      city text,
      postal_code text,
      contact_email text,
      slug text,
      visibility text,
      is_test int
    );
    create table "user" (id text primary key, name text, email text);
    create table profiles (user_id text primary key, role text, phone text, gov_province text);
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (
      user_id text,
      daycare_id text,
      role text,
      status text,
      permission_preset text,
      permissions jsonb
    );
    create table children (id text primary key, user_id text, name text);
    create table bookings (
      id text primary key,
      daycare_id text,
      user_id text,
      status text,
      child_id text,
      parent_name text,
      conversation_id text
    );
    create table serious_incidents (
      id text primary key,
      daycare_id text not null,
      province text not null,
      kind text not null,
      summary text not null,
      child_label text,
      parent_user_id text,
      aware_at timestamptz not null,
      filed_at timestamptz,
      escalated_at timestamptz,
      parent_notice_at timestamptz,
      created_by text not null,
      created_at timestamptz not null default now()
    );
    create table outbound_controls (
      key text primary key,
      value text not null,
      updated_at timestamptz not null default now(),
      updated_by text
    );
    create table outbound_daily_usage (
      day date not null,
      channel text not null,
      used integer not null default 0,
      blocked integer not null default 0,
      alerted_at timestamptz,
      primary key (day, channel)
    );
    create table casl_consents (
      user_id text not null,
      channel text not null,
      purpose text not null,
      granted int not null default 0,
      granted_at timestamptz,
      withdrawn_at timestamptz,
      method text,
      statement text,
      address text,
      locale text,
      updated_at timestamptz not null default now(),
      primary key (user_id, channel, purpose)
    );
    create table casl_address_blocks (
      channel text not null,
      address text not null,
      purpose text not null,
      blocked_at timestamptz not null default now(),
      method text not null,
      primary key (channel, address, purpose)
    );
  `);
  bindSql();
  await sql`
    insert into daycares (id, name, province, city, postal_code, contact_email, slug, visibility, is_test)
    values
      (${DAYCARE}, ${"Harbour Kids"}, ${"ON"}, ${"Toronto"}, ${"M5V 2T6"}, ${"desk@example.com"}, ${"harbour-kids"}, ${"public"}, ${0}),
      (${OTHER_DAYCARE}, ${"Maple Room"}, ${"ON"}, ${"Toronto"}, ${"M6G 1A1"}, ${"maple@example.com"}, ${"maple-room"}, ${"public"}, ${0})
  `;
  await sql`
    insert into "user" (id, name, email) values
      (${MANAGER}, ${"Centre Manager"}, ${"manager@example.com"}),
      (${LEAD}, ${"Floor Lead"}, ${"lead@example.com"}),
      (${ENROLLED}, ${"Enrolled Parent"}, ${ENROLLED_EMAIL}),
      (${ACTIVE}, ${"Active Parent"}, ${ACTIVE_EMAIL}),
      (${REQUESTED}, ${"Requested Parent"}, ${"requested-parent@example.com"}),
      (${VICTIM}, ${"Unrelated Parent"}, ${VICTIM_EMAIL})
  `;
  await sql`
    insert into profiles (user_id, role, phone) values
      (${MANAGER}, ${"provider"}, ${null}),
      (${LEAD}, ${"provider"}, ${null}),
      (${ENROLLED}, ${"parent"}, ${ENROLLED_PHONE}),
      (${ACTIVE}, ${"parent"}, ${ACTIVE_PHONE}),
      (${REQUESTED}, ${"parent"}, ${null}),
      (${VICTIM}, ${"parent"}, ${VICTIM_PHONE})
  `;
  await sql`
    insert into centre_members (user_id, daycare_id, role, status, permission_preset, permissions) values
      (${MANAGER}, ${DAYCARE}, ${"manager"}, ${"active"}, ${"manager"}, ${null}),
      (${LEAD}, ${DAYCARE}, ${"staff"}, ${"active"}, ${"lead"}, ${null})
  `;
  await sql`
    insert into children (id, user_id, name) values
      (${CHILD_ENROLLED}, ${ENROLLED}, ${"Enrolled Child"}),
      (${CHILD_ACTIVE}, ${ACTIVE}, ${"Active Child"})
  `;
  await sql`
    insert into bookings (id, daycare_id, user_id, status, child_id, parent_name, conversation_id) values
      (${BOOKING_ACCEPTED}, ${DAYCARE}, ${ENROLLED}, ${"accepted"}, ${CHILD_ENROLLED}, ${"Enrolled Parent"}, ${"thread-enrolled"}),
      (${BOOKING_ACTIVE}, ${DAYCARE}, ${ACTIVE}, ${"active"}, ${CHILD_ACTIVE}, ${"Active Parent"}, ${"thread-active"}),
      (${BOOKING_REQUESTED}, ${DAYCARE}, ${REQUESTED}, ${"requested"}, ${null}, ${"Requested Parent"}, ${null}),
      (${BOOKING_OTHER}, ${OTHER_DAYCARE}, ${VICTIM}, ${"accepted"}, ${null}, ${"Unrelated Parent"}, ${"thread-other"})
  `;
  await sql`
    insert into casl_consents (user_id, channel, purpose, granted, granted_at, method, address) values
      (${ENROLLED}, ${"sms"}, ${"service"}, ${1}, now(), ${"signup"}, ${ENROLLED_PHONE}),
      (${ACTIVE}, ${"sms"}, ${"service"}, ${1}, now(), ${"signup"}, ${ACTIVE_PHONE}),
      (${VICTIM}, ${"sms"}, ${"service"}, ${1}, now(), ${"signup"}, ${VICTIM_PHONE})
  `;
  api = loadFile(join(srcRoot, "lib/server/compliance-incidents.ts"));
  originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetches.push({ url: String(url), body: init?.body });
    const host = URL.canParse(String(url)) ? new URL(String(url)).hostname : "";
    if (host === "api.resend.com") return new Response("{}", { status: 200 });
    if (host === "api.twilio.com") {
      return new Response(JSON.stringify({ sid: "SMplaceholder", status: "queued" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return originalFetch(url, init);
  };
});

after(async () => {
  globalThis.fetch = originalFetch;
  for (const key of envKeys) {
    if (savedEnv[key] == null) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  await pg.close();
});

beforeEach(async () => {
  fetches = [];
  await sql`delete from serious_incidents`;
  await sql`delete from outbound_daily_usage`;
});

test("an accepted enrolment is stored for that parent and the notice goes to them", async () => {
  const result = await postIncident(MANAGER, {
    daycareId: DAYCARE,
    kind: "injury",
    summary: SUMMARY,
    childLabel: "Enrolled Child",
    parentUserId: ENROLLED,
    bookingId: BOOKING_ACCEPTED,
    childId: CHILD_ENROLLED,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  const rows = await incidentRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].parent_user_id, ENROLLED);
  assert.equal(rows[0].created_by, MANAGER);
  assert.match(rows[0].summary, /^ke1:/);
  assert.equal(openHealth(rows[0].summary), SUMMARY);
  const seen = await parentList(ENROLLED);
  assert.equal(seen.rows.some((row) => row.summary === SUMMARY), true);
  const hidden = await parentList(VICTIM);
  assert.equal(hidden.rows.some((row) => row.summary === SUMMARY), false);
  const job = await api.runIncidentJob(new Date());
  assert.equal(job.ok, true);
  assert.equal(messagesTo(ENROLLED_EMAIL).length > 0, true);
  assert.equal(messagesTo(ENROLLED_PHONE).length > 0, true);
  assert.equal(messagesTo(VICTIM_EMAIL).length, 0);
  assert.equal(messagesTo(VICTIM_PHONE).length, 0);
});

test("an active enrolment is stored for that parent", async () => {
  const result = await postIncident(MANAGER, {
    daycareId: DAYCARE,
    kind: "illness",
    summary: "Child went home with a fever after lunch.",
    parentUserId: ACTIVE,
    bookingId: BOOKING_ACTIVE,
    childId: CHILD_ACTIVE,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  const rows = await incidentRows();
  assert.equal(rows[0].parent_user_id, ACTIVE);
  const seen = await parentList(ACTIVE);
  assert.equal(seen.rows.some((row) => row.summary === "Child went home with a fever after lunch."), true);
});

test("a manager cannot attach a serious incident to a parent with no enrolment at the daycare", async () => {
  let result = { ok: true };
  try {
    result = await postIncident(MANAGER, {
      daycareId: DAYCARE,
      kind: "injury",
      summary: SUMMARY,
      childLabel: "Enrolled Child",
      parentUserId: VICTIM,
    });
  } catch {
    result = { ok: false };
  }
  assert.equal(result.ok, false);
  assert.equal((await incidentRows()).length, 0);
  const seen = await parentList(VICTIM);
  assert.equal(seen.rows.some((row) => row.summary === SUMMARY), false);
  await api.runIncidentJob(new Date());
  assert.equal(messagesTo(VICTIM_EMAIL).length, 0);
  assert.equal(messagesTo(VICTIM_PHONE).length, 0);
  assert.equal(messagesTo(ENROLLED_EMAIL).length, 0);
});

test("a parent enrolled at another daycare is not the family for this centre", async () => {
  let result = { ok: true };
  try {
    result = await postIncident(MANAGER, {
      daycareId: DAYCARE,
      kind: "injury",
      summary: SUMMARY,
      parentUserId: VICTIM,
      bookingId: BOOKING_OTHER,
    });
  } catch {
    result = { ok: false };
  }
  assert.equal(result.ok, false);
  const rows = await incidentRows();
  assert.equal(rows.length, 0);
  assert.equal((await parentList(VICTIM)).rows.length, 0);
});

test("a requested booking is not an enrolment", async () => {
  let result = { ok: true };
  try {
    result = await postIncident(MANAGER, {
      daycareId: DAYCARE,
      kind: "injury",
      summary: SUMMARY,
      parentUserId: REQUESTED,
      bookingId: BOOKING_REQUESTED,
    });
  } catch {
    result = { ok: false };
  }
  assert.equal(result.ok, false);
  assert.equal((await incidentRows()).length, 0);
  assert.equal((await parentList(REQUESTED)).rows.length, 0);
});

test("a booking for one family does not authorize a different parent id", async () => {
  let result = { ok: true };
  try {
    result = await postIncident(MANAGER, {
      daycareId: DAYCARE,
      kind: "injury",
      summary: SUMMARY,
      childLabel: "Enrolled Child",
      parentUserId: VICTIM,
      bookingId: BOOKING_ACCEPTED,
      childId: CHILD_ENROLLED,
    });
  } catch {
    result = { ok: false };
  }
  const rows = await incidentRows();
  if (result.ok) {
    assert.equal(rows.length, 1);
    assert.equal(rows[0].parent_user_id, ENROLLED);
    assert.equal(rows[0].daycare_id, DAYCARE);
  } else {
    assert.equal(rows.length, 0);
  }
  assert.equal((await parentList(VICTIM)).rows.some((row) => row.summary === SUMMARY), false);
  await api.runIncidentJob(new Date());
  assert.equal(messagesTo(VICTIM_EMAIL).length, 0);
  assert.equal(messagesTo(VICTIM_PHONE).length, 0);
});

test("a lead who cannot edit children cannot file", async () => {
  let result = { ok: true };
  try {
    result = await postIncident(LEAD, {
      daycareId: DAYCARE,
      kind: "injury",
      summary: SUMMARY,
      parentUserId: ENROLLED,
      bookingId: BOOKING_ACCEPTED,
      childId: CHILD_ENROLLED,
    });
  } catch {
    result = { ok: false };
  }
  assert.equal(result.ok, false);
  assert.equal((await incidentRows()).length, 0);
});

test("filing stays off when the incident flag is off", async () => {
  const previous = process.env.FEATURE_INCIDENTS;
  const previousLive = process.env.FEATURE_INCIDENTS_LIVE;
  process.env.FEATURE_INCIDENTS = "0";
  process.env.FEATURE_INCIDENTS_LIVE = "0";
  try {
    const result = await postIncident(MANAGER, {
      daycareId: DAYCARE,
      kind: "injury",
      summary: SUMMARY,
      parentUserId: VICTIM,
    });
    assert.equal(result.ok, false);
    assert.equal((await incidentRows()).length, 0);
    const list = await parentList(VICTIM);
    assert.equal(list.enabled, false);
  } finally {
    process.env.FEATURE_INCIDENTS = previous;
    process.env.FEATURE_INCIDENTS_LIVE = previousLive;
  }
});
