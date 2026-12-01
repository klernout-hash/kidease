import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { centrePickerLabel } from "@/lib/centre-label";
import { authMiddleware } from "@/lib/auth/middleware";
import { resolveSessionDesks } from "@/lib/server/roles";
import { assertPayCheckoutAllowed, providerSubscriptionsEnabled, subscriptionsEnabled } from "@/lib/features";
import { applyFoundingPeriodEntitlements } from "@/lib/provider-entitlements";
import { resolveProviderEntitlements, type ProviderEntitlements } from "@/lib/provider-entitlements";
import { stripeChargesLive } from "@/lib/stripe-live";
import { platformStripeMode } from "@/lib/stripe-route";
import { e2eCheckoutMock, E2E_CHECKOUT_URL } from "@/lib/server/e2e-fixture.server";
import {
  isProviderInterval,
  isProviderPlanId,
  parseProviderAddons,
  PROVIDER_CHECKOUT_LIVE,
  serializeProviderAddons,
  type ProviderAddonId,
  type ProviderInterval,
  type ProviderPlanId,
} from "@/lib/provider-plans";
import {
  catalogStatus,
  envPaymentLink,
  envPriceId,
  providerPriceKey,
} from "@/lib/server/stripe-catalog";
import {
  appOrigin,
  createBillingPortalSession,
  createCatalogCheckoutSession,
  updateSubscriptionCancelAtPeriodEnd,
} from "@/lib/server/stripe-checkout";
import { requireCatalogCheckout } from "@/lib/server/stripe-price-guard";
import { runUserCheckout } from "@/lib/server/stripe-checkout-log";
import { CHECKOUT_COULD_NOT_START, PORTAL_COULD_NOT_OPEN } from "@/lib/stripe-public-error";
import { decideProviderCheckout, PROVIDER_PRICE_MISSING } from "@/lib/access-control";
import { listAccessibleDaycareIds } from "@/lib/server/centre-access";
import { canBuyDaycareUpgrade, DAYCARE_UPGRADE_DENIED } from "@/lib/upgrade-role";
import { jobPostSpend, pickUnspentJobCredit, resolveAddonCentre } from "@/lib/centre-addons";
import { ALREADY_BILLED, checkoutBlockedByLiveSubscription } from "@/lib/subscription-lifecycle";
import { normalizeCheckoutLocale } from "@/lib/stripe-wallets";
import { nid } from "@/lib/utils";
import {
  applyStripeSubscriptionEvent,
  profileCheckoutLocale,
  rememberStripeCustomer,
  type StripeLifecycleObject,
} from "@/lib/server/stripe-lifecycle";

export type ProviderSubscriptionState = {
  plan: ProviderPlanId;
  interval: ProviderInterval;
  addons: ProviderAddonId[];
  siteCount: number;
  ghost: boolean;
  entitlements: ProviderEntitlements;
  checkoutLive: boolean;
  stripeLive: boolean;
  selectedAt: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  subscriptionStatus: string | null;
  featuredCityStatus: string | null;
  claimBoostPaidAt: string | null;
  claimBoostPaymentId: string | null;
  jobPostCredits: number;
  jobPostPaymentIds: string;
  jobPostCentreId: string | null;
  featuredCityCentreId: string | null;
  claimBoostCentreId: string | null;
  centres: { id: string; name: string; city: string | null }[];
  catalogCheckoutSessionId: string | null;
  cancelAtPeriodEnd: boolean;
  periodEnd: string | null;
  featuredCitySubscriptionId: string | null;
  featuredCityCancelAtPeriodEnd: boolean;
  featuredCityPeriodEnd: string | null;
  prices: Record<string, boolean>;
  paymentLinks: Partial<Record<ProviderAddonId, string>>;
  /** False during the free founding period. Checkout stays in this file either way. */
  subscriptionsEnabled: boolean;
};

function periodIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function daycarePortalConfiguration(): string | null {
  const id = String(process.env.STRIPE_BILLING_PORTAL_DAYCARE || "").trim();
  return id.startsWith("bpc_") ? id : null;
}

async function requireSubscriptionAccess(userId: string) {
  const session = await resolveSessionDesks(userId);
  const role = session.role;
  if (role !== "admin" && role !== "provider") {
    throw new Error(DAYCARE_UPGRADE_DENIED);
  }
  if (
    !canBuyDaycareUpgrade({
      role,
      ownsCentre: session.ownsCentre,
      linkedToCentre: session.centreLinked,
    })
  ) {
    throw new Error(DAYCARE_UPGRADE_DENIED);
  }
  if (!session.providerSubscriptions && session.role !== "admin") {
    throw new Error(DAYCARE_UPGRADE_DENIED);
  }
  return session;
}

async function centresFor(userId: string): Promise<{ id: string; name: string; city: string | null }[]> {
  const sql = await getSql();
  const ids = await listAccessibleDaycareIds(sql, userId);
  if (!ids.length) return [];
  const rows = await sql
    .query<{ id: string; name: string; city: string | null }>(
      `select id, name, city from daycares where id = any($1::text[]) order by name`,
      [ids],
    )
    .catch(() => [] as { id: string; name: string; city: string | null }[]);
  return rows.map((row) => ({
    id: row.id,
    name: centrePickerLabel(row.name, row.city, row.id),
    city: row.city || null,
  }));
}

async function daycareCheckoutMeta(userId: string, role: string, centreId?: string | null) {
  const sql = await getSql();
  const centres = await listAccessibleDaycareIds(sql, userId);
  const picked = resolveAddonCentre(centres, centreId) || centres[0] || null;
  if (!picked && role !== "admin") throw new Error(DAYCARE_UPGRADE_DENIED);
  return {
    role: "daycare" as const,
    buyer: role === "admin" ? "admin" : "daycare",
    user_id: userId,
    ...(picked ? { centre_id: picked } : {}),
  };
}

async function siteCountFor(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from provider_daycares where user_id = ${userId}
  `.catch(() => [{ n: 0 }]);
  return rows[0]?.n ?? 0;
}

async function userEmail(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ email: string | null }>`
    select email from "user" where id = ${userId} limit 1
  `.catch(() => []);
  return rows[0]?.email ?? null;
}

async function readSelection(userId: string): Promise<ProviderSubscriptionState> {
  const sql = await getSql();
  const rows = await sql<{
    selected_plan: string | null;
    selected_interval: string | null;
    selected_addons: string | null;
    selected_plan_at: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    stripe_subscription_status: string | null;
    featured_city_status: string | null;
    claim_boost_paid_at: string | null;
    claim_boost_payment_id: string | null;
    job_post_credits: number | null;
    job_post_payment_ids: string | null;
    job_post_centre_id: string | null;
    featured_city_centre_id: string | null;
    claim_boost_centre_id: string | null;
    catalog_checkout_session_id: string | null;
    stripe_cancel_at_period_end: boolean | null;
    stripe_current_period_end: string | Date | null;
    featured_city_subscription_id: string | null;
    featured_city_cancel_at_period_end: boolean | null;
    featured_city_current_period_end: string | Date | null;
  }>`
    select selected_plan, selected_interval, selected_addons, selected_plan_at,
           stripe_customer_id, stripe_subscription_id, stripe_subscription_status,
           stripe_cancel_at_period_end, stripe_current_period_end,
           featured_city_status, featured_city_centre_id, featured_city_subscription_id,
           featured_city_cancel_at_period_end, featured_city_current_period_end,
           claim_boost_paid_at, claim_boost_payment_id,
           claim_boost_centre_id, job_post_credits, job_post_payment_ids, job_post_centre_id,
           catalog_checkout_session_id
    from profiles
    where user_id = ${userId}
    limit 1
  `.catch(() => []);
  const row = rows[0];
  const mockCheckout = e2eCheckoutMock();
  const stripeLive = mockCheckout || stripeChargesLive();
  const listed = catalogStatus();
  const prices = mockCheckout
    ? (Object.fromEntries(Object.keys(listed).map((key) => [key, true])) as typeof listed)
    : listed;
  const addons = parseProviderAddons(row?.selected_addons);
  const plan = isProviderPlanId(row?.selected_plan) ? row.selected_plan : "free";
  const subscriptionsOn = subscriptionsEnabled();
  const paymentLinks: Partial<Record<ProviderAddonId, string>> = {};
  for (const addon of ["featured_city", "claim_boost", "job_post"] as const) {
    const link = envPaymentLink(addon);
    if (link) paymentLinks[addon] = link;
  }
  return {
    plan,
    interval: isProviderInterval(row?.selected_interval) ? row.selected_interval : "month",
    addons,
    siteCount: await siteCountFor(userId),
    ghost: !providerSubscriptionsEnabled(),
    entitlements: applyFoundingPeriodEntitlements(
      resolveProviderEntitlements({
        plan,
        status: row?.stripe_subscription_status,
        addons,
        stripeLive,
        featuredCityStatus: row?.featured_city_status,
      }),
      subscriptionsOn,
    ),
    checkoutLive:
      stripeLive && PROVIDER_CHECKOUT_LIVE && (prices.pro_monthly || prices.pro_yearly || prices.network_monthly),
    stripeLive,
    selectedAt: row?.selected_plan_at ? String(row.selected_plan_at) : null,
    customerId: row?.stripe_customer_id ?? null,
    subscriptionId: row?.stripe_subscription_id ?? null,
    subscriptionStatus: row?.stripe_subscription_status ?? null,
    featuredCityStatus: row?.featured_city_status ?? null,
    claimBoostPaidAt: row?.claim_boost_paid_at ? String(row.claim_boost_paid_at) : null,
    claimBoostPaymentId: row?.claim_boost_payment_id ?? null,
    jobPostCredits: Number(row?.job_post_credits) || 0,
    jobPostPaymentIds: row?.job_post_payment_ids ?? "",
    jobPostCentreId: row?.job_post_centre_id ?? null,
    featuredCityCentreId: row?.featured_city_centre_id ?? null,
    claimBoostCentreId: row?.claim_boost_centre_id ?? null,
    centres: await centresFor(userId),
    catalogCheckoutSessionId: row?.catalog_checkout_session_id ?? null,
    cancelAtPeriodEnd: Boolean(row?.stripe_cancel_at_period_end),
    periodEnd: periodIso(row?.stripe_current_period_end),
    featuredCitySubscriptionId: row?.featured_city_subscription_id ?? null,
    featuredCityCancelAtPeriodEnd: Boolean(row?.featured_city_cancel_at_period_end),
    featuredCityPeriodEnd: periodIso(row?.featured_city_current_period_end),
    prices,
    paymentLinks,
    subscriptionsEnabled: subscriptionsOn,
  };
}

async function persistSelection(
  userId: string,
  data: { plan: ProviderPlanId; interval: ProviderInterval; addons: ProviderAddonId[] },
) {
  const sql = await getSql();
  await sql`
    insert into profiles (user_id, selected_plan, selected_interval, selected_addons, selected_plan_at)
    values (${userId}, ${data.plan}, ${data.interval}, ${serializeProviderAddons(data.addons)}, now())
    on conflict (user_id) do update set
      selected_plan = excluded.selected_plan,
      selected_interval = excluded.selected_interval,
      selected_addons = excluded.selected_addons,
      selected_plan_at = now()
  `;
}

export const getProviderSubscription = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requireSubscriptionAccess(context.userId);
    return readSelection(context.userId);
  });

export const saveProviderSubscription = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { plan: ProviderPlanId; interval: ProviderInterval; addons: ProviderAddonId[] }) => {
    if (!isProviderPlanId(input.plan)) throw new Error("Choose a centre plan");
    if (!isProviderInterval(input.interval)) throw new Error("Choose monthly or yearly");
    return {
      plan: input.plan,
      interval: input.interval,
      addons: parseProviderAddons(serializeProviderAddons(input.addons)),
    };
  })
  .handler(async ({ context, data }) => {
    await requireSubscriptionAccess(context.userId);
    await persistSelection(context.userId, data);
    return readSelection(context.userId);
  });

export const startProviderCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { plan: ProviderPlanId; interval: ProviderInterval; addons: ProviderAddonId[]; locale?: string | null }) => {
    if (!isProviderPlanId(input.plan)) throw new Error("Choose a centre plan");
    if (!isProviderInterval(input.interval)) throw new Error("Choose monthly or yearly");
    return {
      plan: input.plan,
      interval: input.interval,
      addons: parseProviderAddons(serializeProviderAddons(input.addons)),
      locale: normalizeCheckoutLocale(input.locale),
    };
  })
  .handler(async ({ context, data }) => {
    // N-43: no upgrade for a staff-only login on a centre account.
    const { assertStaffAccountAction } = await import("@/lib/server/staff-account-guard");
    await assertStaffAccountAction(context.userId, "subscription");
    const desks = await requireSubscriptionAccess(context.userId);
    assertPayCheckoutAllowed(desks.role);
    if (e2eCheckoutMock()) return { url: E2E_CHECKOUT_URL };
    const state = await readSelection(context.userId);
    const priceKey = data.plan === "free" ? null : providerPriceKey(data.plan, data.interval);
    const priceId = priceKey ? envPriceId(priceKey) : null;
    const gate = decideProviderCheckout({
      plan: data.plan,
      stripeLive: stripeChargesLive(),
      priceId,
      siteCount: state.siteCount,
    });
    if (!gate.ok) throw new Error(gate.error);
    if (gate.savedOnly) {
      await persistSelection(context.userId, data);
      return { url: null as string | null, saved: true as const };
    }
    if (!priceKey || !priceId) throw new Error(PROVIDER_PRICE_MISSING);
    if (state.subscriptionId && checkoutBlockedByLiveSubscription(state.subscriptionStatus)) {
      throw new Error(ALREADY_BILLED);
    }
    const origin = appOrigin();
    return runUserCheckout({
      surface: "provider_plan",
      userId: context.userId,
      fallback: CHECKOUT_COULD_NOT_START,
      fn: async () => {
        const checked = await requireCatalogCheckout(priceKey);
        const lane = await daycareCheckoutMeta(context.userId, desks.role);
        const locale = data.locale ?? (await profileCheckoutLocale(context.userId));
        const session = await createCatalogCheckoutSession({
          mode: checked.mode,
          priceId: checked.priceId,
          quantity: data.plan === "network" ? Math.max(3, state.siteCount) : 1,
          successUrl: `${origin}/provider/subscription?checkout=success&plan=${data.plan}&interval=${data.interval}&session={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}/provider/subscription?checkout=cancel`,
          customerId: state.customerId,
          customerEmail: state.customerId ? null : await userEmail(context.userId),
          userId: context.userId,
          clientReferenceId: context.userId,
          locale,
          metadata: {
            kidease: "provider_sub",
            ...lane,
            plan: data.plan,
            interval: data.interval,
          },
        });
        await rememberStripeCustomer(context.userId, session.customer ?? null);
        if (!session.url) throw new Error("Stripe did not return a checkout link");
        return { url: session.url, saved: true as const };
      },
    });
  });

export const startProviderAddonCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { addon: ProviderAddonId; centreId?: string | null; locale?: string | null }) => {
    const addon = input.addon;
    if (addon !== "featured_city" && addon !== "claim_boost" && addon !== "job_post") {
      throw new Error("Choose an add-on");
    }
    return {
      addon,
      centreId: String(input.centreId || "").trim() || null,
      locale: normalizeCheckoutLocale(input.locale),
    };
  })
  .handler(async ({ context, data }) => {
    const desks = await requireSubscriptionAccess(context.userId);
    assertPayCheckoutAllowed(desks.role);
    const state = await readSelection(context.userId);
    if (!stripeChargesLive()) {
      throw new Error("Add-on checkout stays off until Stripe live keys are on. Nothing was charged.");
    }
    const priceId = envPriceId(data.addon);
    if (!priceId) throw new Error("This add-on’s Stripe price ID is not set. Add it on Vercel, then try again.");
    const centreId = resolveAddonCentre(
      state.centres.map((centre) => centre.id),
      data.centreId,
    );
    if (!centreId) throw new Error("Choose the centre this add-on is for. Nothing was charged.");
    if (
      data.addon === "featured_city" &&
      state.featuredCitySubscriptionId &&
      checkoutBlockedByLiveSubscription(state.featuredCityStatus)
    ) {
      throw new Error(ALREADY_BILLED);
    }
    const origin = appOrigin();
    return runUserCheckout({
      surface: `provider_addon_${data.addon}`,
      userId: context.userId,
      fallback: CHECKOUT_COULD_NOT_START,
      fn: async () => {
        const checked = await requireCatalogCheckout(data.addon);
        const lane = await daycareCheckoutMeta(context.userId, desks.role, centreId);
        const locale = data.locale ?? (await profileCheckoutLocale(context.userId));
        const session = await createCatalogCheckoutSession({
          mode: checked.mode,
          priceId: checked.priceId,
          successUrl: `${origin}/provider/subscription?addon=success&item=${data.addon}&session={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}/provider/subscription?addon=cancel`,
          customerId: state.customerId,
          customerEmail: state.customerId ? null : await userEmail(context.userId),
          userId: context.userId,
          clientReferenceId: context.userId,
          locale,
          metadata: {
            kidease: "addon",
            ...lane,
            addon: data.addon,
          },
        });
        await rememberStripeCustomer(context.userId, session.customer ?? null);
        if (!session.url) throw new Error("Stripe did not return a checkout link");
        return { url: session.url };
      },
    });
  });

export const postCentreJob = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { centreId: string; role: string; note?: string | null }) => ({
    centreId: String(input.centreId || "").trim(),
    role: String(input.role || "").trim().slice(0, 80),
    note: String(input.note || "").trim().slice(0, 280),
  }))
  .handler(async ({ context, data }) => {
    await requireSubscriptionAccess(context.userId);
    const sql = await getSql();
    const centres = await listAccessibleDaycareIds(sql, context.userId);
    if (!centres.includes(data.centreId)) {
      throw new Error("That centre is not on this account. Nothing was posted.");
    }
    const rows = await sql<{ job_post_credits: number | null; job_post_centre_id: string | null }>`
      select job_post_credits, job_post_centre_id from profiles where user_id = ${context.userId} limit 1
    `;
    const open = await sql<{ payment_id: string; daycare_id: string | null }>`
      select payment_id, daycare_id
      from centre_job_credits
      where user_id = ${context.userId} and spent_at is null
      order by created_at asc
    `;
    const picked = pickUnspentJobCredit(
      open.map((row) => ({ paymentId: row.payment_id, centreId: row.daycare_id })),
      data.centreId,
    );
    const legacy = jobPostSpend({
      credits: Number(rows[0]?.job_post_credits) || 0,
      purchasedCentreId: rows[0]?.job_post_centre_id,
      centreId: data.centreId,
      role: data.role,
    });
    if (!legacy.ok && legacy.reason === "role") {
      throw new Error("Add the role title. Nothing was posted.");
    }
    if (open.length > 0 && !picked) {
      throw new Error("This credit is for a different centre. Nothing was posted.");
    }
    if (!picked && !legacy.ok && legacy.reason === "centre") {
      throw new Error("This credit is for a different centre. Nothing was posted.");
    }
    if (!picked && !legacy.ok) throw new Error("No job-post credit on this centre. Nothing was posted.");
    const id = nid();
    if (picked) {
      const marked = await sql<{ payment_id: string }>`
        update centre_job_credits
        set spent_at = now()
        where payment_id = ${picked.paymentId}
          and user_id = ${context.userId}
          and spent_at is null
        returning payment_id
      `;
      if (!marked[0]) throw new Error("No job-post credit on this centre. Nothing was posted.");
      try {
        await sql`
          insert into centre_job_posts (id, daycare_id, user_id, role, note)
          values (${id}, ${data.centreId}, ${context.userId}, ${data.role}, ${data.note})
        `;
      } catch (err) {
        await sql`
          update centre_job_credits set spent_at = null
          where payment_id = ${picked.paymentId} and user_id = ${context.userId}
        `;
        throw err;
      }
      const left = await sql<{ n: number }>`
        select count(*)::int as n from centre_job_credits
        where user_id = ${context.userId} and spent_at is null
      `;
      await sql`
        update profiles set job_post_credits = ${left[0]?.n ?? 0}
        where user_id = ${context.userId}
      `;
      return { id, credits: left[0]?.n ?? 0 };
    }
    const spent = await sql<{ job_post_credits: number }>`
      update profiles
      set job_post_credits = job_post_credits - 1
      where user_id = ${context.userId}
        and job_post_credits > 0
        and (job_post_centre_id is null or job_post_centre_id = ${data.centreId})
      returning job_post_credits
    `;
    if (!spent[0]) throw new Error("No job-post credit on this centre. Nothing was posted.");
    await sql`
      insert into centre_job_posts (id, daycare_id, user_id, role, note)
      values (${id}, ${data.centreId}, ${context.userId}, ${data.role}, ${data.note})
    `;
    return { id, credits: spent[0].job_post_credits };
  });

export const startProviderBillingPortal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { lane?: "plan" | "featured_city" } | undefined) => ({
    lane: input?.lane === "featured_city" ? ("featured_city" as const) : ("plan" as const),
  }))
  .handler(async ({ context, data }) => {
    await requireSubscriptionAccess(context.userId);
    const state = await readSelection(context.userId);
    if (!state.customerId) throw new Error("No Stripe customer on this profile yet. Start checkout first.");
    if (!stripeChargesLive()) throw new Error("Billing portal stays off until Stripe live keys are on.");
    const subscriptionId = data.lane === "featured_city" ? state.featuredCitySubscriptionId : state.subscriptionId;
    if (!subscriptionId) throw new Error("No Stripe subscription on this profile yet. Nothing was changed.");
    const origin = appOrigin();
    return runUserCheckout({
      surface: "provider_portal",
      userId: context.userId,
      fallback: PORTAL_COULD_NOT_OPEN,
      fn: () =>
        createBillingPortalSession({
          customerId: state.customerId!,
          subscriptionId,
          configurationId: daycarePortalConfiguration(),
          returnUrl: `${origin}/provider/subscription?billing=return`,
        }),
    });
  });

export const setProviderSubscriptionCancel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { lane?: "plan" | "featured_city"; cancel?: boolean }) => ({
    lane: input.lane === "featured_city" ? ("featured_city" as const) : ("plan" as const),
    cancel: input.cancel !== false,
  }))
  .handler(async ({ context, data }) => {
    await requireSubscriptionAccess(context.userId);
    const state = await readSelection(context.userId);
    if (!stripeChargesLive()) throw new Error("Billing stays off until Stripe live keys are on. Nothing was changed.");
    const subscriptionId = data.lane === "featured_city" ? state.featuredCitySubscriptionId : state.subscriptionId;
    if (!subscriptionId) throw new Error("No Stripe subscription on this profile yet. Nothing was changed.");
    return runUserCheckout({
      surface: data.cancel ? "provider_cancel" : "provider_resume",
      userId: context.userId,
      fallback: "Could not update this subscription. Nothing else was changed.",
      fn: async () => {
        const updated = await updateSubscriptionCancelAtPeriodEnd(subscriptionId, data.cancel);
        await applyStripeSubscriptionEvent({
          type: "customer.subscription.updated",
          object: updated as StripeLifecycleObject,
          livemode: platformStripeMode() === "live",
        });
        const next = await readSelection(context.userId);
        const periodEnd = data.lane === "featured_city" ? next.featuredCityPeriodEnd : next.periodEnd;
        return { periodEnd, lane: data.lane, cancel: data.cancel };
      },
    });
  });
