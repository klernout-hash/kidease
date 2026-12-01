/**
 * Payments flows with Stripe mocked (QA #1014 steps 4–9), in-process.
 * The Stripe double is scripts/stripe-double.mjs, wired through
 * setStripeFetchForTests. Nothing here reaches api.stripe.com.
 * The browser version of the same flows is scripts/payments-e2e.mjs.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { createStripeDouble, parseStripeForm, signStripeEvent, stripeEvent } from "./stripe-double.mjs";
import { setStripeFetchForTests, stripeRequest, createStripeCheckoutSession } from "../src/lib/server/stripe-checkout.ts";
import { runConnectOnboarding } from "../src/lib/connect-onboarding.ts";
import {
  accountSessionBody,
  connectedAccountBody,
  parentChargeQuote,
  parentInvoiceBody,
  quoteShownOnPayPage,
} from "../src/lib/connect-payments.ts";
import { planPaymentStateEvent, reduceBillPayment } from "../src/lib/payment-state.ts";
import { planRefund } from "../src/lib/wallet-ease.ts";
import { extractStripeBillRef, stripePaymentSettlesBill } from "../src/lib/stripe-bill-event.ts";
import { constructStripeEvent } from "../src/lib/server/stripe-signature.ts";
import { e2eStripeDoubleBase, stripeApiBase, stripeDoubleRefusesKey, STRIPE_API_BASE } from "../src/lib/stripe-api-base.ts";

const KEY = "sk_test_double_unit";

afterEach(() => {
  setStripeFetchForTests(null);
});

function onboardingDeps(double, overrides = {}) {
  const saved = [];
  const logged = [];
  setStripeFetchForTests(double.fetch);
  return {
    saved,
    logged,
    deps: {
      userId: "u_owner",
      daycareId: "dc_pay",
      ownsCentre: async () => true,
      route: async () => ({ ok: true, mode: "test", secret: KEY, publishable: "pk_test_double_unit" }),
      existingAccountId: async () => null,
      saveAccount: async (id) => {
        saved.push(id);
      },
      stripePost: (path, body, opts) => stripeRequest(path, body, "POST", opts),
      accountBody: () => connectedAccountBody("dc_pay"),
      sessionBody: (id) => accountSessionBody(id, {}),
      record: async (row) => {
        logged.push(row);
      },
      nonce: () => "n1",
      findAccountForCentre: async () => null,
      ...overrides,
    },
  };
}

test("payouts setup: one account with the #1017 controller, then an embedded session", async () => {
  const double = createStripeDouble();
  const { deps, saved } = onboardingDeps(double);
  const result = await runConnectOnboarding(deps);
  assert.equal(result.ok, true);
  assert.match(result.clientSecret, /_secret_/);
  assert.equal(result.publishableKey, "pk_test_double_unit");
  assert.equal(saved.length, 1);
  const [account] = [...double.state.accounts.values()];
  assert.deepEqual(account.controller, {
    stripe_dashboard: { type: "none" },
    fees: { payer: "account" },
    losses: { payments: "stripe" },
  });
  assert.equal("requirement_collection" in account.controller, false);
  assert.equal(account.country, "CA");
  assert.equal(account.metadata.kidease_daycare_id, "dc_pay");
  const session = double.state.calls.find((call) => call.path === "/account_sessions");
  assert.equal(session.body.account, saved[0]);
  assert.equal(session.body.components.payments.features.refund_management, "false");
  assert.ok(double.state.calls.every((call) => call.testKey));
});

test("payouts setup: a Stripe 400 shows a real code, never unknown", async () => {
  const double = createStripeDouble({ failAccounts: true });
  const { deps, logged } = onboardingDeps(double);
  const result = await runConnectOnboarding(deps);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "stripe_error");
  assert.equal(result.code, "controller");
  assert.ok(logged.some((row) => row.surface === "connect_onboarding"));
});

test("fee: the 3% KidEase fee is the Connect application fee; the parent pays exactly the bill", () => {
  const quote = parentChargeQuote({ invoiceCents: 120000, bps: 300, province: "MB", daycareId: "dc_pay", env: {} });
  assert.equal(quote.parentPaysCents, 120000);
  assert.equal(quote.feeCents, 0);
  assert.equal(quote.applicationFeeCents, 3600);
  assert.equal(quote.centreReceivesCents, 116400);
  assert.equal(quote.feePaidBy, "centre");
  const body = parentInvoiceBody({
    mode: "manual",
    customerId: "cus_1",
    destination: "acct_1",
    invoiceCents: 120000,
    billId: "bl_1",
    bps: 300,
    province: "MB",
    daycareId: "dc_pay",
    env: {},
  });
  assert.equal(body.application_fee_amount, 3600);
  assert.deepEqual(body.transfer_data, { destination: "acct_1" });
  assert.equal(body.on_behalf_of, "acct_1");
  assert.deepEqual(body.metadata, { kidease: "bill", bill_id: "bl_1" });
  // No Connect destination: nothing is deducted and the parent still pays the bill.
  const shown = quoteShownOnPayPage(quote, false);
  assert.equal(shown.parentPaysCents, 120000);
  assert.equal(shown.applicationFeeCents, 0);
});

test("checkout through the double: the parent is charged the bill amount, the fee rides as the application fee", async () => {
  const double = createStripeDouble({ publicBase: "http://127.0.0.1:9" });
  setStripeFetchForTests(double.fetch);
  const session = await createStripeCheckoutSession({
    billId: "bl_wallet",
    number: "KE-1",
    amountCents: 64000,
    currency: "cad",
    period: "2026-11",
    daycareName: "Elm",
    successUrl: "http://127.0.0.1:8081/pay/bill/bl_wallet?paid=1",
    cancelUrl: "http://127.0.0.1:8081/pay/bill/bl_wallet",
    customerEmail: "parent@example.test",
    userId: "u_parent",
    secret: KEY,
    qa: true,
    destinationAccount: "acct_1",
    applicationFeeCents: 1920,
  });
  assert.match(session.url, /^http:\/\/127\.0\.0\.1:9\/checkout\/cs_test/);
  const row = double.sessionForBill("bl_wallet");
  assert.equal(row.amount_total, 64000);
  assert.equal(row.body.line_items["1"], undefined, "no parent-paid fee line");
  assert.equal(row.body.payment_intent_data.application_fee_amount, "1920");
  assert.equal(row.body.payment_intent_data.transfer_data.destination, "acct_1");
  double.paySession(row.id);
  const ref = extractStripeBillRef({ ...row, object: "checkout.session" }, "checkout.session.completed");
  assert.equal(ref.paid, true);
  assert.equal(stripePaymentSettlesBill(ref, { mode: "test", amountCents: 64000, currency: "cad" }), true);
  assert.equal(stripePaymentSettlesBill(ref, { mode: "live", amountCents: 64000, currency: "cad" }), false);
});

test("PAD success: processing, then succeeded, ends Paid with no payment state", () => {
  let bill = { status: "sent", paymentState: null, lastErrorCode: null };
  bill = reduceBillPayment(bill, "payment_intent.processing", {});
  assert.equal(bill.paymentState, "processing");
  assert.equal(planPaymentStateEvent("payment_intent.processing", {}, bill).kind, "skip");
  bill = reduceBillPayment(bill, "payment_intent.succeeded", {});
  assert.deepEqual(bill, { status: "paid", paymentState: null, lastErrorCode: null });
  const ref = extractStripeBillRef(
    { id: "pi_1", object: "payment_intent", amount_received: 120000, currency: "cad", livemode: false, metadata: { bill_id: "bl_1" } },
    "payment_intent.succeeded",
  );
  assert.equal(ref.billId, "bl_1");
  assert.equal(stripePaymentSettlesBill(ref, { mode: "test", amountCents: 120000, currency: "cad" }), true);
  assert.equal(stripePaymentSettlesBill(ref, { mode: "test", amountCents: 119999, currency: "cad" }), false);
});

test("PAD failure: the bill stays open, Failed, with a redacted reason", () => {
  const plan = planPaymentStateEvent(
    "payment_intent.payment_failed",
    { last_payment_error: { code: "insufficient_funds", message: "acct_123 has no money" } },
    { status: "sent", paymentState: "processing" },
  );
  assert.equal(plan.kind, "update");
  assert.equal(plan.paymentState, "failed");
  assert.equal(plan.notify, "failed");
  assert.doesNotMatch(String(plan.lastErrorCode), /acct_/);
  assert.equal(planPaymentStateEvent("payment_intent.payment_failed", {}, { status: "paid", paymentState: null }).kind, "skip");
});

test("3D Secure: requires_action asks the parent to confirm, then paid wins", () => {
  let bill = { status: "sent", paymentState: null, lastErrorCode: null };
  bill = reduceBillPayment(bill, "payment_intent.requires_action", {});
  assert.equal(bill.paymentState, "requires_action");
  bill = reduceBillPayment(bill, "payment_intent.succeeded", {});
  assert.equal(bill.status, "paid");
  assert.equal(bill.paymentState, null);
});

test("partial refund keeps the bill Paid and names the method; a full refund is Refunded", () => {
  const partial = planRefund({
    amount: 120000,
    amount_refunded: 30000,
    refunded: false,
    payment_method_details: { acss_debit: { bank_name: "TD Canada Trust", last4: "6789" } },
  });
  assert.deepEqual(partial, { refundedCents: 30000, refundState: "partly_refunded", fullRefund: false, methodLabel: "TD Canada Trust ···· 6789" });
  const full = planRefund({ amount: 120000, amount_refunded: 120000, refunded: true, payment_method_details: { card: { brand: "visa", last4: "4242" } } });
  assert.equal(full.refundState, "refunded");
  assert.equal(full.fullRefund, true);
});

test("wallet: the double lists a saved card for the customer only", async () => {
  const double = createStripeDouble();
  setStripeFetchForTests(double.fetch);
  const customer = await stripeRequest("/customers", { email: "p@example.test" }, "POST", { secret: KEY });
  const setup = await stripeRequest("/setup_intents", { customer: customer.id, usage: "off_session" }, "POST", { secret: KEY });
  assert.match(setup.client_secret, /_secret_/);
  double.saveCard(customer.id);
  const cards = await stripeRequest("/payment_methods", { customer: customer.id, type: "card", limit: 100 }, "GET", { secret: KEY });
  assert.equal(cards.data.length, 1);
  assert.equal(cards.data[0].card.last4, "4242");
  const other = await stripeRequest("/payment_methods", { customer: "cus_other", type: "card" }, "GET", { secret: KEY });
  assert.equal(other.data.length, 0);
});

test("the double refuses anything but a test key", async () => {
  const double = createStripeDouble();
  setStripeFetchForTests(double.fetch);
  await assert.rejects(() => stripeRequest("/customers", {}, "POST", { secret: "rk_live_nope" }));
  assert.equal(double.state.refusedKeys, 1);
});

test("signed test webhooks verify with the same scheme the route uses", () => {
  const event = stripeEvent("payment_intent.succeeded", { id: "pi_1", object: "payment_intent" });
  const raw = JSON.stringify(event);
  const parsed = constructStripeEvent(raw, signStripeEvent(raw, "whsec_unit"), "whsec_unit");
  assert.equal(parsed.type, "payment_intent.succeeded");
  assert.equal(parsed.livemode, false);
  assert.equal(parsed.data.object.livemode, false);
  assert.throws(() => constructStripeEvent(raw, signStripeEvent(raw, "whsec_other"), "whsec_unit"));
});

test("form parser rebuilds nested Stripe bodies", () => {
  assert.deepEqual(parseStripeForm("controller[losses][payments]=stripe&country=CA&line_items[0][quantity]=1"), {
    controller: { losses: { payments: "stripe" } },
    country: "CA",
    line_items: { 0: { quantity: "1" } },
  });
});

test("the loopback Stripe double is only used by the loopback e2e fixture", () => {
  const local = { E2E_ROLE_FIXTURE: "1", E2E_STRIPE_API_BASE: "http://127.0.0.1:4555/v1" };
  assert.equal(stripeApiBase(local), "http://127.0.0.1:4555/v1");
  assert.equal(stripeApiBase({}), STRIPE_API_BASE);
  assert.equal(stripeApiBase({ ...local, E2E_ROLE_FIXTURE: "0" }), STRIPE_API_BASE);
  assert.equal(stripeApiBase({ ...local, VERCEL: "1" }), STRIPE_API_BASE);
  assert.equal(stripeApiBase({ ...local, E2E_STRIPE_API_BASE: "https://127.0.0.1:4555/v1" }), STRIPE_API_BASE);
  assert.equal(stripeApiBase({ ...local, E2E_STRIPE_API_BASE: "http://evil.example/v1" }), STRIPE_API_BASE);
  assert.equal(stripeApiBase({ ...local, E2E_STRIPE_API_BASE: "http://u:p@127.0.0.1:1/v1" }), STRIPE_API_BASE);
  assert.equal(e2eStripeDoubleBase({}), null);
  assert.equal(stripeDoubleRefusesKey("sk_live_x", local), true);
  assert.equal(stripeDoubleRefusesKey("sk_test_x", local), false);
  assert.equal(stripeDoubleRefusesKey("sk_live_x", {}), false);
});

test("pay page and daycare money desk wiring", () => {
  const pay = readFileSync(new URL("../src/routes/pay.bill.$billId.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(pay, /This bill was voided|This bill was refunded|We’re confirming your payment|Drafts stay with the centre/);
  assert.match(pay, /t\("billWasVoided"\)/);
  const money = readFileSync(new URL("../src/components/provider-money.tsx", import.meta.url), "utf8");
  assert.match(money, /<RefundNote bill=\{b\}/);
  const billing = readFileSync(new URL("../src/lib/server/billing.ts", import.meta.url), "utf8");
  assert.match(billing, /stripeLive: billPayOpen\(billMode\)/);
  const checkout = readFileSync(new URL("../src/lib/server/stripe-checkout.ts", import.meta.url), "utf8");
  assert.match(checkout, /\$\{stripeApiBase\(\)\}\$\{path\}/);
});

test("bill alerts: Paid, failed and confirm-payment reach the bell", async () => {
  const { NOTIFICATION_KINDS, NOTIFICATION_TITLE_KEYS, isAllowedNotificationHref } = await import("../src/lib/notifications.ts");
  assert.ok(NOTIFICATION_KINDS.includes("bill"));
  for (const key of ["notifBillPaid", "notifBillFailed", "notifBillAction"]) assert.ok(NOTIFICATION_TITLE_KEYS.includes(key));
  assert.equal(isAllowedNotificationHref("/parent?tab=payments"), true);
  assert.equal(isAllowedNotificationHref("/provider?desk=money"), true);
  const server = readFileSync(new URL("../src/lib/server/notifications.ts", import.meta.url), "utf8");
  assert.match(server, /projectFromBills\(sql, userId\)/);
  assert.match(server, /if \(state === "requires_action" && !parent\) continue;/);
  // One row per bill and state when the billing alert path already sent it.
  assert.match(server, /String\(hit\.dedupe_key\)\.startsWith\(`bill:\$\{row\.id\}:\$\{state\}`\)/);
  // The bell stores ISO times, so a driver Date can never fail the whole insert.
  assert.match(server, /created_at: iso\(row\.createdAt\) \?\? new Date\(\)\.toISOString\(\),/);
});

test("CSP lets Stripe Connect embedded payouts load (connect.js and its frames)", async () => {
  const { buildContentSecurityPolicy } = await import("./csp.mjs");
  const policy = buildContentSecurityPolicy("dGVzdG5vbmNl");
  const directive = (name) => policy.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) || "";
  assert.match(directive("script-src-elem"), /https:\/\/connect-js\.stripe\.com/);
  assert.match(directive("script-src"), /https:\/\/connect-js\.stripe\.com/);
  assert.match(directive("frame-src"), /https:\/\/connect-js\.stripe\.com/);
  assert.match(directive("frame-src"), /https:\/\/js\.stripe\.com/);
});

test("request sheets sit above the phone tab bar (z-50), so Book a tour can be tapped", () => {
  for (const file of ["request-tour", "request-spot", "request-info", "request-message"]) {
    const source = readFileSync(new URL(`../src/components/${file}.tsx`, import.meta.url), "utf8");
    assert.match(source, /fixed inset-0 z-\[60\]/, file);
  }
});
