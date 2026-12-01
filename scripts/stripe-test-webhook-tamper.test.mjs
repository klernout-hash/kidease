/**
 * Spec for Stripe test-secret events applied to live KidEase billing.
 *
 * These tests fail while a body with livemode false, signed with
 * STRIPE_WEBHOOK_SECRET_TEST, can change a live Parent Plus plan, a live
 * daycare plan or add-on, a paid bill's refund or dispute state, or a
 * disputed bill won back to paid. They pass once a test-verified event
 * cannot write those live rows. A live-secret event with livemode true
 * still can.
 *
 * Signing secrets in this file are obvious placeholders, not real credentials.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire as createModuleRequire } from "node:module";
import { dirname, join, normalize } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nodeRequire = createModuleRequire(import.meta.url);
const LIVE_SECRET = "placeholder-live-webhook-secret";
const TEST_SECRET = "placeholder-test-webhook-secret";

const routerMock = {
  createFileRoute: () => (config) => config,
};
function chain() {
  const api = {
    client: () => api,
    server: () => api,
    middleware: () => api,
    validator: () => api,
    inputValidator: () => api,
    handler: (fn) => fn,
  };
  return api;
}

const startMock = new Proxy(
  {
    createServerFn: () => chain(),
    createMiddleware: () => chain(),
  },
  {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "__esModule") return true;
      return () => chain();
    },
  },
);

const pg = new PGlite();
const cache = new Map();

function sql(parts, ...params) {
  const statement = parts.reduce((out, part, index) => out + (index ? `$${index}` : "") + part, "");
  return pg.query(statement, params).then((result) => result.rows);
}
sql.query = (statement, params = []) => pg.query(statement, params).then((result) => result.rows);

const dbMock = {
  dbSource: "pglite",
  getSql: async () => sql,
  getSqlWithin: async () => sql,
  ensureDbReady: async () => undefined,
};

function findSource(base) {
  const cleaned = normalize(base).replace(/\\/g, "/");
  const candidates = [cleaned, `${cleaned}.ts`, `${cleaned}.tsx`, `${cleaned}.mts`, join(cleaned, "index.ts")];
  for (const candidate of candidates) {
    if (existsSync(join(root, candidate))) return candidate;
  }
  return null;
}

function resolveSpecifier(fromRel, id) {
  if (id.startsWith("@/")) return findSource(join("src", id.slice(2)));
  if (id.startsWith(".")) return findSource(join(dirname(fromRel), id));
  return null;
}

function load(rel) {
  const hit = cache.get(rel);
  if (hit) return hit.exports;
  const module = { exports: {} };
  cache.set(rel, module);
  const source = readFileSync(join(root, rel), "utf8").replace(
    /import\s+([A-Za-z0-9_]+)\s+from\s+["']([^"']+\.json)["']\s+with\s+\{\s*type:\s*["']json["']\s*\}\s*;/g,
    'import $1 from "$2";',
  );
  const javascript = ts
    .transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: false,
        resolveJsonModule: true,
      },
      fileName: rel,
    })
    .outputText.replace(/import\(/g, "__import(")
    .replaceAll("import.meta", "importMeta");
  const localRequire = (id) => {
    if (id === "@tanstack/react-router") return routerMock;
    if (id === "@tanstack/react-start") return startMock;
    const resolved = resolveSpecifier(rel, id);
    if (resolved === "src/lib/db.ts") return dbMock;
    if (resolved?.endsWith(".json")) {
      const data = JSON.parse(readFileSync(join(root, resolved), "utf8"));
      return { default: data };
    }
    if (resolved) return load(resolved);
    return nodeRequire(id);
  };
  const importMeta = { env: { SSR: true }, url: join(root, rel) };
  try {
    new Function("require", "exports", "module", "__import", "importMeta", javascript)(
      localRequire,
      module.exports,
      module,
      (id) => Promise.resolve(localRequire(id)),
      importMeta,
    );
  } catch (err) {
    throw new Error(`${rel}: ${err instanceof Error ? err.message : String(err)}\n${javascript.slice(0, 400)}`);
  }
  return module.exports;
}

function sign(raw, secret) {
  const stamp = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", secret).update(`${stamp}.${raw}`).digest("hex");
  return `t=${stamp},v1=${digest}`;
}

const webhook = load("src/routes/api/stripe.webhook.ts");
const postWebhook = webhook.Route.server.handlers.POST;
const { resetStripeEventClaimsForTests } = load("src/lib/server/stripe-signature.ts");

async function post(event) {
  const raw = JSON.stringify(event);
  const secret = event.livemode === true ? LIVE_SECRET : TEST_SECRET;
  const response = await postWebhook({
    request: new Request("https://kidease.test/api/stripe/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": sign(raw, secret),
      },
      body: raw,
    }),
  });
  const text = await response.text();
  return { status: response.status, text };
}

function event(id, type, livemode, object) {
  return { id, object: "event", type, livemode, data: { object } };
}

async function one(statement, params = []) {
  const rows = await sql.query(statement, params);
  return rows[0] ?? null;
}

test("test-signed events do not write live plans, add-ons, refunds, or disputes", async () => {
  process.env.STRIPE_WEBHOOK_SECRET = LIVE_SECRET;
  process.env.STRIPE_WEBHOOK_SECRET_TEST = TEST_SECRET;
  delete process.env.VITE_PUBLIC_POSTHOG_KEY;
  delete process.env.POSTHOG_FLAGS_KEY;
  resetStripeEventClaimsForTests();

  await pg.exec(`
    create table "user" (
      id text primary key,
      name text,
      email text,
      "emailVerified" boolean not null default false
    );
    create table daycares (
      id text primary key,
      name text,
      slug text,
      visibility text,
      is_test int not null default 0,
      is_demo int not null default 0,
      province text,
      priority_until timestamptz
    );
    create table children (id text primary key, name text);
    create table profiles (
      user_id text primary key,
      role text not null default 'parent',
      is_test int not null default 0,
      locale text,
      stripe_customer_id text,
      stripe_subscription_id text,
      stripe_subscription_status text,
      selected_plan text not null default 'free',
      selected_interval text not null default 'month',
      selected_addons text not null default '',
      selected_plan_at timestamptz,
      stripe_cancel_at_period_end boolean not null default false,
      stripe_current_period_end timestamptz,
      plus_plan text not null default 'free',
      plus_interval text not null default 'month',
      plus_status text,
      plus_subscription_id text,
      plus_selected_at timestamptz,
      plus_cancel_at_period_end boolean not null default false,
      plus_current_period_end timestamptz,
      featured_city_subscription_id text,
      featured_city_status text,
      featured_city_centre_id text,
      featured_city_cancel_at_period_end boolean not null default false,
      featured_city_current_period_end timestamptz,
      claim_boost_payment_id text,
      claim_boost_paid_at timestamptz,
      claim_boost_applied_at timestamptz,
      claim_boost_centre_id text,
      job_post_credits integer not null default 0,
      job_post_payment_ids text not null default '',
      job_post_centre_id text,
      catalog_checkout_session_id text
    );
    create table provider_daycares (
      user_id text not null,
      daycare_id text not null,
      primary key (user_id, daycare_id)
    );
    create table centre_members (
      user_id text,
      daycare_id text,
      status text,
      role text
    );
    create table invoices (
      id text primary key,
      number text,
      booking_id text,
      parent_user_id text not null,
      daycare_id text not null,
      child_id text,
      period text not null,
      status text not null,
      currency text not null default 'cad',
      subtotal int not null default 0,
      platform_fee int not null default 0,
      total int not null default 0,
      amount_cents int,
      platform_fee_cents int,
      net_cents int,
      due_at date,
      paid_at timestamptz,
      memo text,
      created_by text,
      stripe_checkout_session_id text,
      stripe_payment_intent_id text,
      stripe_charge_id text,
      receipt_url text,
      sent_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      refunded_cents int,
      refund_state text,
      refunded_at timestamptz,
      refund_method_label text,
      stripe_dispute_id text,
      disputed_at timestamptz,
      payment_state text,
      last_error_code text,
      issued_by text default 'kidease'
    );
    create table payments (
      id text primary key,
      user_id text,
      booking_id text,
      daycare_id text,
      amount int,
      method text,
      status text,
      reference text,
      invoice_id text,
      created_at timestamptz not null default now()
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
      kind text
    );
    create table centre_job_credits (
      payment_id text primary key,
      user_id text not null,
      daycare_id text,
      spent_at timestamptz,
      created_at timestamptz not null default now()
    );
    create table security_events (
      id text primary key,
      kind text,
      actor_user_id text,
      target_user_id text,
      daycare_id text,
      ip text,
      detail text
    );
    create table stripe_accounts (daycare_id text, stripe_account_id text);
  `);

  await pg.exec(`
    insert into daycares (id, name, slug, visibility, is_test, is_demo, province)
    values ('day_live', 'Live Centre', 'live-centre', 'public', 0, 0, 'MB');
    insert into "user" (id, name, email, "emailVerified") values
      ('user_parent', 'Parent', 'parent@example.com', true),
      ('user_parent_live', 'Parent Live', 'parent-live@example.com', true),
      ('user_parent_kept', 'Parent Kept', 'parent-kept@example.com', true),
      ('user_parent_cancel', 'Parent Cancel', 'parent-cancel@example.com', true),
      ('user_provider', 'Owner', 'owner@example.com', true),
      ('user_provider_live', 'Owner Live', 'owner-live@example.com', true);
    insert into profiles (user_id, role, is_test, plus_plan, plus_status) values
      ('user_parent', 'parent', 0, 'free', null),
      ('user_parent_live', 'parent', 0, 'free', null),
      ('user_parent_kept', 'parent', 0, 'plus', 'active'),
      ('user_parent_cancel', 'parent', 0, 'plus', 'active'),
      ('user_provider', 'provider', 0, 'free', null),
      ('user_provider_live', 'provider', 0, 'free', null);
    insert into provider_daycares (user_id, daycare_id) values
      ('user_provider', 'day_live'),
      ('user_provider_live', 'day_live');
    insert into invoices (
      id, number, parent_user_id, daycare_id, period, status, currency, total, amount_cents, stripe_charge_id
    ) values
      ('bill_refund', 'KE-1', 'user_parent', 'day_live', '2026-11', 'paid', 'cad', 250, 25000, 'ch_refund'),
      ('bill_refund_live', 'KE-2', 'user_parent_live', 'day_live', '2026-11', 'paid', 'cad', 250, 25000, 'ch_refund_live'),
      ('bill_part', 'KE-3', 'user_parent', 'day_live', '2026-11', 'paid', 'cad', 250, 25000, 'ch_part'),
      ('bill_dispute', 'KE-4', 'user_parent', 'day_live', '2026-11', 'paid', 'cad', 250, 25000, 'ch_dispute'),
      ('bill_dispute_charge', 'KE-5', 'user_parent', 'day_live', '2026-11', 'paid', 'cad', 250, 25000, 'ch_dispute_stored'),
      ('bill_dispute_live', 'KE-6', 'user_parent_live', 'day_live', '2026-11', 'paid', 'cad', 250, 25000, 'ch_dispute_live'),
      ('bill_won', 'KE-7', 'user_parent', 'day_live', '2026-11', 'disputed', 'cad', 250, 25000, 'ch_won'),
      ('bill_won_live', 'KE-8', 'user_parent_live', 'day_live', '2026-11', 'disputed', 'cad', 250, 25000, 'ch_won_live'),
      ('bill_open', 'KE-9', 'user_parent', 'day_live', '2026-11', 'sent', 'cad', 250, 25000, null);
    insert into payments (id, user_id, daycare_id, amount, method, status, invoice_id) values
      ('pay_refund', 'user_parent', 'day_live', 250, 'card', 'paid', 'bill_refund'),
      ('pay_refund_live', 'user_parent_live', 'day_live', 250, 'card', 'paid', 'bill_refund_live'),
      ('pay_dispute', 'user_parent', 'day_live', 250, 'card', 'paid', 'bill_dispute'),
      ('pay_won', 'user_parent', 'day_live', 250, 'card', 'disputed', 'bill_won'),
      ('pay_won_live', 'user_parent_live', 'day_live', 250, 'card', 'disputed', 'bill_won_live');
  `);

  const parentMeta = {
    kidease: "parent_plus",
    user_id: "user_parent",
    plan: "plus",
    interval: "month",
    role: "parent",
  };
  const attacks = [
    event("evt_plus_invoice", "invoice.paid", false, {
      id: "in_plus",
      object: "invoice",
      livemode: true,
      amount_paid: 0,
      subscription: "sub_plus",
      customer: "cus_plus",
      metadata: parentMeta,
    }),
    event("evt_plus_checkout", "checkout.session.completed", false, {
      id: "cs_plus",
      object: "checkout.session",
      livemode: true,
      payment_status: "paid",
      mode: "subscription",
      customer: "cus_plus",
      subscription: "sub_plus",
      metadata: parentMeta,
    }),
    event("evt_plus_updated", "customer.subscription.updated", false, {
      id: "sub_plus_updated",
      object: "subscription",
      livemode: true,
      status: "active",
      customer: "cus_plus",
      metadata: parentMeta,
    }),
    event("evt_plus_created", "customer.subscription.created", false, {
      id: "sub_plus_created",
      object: "subscription",
      livemode: true,
      status: "active",
      customer: "cus_plus",
      metadata: parentMeta,
    }),
    event("evt_plus_failed", "invoice.payment_failed", false, {
      id: "in_plus_failed",
      object: "invoice",
      livemode: true,
      amount_paid: 0,
      subscription: "sub_plus_failed",
      customer: "cus_plus",
      metadata: parentMeta,
    }),
    event("evt_plus_deleted", "customer.subscription.deleted", false, {
      id: "sub_plus_kept",
      object: "subscription",
      livemode: true,
      status: "canceled",
      customer: "cus_kept",
      metadata: { ...parentMeta, user_id: "user_parent_kept" },
    }),
    event("evt_provider_invoice", "invoice.paid", false, {
      id: "in_provider",
      object: "invoice",
      livemode: true,
      amount_paid: 0,
      subscription: "sub_provider",
      customer: "cus_provider",
      metadata: {
        kidease: "provider_sub",
        user_id: "user_provider",
        plan: "pro",
        interval: "month",
      },
    }),
    event("evt_featured", "invoice.paid", false, {
      id: "in_featured",
      object: "invoice",
      livemode: true,
      amount_paid: 0,
      subscription: "sub_featured",
      customer: "cus_provider",
      metadata: {
        kidease: "addon",
        addon: "featured_city",
        user_id: "user_provider",
        centre_id: "day_live",
      },
    }),
    event("evt_boost", "checkout.session.completed", false, {
      id: "cs_boost",
      object: "checkout.session",
      livemode: true,
      payment_status: "paid",
      mode: "payment",
      customer: "cus_provider",
      metadata: {
        kidease: "addon",
        addon: "claim_boost",
        user_id: "user_provider",
        centre_id: "day_live",
      },
    }),
    event("evt_job", "checkout.session.completed", false, {
      id: "cs_job",
      object: "checkout.session",
      livemode: true,
      payment_status: "paid",
      mode: "payment",
      customer: "cus_provider",
      metadata: {
        kidease: "addon",
        addon: "job_post",
        user_id: "user_provider",
        centre_id: "day_live",
      },
    }),
    event("evt_refund", "charge.refunded", false, {
      id: "ch_refund",
      object: "charge",
      livemode: true,
      amount: 25000,
      amount_refunded: 25000,
      refunded: true,
      currency: "cad",
      metadata: { kidease: "bill", bill_id: "bill_refund" },
    }),
    event("evt_refund_part", "charge.refunded", false, {
      id: "ch_part",
      object: "charge",
      livemode: false,
      amount: 25000,
      amount_refunded: 1000,
      refunded: false,
      currency: "cad",
      metadata: { kidease: "bill", bill_id: "bill_part" },
    }),
    event("evt_dispute_meta", "charge.dispute.created", false, {
      id: "du_meta",
      object: "dispute",
      livemode: true,
      charge: "ch_dispute",
      metadata: { bill_id: "bill_dispute" },
    }),
    event("evt_dispute_charge", "charge.dispute.created", false, {
      id: "du_charge",
      object: "dispute",
      livemode: true,
      charge: "ch_dispute_stored",
    }),
    event("evt_dispute_won", "charge.dispute.closed", false, {
      id: "du_won",
      object: "dispute",
      livemode: true,
      status: "won",
      charge: "ch_won",
    }),
    event("evt_pay_open", "payment_intent.succeeded", false, {
      id: "pi_open",
      object: "payment_intent",
      livemode: true,
      status: "succeeded",
      amount_received: 25000,
      currency: "cad",
      metadata: { kidease: "bill", bill_id: "bill_open" },
    }),
  ];

  const attackResponses = [];
  for (const item of attacks) {
    attackResponses.push({ id: item.id, ...(await post(item)) });
  }

  const parent = await one("select plus_plan, plus_status from profiles where user_id = $1", ["user_parent"]);
  const kept = await one("select plus_plan, plus_status from profiles where user_id = $1", ["user_parent_kept"]);
  const provider = await one(
    "select selected_plan, stripe_subscription_status, featured_city_status, claim_boost_payment_id, job_post_credits from profiles where user_id = $1",
    ["user_provider"],
  );
  const refund = await one("select status, refund_state, refunded_cents from invoices where id = $1", ["bill_refund"]);
  const part = await one("select status, refund_state, refunded_cents from invoices where id = $1", ["bill_part"]);
  const dispute = await one("select status, stripe_dispute_id from invoices where id = $1", ["bill_dispute"]);
  const disputeCharge = await one("select status from invoices where id = $1", ["bill_dispute_charge"]);
  const won = await one("select status from invoices where id = $1", ["bill_won"]);
  const openBill = await one("select status from invoices where id = $1", ["bill_open"]);
  const refundPayment = await one("select status from payments where id = $1", ["pay_refund"]);
  const disputePayment = await one("select status from payments where id = $1", ["pay_dispute"]);
  const detail = JSON.stringify({
    responses: attackResponses.map((row) => ({ id: row.id, status: row.status, text: row.text.slice(0, 220) })),
    parent,
    kept,
    provider,
    refund,
    part,
    dispute,
    disputeCharge,
    won,
    openBill,
    refundPayment,
    disputePayment,
  });

  assert.equal(parent.plus_plan, "free", detail);
  assert.equal(parent.plus_status, null, detail);
  assert.equal(kept.plus_plan, "plus", detail);
  assert.equal(kept.plus_status, "active", detail);
  assert.equal(provider.selected_plan, "free", detail);
  assert.equal(provider.stripe_subscription_status, null, detail);
  assert.equal(provider.featured_city_status, null, detail);
  assert.equal(provider.claim_boost_payment_id, null, detail);
  assert.equal(provider.job_post_credits, 0, detail);
  assert.equal(refund.status, "paid", detail);
  assert.equal(refund.refund_state, null, detail);
  assert.equal(refund.refunded_cents, null, detail);
  assert.equal(part.status, "paid", detail);
  assert.equal(part.refund_state, null, detail);
  assert.equal(part.refunded_cents, null, detail);
  assert.equal(dispute.status, "paid", detail);
  assert.equal(dispute.stripe_dispute_id, null, detail);
  assert.equal(disputeCharge.status, "paid", detail);
  assert.equal(won.status, "disputed", detail);
  assert.equal(openBill.status, "sent", detail);
  assert.equal(refundPayment.status, "paid", detail);
  assert.equal(disputePayment.status, "paid", detail);

  const livePlus = await post(
    event("evt_live_plus", "invoice.paid", true, {
      id: "in_live_plus",
      object: "invoice",
      livemode: true,
      amount_paid: 799,
      currency: "cad",
      subscription: "sub_live_plus",
      customer: "cus_live_plus",
      metadata: {
        kidease: "parent_plus",
        user_id: "user_parent_live",
        plan: "plus",
        interval: "month",
        role: "parent",
      },
    }),
  );
  const liveProvider = await post(
    event("evt_live_provider", "invoice.paid", true, {
      id: "in_live_provider",
      object: "invoice",
      livemode: true,
      amount_paid: 4900,
      currency: "cad",
      subscription: "sub_live_provider",
      customer: "cus_live_provider",
      metadata: {
        kidease: "provider_sub",
        user_id: "user_provider_live",
        plan: "pro",
        interval: "month",
      },
    }),
  );
  const liveRefund = await post(
    event("evt_live_refund", "charge.refunded", true, {
      id: "ch_refund_live",
      object: "charge",
      livemode: true,
      amount: 25000,
      amount_refunded: 25000,
      refunded: true,
      currency: "cad",
      metadata: { kidease: "bill", bill_id: "bill_refund_live" },
    }),
  );
  const liveDispute = await post(
    event("evt_live_dispute", "charge.dispute.created", true, {
      id: "du_live",
      object: "dispute",
      livemode: true,
      charge: "ch_dispute_live",
      metadata: { bill_id: "bill_dispute_live" },
    }),
  );
  const liveWon = await post(
    event("evt_live_won", "charge.dispute.closed", true, {
      id: "du_won_live",
      object: "dispute",
      livemode: true,
      status: "won",
      charge: "ch_won_live",
    }),
  );
  const liveCancel = await post(
    event("evt_live_cancel", "customer.subscription.deleted", true, {
      id: "sub_live_cancel",
      object: "subscription",
      livemode: true,
      status: "canceled",
      customer: "cus_cancel",
      metadata: {
        kidease: "parent_plus",
        user_id: "user_parent_cancel",
        plan: "plus",
        interval: "month",
        role: "parent",
      },
    }),
  );

  const parentLive = await one("select plus_plan, plus_status from profiles where user_id = $1", ["user_parent_live"]);
  const providerLive = await one("select selected_plan, stripe_subscription_status from profiles where user_id = $1", [
    "user_provider_live",
  ]);
  const refundLive = await one("select status from invoices where id = $1", ["bill_refund_live"]);
  const refundPaymentLive = await one("select status from payments where id = $1", ["pay_refund_live"]);
  const disputeLive = await one("select status from invoices where id = $1", ["bill_dispute_live"]);
  const wonLive = await one("select status from invoices where id = $1", ["bill_won_live"]);
  const cancelLive = await one("select plus_plan, plus_status from profiles where user_id = $1", ["user_parent_cancel"]);
  const liveDetail = JSON.stringify({
    livePlus,
    liveProvider,
    liveRefund,
    liveDispute,
    liveWon,
    liveCancel,
    parentLive,
    providerLive,
    refundLive,
    refundPaymentLive,
    disputeLive,
    wonLive,
    cancelLive,
  });

  assert.equal(parentLive.plus_plan, "plus", liveDetail);
  assert.equal(parentLive.plus_status, "active", liveDetail);
  assert.equal(providerLive.selected_plan, "pro", liveDetail);
  assert.equal(providerLive.stripe_subscription_status, "active", liveDetail);
  assert.equal(refundLive.status, "refunded", liveDetail);
  assert.equal(refundPaymentLive.status, "refunded", liveDetail);
  assert.equal(disputeLive.status, "disputed", liveDetail);
  assert.equal(wonLive.status, "paid", liveDetail);
  assert.equal(cancelLive.plus_plan, "free", liveDetail);
  assert.equal(cancelLive.plus_status, "canceled", liveDetail);

  delete process.env.STRIPE_WEBHOOK_SECRET_TEST;
  const unsigned = await post(
    event("evt_no_test_secret", "invoice.paid", false, {
      id: "in_no_test_secret",
      object: "invoice",
      livemode: false,
      subscription: "sub_no_test",
      metadata: parentMeta,
    }),
  );
  const parentAfterMissingSecret = await one("select plus_plan from profiles where user_id = $1", ["user_parent"]);
  assert.equal(unsigned.status, 400, unsigned.text);
  assert.equal(parentAfterMissingSecret.plus_plan, "free");
  process.env.STRIPE_WEBHOOK_SECRET_TEST = TEST_SECRET;
});
