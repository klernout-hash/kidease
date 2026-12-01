/**
 * Server-side caps for actions people (or scripts) can repeat: sending a
 * message, asking for a tour, and the contact and spot-request forms.
 * Search and every other server function already pass the per-visitor token
 * bucket in `src/start.ts` (`serverFnThrottleMiddleware`); sign-in, sign-up,
 * password reset and passkeys use Better Auth's database-backed limits; email
 * codes have their own hourly cap.
 * Pure rules here (no @/ imports, Node-testable). The counter lives in
 * `src/lib/server/abuse-limit.ts`. These run in the app, independent of the
 * Vercel and Cloudflare edge rules, which may be log-only.
 *
 * Numbers are generous: a real parent or daycare never meets them.
 */

export type AbuseAction =
  | "message_send"
  | "tour_request"
  | "lead_request"
  | "guest_contact"
  | "spot_request";

export type LimitRule = { max: number; windowMs: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const ABUSE_LIMITS: Record<AbuseAction, readonly LimitRule[]> = {
  // A busy centre answers many families, so the per-minute cap is the burst guard.
  message_send: [
    { max: 30, windowMs: MINUTE },
    { max: 600, windowMs: DAY },
  ],
  tour_request: [
    { max: 10, windowMs: HOUR },
    { max: 40, windowMs: DAY },
  ],
  lead_request: [
    { max: 20, windowMs: HOUR },
    { max: 80, windowMs: DAY },
  ],
  // Guests (no account) on the contact and tour-interest forms. Keyed by visitor and by email.
  guest_contact: [
    { max: 6, windowMs: HOUR },
    { max: 20, windowMs: DAY },
  ],
  spot_request: [
    { max: 20, windowMs: HOUR },
    { max: 60, windowMs: DAY },
  ],
};

/** Visitors the cap never counts: local dev, CI, and a request with no address at all. */
export function exemptAddress(address: string | null | undefined): boolean {
  const value = String(address || "").trim().toLowerCase();
  if (!value || value === "unknown") return true;
  // "0:0:0:0::/64" is how the visitor-address helper keys IPv6 loopback (::1, ::ffff:127.x).
  return value === "127.0.0.1" || value === "::1" || value.startsWith("::ffff:127.") || value === "0:0:0:0::/64";
}

/** Who is counted: the signed-in account first, else the visitor address. Null = not counted. */
export function limitSubject(input: { userId?: string | null; address?: string | null; email?: string | null }): string[] {
  const out: string[] = [];
  const user = String(input.userId || "").trim();
  if (user) out.push(`u:${user.slice(0, 64)}`);
  else if (!exemptAddress(input.address)) out.push(`ip:${String(input.address).trim().slice(0, 64)}`);
  const email = String(input.email || "").trim().toLowerCase();
  if (email.includes("@")) out.push(`e:${email.slice(0, 120)}`);
  return out;
}

export function limitKey(action: AbuseAction, subject: string, rule: LimitRule): string {
  return `abuse:${action}:${Math.round(rule.windowMs / 1000)}:${subject}`.slice(0, 180);
}

/** Wait before trying again, as shown to the person. */
export function abuseWaitMinutes(rule: LimitRule): number {
  return Math.max(1, Math.ceil(rule.windowMs / MINUTE));
}
