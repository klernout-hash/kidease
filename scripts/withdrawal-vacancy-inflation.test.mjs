import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { fromJSON, toJSONAsync } from "seroval";
import { runWithStartContext } from "@tanstack/start-storage-context";
import "@tanstack/start-server-core";
import { automationQuietNow } from "../src/lib/automations.ts";

/**
 * Security spec for parent withdrawal notices.
 * These assertions describe the safe outcome. They fail while a signed-in
 * parent can raise published openings, draft another final bill, notify the
 * centre again, or queue another area-waitlist match without the enrolled
 * booking actually closing.
 *
 * SQL is PGLite. Mail and text stop at the provider HTTP call. Placeholders
 * below are not credentials.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__withdrawalVacancyInflation";
const prefix = "withdrawal-vacancy:";

delete process.env.DATABASE_URL;
delete process.env.POSTHOG_FLAGS_KEY;
process.env.FEATURE_WITHDRAWAL = "1";
process.env.FEATURE_WITHDRAWAL_LIVE = "1";
process.env.FEATURE_SMS = "1";
process.env.RESEND_API_KEY = "resend-placeholder";
process.env.TWILIO_ACCOUNT_SID = "ACplaceholder";
process.env.TWILIO_AUTH_TOKEN = "twilio-auth-placeholder";
process.env.TWILIO_FROM_NUMBER = "+15005550006";

const PROVINCES = ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL", "YT", "NT", "NU"];
const now = new Date();
const province = PROVINCES.find((code) => !automationQuietNow(now, null, code)) ?? "NS";
const smsAwake = !automationQuietNow(now, null, province);

const virtual = {
  serverFn: `
    export function createServerFn() {
      const state = { middleware: [], validate: (value) => value };
      const builder = {
        middleware(list) {
          state.middleware.push(...(list || []));
          return builder;
        },
        validator(fn) {
          state.validate = fn;
          return builder;
        },
        handler(serverFn) {
          return {
            async __executeServer(opts) {
              let context = {};
              let index = 0;
              const run = async () => {
                if (index >= state.middleware.length) {
                  const data = await state.validate(opts.data);
                  return serverFn({ context, data });
                }
                const mw = state.middleware[index++];
                const server = mw && mw.options && mw.options.server;
                if (typeof server !== "function") return run();
                return server({
                  context,
                  data: opts.data,
                  next: async (extra = {}) => {
                    if (extra && extra.context) context = { ...context, ...extra.context };
                    return run();
                  },
                });
              };
              try {
                return { result: await run() };
              } catch (error) {
                return { error };
              }
            },
          };
        },
      };
      return builder;
    }
  `,
  db: `
    export const dbSource = "pglite";
    export function getSql() { return Promise.resolve(globalThis.${stateKey}.sql); }
    export function getSqlWithin() { return getSql(); }
    export function ensureDbReady() { return Promise.resolve(); }
  `,
  verify: `
    export class UnauthorizedError extends Error {
      constructor() { super("Unauthorized"); this.status = 401; this.name = "UnauthorizedError"; }
    }
    export async function requireUserId() {
      const id = globalThis.${stateKey}.actorId;
      if (!id) throw new UnauthorizedError();
      return id;
    }
    export async function getSessionUser() {
      const id = globalThis.${stateKey}.actorId;
      return id ? { id, email: null } : null;
    }
  `,
};

function sourceFile(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find(existsSync) ?? null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parent = context.parentURL || "";
    if (
      (specifier === "@tanstack/react-start" || specifier === "@tanstack/react-start/server") &&
      parent.includes("/src/lib/server/wiring/withdrawal.ts")
    ) {
      return { url: `${prefix}serverFn`, shortCircuit: true };
    }
    const file = sourceFile(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    if (file.endsWith(join("src", "lib", "db.ts")))
      return { url: `${prefix}db`, shortCircuit: true };
    if (file.endsWith(join("src", "lib", "auth", "verify.server.ts")))
      return { url: `${prefix}verify`, shortCircuit: true };
    return { url: pathToFileURL(file).href, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(prefix)) return nextLoad(url, context);
    return { format: "module", source: virtual[url.slice(prefix.length)], shortCircuit: true };
  },
});

const pg = new PGlite();
await pg.exec(`
  create table "user" (id text primary key, name text, email text);
  create table profiles (
    user_id text primary key,
    role text,
    locale text,
    phone text,
    time_zone text
  );
  create table children (id text primary key, name text);
  create table daycares (
    id text primary key,
    slug text,
    name text,
    city text,
    province text,
    address text,
    lat double precision,
    lng double precision,
    phone text,
    age_min_months int,
    age_max_months int,
    ages_confirmed int,
    infant_monthly int,
    toddler_monthly int,
    preschool_monthly int,
    spots_infant int,
    spots_toddler int,
    spots_preschool int,
    spots_updated_at timestamptz,
    last_vacancy_updated_at timestamptz,
    visibility text,
    is_test int,
    is_demo int,
    claim_status text,
    license_number text,
    fact_source text,
    merged_into text,
    import_fault text,
    listing_active int
  );
  create table bookings (
    id text primary key,
    user_id text,
    daycare_id text,
    child_id text,
    status text,
    age_group text,
    created_at timestamptz not null default now()
  );
  create table daycare_notice_terms (
    daycare_id text primary key,
    notice_days int not null check (notice_days between 1 and 90),
    updated_at timestamptz not null default now()
  );
  create table withdrawals (
    id text primary key,
    daycare_id text not null,
    parent_user_id text not null,
    age_group text,
    requested_on date not null,
    last_day date not null,
    invoice_id text,
    space_freed int not null default 0,
    created_at timestamptz not null default now()
  );
  create table invoices (
    id text primary key,
    number text unique not null,
    booking_id text,
    parent_user_id text not null,
    daycare_id text not null,
    period text not null,
    status text not null default 'draft',
    currency text not null default 'cad',
    subtotal int not null default 0,
    platform_fee int not null default 0,
    total int not null default 0,
    due_at date,
    paid_at timestamptz,
    issued_by text not null default 'kidease',
    memo text,
    created_at timestamptz not null default now(),
    child_id text,
    created_by text,
    amount_cents int,
    platform_fee_cents int,
    net_cents int
  );
  create table wiring_notices (
    id text primary key,
    feature text not null,
    user_id text not null,
    channel text not null,
    mode text not null,
    body text not null,
    created_at timestamptz not null default now()
  );
  create table role_inbox (
    id text primary key,
    user_id text not null,
    role text not null,
    feature text not null,
    title text not null,
    body text not null,
    href text not null,
    sender_user_id text,
    created_at timestamptz not null default now(),
    read_at timestamptz,
    read_by text
  );
  create table provider_daycares (daycare_id text, user_id text);
  create table centre_members (daycare_id text, user_id text, status text, role text);
  create table casl_consents (
    user_id text,
    channel text,
    purpose text,
    address text,
    granted int,
    withdrawn_at timestamptz
  );
  create table casl_address_blocks (channel text, address text, purpose text);
  create table email_suppressions (email text, reason text);
  create table saved_searches (
    id text primary key,
    user_id text,
    center_lat double precision,
    center_lng double precision,
    center_label text,
    radius_km int,
    age_band text,
    start_date date,
    last_checked_at timestamptz,
    kind text not null default 'search',
    alerts_enabled int,
    postal_code text
  );
  create table search_alert_notices (
    id text primary key,
    user_id text,
    saved_search_id text,
    daycare_id text,
    kind text,
    title text,
    body text,
    link_path text
  );
  create table area_waitlist_sends (
    id text primary key,
    user_id text not null,
    saved_search_id text,
    daycare_id text not null,
    spot_key text not null,
    age_group text not null,
    in_app int not null default 0,
    emailed int not null default 0,
    sms_sent int not null default 0,
    created_at timestamptz not null default now()
  );
  create unique index area_waitlist_sends_once on area_waitlist_sends (user_id, daycare_id, spot_key);

  insert into "user" values
    ('parent-1', 'Avery Parent', 'avery.parent@example.ca'),
    ('owner-1', 'Harbour Owner', 'harbour.owner@example.ca'),
    ('manager-1', 'Harbour Manager', 'harbour.manager@example.ca'),
    ('staff-1', 'Harbour Staff', 'harbour.staff@example.ca'),
    ('watcher-1', 'Blair Watcher', 'blair.watcher@example.ca'),
    ('stranger-1', 'Casey Stranger', 'casey.stranger@example.ca');
  insert into profiles values
    ('parent-1', 'parent', 'en', null, null),
    ('owner-1', 'provider', 'en', '+19025550101', 'America/Halifax'),
    ('manager-1', 'provider', 'en', '+19025550102', 'America/Halifax'),
    ('staff-1', 'provider', 'en', '+19025550103', 'America/Halifax'),
    ('watcher-1', 'parent', 'en', null, 'America/Halifax'),
    ('stranger-1', 'parent', 'en', null, null);
  insert into children values ('child-1', 'Rowan');
  insert into casl_consents values
    ('owner-1', 'sms', 'service', '+19025550101', 1, null),
    ('manager-1', 'sms', 'service', '+19025550102', 1, null);
  insert into saved_searches (
    id, user_id, center_lat, center_lng, center_label, radius_km, age_band,
    last_checked_at, kind, alerts_enabled
  ) values (
    'watch-1', 'watcher-1', 44.6488, -63.5752, 'Halifax', 15, 'any',
    now() - interval '2 days', 'waitlist_area', 1
  );
`);

const sql = async (strings, ...values) => {
  let text = strings[0];
  for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
  return (await pg.query(text, values)).rows;
};
sql.query = async (text, params = []) => (await pg.query(text, params)).rows;

const outbound = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  const body = init?.body == null ? "" : String(init.body);
  if (url.startsWith("https://api.resend.com/") || url.startsWith("https://api.twilio.com/")) {
    outbound.push({ url, body });
    if (new URL(url).hostname === "api.twilio.com") {
      return new Response(JSON.stringify({ sid: "SMplaceholder", status: "queued" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ id: "email_placeholder" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  return originalFetch(input, init);
};

globalThis[stateKey] = { sql, actorId: "" };

const { requestWithdrawal } = await import("../src/lib/server/wiring/withdrawal.ts");

function lastDay() {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 40);
  return day.toISOString().slice(0, 10);
}

async function parentPayload(data) {
  const encoded = await toJSONAsync({ data });
  const wire = JSON.parse(JSON.stringify(encoded));
  const decoded = fromJSON(wire);
  assert.equal(decoded?.data?.daycareId, data.daycareId);
  assert.equal(decoded?.data?.ageGroup, data.ageGroup);
  assert.equal(decoded?.data?.lastDay, data.lastDay);
  return decoded.data;
}

async function submit(userId, data) {
  globalThis[stateKey].actorId = userId;
  const payload = await parentPayload(data);
  const request = new Request("https://www.kidease.ca/parent/withdrawal", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "cors",
      "sec-fetch-dest": "empty",
    },
  });
  const eventStorage = globalThis[Symbol.for("tanstack-start:event-storage")];
  return eventStorage.run({ request, requestUrl: new URL(request.url) }, () =>
    runWithStartContext({ request, contextAfterGlobalMiddlewares: {} }, async () => {
      const executed = await requestWithdrawal.__executeServer({ data: payload, method: "POST" });
      if (executed && typeof executed === "object" && "error" in executed && executed.error)
        throw executed.error;
      return executed.result;
    }),
  );
}

async function seedCentre({ id, bookingStatus }) {
  await pg.query(
    `insert into daycares (
      id, slug, name, city, province, address, lat, lng, age_min_months, age_max_months, ages_confirmed,
      infant_monthly, toddler_monthly, preschool_monthly,
      spots_infant, spots_toddler, spots_preschool, spots_updated_at, last_vacancy_updated_at,
      visibility, is_test, is_demo, claim_status, license_number, listing_active
    ) values (
      $1, $2, 'Harbour Kids', 'Halifax', $3, '12 Water Street', 44.6488, -63.5752, 0, 72, 1,
      900, 1100, 1300,
      2, 1, 3, now(), now() - interval '5 days',
      'public', 0, 0, 'approved', $4, 1
    )`,
    [id, id, province, `LIC-${id}`],
  );
  await pg.query(`insert into daycare_notice_terms (daycare_id, notice_days) values ($1, 14)`, [
    id,
  ]);
  await pg.query(
    `insert into bookings (id, user_id, daycare_id, child_id, status, age_group)
     values ($1, 'parent-1', $2, 'child-1', $3, 'preschool')`,
    [`book-${id}`, id, bookingStatus],
  );
  await pg.query(`insert into provider_daycares (daycare_id, user_id) values ($1, 'owner-1')`, [
    id,
  ]);
  await pg.query(
    `insert into centre_members (daycare_id, user_id, status, role) values
      ($1, 'manager-1', 'active', 'manager'),
      ($1, 'staff-1', 'active', 'staff')`,
    [id],
  );
}

async function spots(id) {
  const rows = await pg.query(
    `select spots_infant, spots_toddler, spots_preschool from daycares where id = $1`,
    [id],
  );
  const row = rows.rows[0];
  return {
    infant: Number(row.spots_infant),
    toddler: Number(row.spots_toddler),
    preschool: Number(row.spots_preschool),
  };
}

async function count(text, params) {
  const rows = await pg.query(text, params);
  return Number(rows.rows[0].n);
}

function mailsTo(address) {
  return outbound.filter(
    (row) => row.url.startsWith("https://api.resend.com/") && row.body.includes(address),
  );
}

function textsTo(phone) {
  const encoded = phone.replaceAll("+", "%2B");
  return outbound.filter(
    (row) =>
      new URL(row.url).hostname === "api.twilio.com" &&
      (row.body.includes(phone) || row.body.includes(encoded)),
  );
}

async function resetSideEffects() {
  outbound.length = 0;
  await pg.exec(
    `delete from role_inbox; delete from wiring_notices; delete from area_waitlist_sends;`,
  );
}

async function settle() {
  const start = Date.now();
  let previous = -1;
  while (Date.now() - start < 2500) {
    const n = await count(`select count(*)::int as n from area_waitlist_sends`);
    if (n === previous && Date.now() - start > 400) return;
    previous = n;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

async function assertStillEnrolled(id, bookingStatus) {
  const open = await spots(id);
  assert.deepEqual(open, { infant: 2, toddler: 1, preschool: 3 }, id);
  const booking = await pg.query(`select status from bookings where id = $1`, [`book-${id}`]);
  assert.equal(booking.rows[0].status, bookingStatus);
  assert.equal(
    await count(
      `select count(*)::int as n from invoices where daycare_id = $1 and memo = 'Final invoice'`,
      [id],
    ),
    0,
    id,
  );
  assert.ok(
    (await count(`select count(*)::int as n from withdrawals where daycare_id = $1`, [id])) <= 1,
    id,
  );
  const notices = await pg.query(`select age_group from withdrawals where daycare_id = $1`, [id]);
  assert.ok(
    notices.rows.every((row) => row.age_group === "preschool"),
    id,
  );
  const inbox = await pg.query(
    `select user_id, count(*)::int as n from role_inbox where feature = 'withdrawal' and sender_user_id = 'parent-1' and href = '/provider/withdrawal' group by user_id`,
  );
  const byUser = Object.fromEntries(inbox.rows.map((row) => [row.user_id, Number(row.n)]));
  assert.ok((byUser["owner-1"] ?? 0) <= 1, id);
  assert.ok((byUser["manager-1"] ?? 0) <= 1, id);
  assert.equal(byUser["staff-1"] ?? 0, 0, id);
}

test("repeated withdrawal notices do not raise openings while the booking stays accepted", async () => {
  const id = "centre-accepted";
  await resetSideEffects();
  await seedCentre({ id, bookingStatus: "accepted" });
  const data = { daycareId: id, ageGroup: "preschool", lastDay: lastDay(), reason: "Moving away" };
  const firstWave = await Promise.all([submit("parent-1", data), submit("parent-1", data)]);
  const third = await submit("parent-1", data);
  await settle();
  assert.ok(firstWave.every((row) => row && (row.ok === true || row.ok === false)));
  assert.ok(third && (third.ok === true || third.ok === false));
  await assertStillEnrolled(id, "accepted");
  assert.ok(mailsTo("harbour.owner@example.ca").length <= 1);
  assert.ok(mailsTo("harbour.manager@example.ca").length <= 1);
  assert.equal(mailsTo("harbour.staff@example.ca").length, 0);
  if (smsAwake) {
    assert.ok(textsTo("+19025550101").length <= 1);
    assert.ok(textsTo("+19025550102").length <= 1);
    assert.equal(textsTo("+19025550103").length, 0);
  }
  assert.equal(
    await count(`select count(*)::int as n from area_waitlist_sends where daycare_id = $1`, [id]),
    0,
  );
});

test("repeated withdrawal notices do not raise openings while the booking stays active", async () => {
  const id = "centre-active";
  await resetSideEffects();
  await seedCentre({ id, bookingStatus: "active" });
  const data = { daycareId: id, ageGroup: "preschool", lastDay: lastDay(), reason: "Moving away" };
  await submit("parent-1", data);
  await submit("parent-1", data);
  await settle();
  await assertStillEnrolled(id, "active");
  assert.equal(
    await count(`select count(*)::int as n from area_waitlist_sends where daycare_id = $1`, [id]),
    0,
  );
});

test("a withdrawal cannot publish a different age group than the enrolled booking", async () => {
  const id = "centre-age";
  await resetSideEffects();
  await seedCentre({ id, bookingStatus: "accepted" });
  const result = await submit("parent-1", {
    daycareId: id,
    ageGroup: "infant",
    lastDay: lastDay(),
    reason: "Moving away",
  });
  await settle();
  assert.ok(result && (result.ok === true || result.ok === false));
  await assertStillEnrolled(id, "accepted");
  assert.equal(
    await count(`select count(*)::int as n from area_waitlist_sends where daycare_id = $1`, [id]),
    0,
  );
  const toddler = await submit("parent-1", {
    daycareId: id,
    ageGroup: "toddler",
    lastDay: lastDay(),
  });
  await settle();
  assert.ok(toddler && (toddler.ok === true || toddler.ok === false));
  await assertStillEnrolled(id, "accepted");
});

test("a parent without an accepted or active booking at the centre cannot open a spot there", async () => {
  const id = "centre-closed";
  await resetSideEffects();
  await seedCentre({ id, bookingStatus: "accepted" });
  const before = await spots(id);
  const result = await submit("stranger-1", {
    daycareId: id,
    ageGroup: "infant",
    lastDay: lastDay(),
    reason: "Moving away",
  });
  await settle();
  assert.deepEqual(result, { ok: false, error: "not_enrolled" });
  assert.deepEqual(await spots(id), before);
  assert.equal(
    await count(`select count(*)::int as n from withdrawals where daycare_id = $1`, [id]),
    0,
  );
  assert.equal(
    await count(`select count(*)::int as n from invoices where daycare_id = $1`, [id]),
    0,
  );
  assert.equal(
    await count(`select count(*)::int as n from area_waitlist_sends where daycare_id = $1`, [id]),
    0,
  );
});
