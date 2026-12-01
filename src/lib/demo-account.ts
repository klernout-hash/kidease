/**
 * Admin > Demo workspace mailbox rules. Tiny and dependency-free so the send
 * gate, GHL, and the analytics boot can use it without the demo data set.
 */

import { isKidEaseOperatorEmail, normalizeEmail } from "./admin-email.ts";

export const DEMO_EMAIL_DOMAIN = "kidease.ca";

/** Every row the demo workspace writes has an id with this prefix. */
export const DEMO_ID_PREFIX = "demo-ws-";

export type DemoMarkCheck = { ok: true; email: string } | { ok: false; code: "email" | "domain" | "operator" };

/** Only a @kidease.ca mailbox may be flagged, and never Kyle's admin mailbox. */
export function checkDemoMarkEmail(raw: string | null | undefined): DemoMarkCheck {
  const email = normalizeEmail(raw);
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1 || /\s/.test(email)) return { ok: false, code: "email" };
  if (email.slice(at + 1) !== DEMO_EMAIL_DOMAIN) return { ok: false, code: "domain" };
  if (isKidEaseOperatorEmail(email)) return { ok: false, code: "operator" };
  return { ok: true, email };
}

/**
 * The demo mailboxes (`demo-…@kidease.ca`). Used where no database flag is at
 * hand (GHL, analytics boot, the send gate fallback) so a sign-up before Kyle
 * flags the account still never reaches the CRM or a marketing list.
 */
export function isDemoWorkspaceEmail(raw: string | null | undefined): boolean {
  const email = normalizeEmail(raw);
  if (!email.endsWith(`@${DEMO_EMAIL_DOMAIN}`)) return false;
  return email.startsWith("demo-");
}

