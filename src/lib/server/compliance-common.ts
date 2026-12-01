/**
 * Shared server helpers for compliance tools.
 * Logs never include a child name, email, phone, or secret.
 */

import { getSql, type Sql } from "@/lib/db";
import { homeProvince, redactLog, type ProvinceCode } from "@/lib/compliance/mode";
import { transactionalMailFrom } from "@/lib/mail-from";
import { daycareIdsForArea, listOwnerOrManagerDaycareIds } from "@/lib/server/centre-access";
import type { StaffArea } from "@/lib/staff-permissions";
import { govActorProvince } from "@/lib/gov/province-choice";
import { gateOutboundEmail } from "@/lib/server/outbound-gate";

export type Scope = {
  role: string;
  govProvince: string | null;
  orgProvince: string | null;
  province: ProvinceCode | null;
};

export async function readScope(userId: string): Promise<Scope | null> {
  const sql = await getSql();
  const rows = await sql<{ role: string | null; gov_province: string | null; org_province: string | null }>`
    select p.role, p.gov_province, o.province as org_province
    from profiles p
    left join government_members m on m.user_id = p.user_id and m.status = 'active'
    left join government_orgs o on o.id = m.org_id
    where p.user_id = ${userId}
    limit 1
  `.catch(() => []);
  const row = rows[0];
  if (!row?.role) return null;
  let province = homeProvince(row.gov_province, row.org_province);
  if (String(row.role).trim().toLowerCase() === "government") {
    const organization = govActorProvince(row.org_province);
    if (!organization) return null;
    // A national organization may retain its legacy provincial selection.
    // A provincial organization never takes authority from that preference.
    province = organization.national ? homeProvince(row.gov_province) : homeProvince(organization.province);
  }
  return {
    role: row.role,
    govProvince: row.gov_province,
    orgProvince: row.org_province,
    province,
  };
}

export function logPractice(flag: string, payload: Record<string, unknown>) {
  console.info(`[${flag}]`, redactLog(payload));
}

export async function caslSmsGranted(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const { evaluateCaslSend } = await import("@/lib/server/casl-consent");
  const decision = await evaluateCaslSend({ userId, channel: "sms", purpose: "service" });
  return decision.ok;
}

export async function ownedCentreIds(userId: string, area: StaffArea, need: "view" | "edit"): Promise<string[]> {
  const sql = await getSql();
  const [managed, granted] = await Promise.all([
    listOwnerOrManagerDaycareIds(sql, userId),
    daycareIdsForArea(sql, userId, area, need),
  ]);
  const allowed = new Set(granted);
  return managed.filter((id) => allowed.has(id));
}

export async function centreRow(sql: Sql, daycareId: string) {
  const rows = await sql<{
    id: string;
    name: string;
    province: string;
    city: string;
    postal_code: string;
    contact_email: string | null;
    slug: string | null;
    visibility: string | null;
    is_test: number | null;
  }>`
    select id, name, province, city, postal_code, contact_email, slug, visibility, is_test
    from daycares
    where id = ${daycareId}
    limit 1
  `.catch(() => []);
  return rows[0] ?? null;
}

/** Live email. No API key is logged. Missing mail config does not throw. */
export async function sendComplianceEmail(input: {
  to: string;
  subject: string;
  text: string;
  heading: string;
  cta: { label: string; href: string };
  reason: string;
  aboutTestListing?: boolean;
  /** Emergency notices: counted, never blocked by a switch or cap. */
  essential?: boolean;
  locale?: "en" | "fr";
}): Promise<"sent" | "logged_no_mailer" | "failed"> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return "logged_no_mailer";
  const to = input.to.trim();
  if (!to.includes("@")) return "failed";
  if (input.aboutTestListing) return "sent";
  try {
    const { prepareMailBody } = await import("@/lib/transactional-mail");
    const { brandedNotice, renderBrandedEmail, renderBrandedText } = await import("@/lib/email-layout");
    const branded = brandedNotice({
      heading: input.heading,
      text: input.text,
      cta: input.cta,
      reason: input.reason,
      locale: input.locale === "fr" ? "fr" : "en",
    });
    const prepared = await prepareMailBody({
      purpose: "customer_alert",
      to,
      subject: input.subject,
      text: renderBrandedText(branded),
      html: renderBrandedEmail(branded),
      branded,
    });
    const gated = await gateOutboundEmail({ to, subject: input.subject, essential: input.essential, label: "compliance" });
    if (!gated.allow) return "failed";
    const payload: Record<string, unknown> = {
      from: transactionalMailFrom(),
      to: [gated.to],
      subject: gated.subject.slice(0, 140),
      text: prepared.text.slice(0, 2000),
    };
    if (prepared.html) payload.html = prepared.html;
    if (Object.keys(prepared.headers).length) payload.headers = prepared.headers;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

export async function sendComplianceSms(input: {
  to: string;
  body: string;
  consentGranted: boolean;
  /** Emergency notices: counted, never blocked by a switch or cap. */
  essential?: boolean;
}): Promise<"sent" | "skipped" | "failed"> {
  if (!input.consentGranted) return "skipped";
  const { sendSms } = await import("@/lib/server/sms");
  const result = await sendSms({
    to: input.to,
    body: input.body,
    consentGranted: true,
    audience: "user",
    essential: input.essential,
    label: "compliance",
  });
  if (result.ok) return "sent";
  if (result.skipped) return "skipped";
  return "failed";
}

export async function sqlClient(): Promise<Sql> {
  return getSql();
}

/**
 * Who gets a compliance reminder: the owners and managers who handle documents
 * at this centre, each in their own language. The listing contact email is a
 * fallback only when no account can be found.
 */
export async function complianceRecipients(
  sql: Sql,
  centre: { id: string; province?: string | null; contact_email: string | null },
): Promise<Array<{ email: string; locale: "en" | "fr" }>> {
  const { listCentreRecipients } = await import("@/lib/server/thread-access");
  const people = await listCentreRecipients(sql, centre.id, { area: "documents", need: "edit" }).catch(() => []);
  const out = people.filter((p) => p.email).map((p) => ({ email: p.email, locale: p.locale }));
  const contact = (centre.contact_email || "").trim();
  if (!out.length && contact) {
    out.push({ email: contact, locale: String(centre.province || "").toUpperCase() === "QC" ? "fr" : "en" });
  }
  return out;
}
