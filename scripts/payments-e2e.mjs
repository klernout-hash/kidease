#!/usr/bin/env node
/**
 * Payments end to end on the loopback e2e fixture, with Stripe MOCKED.
 *
 * Nothing here reaches Stripe: the preview sends every server Stripe call to
 * scripts/stripe-double.mjs on 127.0.0.1 (E2E_STRIPE_API_BASE, loopback
 * fixture only), and the browser gets stub Stripe.js / Connect.js. Webhooks are
 * signed with a throwaway test secret and posted to /api/stripe/webhook.
 *
 * Steps (QA #1014 steps 4–9):
 *   payouts setup (controller per #1017) → account.updated
 *   → daycare sends four bills (Connect invoices, 3% fee as the application fee)
 *   → PAD success, PAD failure, 3D Secure card, wallet card via Checkout
 *   → partial refund → both desks show Paid / Partly refunded, and both inboxes get the alert.
 *
 *   node scripts/payments-e2e.mjs          (starts its own preview from the CI build)
 */
import playwright from "playwright";
import { createStripeDouble, signStripeEvent, stripeEvent } from "./stripe-double.mjs";
import { assertLoopback, dismissCookies, dumpPreviewLogs, quietConsent, reporter, shot, tap, seed, startLoopbackPreview, stubStripeInBrowser, waitForText, waitHydrated } from "./flows-harness.mjs";

const { chromium } = playwright;
const WEBHOOK_SECRET = "whsec_e2e_loopback_double_only";
const KEY = "sk_test_e2e_double_only";
const PK = "pk_test_e2e_double_only";

const BILLS = {
  padOk: { id: "e2e-bill-pad-ok", cents: 120000 },
  padFail: { id: "e2e-bill-pad-fail", cents: 95000 },
  card3ds: { id: "e2e-bill-card-3ds", cents: 87500 },
  wallet: { id: "e2e-bill-wallet", cents: 64000 },
};

const r = reporter("payments-e2e");
const double = createStripeDouble();
const stripeServer = await double.listen();
const preview = await startLoopbackPreview({
  KIDEASE_CONNECT_PAYMENTS: "1",
  STRIPE_SECRET_KEY: KEY,
  STRIPE_PUBLISHABLE_KEY: PK,
  STRIPE_SECRET_KEY_TEST: KEY,
  STRIPE_PUBLISHABLE_KEY_TEST: PK,
  STRIPE_WEBHOOK_SECRET_TEST: WEBHOOK_SECRET,
  E2E_STRIPE_API_BASE: stripeServer.apiBase,
});
const base = preview.base;
assertLoopback(base);

async function webhook(type, object, extra) {
  const event = stripeEvent(type, object, extra);
  const raw = JSON.stringify(event);
  const res = await fetch(`${base}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signStripeEvent(raw, WEBHOOK_SECRET) },
    body: raw,
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

function intentObject(billId, cents, extra = {}) {
  const pi = double.intentForBill(billId) || `pi_e2e_${billId.replace(/[^a-z0-9]/gi, "_")}`;
  return { id: pi, object: "payment_intent", amount: cents, currency: "cad", metadata: { bill_id: billId, kidease: "bill" }, ...extra };
}

async function billStatus(page, billId) {
  await page.goto(`${base}/pay/bill/${billId}`, { waitUntil: "domcontentloaded" });
  await page.locator("[data-ke=pay-bill]").waitFor({ timeout: 25000 }).catch(() => undefined);
  const card = page.locator("[data-ke=pay-bill]");
  return {
    status: (await card.getAttribute("data-status").catch(() => null)) || "",
    state: (await page.locator("[data-ke=payment-state]").first().getAttribute("data-state").catch(() => null)) || "",
  };
}

async function providerBill(page, billId) {
  await page.goto(`${base}/provider?desk=money`, { waitUntil: "domcontentloaded" });
  const row = page.locator(`[data-ke=provider-bill][data-bill-id="${billId}"]`);
  await row.first().waitFor({ timeout: 25000 }).catch(() => undefined);
  return {
    status: (await row.first().getAttribute("data-status").catch(() => null)) || "",
    text: await row.first().innerText().catch(() => ""),
  };
}

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const findings = {};
try {
  const providerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-CA" });
  const parentCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-CA" });
  await quietConsent(providerCtx);
  await quietConsent(parentCtx);
  const blockedProvider = await stubStripeInBrowser(providerCtx);
  const blockedParent = await stubStripeInBrowser(parentCtx);
  await seed(parentCtx, base, { role: "parent", payments: true });
  await seed(providerCtx, base, { role: "provider", payments: true, ownSlug: "e2e-pay-centre" });
  const provider = await providerCtx.newPage();
  const parent = await parentCtx.newPage();
  provider.setDefaultTimeout(25000);
  parent.setDefaultTimeout(25000);

  /* ---------- Step 4: payouts setup ---------- */
  await provider.goto(`${base}/menu?screen=earnings&view=payouts`, { waitUntil: "domcontentloaded" });
  await dismissCookies(provider);
  const start = provider.locator("[data-ke=connect-start]");
  const startShown = await start.waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
  if (startShown) await waitHydrated(start);
  r.check("payouts: Set up payouts button shows on test keys", startShown);
  if (startShown) await start.click();
  const embedded = await provider
    .locator("[data-ke=connect-double-account-onboarding]")
    .waitFor({ timeout: 25000 })
    .then(() => true)
    .catch(() => false);
  const alertText = await provider.locator("[data-ke=connect-payouts] [role=alert]").innerText().catch(() => "");
  if (!embedded || alertText) await shot(provider, "payouts");
  r.check("payouts: embedded onboarding loads with no error", embedded && !alertText, alertText);
  const [account] = [...double.state.accounts.values()];
  r.check("payouts: one connected account created", Boolean(account), `${double.state.accounts.size} accounts`);
  const controller = account?.controller || {};
  r.check(
    "payouts: controller per #1017 (no dashboard, account pays fees, Stripe carries losses, no requirement_collection)",
    controller.stripe_dashboard?.type === "none" &&
      controller.fees?.payer === "account" &&
      controller.losses?.payments === "stripe" &&
      !("requirement_collection" in controller),
    JSON.stringify(controller),
  );
  r.check("payouts: country CA with card + PAD capabilities", account?.country === "CA" && account?.capabilities?.acss_debit_payments?.requested === "true");
  const acctId = account?.id || "acct_missing";
  const updated = await webhook("account.updated", { id: acctId, object: "account", charges_enabled: true, payouts_enabled: true, details_submitted: true });
  r.check("payouts: account.updated webhook accepted", updated.status === 200 && updated.body.ok === true, JSON.stringify(updated.body));

  /* ---------- Daycare sends four bills ---------- */
  await provider.goto(`${base}/provider?desk=money`, { waitUntil: "domcontentloaded" });
  await dismissCookies(provider);
  await provider.locator("[data-ke=provider-bill]").first().waitFor({ timeout: 30000 }).catch(() => undefined);
  for (let i = 0; i < 8; i += 1) {
    const drafts = provider.locator("[data-ke=provider-bill][data-status=draft]");
    const count = await drafts.count();
    if (!count) break;
    const send = drafts.first().getByRole("button", { name: /^(Send|Send bill|Envoyer)$/i });
    if (!(await send.count())) break;
    await send.first().click();
    await provider.waitForFunction((n) => document.querySelectorAll('[data-ke=provider-bill][data-status=draft]').length < n, count, { timeout: 20000 }).catch(() => undefined);
  }
  const sentCount = await provider.locator("[data-ke=provider-bill][data-status=sent]").count();
  r.check("bills: daycare sent all four bills", sentCount >= 4, `${sentCount} sent`);
  const invoices = [...double.state.invoices.values()];
  r.check("bills: each sent bill became a Connect invoice", invoices.length >= 4, `${invoices.length} invoices`);
  const padInvoice = invoices.find((row) => row.billId === BILLS.padOk.id);
  const fee = Number(padInvoice?.body?.application_fee_amount);
  findings.fee = {
    billCents: BILLS.padOk.cents,
    applicationFeeCents: Number.isFinite(fee) ? fee : null,
    transferDestination: padInvoice?.body?.transfer_data?.destination || null,
    onBehalfOf: padInvoice?.body?.on_behalf_of || null,
    parentFeeLine: double.state.calls.filter((c) => c.path === "/invoiceitems" && /service fee|frais de service/i.test(String(c.body.description || ""))).length,
  };
  r.check(
    "fee: 3% KidEase fee is the Connect application fee (taken from the daycare payout); parent pays exactly the bill",
    fee === Math.round(BILLS.padOk.cents * 0.03) && findings.fee.parentFeeLine === 0,
    JSON.stringify(findings.fee),
  );

  /* ---------- Step 5: PAD success ---------- */
  const processing = await webhook("payment_intent.processing", intentObject(BILLS.padOk.id, BILLS.padOk.cents, { payment_method_types: ["acss_debit"], status: "processing" }));
  r.check("PAD: processing webhook accepted", processing.status === 200, JSON.stringify(processing.body));
  const padProcessing = await billStatus(parent, BILLS.padOk.id);
  r.check("PAD: parent sees the bank debit is processing (no second Pay button)", padProcessing.state === "processing", JSON.stringify(padProcessing));
  const padPaid = await webhook(
    "payment_intent.succeeded",
    intentObject(BILLS.padOk.id, BILLS.padOk.cents, { amount_received: BILLS.padOk.cents, status: "succeeded", latest_charge: { id: "ch_e2e_pad_ok", receipt_url: null } }),
  );
  r.check("PAD: succeeded webhook marks the bill paid", padPaid.body.billStatus === "paid", JSON.stringify(padPaid.body));
  const padParent = await billStatus(parent, BILLS.padOk.id);
  r.check("PAD: parent desk shows Paid", padParent.status === "paid", JSON.stringify(padParent));
  const padProvider = await providerBill(provider, BILLS.padOk.id);
  r.check("PAD: daycare desk shows Paid", padProvider.status === "paid", padProvider.text);

  /* ---------- Step 6: PAD failure ---------- */
  const failed = await webhook(
    "payment_intent.payment_failed",
    intentObject(BILLS.padFail.id, BILLS.padFail.cents, { status: "requires_payment_method", last_payment_error: { code: "insufficient_funds", type: "card_error" } }),
  );
  r.check("PAD failure: webhook accepted", failed.status === 200 && failed.body.paymentState === "failed", JSON.stringify(failed.body));
  const failParent = await billStatus(parent, BILLS.padFail.id);
  const fixLink = await parent.locator('[data-ke=bill-payment-state] a[href*="section=wallet"]').count();
  r.check("PAD failure: parent sees Failed with one clear next step (update payment method)", failParent.state === "failed" && fixLink > 0, JSON.stringify(failParent));
  const failProvider = await providerBill(provider, BILLS.padFail.id);
  r.check("PAD failure: daycare desk shows the failed payment, still unpaid", failProvider.status === "sent" && /didn.t go through|fail|échou/i.test(failProvider.text), failProvider.text);

  /* ---------- Step 7: 3D Secure card ---------- */
  const pi3ds = intentObject(BILLS.card3ds.id, BILLS.card3ds.cents).id;
  if (pi3ds) double.setIntent(pi3ds, { status: "requires_action" });
  const action = await webhook("payment_intent.requires_action", intentObject(BILLS.card3ds.id, BILLS.card3ds.cents, { status: "requires_action", payment_method_types: ["card"] }));
  r.check("3DS: requires_action webhook accepted", action.status === 200 && action.body.paymentState === "requires_action", JSON.stringify(action.body));
  const threeDs = await billStatus(parent, BILLS.card3ds.id);
  r.check("3DS: parent sees Confirm payment", threeDs.state === "requires_action", JSON.stringify(threeDs));
  const confirm = parent.locator("[data-ke=bill-payment-state] button");
  if (await confirm.count()) {
    await waitHydrated(confirm);
    await confirm.first().click();
  }
  const confirmed = await parent
    .waitForFunction(() => (window.__stripeDouble?.nextActions || 0) > 0, null, { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  r.check("3DS: Confirm payment runs Stripe's next action in the browser (stubbed)", confirmed);
  if (pi3ds) double.setIntent(pi3ds, { status: "succeeded" });
  const paid3ds = await webhook(
    "payment_intent.succeeded",
    intentObject(BILLS.card3ds.id, BILLS.card3ds.cents, { amount_received: BILLS.card3ds.cents, status: "succeeded", latest_charge: { id: "ch_e2e_3ds", receipt_url: null } }),
  );
  r.check("3DS: bill paid after authentication", paid3ds.body.billStatus === "paid", JSON.stringify(paid3ds.body));
  const after3ds = await billStatus(parent, BILLS.card3ds.id);
  r.check("3DS: parent desk shows Paid", after3ds.status === "paid", JSON.stringify(after3ds));

  /* ---------- Step 8: wallet card, then pay through Checkout ---------- */
  await parent.goto(`${base}/account?section=wallet`, { waitUntil: "domcontentloaded" });
  await dismissCookies(parent);
  const walletShown = await parent.locator("[data-ke=parent-wallet]").waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  r.check("wallet: wallet opens for a test-key parent", walletShown);
  const addMethod = parent.locator("[data-ke=wallet-add]");
  await waitHydrated(addMethod).catch(() => undefined);
  await tap(addMethod, "wallet add");
  const mounted = await parent.locator("[data-ke=stripe-double-element]").waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  r.check("wallet: card form mounts from a SetupIntent", mounted && double.state.calls.some((c) => c.path === "/setup_intents" && c.method === "POST"));
  // The confirmed SetupIntent saves the card on the customer that asked for it.
  const customer = [...double.state.customers.keys()].pop();
  for (const id of double.state.customers.keys()) double.saveCard(id, "4242");
  const saveCard = parent.locator("[data-ke=wallet-add-form] button[type=submit]");
  await waitHydrated(saveCard).catch(() => undefined);
  await tap(saveCard, "wallet save");
  const row = await waitForText(parent, /visa ···· 4242/i, 20000);
  if (!row.ok) await shot(parent, "wallet");
  r.check("wallet: saved card shows in the wallet", row.ok, `${customer || "no customer"} ${row.text.slice(0, 300)}`);

  await parent.goto(`${base}/pay/bill/${BILLS.wallet.id}`, { waitUntil: "domcontentloaded" });
  const payButton = parent.getByRole("button", { name: /^(Pay now|Payer maintenant|Payer)\s*·/ });
  const canPay = await payButton.first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  r.check("wallet: Pay button shows on a test-key bill (preview with test keys)", canPay);
  if (canPay) await payButton.first().click();
  const onCheckout = await parent.waitForURL(/\/checkout\/cs_test/, { timeout: 25000 }).then(() => true).catch(() => false);
  r.check("wallet: Pay opens Checkout (the double), not stripe.com", onCheckout, parent.url());
  const amountShown = Number(await parent.locator("[data-ke=double-amount]").innerText().catch(() => "0"));
  r.check("fee: Checkout charges the parent exactly the bill", amountShown === BILLS.wallet.cents, `${amountShown}`);
  const session = double.sessionForBill(BILLS.wallet.id);
  findings.checkoutApplicationFee = Number(session?.body?.payment_intent_data?.application_fee_amount ?? NaN);
  if (session) double.paySession(session.id);
  const completed = await webhook("checkout.session.completed", {
    id: session?.id,
    object: "checkout.session",
    payment_status: "paid",
    amount_total: BILLS.wallet.cents,
    currency: "cad",
    client_reference_id: BILLS.wallet.id,
    metadata: { bill_id: BILLS.wallet.id, kidease: "bill" },
    payment_intent: session?.payment_intent || "pi_e2e_wallet",
  });
  r.check("wallet: checkout.session.completed marks the bill paid", completed.body.billStatus === "paid", JSON.stringify(completed.body));
  await parent.locator("[data-ke=double-pay]").click().catch(() => undefined);
  await parent.waitForURL(/\/pay\/bill\/e2e-bill-wallet/, { timeout: 20000 }).catch(() => undefined);
  const walletPaid = await billStatus(parent, BILLS.wallet.id);
  r.check("wallet: parent desk shows Paid after returning from Checkout", walletPaid.status === "paid", JSON.stringify(walletPaid));
  const walletProvider = await providerBill(provider, BILLS.wallet.id);
  r.check("wallet: daycare desk shows Paid", walletProvider.status === "paid", walletProvider.text);

  /* ---------- Step 9: partial refund ---------- */
  const refund = await webhook("charge.refunded", {
    id: "ch_e2e_pad_ok",
    object: "charge",
    amount: BILLS.padOk.cents,
    amount_captured: BILLS.padOk.cents,
    amount_refunded: 30000,
    refunded: false,
    currency: "cad",
    payment_intent: double.intentForBill(BILLS.padOk.id),
    metadata: { bill_id: BILLS.padOk.id, kidease: "bill" },
    payment_method_details: { type: "acss_debit", acss_debit: { bank_name: "TD Canada Trust", last4: "6789" } },
  });
  r.check("refund: partial refund webhook accepted", refund.status === 200, JSON.stringify(refund.body));
  const refundParent = await billStatus(parent, BILLS.padOk.id);
  const refundNote = await parent.locator("[data-ke=bill-refund]").innerText().catch(() => "");
  r.check("refund: parent sees Paid + Partly refunded $300", refundParent.status === "paid" && /partly refunded/i.test(refundNote) && /300/.test(refundNote), refundNote);
  const refundProvider = await providerBill(provider, BILLS.padOk.id);
  r.check("refund: daycare desk sees Paid + Partly refunded", refundProvider.status === "paid" && /partly refunded/i.test(refundProvider.text), refundProvider.text);

  /* ---------- Alerts on both desks (the bell) ---------- */
  await parent.goto(`${base}/notifications`, { waitUntil: "domcontentloaded" });
  const parentAlert = await waitForText(parent, /Bill paid/, 25000);
  r.check("alerts: parent gets a Bill paid alert", parentAlert.ok, parentAlert.text.slice(0, 200));
  // "Didn't go through" (bell row) or "did not go through" (the billing alert path).
  const parentFailAlert = /did(?:n.t| not) go through/i.test(parentAlert.text);
  r.check("alerts: parent gets the failed-payment alert", parentFailAlert, parentAlert.text.slice(0, 200));
  await provider.goto(`${base}/notifications`, { waitUntil: "domcontentloaded" });
  const providerAlert = await waitForText(provider, /Bill paid/, 25000);
  r.check("alerts: daycare gets a Bill paid alert", providerAlert.ok, providerAlert.text.slice(0, 200));

  /* ---------- Safety ---------- */
  r.check("safety: the Stripe double never saw a non-test key", double.state.refusedKeys === 0, `${double.state.refusedKeys} refused`);
  r.check("safety: every server Stripe call went to the loopback double", double.state.calls.length > 0 && double.state.calls.every((c) => c.testKey), `${double.state.calls.length} calls`);
  findings.browserBlockedStripe = [...blockedProvider, ...blockedParent].length;
  console.log(`[payments-e2e] findings ${JSON.stringify(findings)}`);
} catch (err) {
  r.check("payments e2e ran to the end", false, err instanceof Error ? err.stack || err.message : String(err));
} finally {
  await browser.close().catch(() => undefined);
  dumpPreviewLogs(preview, r.results.some((row) => !row.ok));
  await preview.stop();
  await stripeServer.close();
}
r.finish();
