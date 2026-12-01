/**
 * Who is a demo recipient (Admin > Demo workspace). The send gate, push and
 * analytics ask here so demo accounts and the demo centre never get a real
 * email, text, push or CRM entry. In-app bell rows are not sends and still show.
 *
 * One small cached read (30 s). If the read fails, the `demo-…@kidease.ca`
 * mailbox pattern still blocks the three demo accounts.
 */

import { getSql } from "@/lib/db";
import { DEMO_ID_PREFIX, isDemoWorkspaceEmail } from "@/lib/demo-account";

const TTL_MS = 30_000;

type DemoSets = { at: number; userIds: Set<string>; emails: Set<string>; phones: Set<string> };

let cached: DemoSets | null = null;
let pending: Promise<DemoSets> | null = null;

/** Last 10 digits, so +1 (204) 555-0142 and 2045550142 match. */
export function phoneKey(raw: string | null | undefined): string {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

async function readSets(): Promise<DemoSets> {
  const sql = await getSql();
  const users = await sql<{ id: string; email: string | null; phone: string | null }>`
    select u.id, lower(u.email) as email, p.phone
    from "user" u left join profiles p on p.user_id = u.id
    where coalesce(u.is_demo, 0) = 1
  `;
  const centres = await sql<{ contact_email: string | null; phone: string | null }>`
    select lower(contact_email) as contact_email, phone from daycares
    where coalesce(is_demo, 0) = 1 and id like ${`${DEMO_ID_PREFIX}%`}
  `;
  const sets: DemoSets = { at: Date.now(), userIds: new Set(), emails: new Set(), phones: new Set() };
  for (const row of users) {
    sets.userIds.add(row.id);
    if (row.email) sets.emails.add(row.email);
    const phone = phoneKey(row.phone);
    if (phone) sets.phones.add(phone);
  }
  for (const row of centres) {
    if (row.contact_email) sets.emails.add(row.contact_email);
    const phone = phoneKey(row.phone);
    if (phone) sets.phones.add(phone);
  }
  return sets;
}

async function demoSets(): Promise<DemoSets | null> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached;
  pending ??= readSets().finally(() => {
    pending = null;
  });
  try {
    cached = await pending;
    return cached;
  } catch {
    return null;
  }
}

export function clearDemoRecipientCache(): void {
  cached = null;
}

export async function isDemoRecipient(input: { channel: "email" | "sms"; to: string }): Promise<boolean> {
  if (input.channel === "email" && isDemoWorkspaceEmail(input.to)) return true;
  const sets = await demoSets();
  if (!sets) return false;
  if (input.channel === "email") return sets.emails.has(String(input.to || "").trim().toLowerCase());
  const phone = phoneKey(input.to);
  return Boolean(phone) && sets.phones.has(phone);
}

export async function isDemoUserId(userId: string | null | undefined): Promise<boolean> {
  const id = String(userId || "").trim();
  if (!id) return false;
  const sets = await demoSets();
  return Boolean(sets?.userIds.has(id));
}
