/**
 * Monthly bills job (KB-6). Everything runs on a throwaway in-memory Postgres
 * (PGlite) and mocks. No Stripe call, email, charge or invoice is ever made.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { register } from "node:module";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

register(new URL("./alias-loader.mjs", import.meta.url), import.meta.url);

const { runAutoMonthlyBills, logAutoBillsRun } = await import("../src/lib/server/auto-bills.ts");
const lib = await import("../src/lib/auto-monthly-bills.ts");
const { invoiceModeFor, parentInvoiceBody, parentChargeQuote } =
  await import("../src/lib/connect-payments.ts");
const { autoMonthlyBillsEnabled, autoMonthlyBillsLiveEnabled } =
  await import("../src/lib/features.ts");
const { FLAG_DEFAULTS, FEATURE_FLAG_KEYS } = await import("../src/lib/flags.ts");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const DAY_1_NOON_UTC = new Date("2026-12-01T12:00:00Z");

async function freshDb() {
  const pg = new PGlite();
  await pg.exec(`
    create table daycares (id text primary key, name text not null, province text, is_demo int not null default 0);
    create table bookings (id text primary key, user_id text not null, daycare_id text not null, child_id text,
      status text not null, monthly_amount int not null, is_demo int not null default 0);
    create table stripe_accounts (daycare_id text primary key, stripe_account_id text, charges_enabled int not null default 0);
    create table invoices (id text primary key, number text unique not null, booking_id text references bookings(id) on delete set null,
      parent_user_id text not null, daycare_id text not null, period text not null, status text not null default 'draft',
      total int not null default 0, due_at date, created_by text, created_at timestamptz not null default now(),
      unique (booking_id, period));
    create table withdrawals (id text primary key, daycare_id text, parent_user_id text);
    create table automation_runs (id text primary key, automation text not null, started_at timestamptz not null default now(),
      finished_at timestamptz, ok boolean, detail text);
  `);
  const sql = {
    query: async (text, params) => (await pg.query(text, params)).rows,
  };
  return { pg, sql };
}

async function seed(
  pg,
  {
    province = "MB",
    status = "active",
    amount = 1200,
    charges = 1,
    acct = "acct_test1",
    daycare = "dc1",
    booking = "bk1",
    demo = 0,
  } = {},
) {
  await pg.query(
    `insert into daycares (id, name, province, is_demo) values ($1, 'Test Centre', $2, $3) on conflict do nothing`,
    [daycare, province, demo],
  );
  await pg.query(
    `insert into stripe_accounts (daycare_id, stripe_account_id, charges_enabled) values ($1, $2, $3) on conflict do nothing`,
    [daycare, acct, charges],
  );
  await pg.query(
    `insert into bookings (id, user_id, daycare_id, status, monthly_amount) values ($1, $2, $3, $4, $5)`,
    [booking, `par_${booking}`, daycare, status, amount],
  );
}

/** Mocks that mimic createBillCore and sendBillCore. attach stands in for attachConnectBill. */
function mocks(pg) {
  const calls = { create: [], send: [], attach: [], notify: [] };
  return {
    calls,
    createBill: async (input) => {
      calls.create.push(input);
      const id = `bl_${Math.random().toString(36).slice(2, 10)}`;
      await pg.query(
        `insert into invoices (id, number, booking_id, parent_user_id, daycare_id, period, status, total, due_at, created_by)
         values ($1, $2, $3, $4, $5, $6, 'draft', $7, $8, $9)`,
        [
          id,
          `N-${id}`,
          input.bookingId,
          input.parentUserId,
          input.daycareId,
          input.period,
          input.amountCad,
          input.dueAt,
          input.createdBy,
        ],
      );
      return { id };
    },
    sendBill: async (billId) => {
      calls.send.push(billId);
      await pg.query(`update invoices set status = 'sent' where id = $1`, [billId]);
      calls.attach.push(billId);
    },
    notifyCentre: async (daycareId, text) => {
      calls.notify.push({ daycareId, en: text("en"), fr: text("fr") });
    },
  };
}

const run = (sql, m, extra = {}) =>
  runAutoMonthlyBills({
    sql,
    now: DAY_1_NOON_UTC,
    mode: "live",
    allowlistRaw: "dc1",
    createBill: m.createBill,
    sendBill: m.sendBill,
    notifyCentre: m.notifyCentre,
    ...extra,
  });

test("1. flag off: no rows read or written, no Stripe call, flags default off", async () => {
  const { pg, sql } = await freshDb();
  await seed(pg);
  const m = mocks(pg);
  let queries = 0;
  const counting = { query: async (...a) => (queries++, sql.query(...a)) };
  const result = await run(counting, m, { mode: "off" });
  assert.equal(result.mode, "off");
  assert.equal(queries, 0);
  assert.equal(m.calls.create.length + m.calls.send.length + m.calls.attach.length, 0);
  assert.equal((await pg.query("select count(*)::int as n from invoices")).rows[0].n, 0);
  assert.equal(lib.autoBillsMode(false, true), "off", "_LIVE alone never turns the job on");
  assert.equal(autoMonthlyBillsEnabled({}), false);
  assert.equal(autoMonthlyBillsLiveEnabled({}), false);
  assert.equal(FLAG_DEFAULTS.FEATURE_AUTO_MONTHLY_BILLS, false);
  assert.equal(FLAG_DEFAULTS.FEATURE_AUTO_MONTHLY_BILLS_LIVE, false);
  assert.ok(FEATURE_FLAG_KEYS.includes("FEATURE_AUTO_MONTHLY_BILLS"));
  const route = read("src/routes/api/auto-bills.ts");
  assert.match(route, /cronAuthorized\(request\)/);
  assert.ok(
    route.indexOf("autoMonthlyBillsEnabled()") < route.indexOf("runAutoMonthlyBillsNow"),
    "204 comes before the job loads",
  );
  assert.match(route, /status: 204/);
  assert.match(read("vercel.json"), /"path": "\/api\/auto-bills"/);
});

test("2. flag on, _LIVE off: dry run logs what it would bill and writes nothing to invoices", async () => {
  const { pg, sql } = await freshDb();
  await seed(pg);
  await seed(pg, { booking: "bk2", amount: 800 });
  const m = mocks(pg);
  const result = await run(sql, m, { mode: "dry-run" });
  assert.equal(result.mode, "dry-run");
  assert.equal(result.wouldBill, 2);
  assert.equal(result.wouldBillCad, 2000);
  assert.equal(m.calls.create.length, 0);
  assert.equal(m.calls.send.length, 0);
  assert.equal(m.calls.notify.length, 0);
  await logAutoBillsRun(sql, result, DAY_1_NOON_UTC);
  assert.equal((await pg.query("select count(*)::int as n from invoices")).rows[0].n, 0);
  const log = (await pg.query("select automation, detail from automation_runs")).rows;
  assert.equal(log.length, 1);
  assert.equal(log[0].automation, "auto-monthly-bills");
  assert.equal(JSON.parse(log[0].detail).wouldBill, 2);
  assert.doesNotMatch(log[0].detail, /par_bk1/, "no parent id in the log");
  // A dry run with no allow-list previews every centre; live with none bills nobody.
  const preview = await run(sql, mocks(pg), { mode: "dry-run", allowlistRaw: "" });
  assert.equal(preview.wouldBill, 2);
  const none = await run(sql, m, { mode: "live", allowlistRaw: "" });
  assert.match(none.reason, /no-allowlist/);
  assert.equal(m.calls.create.length, 0);
});

test("3. live: an active booking at an allowed, charges-enabled centre gets one sent bill for the month", async () => {
  const { pg, sql } = await freshDb();
  await seed(pg);
  const m = mocks(pg);
  const result = await run(sql, m);
  assert.equal(result.created, 1);
  assert.equal(result.sent, 1);
  assert.equal(m.calls.attach.length, 1, "attachConnectBill runs once, inside the send");
  const bill = (
    await pg.query("select period, status, total, due_at::text as due_at, created_by from invoices")
  ).rows[0];
  assert.deepEqual(bill, {
    period: "2026-12",
    status: "sent",
    total: 1200,
    due_at: "2026-12-08",
    created_by: "system:auto-bills",
  });
  assert.equal(m.calls.create[0].amountCad, 1200, "amount is bookings.monthly_amount only");
  assert.deepEqual(
    m.calls.notify.map((n) => n.en),
    ["1 bill sent for December"],
  );
  assert.equal(m.calls.notify[0].fr, "1 facture envoyée pour décembre");
});

test("4. a second run in the same month skips, and the database refuses a duplicate even in a race", async () => {
  const { pg, sql } = await freshDb();
  await seed(pg);
  const m = mocks(pg);
  await run(sql, m);
  const again = await run(sql, m);
  assert.equal(again.created, 0);
  assert.equal(again.skipped.already_billed, 1);
  assert.equal(m.calls.create.length, 1);
  // A voided bill still blocks a second auto bill for that month (unique (booking_id, period)).
  await pg.query("update invoices set status = 'void'");
  assert.equal((await run(sql, m)).skipped.already_billed, 1);
  // Race: the check saw nothing, the insert hits the unique key. Skipped, never failed.
  const racing = {
    ...m,
    createBill: async () => {
      throw Object.assign(new Error("duplicate key value"), { code: "23505" });
    },
  };
  await pg.query("delete from invoices");
  const raced = await run(sql, racing);
  assert.equal(raced.skipped.duplicate, 1);
  assert.equal(raced.failed.length, 0);
  await pg.query(
    `insert into invoices (id, number, booking_id, parent_user_id, daycare_id, period) values ('x1','n1','bk1','p','dc1','2026-12')`,
  );
  await assert.rejects(
    pg.query(
      `insert into invoices (id, number, booking_id, parent_user_id, daycare_id, period) values ('x2','n2','bk1','p','dc1','2026-12')`,
    ),
    /unique|duplicate/i,
  );
  // A bill the centre made by hand this month under another period label also blocks the auto bill.
  await pg.query("delete from invoices");
  await pg.query(
    `insert into invoices (id, number, booking_id, parent_user_id, daycare_id, period, status) values ('x3','n3','bk1','p','dc1','custom','sent')`,
  );
  assert.equal((await run(sql, m)).skipped.already_billed, 1);
});

test("5. pay mode: manual sends a pay link, automatic charges the saved method, automatic with none falls back to a pay link", () => {
  const base = {
    customerId: "cus_1",
    destination: "acct_1",
    invoiceCents: 120000,
    billId: "bl_1",
    province: "MB",
    daycareId: "dc1",
  };
  const manual = parentInvoiceBody({
    ...base,
    mode: invoiceModeFor({ mode: "manual", manualIfNoSavedMethod: true }),
  });
  assert.equal(manual.collection_method, "send_invoice");
  assert.equal(manual.auto_advance, false);
  const auto = parentInvoiceBody({
    ...base,
    mode: invoiceModeFor({
      mode: "automatic",
      defaultPaymentMethod: "pm_1",
      manualIfNoSavedMethod: true,
    }),
    defaultPaymentMethod: "pm_1",
  });
  assert.equal(auto.collection_method, "charge_automatically");
  assert.equal(auto.default_payment_method, "pm_1");
  const fallback = parentInvoiceBody({
    ...base,
    mode: invoiceModeFor({
      mode: "automatic",
      defaultPaymentMethod: null,
      manualIfNoSavedMethod: true,
    }),
  });
  assert.equal(fallback.collection_method, "send_invoice");
  assert.equal("default_payment_method" in fallback, false);
  // Existing manual sends keep their behaviour: the fallback only applies when the job asks for it.
  assert.equal(invoiceModeFor({ mode: "automatic", defaultPaymentMethod: null }), "automatic");
  assert.match(
    read("src/lib/server/billing.ts"),
    /attachConnectBill\(fresh\.id, opts\.autoBill \? \{ manualIfNoSavedMethod: true \} : \{\}\)/,
  );
});

test("6. skipped: centre cannot take payments, not allowed, amount 0, withdrawn or paused booking, open withdrawal, demo", async () => {
  const { pg, sql } = await freshDb();
  await seed(pg, { daycare: "dcA", booking: "a1", charges: 0 });
  await seed(pg, { daycare: "dcB", booking: "b1", acct: "" });
  await seed(pg, { daycare: "dcC", booking: "c1" }); // not on the allow-list
  await seed(pg, { daycare: "dcD", booking: "d1", amount: 0 });
  await seed(pg, { daycare: "dcE", booking: "e1", status: "cancelled" });
  await seed(pg, { daycare: "dcF", booking: "f1", status: "paused" });
  await seed(pg, { daycare: "dcG", booking: "g1" });
  await pg.query(
    `insert into withdrawals (id, daycare_id, parent_user_id) values ('wd_g1','dcG','par_g1')`,
  );
  await seed(pg, { daycare: "dcH", booking: "h1", demo: 1 });
  await seed(pg, { daycare: "dcI", booking: "i1", status: "accepted" }); // not paid yet, never auto billed
  const m = mocks(pg);
  const result = await run(sql, m, { allowlistRaw: "dcA,dcB,dcD,dcE,dcF,dcG,dcH,dcI" });
  assert.equal(result.created, 0);
  assert.equal(m.calls.create.length, 0);
  assert.equal(result.scanned, 0, "none of them is even a candidate");
  // The allow-list still holds when the SQL would have picked a booking up.
  await seed(pg, { daycare: "dcOK", booking: "ok1" });
  const only = await run(sql, m, { allowlistRaw: "dcOK" });
  assert.equal(only.created, 1);
  assert.equal(only.scanned, 1);
  const everyone = await run(sql, mocks(pg), { allowlistRaw: "dcOK,dcC" });
  assert.equal(everyone.created, 1, "dcC is allowed now");
  assert.equal(lib.allowlistLets(lib.parseAutoBillsAllowlist("*"), "anything"), true);
  assert.equal(lib.allowlistLets(lib.parseAutoBillsAllowlist(""), "dc1"), false);
});

test("7. time zone: nothing bills until the centre's local 1st, and the cap leaves the rest for tomorrow", async () => {
  const { pg, sql } = await freshDb();
  await seed(pg, { province: "ON" }); // America/Toronto
  const m = mocks(pg);
  // 23:30 Eastern on 30 November is already 1 December in UTC. The period is still November there.
  const lastNight = new Date("2026-12-01T04:30:00Z");
  assert.equal(lib.billingWindow(lastNight, "ON").period, "2026-11");
  await pg.query(
    `insert into invoices (id, number, booking_id, parent_user_id, daycare_id, period, status) values ('nov','nn','bk1','p','dc1','2026-11','paid')`,
  );
  await pg.query(`update invoices set created_at = '2026-11-02T15:00:00Z' where id = 'nov'`);
  const early = await run(sql, m, { now: lastNight });
  assert.equal(early.created, 0);
  assert.equal(
    early.skipped.already_billed,
    1,
    "November is already billed, December is not due yet",
  );
  const after = await run(sql, m, { now: new Date("2026-12-01T05:30:00Z") });
  assert.equal(after.created, 1);
  assert.equal(m.calls.create[0].period, "2026-12");
  // The centre's own zone decides, not UTC: Nova Scotia is an hour ahead of Eastern, so it rolled over first.
  assert.equal(lib.billingWindow(new Date("2026-12-01T03:30:00Z"), "NS").period, "2026-11");
  assert.equal(lib.billingWindow(new Date("2026-12-01T04:30:00Z"), "NS").period, "2026-12");
  assert.equal(lib.billingWindow(DAY_1_NOON_UTC, "MB").timeZone, "America/Winnipeg");
  // A later bill day: not due on the 1st, due on the 15th.
  assert.equal(lib.billingWindow(DAY_1_NOON_UTC, "MB", 15).due, false);
  assert.equal(lib.billingWindow(new Date("2026-12-15T18:00:00Z"), "MB", 15).due, true);
  // Cap per run.
  const capped = await freshDb();
  for (const n of [1, 2, 3]) await seed(capped.pg, { booking: `c${n}` });
  const result = await run(capped.sql, mocks(capped.pg), { maxPerRun: 2 });
  assert.equal(result.created, 2);
  assert.equal(result.skipped.limit, 1);
});

test("8. fee: the parent pays exactly the monthly amount, the 3% KidEase fee comes out of the centre's payout", () => {
  const quote = parentChargeQuote({
    invoiceCents: 120000,
    bps: 300,
    province: "MB",
    daycareId: "dc1",
  });
  assert.equal(quote.parentPaysCents, 120000);
  assert.equal(quote.feeCents, 0);
  assert.equal(quote.bps, 300);
  assert.equal(quote.applicationFeeCents, 3600);
  assert.equal(quote.centreReceivesCents, 120000 - 3600);
  const body = parentInvoiceBody({
    mode: "manual",
    customerId: "cus_1",
    destination: "acct_1",
    invoiceCents: 120000,
    billId: "bl_1",
    bps: 300,
    province: "MB",
    daycareId: "dc1",
  });
  assert.equal(body.application_fee_amount, 3600);
});

test("9. the job never touches Stripe subscriptions and only uses the existing bill path", () => {
  for (const file of [
    "src/lib/server/auto-bills.ts",
    "src/lib/auto-monthly-bills.ts",
    "src/routes/api/auto-bills.ts",
  ]) {
    const text = read(file);
    assert.doesNotMatch(
      text,
      /\/v1\/subscriptions|["'`/]subscriptions["'`/]|stripe\.subscriptions|SUBSCRIPTIONS_ENABLED/i,
      file,
    );
    assert.doesNotMatch(
      text,
      /stripeRequest|stripe\.com|STRIPE_SECRET/,
      `${file} makes no Stripe call of its own`,
    );
  }
  const job = read("src/lib/server/auto-bills.ts");
  assert.match(job, /billing\.createBillCore/);
  assert.match(job, /billing\.sendBillCore/);
  const billing = read("src/lib/server/billing.ts");
  assert.match(billing, /export async function createBillCore/);
  assert.match(billing, /export async function sendBillCore/);
  assert.match(
    billing,
    /return createBillCore\(sql, \{ \.\.\.data, createdBy: context\.userId \}\)/,
  );
  assert.match(billing, /return sendBillCore\(sql, billId, context\.userId\)/);
  assert.equal(
    (billing.match(/attachConnectBill\(/g) || []).length,
    1,
    "one attach call, in sendBillCore",
  );
});
