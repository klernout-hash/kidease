/**
 * Connect charges, wallet SetupIntents, and embedded account sessions.
 * No-ops unless the payments flag is on and the keys pass connectChargeGate.
 * Live keys also need KIDEASE_CONNECT_LIVE=1. Never returns a hosted invoice
 * URL or a secret key.
 */

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { nid } from "@/lib/utils";
import {
  accountSessionBody,
  parentChargeQuote,
  parentServiceFeeLine,
  classifyConnectEvent,
  connectChargeGate,
  connectLiveEnabled,
  connectPaymentsEnabled,
  connectFeeBps,
  connectedAccountBody,
  destinationChargeFields,
  feeTaxPlan,
  appendMonthlyFeeTax,
  isEarlierPeriod,
  monthlyFeeTaxInvoiceBody,
  monthlyFeeTaxLine,
  invoiceModeFor,
  parentInvoiceBody,
  provinceCodeFromPlace,
  parentInvoiceLine,
  parsePayMode,
  publicConnectState,
  shapeWalletMethod,
  stripeTaxCalculationBody,
  walletSetupIntentBody,
  withoutHostedInvoice,
  type ConnectEventAction,
  type PayMode,
  type WalletMethodView,
} from "@/lib/connect-payments";
import { ensureCanadaStripeCustomer, stripeRequest } from "@/lib/server/stripe-checkout";
import {
  payerUsesTestStripe,
  paymentStripeMode,
  routeStripeCall,
  stripeCredentialsForMode,
  type PaymentStripeMode,
} from "@/lib/stripe-route";
import {
  mandateEndedMessage,
  parsePaymentState,
  planMandateEvent,
  shapeMandateRow,
  type BillPaymentState,
} from "@/lib/payment-state";
import { runConnectOnboarding } from "@/lib/connect-onboarding";
import { stripeEventMayChangeCentre, stripeEventMayChangePlatform } from "@/lib/server/stripe-event-mode";
import {
  listAllStripePages,
  planBillRetry,
  planRemoveMethod,
  shapeMandateView,
  type MandateView,
  type StripeListPage,
} from "@/lib/wallet-ease";

type Sql = Awaited<ReturnType<typeof getSql>>;

function gate() {
  return connectChargeGate();
}

type StripeCall = { mode: PaymentStripeMode; secret: string; publishable: string };

async function payerRow(sql: Sql, userId: string) {
  const rows = await sql<{ email: string | null; is_test: number | boolean | null }>`
    select u.email, p.is_test
    from "user" u
    left join profiles p on p.user_id = u.id
    where u.id = ${userId}
    limit 1
  `.catch(() => [] as { email: string | null; is_test: number | boolean | null }[]);
  return rows[0] || null;
}

async function centreRow(sql: Sql, daycareId: string) {
  const rows = await sql<{
    id: string;
    slug: string | null;
    visibility: string | null;
    is_test: number | boolean | null;
    is_demo: number | boolean | null;
  }>`
    select id, slug, visibility, is_test, is_demo
    from daycares where id = ${daycareId} limit 1
  `.catch(() => []);
  return rows[0] || null;
}

/** QA payer or hidden centre → test keys. Live keys only when KIDEASE_CONNECT_LIVE is exactly 1. */
async function stripeCallFor(
  sql: Sql,
  userId: string,
  daycareId?: string | null,
): Promise<StripeCall | { ok: false; reason: "missing" | "off" | "live"; mode: PaymentStripeMode | null }> {
  if (!connectPaymentsEnabled()) return { ok: false, reason: "off", mode: null };
  const payer = await payerRow(sql, userId);
  const centre = daycareId ? await centreRow(sql, daycareId) : null;
  const routed = routeStripeCall({
    paymentsEnabled: true,
    liveEnabled: connectLiveEnabled(),
    payer: payer ? { isTest: payer.is_test } : null,
    centre: centre
      ? { id: centre.id, slug: centre.slug, visibility: centre.visibility, isTest: centre.is_test, isDemo: centre.is_demo }
      : null,
    env: process.env,
  });
  if (!routed.ok) return routed;
  return { mode: routed.mode, secret: routed.secret, publishable: routed.publishable };
}

export const connectPaymentsPublic = createServerFn({ method: "GET" }).handler(async () => {
  const { getSessionUser } = await import("@/lib/auth/verify.server");
  const user = await getSessionUser().catch(() => null);
  if (!user?.id) return publicConnectState();
  const sql = await getSql();
  const payer = await payerRow(sql, user.id);
  const mode = paymentStripeMode({
    payerQa: payerUsesTestStripe({ isTest: payer?.is_test }),
    centreQa: false,
    liveEnabled: connectLiveEnabled(),
  });
  return publicConnectState(process.env, mode);
});

async function profileCustomer(
  sql: Sql,
  userId: string,
): Promise<{ customerId: string | null; email: string | null; isTest: number | boolean | null }> {
  const rows = await sql<{ stripe_customer_id: string | null; email: string | null; is_test: number | boolean | null }>`
    select p.stripe_customer_id, u.email, p.is_test
    from "user" u
    left join profiles p on p.user_id = u.id
    where u.id = ${userId}
    limit 1
  `.catch(() => []);
  return { customerId: rows[0]?.stripe_customer_id ?? null, email: rows[0]?.email ?? null, isTest: rows[0]?.is_test ?? null };
}

async function defaultPaymentMethod(customerId: string, secret?: string): Promise<string | null> {
  const customer = await stripeRequest<{ invoice_settings?: { default_payment_method?: string | { id?: string } | null } }>(
    `/customers/${encodeURIComponent(customerId)}`,
    {},
    "GET",
    { secret },
  );
  const value = customer.invoice_settings?.default_payment_method;
  if (!value) return null;
  return typeof value === "string" ? value : value.id || null;
}

/** Every saved card and bank debit (PAD), paged with starting_after (cap 100 per type). */
async function listStripeMethods(customerId: string, defaultId: string | null, secret?: string): Promise<WalletMethodView[]> {
  const out: WalletMethodView[] = [];
  for (const type of ["card", "acss_debit"] as const) {
    const rows = await listAllStripePages<NonNullable<Parameters<typeof shapeWalletMethod>[0]>>((startingAfter, limit) =>
      stripeRequest<StripeListPage<NonNullable<Parameters<typeof shapeWalletMethod>[0]>>>(
        "/payment_methods",
        startingAfter ? { customer: customerId, type, limit, starting_after: startingAfter } : { customer: customerId, type, limit },
        "GET",
        { secret },
      ),
    );
    for (const row of rows) {
      const shaped = shapeWalletMethod(row, defaultId);
      if (shaped) out.push(shaped);
    }
  }
  return out;
}

export const listWalletMethods = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { assertStaffAccountAction } = await import("@/lib/server/staff-account-guard");
    await assertStaffAccountAction(context.userId, "wallet");
    const sql = await getSql();
    const routed = await stripeCallFor(sql, context.userId);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason, methods: [] as WalletMethodView[] };
    const profile = await profileCustomer(sql, context.userId);
    if (!profile.customerId) return { ok: true as const, methods: [] as WalletMethodView[] };
    const fallback = await defaultPaymentMethod(profile.customerId, routed.secret).catch(() => null);
    const methods = await listStripeMethods(profile.customerId, fallback, routed.secret);
    return { ok: true as const, methods };
  });

export const createWalletSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    // N-43: no wallet for a staff-only login on a centre account.
    const { assertStaffAccountAction } = await import("@/lib/server/staff-account-guard");
    await assertStaffAccountAction(context.userId, "wallet");
    const sql = await getSql();
    const routed = await stripeCallFor(sql, context.userId);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason, clientSecret: null as string | null };
    const profile = await profileCustomer(sql, context.userId);
    const customerId = await ensureCanadaStripeCustomer({
      customerId: routed.mode === "live" ? profile.customerId : null,
      email: profile.email,
      userId: context.userId,
      secret: routed.secret,
      persist: routed.mode === "live" || payerUsesTestStripe({ isTest: profile.isTest }),
    });
    const intent = await stripeRequest<{ client_secret?: string | null }>("/setup_intents", {
      ...walletSetupIntentBody(),
      customer: customerId,
      metadata: { kidease: "wallet", user_id: context.userId, stripe_mode: routed.mode },
    }, "POST", { idempotencyKey: `wallet-setup-${routed.mode}-${context.userId}-${nid("set")}`, secret: routed.secret });
    const clientSecret = String(intent.client_secret || "");
    if (!clientSecret) return { ok: false as const, reason: "missing" as const, clientSecret: null };
    return { ok: true as const, clientSecret };
  });

export const updateWalletMethod = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { paymentMethodId?: string; nickname?: string; expMonth?: number; expYear?: number; makeDefault?: boolean }) => {
    const paymentMethodId = String(input?.paymentMethodId || "").trim();
    if (!paymentMethodId.startsWith("pm_")) throw new Error("Payment method required");
    const nickname = String(input?.nickname || "").trim().slice(0, 40);
    const expMonth = Number(input?.expMonth);
    const expYear = Number(input?.expYear);
    return {
      paymentMethodId,
      nickname,
      expMonth: Number.isFinite(expMonth) ? expMonth : null,
      expYear: Number.isFinite(expYear) ? expYear : null,
      makeDefault: input?.makeDefault === true,
    };
  })
  .handler(async ({ context, data }) => {
    // N-43: no wallet for a staff-only login on a centre account.
    const { assertStaffAccountAction } = await import("@/lib/server/staff-account-guard");
    await assertStaffAccountAction(context.userId, "wallet");
    const sql = await getSql();
    const routed = await stripeCallFor(sql, context.userId);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason };
    const profile = await profileCustomer(sql, context.userId);
    if (!profile.customerId) return { ok: false as const, reason: "missing" as const };
    const owned = await stripeRequest<{ customer?: string | null }>(
      `/payment_methods/${encodeURIComponent(data.paymentMethodId)}`,
      {},
      "GET",
      { secret: routed.secret },
    );
    if (owned.customer !== profile.customerId) return { ok: false as const, reason: "missing" as const };
    const body: Record<string, unknown> = {};
    if (data.nickname) body.metadata = { nickname: data.nickname };
    if (data.expMonth && data.expYear && data.expMonth >= 1 && data.expMonth <= 12 && data.expYear >= 2024) {
      body.card = { exp_month: data.expMonth, exp_year: data.expYear };
    }
    if (Object.keys(body).length) {
      await stripeRequest(`/payment_methods/${encodeURIComponent(data.paymentMethodId)}`, body, "POST", { secret: routed.secret });
    }
    if (data.makeDefault) {
      await stripeRequest(`/customers/${encodeURIComponent(profile.customerId)}`, {
        invoice_settings: { default_payment_method: data.paymentMethodId },
      }, "POST", { secret: routed.secret });
    }
    return { ok: true as const };
  });

export const removeWalletMethod = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((paymentMethodId: string) => {
    const id = String(paymentMethodId || "").trim();
    if (!id.startsWith("pm_")) throw new Error("Payment method required");
    return id;
  })
  .handler(async ({ context, data: paymentMethodId }) => {
    // N-43: no wallet for a staff-only login on a centre account.
    const { assertStaffAccountAction } = await import("@/lib/server/staff-account-guard");
    await assertStaffAccountAction(context.userId, "wallet");
    const sql = await getSql();
    const routed = await stripeCallFor(sql, context.userId);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason };
    const profile = await profileCustomer(sql, context.userId);
    if (!profile.customerId) return { ok: false as const, reason: "missing" as const };
    const owned = await stripeRequest<{ customer?: string | null }>(
      `/payment_methods/${encodeURIComponent(paymentMethodId)}`,
      {},
      "GET",
      { secret: routed.secret },
    );
    if (owned.customer !== profile.customerId) return { ok: false as const, reason: "missing" as const };
    const defaultId = await defaultPaymentMethod(profile.customerId, routed.secret).catch(() => null);
    await stripeRequest(`/payment_methods/${encodeURIComponent(paymentMethodId)}/detach`, {}, "POST", { secret: routed.secret });
    const remaining =
      defaultId === paymentMethodId ? await listStripeMethods(profile.customerId, null, routed.secret).catch(() => [] as WalletMethodView[]) : [];
    const plan = planRemoveMethod({
      removedId: paymentMethodId,
      defaultId,
      remaining: remaining.map((method) => ({ id: method.id, kind: method.kind, created: method.created })),
    });
    if (plan.newDefaultId) {
      await stripeRequest(`/customers/${encodeURIComponent(profile.customerId)}`, {
        invoice_settings: { default_payment_method: plan.newDefaultId },
      }, "POST", { secret: routed.secret });
    }
    if (plan.clearAutopay) {
      await sql`
        update parent_pay_prefs set mode = ${"manual"}, updated_at = now()
        where parent_user_id = ${context.userId} and mode = ${"automatic"}
      `.catch(() => undefined);
    }
    const picked = remaining.find((method) => method.id === plan.newDefaultId);
    return {
      ok: true as const,
      wasDefault: plan.wasDefault,
      newDefaultLabel: picked ? `${picked.brand} ···· ${picked.last4}` : null,
      clearedAutopay: plan.clearAutopay,
    };
  });

/**
 * PE-4: the bank debit (PAD) agreement for a saved acss_debit method. Reads the
 * mandate id from payment_mandates, or from the SetupIntent that saved it,
 * then the mandate from Stripe. Read-only.
 */
export const getWalletMandate = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((paymentMethodId: string) => {
    const id = String(paymentMethodId || "").trim();
    if (!id.startsWith("pm_")) throw new Error("Payment method required");
    return id;
  })
  .handler(async ({ context, data: paymentMethodId }) => {
    const sql = await getSql();
    const routed = await stripeCallFor(sql, context.userId);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason, mandate: null as MandateView | null };
    const profile = await profileCustomer(sql, context.userId);
    if (!profile.customerId) return { ok: false as const, reason: "missing" as const, mandate: null };
    const owned = await stripeRequest<{ customer?: string | null; type?: string | null }>(
      `/payment_methods/${encodeURIComponent(paymentMethodId)}`,
      {},
      "GET",
      { secret: routed.secret },
    );
    if (owned.customer !== profile.customerId || owned.type !== "acss_debit") {
      return { ok: false as const, reason: "missing" as const, mandate: null };
    }
    const stored = await sql<{ mandate_id: string }>`
      select mandate_id from payment_mandates
      where payment_method_id = ${paymentMethodId}
      order by updated_at desc
      limit 1
    `.catch(() => [] as { mandate_id: string }[]);
    let mandateId = stored[0]?.mandate_id || "";
    if (!mandateId.startsWith("mandate_")) {
      const intents = await stripeRequest<{ data?: Array<{ mandate?: string | { id?: string } | null }> }>(
        "/setup_intents",
        { payment_method: paymentMethodId, limit: 1 },
        "GET",
        { secret: routed.secret },
      ).catch(() => ({ data: [] }));
      const raw = intents.data?.[0]?.mandate;
      mandateId = typeof raw === "string" ? raw : raw?.id || "";
    }
    if (!mandateId.startsWith("mandate_")) return { ok: true as const, mandate: null };
    const mandate = shapeMandateView(
      await stripeRequest<Parameters<typeof shapeMandateView>[0]>(`/mandates/${encodeURIComponent(mandateId)}`, {}, "GET", {
        secret: routed.secret,
      }),
    );
    if (mandate) {
      await sql`
        insert into payment_mandates (mandate_id, payment_method_id, user_id, status, type, livemode, updated_at)
        values (${mandate.id}, ${paymentMethodId}, ${context.userId}, ${mandate.status}, ${"acss_debit"}, ${routed.mode === "live"}, now())
        on conflict (mandate_id) do update set status = excluded.status, user_id = coalesce(payment_mandates.user_id, excluded.user_id), updated_at = now()
      `.catch(() => undefined);
    }
    return { ok: true as const, mandate };
  });

/**
 * PE-5: after a new card is saved from the update-card link, pay that failed
 * bill once with it (POST /invoices/{id}/pay, idempotency key per failure).
 * Test mode only unless KIDEASE_BILL_RETRY_LIVE is exactly 1.
 */
export const retryFailedBill = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { billId?: string; paymentMethodId?: string }) => ({
    billId: String(input?.billId || "").trim().slice(0, 80),
    paymentMethodId: String(input?.paymentMethodId || "").trim(),
  }))
  .handler(async ({ context, data }) => {
    if (!data.billId) return { ok: false as const, reason: "not_failed" as const };
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      parent_user_id: string;
      daycare_id: string;
      status: string;
      payment_state: string | null;
      failed_at: string | null;
      stripe_invoice_id: string | null;
    }>`
      select id, parent_user_id, daycare_id, status, payment_state, failed_at::text as failed_at, stripe_invoice_id
      from invoices where id = ${data.billId} limit 1
    `.catch(() => []);
    const bill = rows[0];
    if (!bill) return { ok: false as const, reason: "not_failed" as const };
    const routed = await stripeCallFor(sql, context.userId, bill.daycare_id);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason };
    const plan = planBillRetry({
      billId: bill.id,
      actorUserId: context.userId,
      parentUserId: bill.parent_user_id,
      status: bill.status,
      paymentState: bill.payment_state,
      failedAt: bill.failed_at,
      stripeInvoiceId: bill.stripe_invoice_id,
      paymentMethodId: data.paymentMethodId,
      mode: routed.mode,
      liveRetryOn: String(process.env.KIDEASE_BILL_RETRY_LIVE ?? "").trim() === "1",
    });
    if (!plan.ok) return { ok: false as const, reason: plan.reason };
    const profile = await profileCustomer(sql, context.userId);
    const owned = await stripeRequest<{ customer?: string | null }>(
      `/payment_methods/${encodeURIComponent(data.paymentMethodId)}`,
      {},
      "GET",
      { secret: routed.secret },
    ).catch(() => null);
    if (!owned?.customer || (profile.customerId && owned.customer !== profile.customerId)) {
      return { ok: false as const, reason: "bad_method" as const };
    }
    try {
      await stripeRequest(plan.path, plan.body, "POST", { idempotencyKey: plan.idempotencyKey, secret: routed.secret });
      return { ok: true as const };
    } catch (err) {
      // The decline arrives as payment_intent.payment_failed; the bill stays payable.
      const { recordStripeCheckoutError } = await import("./stripe-checkout-log");
      await recordStripeCheckoutError({
        userId: context.userId,
        surface: "bill_retry",
        publicMessage: "Retry after card update failed.",
        detail: err instanceof Error ? err.message : "failed",
      });
      return { ok: false as const, reason: "declined" as const };
    }
  });

async function ownsCentre(sql: Sql, userId: string, daycareId: string) {
  const rows = await sql<{ user_id: string }>`
    select user_id from provider_daycares
    where user_id = ${userId} and daycare_id = ${daycareId}
    limit 1
  `.catch(() => []);
  return Boolean(rows[0]);
}

/**
 * Embedded payouts onboarding. Returns the publishable key and mode that match
 * the secret used for the account session, so Connect.js starts in the same
 * Stripe mode. Every failure is logged under surface "connect_onboarding".
 */
export const createConnectAccountSession = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => {
    const id = String(daycareId || "").trim();
    if (!id || id.length > 80) throw new Error("Centre required");
    return id;
  })
  .handler(async ({ context, data: daycareId }) => {
    const { assertPersistentStepUp } = await import("./persistent-session.server");
    await assertPersistentStepUp(context.userId, "payout_bank");
    const sql = await getSql();
    const { recordStripeCheckoutError } = await import("./stripe-checkout-log");
    return runConnectOnboarding({
      userId: context.userId,
      daycareId,
      ownsCentre: () => ownsCentre(sql, context.userId, daycareId),
      route: async () => {
        const routed = await stripeCallFor(sql, context.userId, daycareId);
        return "secret" in routed ? { ok: true as const, ...routed } : routed;
      },
      existingAccountId: async () => {
        const existing = await sql<{ stripe_account_id: string | null }>`
          select stripe_account_id from stripe_accounts where daycare_id = ${daycareId} limit 1
        `.catch(() => []);
        return existing[0]?.stripe_account_id ?? null;
      },
      saveAccount: async (accountId) => {
        await sql`
          insert into stripe_accounts (daycare_id, stripe_account_id, charges_enabled, payouts_enabled, details_submitted)
          values (${daycareId}, ${accountId}, 0, 0, 0)
          on conflict (daycare_id) do update set stripe_account_id = ${accountId}, updated_at = now()
        `.catch((err) => {
          console.error("[kidease-connect] stripe_accounts insert failed", err instanceof Error ? err.message : "failed");
        });
      },
      stripePost: <T>(path: string, body: Record<string, unknown>, opts: { idempotencyKey: string; secret: string }) =>
        stripeRequest<T>(path, body, "POST", opts),
      accountBody: () => connectedAccountBody(daycareId),
      sessionBody: (accountId) => accountSessionBody(accountId),
      record: recordStripeCheckoutError,
      nonce: () => nid("as"),
      findAccountForCentre: async () => {
        // Only used when we have no saved acct_ for this centre.
        const routed = await stripeCallFor(sql, context.userId, daycareId);
        if (!("secret" in routed)) return null;
        const list = await stripeRequest<{ data?: { id?: string; metadata?: Record<string, string> }[] }>(
          "/accounts",
          { limit: 100 },
          "GET",
          { secret: routed.secret },
        );
        const hit = (list.data || []).find((acct) => acct?.metadata?.kidease_daycare_id === daycareId);
        return hit?.id ?? null;
      },
    });
  });

export const listCentreIdsForPayouts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const state = publicConnectState();
    if (!state.enabled) return { enabled: false as const, ready: false, blockedLive: false, centres: [] as { id: string; name: string; ready: boolean }[] };
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      name: string;
      slug: string | null;
      visibility: string | null;
      is_test: number | boolean | null;
      is_demo: number | boolean | null;
    }>`
      select d.id, d.name, d.slug, d.visibility, d.is_test, d.is_demo
      from provider_daycares p
      join daycares d on d.id = p.daycare_id
      where p.user_id = ${context.userId}
      order by d.name
      limit 12
    `.catch(() => []);
    const payer = await payerRow(sql, context.userId);
    // Same routing as the account session, so a QA centre shows its button.
    const centres = rows.map((row) => {
      const routed = routeStripeCall({
        paymentsEnabled: true,
        liveEnabled: connectLiveEnabled(),
        payer: payer ? { isTest: payer.is_test } : null,
        centre: { id: row.id, slug: row.slug, visibility: row.visibility, isTest: row.is_test, isDemo: row.is_demo },
        env: process.env,
      });
      return { id: row.id, name: row.name, ready: routed.ok };
    });
    return { ...state, centres };
  });

type OpenBill = {
  paymentState: BillPaymentState | null;
  lastErrorCode: string | null;
  id: string;
  daycareId: string;
  daycareName: string;
  amountCents: number;
  feeCents: number;
  parentPaysCents: number;
  feeLabel: string;
  number: string;
};

export const listParentPayChoices = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const payer = await payerRow(sql, context.userId);
    const state = publicConnectState(
      process.env,
      paymentStripeMode({
        payerQa: payerUsesTestStripe({ isTest: payer?.is_test }),
        centreQa: false,
        liveEnabled: connectLiveEnabled(),
      }),
    );
    if (!state.enabled) {
      return { enabled: false as const, ready: false, blockedLive: false, modes: [] as { daycareId: string; daycareName: string; mode: PayMode }[], open: [] as OpenBill[] };
    }
    const centres = await sql<{ daycare_id: string; name: string; mode: string | null }>`
      select distinct i.daycare_id, d.name, pref.mode
      from invoices i
      join daycares d on d.id = i.daycare_id
      left join parent_pay_prefs pref on pref.parent_user_id = i.parent_user_id and pref.daycare_id = i.daycare_id
      where i.parent_user_id = ${context.userId}
      order by d.name
      limit 40
    `.catch(() => []);
    const openRows = await sql<{ id: string; daycare_id: string; name: string; province: string | null; amount_cents: number | null; total: number; number: string }>`
      select i.id, i.daycare_id, d.name, d.province, i.amount_cents, i.total, i.number
      from invoices i
      join daycares d on d.id = i.daycare_id
      where i.parent_user_id = ${context.userId} and i.status = 'sent'
      order by i.created_at desc
      limit 40
    `.catch(() => []);
    const states = openRows.length
      ? await sql
          .query<{ id: string; payment_state: string | null; last_error_code: string | null }>(
            `select id, payment_state, last_error_code from invoices where id = any($1::text[])`,
            [openRows.map((row) => row.id)],
          )
          .catch(() => [] as { id: string; payment_state: string | null; last_error_code: string | null }[])
      : [];
    const stateById = new Map(states.map((row) => [row.id, row]));
    return {
      ...state,
      modes: centres.map((row) => ({
        daycareId: row.daycare_id,
        daycareName: row.name,
        mode: parsePayMode(row.mode),
      })),
      open: openRows.map((row) => {
        const amountCents = row.amount_cents != null ? Number(row.amount_cents) : Math.round(Number(row.total) || 0) * 100;
        const quote = parentChargeQuote({ invoiceCents: amountCents, province: row.province, daycareId: row.daycare_id });
        return {
          id: row.id,
          daycareId: row.daycare_id,
          daycareName: row.name,
          amountCents,
          feeCents: quote.feeCents,
          parentPaysCents: quote.parentPaysCents,
          feeLabel: quote.label,
          number: row.number,
          paymentState: parsePaymentState(stateById.get(row.id)?.payment_state),
          lastErrorCode: stateById.get(row.id)?.last_error_code ?? null,
        };
      }),
    };
  });

export const setParentPayMode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId?: string; mode?: string }) => ({
    daycareId: String(input?.daycareId || "").trim(),
    mode: parsePayMode(input?.mode),
  }))
  .handler(async ({ context, data }) => {
    const state = publicConnectState();
    if (!state.enabled) return { ok: false as const, reason: "off" as const };
    if (!data.daycareId) return { ok: false as const, reason: "missing" as const };
    const sql = await getSql();
    const linked = await sql<{ id: string }>`
      select id from invoices
      where parent_user_id = ${context.userId} and daycare_id = ${data.daycareId}
      limit 1
    `.catch(() => []);
    if (!linked[0]) return { ok: false as const, reason: "missing" as const };
    await sql`
      insert into parent_pay_prefs (parent_user_id, daycare_id, mode)
      values (${context.userId}, ${data.daycareId}, ${data.mode})
      on conflict (parent_user_id, daycare_id) do update set mode = ${data.mode}, updated_at = now()
    `;
    return { ok: true as const, mode: data.mode };
  });

async function payModeFor(sql: Sql, parentUserId: string, daycareId: string): Promise<PayMode> {
  const rows = await sql<{ mode: string }>`
    select mode from parent_pay_prefs
    where parent_user_id = ${parentUserId} and daycare_id = ${daycareId}
    limit 1
  `.catch(() => []);
  return parsePayMode(rows[0]?.mode);
}

/** Called when a centre sends a bill. Flag off or a live key: no Stripe call. */
export async function attachConnectBill(
  billId: string,
  opts: { manualIfNoSavedMethod?: boolean } = {},
): Promise<{ ok: boolean; reason?: string }> {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    parent_user_id: string;
    daycare_id: string;
    number: string;
    amount_cents: number | null;
    total: number;
    stripe_invoice_id: string | null;
    status: string;
  }>`
    select id, parent_user_id, daycare_id, number, amount_cents, total, stripe_invoice_id, status
    from invoices where id = ${billId} limit 1
  `.catch(() => []);
  const bill = rows[0];
  if (!bill || bill.status === "paid" || bill.status === "void") return { ok: false, reason: "missing" };
  const connect = await sql<{ stripe_account_id: string | null; charges_enabled: number }>`
    select stripe_account_id, charges_enabled from stripe_accounts where daycare_id = ${bill.daycare_id} limit 1
  `.catch(() => []);
  const destination = String(connect[0]?.stripe_account_id || "");
  if (!destination.startsWith("acct_") || !connect[0]?.charges_enabled) return { ok: false, reason: "missing" };
  const invoiceCents = bill.amount_cents != null ? Number(bill.amount_cents) : Math.round(Number(bill.total) || 0) * 100;
  const place = await sql<{ province: string | null }>`
    select province from daycares where id = ${bill.daycare_id} limit 1
  `.catch(() => [] as { province: string | null }[]);
  const quote = parentChargeQuote({
    invoiceCents,
    bps: connectFeeBps(),
    province: place[0]?.province,
    daycareId: bill.daycare_id,
  });
  // Parent-paid line is always 0 now; the KidEase fee is the application fee.
  const fee = quote.kidEaseFeeCents;
  destinationChargeFields({
    invoiceCents,
    destination,
    bps: connectFeeBps(),
    province: place[0]?.province,
    daycareId: bill.daycare_id,
  });
  const routed = await stripeCallFor(sql, bill.parent_user_id, bill.daycare_id);
  if (!("secret" in routed)) return { ok: false, reason: routed.reason };
  const profile = await profileCustomer(sql, bill.parent_user_id);
  const payerQa = payerUsesTestStripe({ isTest: profile.isTest });
  const customerId = await ensureCanadaStripeCustomer({
    customerId: routed.mode === "live" ? profile.customerId : null,
    email: profile.email,
    userId: bill.parent_user_id,
    secret: routed.secret,
    persist: routed.mode === "live" || payerQa,
  });
  const mode = await payModeFor(sql, bill.parent_user_id, bill.daycare_id);
  const fallback = mode === "automatic" ? await defaultPaymentMethod(customerId, routed.secret).catch(() => null) : null;
  if (!bill.stripe_invoice_id) {
    const invoice = await stripeRequest<{ id?: string; payment_intent?: string | { id?: string } | null }>(
      "/invoices",
      parentInvoiceBody({
        mode: invoiceModeFor({
          mode,
          defaultPaymentMethod: fallback,
          manualIfNoSavedMethod: opts.manualIfNoSavedMethod,
        }),
        customerId,
        destination,
        invoiceCents,
        billId: bill.id,
        defaultPaymentMethod: fallback,
        bps: connectFeeBps(),
        province: place[0]?.province,
        daycareId: bill.daycare_id,
      }),
      "POST",
      { idempotencyKey: `bill-inv-${routed.mode}-${bill.id}`, secret: routed.secret },
    );
    const invoiceId = String(invoice.id || "");
    if (invoiceId.startsWith("in_")) {
      await stripeRequest("/invoiceitems", {
        ...parentInvoiceLine(invoiceCents, `Daycare bill ${bill.number}`),
        customer: customerId,
        invoice: invoiceId,
      }, "POST", { idempotencyKey: `bill-item-${routed.mode}-${bill.id}`, secret: routed.secret });
      const feeLine = parentServiceFeeLine(quote.feeCents, quote.label);
      if (feeLine) {
        await stripeRequest("/invoiceitems", {
          ...feeLine,
          customer: customerId,
          invoice: invoiceId,
        }, "POST", { idempotencyKey: `bill-fee-${routed.mode}-${bill.id}`, secret: routed.secret });
      }
      const finalized = withoutHostedInvoice(
        await stripeRequest<Record<string, unknown>>(`/invoices/${encodeURIComponent(invoiceId)}/finalize`, {}, "POST", {
          idempotencyKey: `bill-final-${routed.mode}-${bill.id}`,
          secret: routed.secret,
        }),
      );
      const pi = finalized.payment_intent;
      const paymentIntentId = typeof pi === "string" ? pi : pi && typeof pi === "object" && "id" in pi ? String((pi as { id?: string }).id || "") : "";
      await sql`
        update invoices set
          stripe_invoice_id = ${invoiceId},
          stripe_payment_intent_id = coalesce(${paymentIntentId || null}, stripe_payment_intent_id),
          platform_fee_cents = ${fee},
          net_cents = ${quote.centreReceivesCents},
          updated_at = now()
        where id = ${bill.id}
      `.catch(() => undefined);
    }
  }
  return { ok: true };
}

export const startManualPay = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { billId?: string; paymentMethodId?: string }) => ({
    billId: String(input?.billId || "").trim(),
    paymentMethodId: String(input?.paymentMethodId || "").trim(),
  }))
  .handler(async ({ context, data }) => {
    if (!data.billId || !data.paymentMethodId.startsWith("pm_")) {
      return { ok: false as const, reason: "missing" as const, clientSecret: null, publishableKey: null as string | null };
    }
    const sql = await getSql();
    const rows = await sql<{ id: string; parent_user_id: string; daycare_id: string; status: string; stripe_payment_intent_id: string | null }>`
      select id, parent_user_id, daycare_id, status, stripe_payment_intent_id
      from invoices where id = ${data.billId} limit 1
    `.catch(() => []);
    const bill = rows[0];
    if (!bill || bill.parent_user_id !== context.userId || bill.status !== "sent") {
      return { ok: false as const, reason: "missing" as const, clientSecret: null, publishableKey: null };
    }
    const routed = await stripeCallFor(sql, context.userId, bill.daycare_id);
    if (!("secret" in routed)) return { ok: false as const, reason: routed.reason, clientSecret: null, publishableKey: null };
    await attachConnectBill(bill.id);
    const fresh = await sql<{ stripe_payment_intent_id: string | null }>`
      select stripe_payment_intent_id from invoices where id = ${bill.id} limit 1
    `.catch(() => []);
    const paymentIntentId = String(fresh[0]?.stripe_payment_intent_id || bill.stripe_payment_intent_id || "");
    if (!paymentIntentId.startsWith("pi_")) return { ok: false as const, reason: "missing" as const, clientSecret: null, publishableKey: null };
    const profile = await profileCustomer(sql, context.userId);
    if (profile.customerId && routed.mode === "live") {
      const owned = await stripeRequest<{ customer?: string | null }>(
        `/payment_methods/${encodeURIComponent(data.paymentMethodId)}`,
        {},
        "GET",
        { secret: routed.secret },
      );
      if (owned.customer !== profile.customerId) return { ok: false as const, reason: "missing" as const, clientSecret: null, publishableKey: null };
    }
    const intent = withoutHostedInvoice(
      await stripeRequest<Record<string, unknown>>(`/payment_intents/${encodeURIComponent(paymentIntentId)}`, {}, "GET", { secret: routed.secret }),
    );
    const clientSecret = typeof intent.client_secret === "string" ? intent.client_secret : "";
    if (!clientSecret) return { ok: false as const, reason: "missing" as const, clientSecret: null, publishableKey: null };
    return { ok: true as const, clientSecret, paymentMethodId: data.paymentMethodId, publishableKey: routed.publishable };
  });

async function feeTaxQuote(
  feeCents: number,
  place: { province?: string | null; postalCode?: string | null },
): Promise<{ amount: number; description: string } | null> {
  const plan = feeTaxPlan();
  if (plan.kind === "stripe_tax") {
    if (feeCents <= 0) return null;
    const calc = await stripeRequest<{ tax_amount_exclusive?: number }>(
      "/tax/calculations",
      stripeTaxCalculationBody(feeCents, place),
    );
    const line = monthlyFeeTaxLine({
      plan,
      feeCents,
      province: place.province,
      calculatedTaxCents: calc.tax_amount_exclusive,
    });
    return line ? { amount: line.amount, description: line.description } : null;
  }
  const line = monthlyFeeTaxLine({ plan, feeCents, province: place.province });
  return line ? { amount: line.amount, description: line.description } : null;
}

/** Send last month's draft once this month has started. The current month stays open. */
async function finalizePriorFeeInvoices(sql: Sql, daycareId: string, period: string): Promise<void> {
  const rows = await sql<{ stripe_invoice_id: string | null; period: string; status: string }>`
    select stripe_invoice_id, period, status
    from daycare_fee_invoices
    where daycare_id = ${daycareId} and status = 'draft' and stripe_invoice_id is not null
  `.catch(() => []);
  for (const row of rows) {
    if (!isEarlierPeriod(row.period, period)) continue;
    const invoiceId = String(row.stripe_invoice_id || "");
    if (!invoiceId.startsWith("in_")) continue;
    try {
      await stripeRequest(`/invoices/${encodeURIComponent(invoiceId)}/finalize`, {}, "POST", {
        idempotencyKey: `fee-tax-final-${invoiceId}`,
      });
      await stripeRequest(`/invoices/${encodeURIComponent(invoiceId)}/send`, {}, "POST", {
        idempotencyKey: `fee-tax-send-${invoiceId}`,
      });
      await sql`
        update daycare_fee_invoices set status = 'open'
        where stripe_invoice_id = ${invoiceId} and status = 'draft'
      `.catch(() => undefined);
    } catch (err) {
      console.error("[kidease-connect] monthly fee invoice not sent", err);
    }
  }
}

/**
 * Add this bill's tax to the daycare's draft for the month.
 * The draft is sent when a later month starts. Nothing is charged while the flag is off.
 */
export async function queueMonthlyFeeTax(billId: string): Promise<{ ok: boolean; reason?: string }> {
  const check = gate();
  if (!check.ok) return { ok: false, reason: check.reason };
  if (feeTaxPlan().kind === "none") return { ok: false, reason: "missing" };
  const sql = await getSql();
  const rows = await sql<{
    daycare_id: string;
    period: string;
    platform_fee_cents: number | null;
    status: string;
    province: string | null;
    postal_code: string | null;
  }>`
    select i.daycare_id, i.period, i.platform_fee_cents, i.status, d.province, d.postal_code
    from invoices i
    join daycares d on d.id = i.daycare_id
    where i.id = ${billId}
    limit 1
  `.catch(() => []);
  const bill = rows[0];
  if (!bill || bill.status !== "paid") return { ok: false, reason: "missing" };
  const fee = Number(bill.platform_fee_cents) || 0;
  const place = { province: bill.province, postalCode: bill.postal_code };
  const quote = await feeTaxQuote(fee, place);
  if (!quote || quote.amount <= 0) return { ok: false, reason: "missing" };
  const tax = quote.amount;
  const province = provinceCodeFromPlace(bill.province);

  const recorded = await sql<{ bill_id: string }>`
    select bill_id from daycare_fee_invoice_lines
    where daycare_id = ${bill.daycare_id} and period = ${bill.period}
  `.catch(() => []);
  const headerRows = await sql<{
    stripe_invoice_id: string | null;
    status: string;
    fee_cents: number | null;
    tax_cents: number | null;
  }>`
    select stripe_invoice_id, status, fee_cents, tax_cents
    from daycare_fee_invoices
    where daycare_id = ${bill.daycare_id} and period = ${bill.period}
    limit 1
  `.catch(() => []);
  const header = headerRows[0];
  const next = appendMonthlyFeeTax({
    recordedBillIds: recorded.map((row) => row.bill_id),
    billId,
    feeCents: fee,
    taxCents: tax,
    priorFeeCents: Number(header?.fee_cents) || 0,
    priorTaxCents: Number(header?.tax_cents) || 0,
  });
  if (!next.record) {
    await finalizePriorFeeInvoices(sql, bill.daycare_id, bill.period);
    return { ok: true };
  }
  if (header && header.status !== "draft") return { ok: false, reason: "closed" };

  const owner = await sql<{ email: string | null; user_id: string }>`
    select u.email, u.id as user_id
    from provider_daycares p
    join "user" u on u.id = p.user_id
    where p.daycare_id = ${bill.daycare_id}
    limit 1
  `.catch(() => []);
  if (!owner[0]) return { ok: false, reason: "missing" };
  const ownerProfile = await profileCustomer(sql, owner[0].user_id);
  const customerId = await ensureCanadaStripeCustomer({
    customerId: ownerProfile.customerId,
    email: owner[0].email,
    userId: owner[0].user_id,
  });
  let invoiceId = String(header?.stripe_invoice_id || "");
  if (!invoiceId.startsWith("in_")) {
    const invoice = await stripeRequest<{ id?: string }>(
      "/invoices",
      monthlyFeeTaxInvoiceBody({
        customerId,
        daycareId: bill.daycare_id,
        period: bill.period,
        description: quote.description,
        province,
      }),
      "POST",
      { idempotencyKey: `fee-tax-${bill.daycare_id}-${bill.period}` },
    );
    invoiceId = String(invoice.id || "");
    if (!invoiceId.startsWith("in_")) return { ok: false, reason: "missing" };
    await sql`
      insert into daycare_fee_invoices (id, daycare_id, period, fee_cents, tax_cents, stripe_invoice_id, status)
      values (${nid("ftax")}, ${bill.daycare_id}, ${bill.period}, 0, 0, ${invoiceId}, 'draft')
      on conflict (daycare_id, period) do nothing
    `.catch(() => undefined);
    const saved = await sql<{ stripe_invoice_id: string | null }>`
      select stripe_invoice_id from daycare_fee_invoices
      where daycare_id = ${bill.daycare_id} and period = ${bill.period}
      limit 1
    `.catch(() => []);
    invoiceId = String(saved[0]?.stripe_invoice_id || invoiceId);
  }
  await stripeRequest("/invoiceitems", {
    customer: customerId,
    invoice: invoiceId,
    amount: tax,
    currency: "cad",
    description: quote.description,
  }, "POST", { idempotencyKey: `fee-tax-item-${billId}` });
  const inserted = await sql<{ bill_id: string }>`
    insert into daycare_fee_invoice_lines (bill_id, daycare_id, period, fee_cents, tax_cents)
    values (${billId}, ${bill.daycare_id}, ${bill.period}, ${fee}, ${tax})
    on conflict (bill_id) do nothing
    returning bill_id
  `.catch(() => []);
  if (inserted[0]) {
    await sql`
      update daycare_fee_invoices set
        fee_cents = fee_cents + ${fee},
        tax_cents = coalesce(tax_cents, 0) + ${tax}
      where daycare_id = ${bill.daycare_id} and period = ${bill.period}
    `.catch(() => undefined);
  }
  await finalizePriorFeeInvoices(sql, bill.daycare_id, bill.period);
  return { ok: true };
}

/** Centres whose rows this verified event may change, by the Stripe mode each centre is charged in. */
async function centresInEventMode(
  sql: Sql,
  rows: Array<{ daycare_id: string | null }>,
  livemode: boolean | null,
): Promise<string[]> {
  const allowed: string[] = [];
  for (const id of new Set(rows.map((row) => row.daycare_id).filter((id): id is string => Boolean(id)))) {
    if (await stripeEventMayChangeCentre(sql, id, livemode)) allowed.push(id);
  }
  return allowed;
}

export async function applyConnectSideEffect(
  type: string,
  object: Record<string, unknown> | null,
  eventAccount: string | null,
  /** The verified webhook mode. Null changes nothing. */
  livemode: boolean | null,
): Promise<ConnectEventAction> {
  const action = classifyConnectEvent(type, object, eventAccount);
  if (action.kind === "ignore" || action.kind === "bill") return action;
  const sql = await getSql();
  if (action.kind === "account" || action.kind === "deauthorized") {
    const linked = await sql<{ daycare_id: string | null }>`
      select daycare_id from stripe_accounts where stripe_account_id = ${action.accountId}
    `.catch(() => [] as { daycare_id: string | null }[]);
    const centres = await centresInEventMode(sql, linked, livemode);
    if (centres.length && action.kind === "account") {
      await sql`
        update stripe_accounts set
          charges_enabled = ${action.chargesEnabled ? 1 : 0},
          payouts_enabled = ${action.payoutsEnabled ? 1 : 0},
          details_submitted = ${action.detailsSubmitted ? 1 : 0},
          updated_at = now()
        where stripe_account_id = ${action.accountId} and daycare_id = any(${centres}::text[])
      `.catch(() => undefined);
    }
    if (centres.length && action.kind === "deauthorized") {
      // The daycare disconnected KidEase. Stop routing charges to that account.
      await sql`
        update stripe_accounts set
          charges_enabled = 0,
          payouts_enabled = 0,
          updated_at = now()
        where stripe_account_id = ${action.accountId} and daycare_id = any(${centres}::text[])
      `.catch(() => undefined);
    }
  }
  if (action.kind === "payout" || action.kind === "payout_failed") {
    const linked = await sql<{ daycare_id: string | null }>`
      select daycare_id from payouts where stripe_payout_id = ${action.payoutId}
    `.catch(() => [] as { daycare_id: string | null }[]);
    const centres = await centresInEventMode(sql, linked, livemode);
    if (centres.length && action.kind === "payout") {
      await sql`
        update payouts set
          status = 'paid',
          stripe_payout_id = ${action.payoutId},
          paid_at = coalesce(paid_at, now())
        where stripe_payout_id = ${action.payoutId} and daycare_id = any(${centres}::text[])
      `.catch(() => undefined);
    }
    if (centres.length && action.kind === "payout_failed") {
      await sql`
        update payouts set status = 'failed'
        where stripe_payout_id = ${action.payoutId} and status <> 'paid' and daycare_id = any(${centres}::text[])
      `.catch(() => undefined);
    }
  }
  if (action.kind === "fee_tax" && stripeEventMayChangePlatform(livemode)) {
    await sql`
      update daycare_fee_invoices set status = ${action.status}
      where stripe_invoice_id = ${action.invoiceId}
    `.catch(() => undefined);
  }
  return action;
}

/**
 * mandate.updated (bank debit (PAD) mandates). Upserts payment_mandates and,
 * when the mandate on the parent's default method goes inactive, turns
 * automatic pay off and tells the parent. The secret follows the verified
 * webhook mode; live reads still need KIDEASE_CONNECT_LIVE=1.
 */
export async function applyMandateEvent(
  object: unknown,
  livemode: boolean | null,
): Promise<{ ok: true; mandateId: string | null; status: string | null; clearedAutopay: boolean }> {
  const shaped = shapeMandateRow(object);
  if (!shaped || typeof livemode !== "boolean" || shaped.livemode !== livemode) {
    return { ok: true, mandateId: null, status: null, clearedAutopay: false };
  }
  const row = { ...shaped, livemode };
  const sql = await getSql();
  const mode: PaymentStripeMode = row.livemode ? "live" : "test";
  const creds = mode === "live" && !connectLiveEnabled() ? null : stripeCredentialsForMode(mode, process.env);
  const secret = creds && creds.ok ? creds.secret : null;
  let customerId: string | null = null;
  let defaultPaymentMethodId: string | null = null;
  if (secret) {
    const pm = await stripeRequest<{ customer?: string | null }>(
      `/payment_methods/${encodeURIComponent(row.paymentMethodId)}`,
      {},
      "GET",
      { secret },
    ).catch(() => null);
    customerId = typeof pm?.customer === "string" && pm.customer.startsWith("cus_") ? pm.customer : null;
    if (customerId) defaultPaymentMethodId = await defaultPaymentMethod(customerId, secret).catch(() => null);
  }
  const owner = customerId
    ? await sql<{ user_id: string; locale: string | null; email: string | null }>`
        select p.user_id, p.locale, u.email
        from profiles p
        left join "user" u on u.id = p.user_id
        where p.stripe_customer_id = ${customerId}
        limit 1
      `.catch(() => [] as { user_id: string; locale: string | null; email: string | null }[])
    : [];
  const userId = owner[0]?.user_id ?? null;
  await sql`
    insert into payment_mandates (mandate_id, payment_method_id, user_id, status, type, livemode, updated_at)
    values (${row.mandateId}, ${row.paymentMethodId}, ${userId}, ${row.status}, ${row.type}, ${row.livemode}, now())
    on conflict (mandate_id) do update set
      payment_method_id = excluded.payment_method_id,
      user_id = coalesce(excluded.user_id, payment_mandates.user_id),
      status = excluded.status,
      type = excluded.type,
      livemode = excluded.livemode,
      updated_at = now()
    where payment_mandates.livemode = excluded.livemode
  `;
  const plan = planMandateEvent(object, { defaultPaymentMethodId });
  if (!plan?.clearAutopay || !userId) return { ok: true, mandateId: row.mandateId, status: row.status, clearedAutopay: false };
  await sql`
    update parent_pay_prefs set mode = ${"manual"}, updated_at = now()
    where parent_user_id = ${userId} and mode = ${"automatic"}
  `;
  const text = mandateEndedMessage(owner[0]?.locale === "fr" ? "fr" : "en");
  try {
    // Tier 2 through the alert path: 'billing' prefs, unsubscribe and the bell row apply.
    const { dispatchCustomerAlert } = await import("./alert-dispatch");
    await dispatchCustomerAlert({
      userId,
      category: "billing",
      tier: 2,
      billScope: "family_bill",
      locale: owner[0]?.locale === "fr" ? "fr" : "en",
      vars: { name: "KidEase", status: "mandate_ended" },
      href: "/account?section=wallet",
      dedupeKey: `bill:mandate:${row.mandateId}:${row.status}`,
      emailFallback: false,
    });
  } catch (err) {
    console.error("[kidease-connect] mandate notice skipped", err instanceof Error ? err.message : "failed");
  }
  try {
    const { notifyParentBillState } = await import("./notify");
    const origin = (process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://kidease.ca").replace(/\/$/, "");
    await notifyParentBillState({
      to: owner[0]?.email,
      title: text.title,
      body: text.body,
      ctaLabel: owner[0]?.locale === "fr" ? "Ouvrir mon portefeuille" : "Open my wallet",
      ctaUrl: `${origin}/account?section=wallet`,
      daycareName: "",
    });
  } catch (err) {
    console.error("[kidease-connect] mandate mail skipped", err instanceof Error ? err.message : "failed");
  }
  return { ok: true, mandateId: row.mandateId, status: row.status, clearedAutopay: true };
}

/**
 * 3D Secure / SCA: the client secret for a bill whose payment needs the
 * parent's bank to confirm, with the publishable key for the same Stripe mode
 * (same routing as startManualPay). The browser calls stripe.handleNextAction.
 */
export const getBillNextAction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((billId: string) => {
    const id = String(billId || "").trim();
    if (!id || id.length > 80) throw new Error("Bill required");
    return id;
  })
  .handler(async ({ context, data: billId }) => {
    const none = { ok: false as const, clientSecret: null, publishableKey: null as string | null };
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      parent_user_id: string;
      daycare_id: string;
      status: string;
      stripe_payment_intent_id: string | null;
    }>`
      select id, parent_user_id, daycare_id, status, stripe_payment_intent_id
      from invoices where id = ${billId} limit 1
    `.catch(() => []);
    const bill = rows[0];
    if (!bill || bill.parent_user_id !== context.userId || bill.status !== "sent") return { ...none, reason: "missing" as const };
    const paymentIntentId = String(bill.stripe_payment_intent_id || "");
    if (!paymentIntentId.startsWith("pi_")) return { ...none, reason: "missing" as const };
    const routed = await stripeCallFor(sql, context.userId, bill.daycare_id);
    if (!("secret" in routed)) return { ...none, reason: routed.reason };
    const intent = withoutHostedInvoice(
      await stripeRequest<Record<string, unknown>>(`/payment_intents/${encodeURIComponent(paymentIntentId)}`, {}, "GET", {
        secret: routed.secret,
      }),
    );
    if (intent.status !== "requires_action") return { ...none, reason: "not_needed" as const };
    const clientSecret = typeof intent.client_secret === "string" ? intent.client_secret : "";
    if (!clientSecret) return { ...none, reason: "missing" as const };
    return { ok: true as const, clientSecret, publishableKey: routed.publishable, mode: routed.mode, reason: null };
  });
