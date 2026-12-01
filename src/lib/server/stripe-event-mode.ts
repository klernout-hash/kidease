import type { Sql } from "@/lib/db";
import {
  centreUsesTestStripe,
  payerUsesTestStripe,
  platformStripeMode,
  stripeEventMatchesMode,
  type PaymentStripeMode,
} from "@/lib/stripe-route";

export type CentreStripeFlags = {
  id?: string | null;
  slug: string | null;
  visibility: string | null;
  is_test: number | boolean | null;
  is_demo: number | boolean | null;
};

async function centreFlags(sql: Sql, daycareId: string | null | undefined): Promise<CentreStripeFlags | null> {
  if (!daycareId) return null;
  const rows = await sql<CentreStripeFlags>`
    select id, slug, visibility, is_test, is_demo from daycares where id = ${daycareId} limit 1
  `.catch(() => [] as CentreStripeFlags[]);
  return rows[0] ?? null;
}

function centreIsQa(flags: CentreStripeFlags | null, daycareId: string | null | undefined): boolean {
  return centreUsesTestStripe({
    id: flags?.id || daycareId,
    slug: flags?.slug,
    visibility: flags?.visibility,
    isTest: flags?.is_test,
    isDemo: flags?.is_demo,
  });
}

/**
 * The Stripe mode a bill is charged and settled in. Test only for a parent
 * with the server-set profiles.is_test flag or a QA centre; never from an email.
 */
export async function billStripeMode(
  sql: Sql,
  bill: { parentUserId: string | null; daycareId: string | null },
  centre?: CentreStripeFlags | null,
): Promise<PaymentStripeMode> {
  const payer = bill.parentUserId
    ? await sql<{ is_test: number | boolean | null }>`
        select is_test from profiles where user_id = ${bill.parentUserId} limit 1
      `.catch(() => [] as { is_test: number | boolean | null }[])
    : [];
  const flags = centre ?? (await centreFlags(sql, bill.daycareId));
  const qa = payerUsesTestStripe({ isTest: payer[0]?.is_test }) || centreIsQa(flags, bill.daycareId);
  return qa ? "test" : "live";
}

/** True when a verified Stripe event may change this KidEase bill. */
export async function stripeEventMayChangeBill(
  sql: Sql,
  bill: { parentUserId: string | null; daycareId: string | null },
  livemode: boolean | null,
): Promise<boolean> {
  if (typeof livemode !== "boolean") return false;
  return stripeEventMatchesMode(livemode, await billStripeMode(sql, bill));
}

/** True when a verified Stripe event may change this centre's Connect account or payouts. */
export async function stripeEventMayChangeCentre(
  sql: Sql,
  daycareId: string | null,
  livemode: boolean | null,
): Promise<boolean> {
  if (typeof livemode !== "boolean" || !daycareId) return false;
  const mode: PaymentStripeMode = centreIsQa(await centreFlags(sql, daycareId), daycareId) ? "test" : "live";
  return stripeEventMatchesMode(livemode, mode);
}

/** True when a verified Stripe event may change a plan, add-on or fee-tax row charged on STRIPE_SECRET_KEY. */
export function stripeEventMayChangePlatform(livemode: boolean | null): boolean {
  return stripeEventMatchesMode(livemode, platformStripeMode());
}
