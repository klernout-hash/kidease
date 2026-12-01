/**
 * Where server-side Stripe REST calls go.
 *
 * Always https://api.stripe.com/v1, except in the loopback e2e fixture: when
 * E2E_ROLE_FIXTURE=1, the process is not on Vercel, and E2E_STRIPE_API_BASE is
 * an http URL on 127.0.0.1 or localhost, calls go to that local Stripe double
 * instead. CI uses this so the payments e2e never reaches Stripe (no live or
 * test-mode calls). A live secret is never sent to the double.
 */

export const STRIPE_API_BASE = "https://api.stripe.com/v1";

type Env = Record<string, string | undefined>;

function on(value: string | undefined): boolean {
  return String(value ?? "").trim() === "1";
}

/** The loopback double's base URL, or null when calls must go to Stripe. */
export function e2eStripeDoubleBase(env: Env = process.env): string | null {
  if (!on(env.E2E_ROLE_FIXTURE)) return null;
  if (String(env.VERCEL ?? "").trim()) return null;
  const raw = String(env.E2E_STRIPE_API_BASE ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:") return null;
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return null;
  if (url.username || url.password) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export function stripeApiBase(env: Env = process.env): string {
  return e2eStripeDoubleBase(env) ?? STRIPE_API_BASE;
}

/** The double only ever sees test-shaped keys. */
export function stripeDoubleRefusesKey(key: string, env: Env = process.env): boolean {
  if (!e2eStripeDoubleBase(env)) return false;
  return !String(key || "").trim().startsWith("sk_test_");
}
