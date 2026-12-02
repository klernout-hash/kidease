import { getSql } from "@/lib/db";
import { resendCampaignTags } from "@/lib/email-suppressions";
import { nid } from "@/lib/utils";
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  accountNotifyRows,
  accountNotifyText,
  accountNotifyTitle,
  accountRoleFromKind,
  accountSmsBody,
  adminAccountDeepLink,
  isAccountEventKind,
  serializeAccountEventDetail,
  summarizeAuthMethods,
  type AccountNotifyInput,
  type AccountNotifyRole,
} from "@/lib/account-notify";
import {
  afterEnrollmentAdminNotify,
  afterPublicAdminNotify,
  actorConfirmationReplyTo,
  actorConfirmationText,
  ACTOR_CONFIRM_SUBJECT,
  resolveMailReplyTo,
  sendMailThenPersist,
} from "@/lib/server/notify-mail";
import { sendSms } from "@/lib/server/sms";
import { SUPPORT_INBOX_EMAIL } from "@/lib/support";
import { transactionalMailFrom } from "@/lib/mail-from";
import { brandedNotice } from "@/lib/email-layout";
import { isAdminOnlyListing } from "@/lib/listing-visibility";
import { testListingMailAllowed } from "@/lib/test-listing-mail";
import { mailPreheaderHtml } from "@/lib/mail-copy";
import { dayKeyInTimeZone, formatInTimeZone } from "@/lib/family-time";
import { gateOutboundEmail } from "@/lib/server/outbound-gate";
import { mailStubLogArgs } from "@/lib/log-redact";

/** Owner / admin notify. Support cases route through support@kidease.ca on the desk — not this address. */
export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "kyle@kidease.ca").trim();

function adminSmsNumber(): string {
  return (process.env.ADMIN_SMS || process.env.SUPPORT_ALERT_PHONE || "").replace(/[^\d+]/g, "");
}
const SMS_KINDS = new Set<PlatformKind>(["chat", "contact", "enroll", "spot_request", "account", "signup", "claim"]);

export type PlatformKind =
  | "account"
  | "claim"
  | "signup"
  | "listing"
  | "spot_request"
  | "payment"
  | "promo"
  | "contact"
  | "support"
  | "enroll"
  | "chat"
  | "review"
  | "tour_request"
  | "waitlist_request"
  | "lead_request"
  | "reply_sla";

export type ProviderJoinKind = "claim" | "signup" | "listing";

export type PlatformEvent = {
  kind: PlatformKind;
  title?: string;
  daycareName?: string;
  address?: string;
  city?: string;
  province?: string;
  slug?: string;
  actorName?: string | null;
  actorEmail?: string | null;
  actorPhone?: string | null;
  authMethod?: string | null;
  actorRole?: AccountNotifyRole;
  detail?: string;
  /**
   * "digest": record the event for the daily admin digest only. No admin email,
   * no on-call SMS, no actor confirmation. Used for per-message events (the
   * blueprint: admin is not notified per message).
   */
  delivery?: "realtime" | "digest";
  /** Overrides the stored link (used as a dedupe marker for SLA flags). */
  listingUrl?: string;
};

export type LookupUser = {
  email: string | null;
  name: string | null;
  emailVerified: boolean;
  phone: string | null;
  city: string | null;
  authMethods: string[];
};

export type ProviderJoinPayload = {
  kind: ProviderJoinKind;
  daycareName?: string;
  address?: string;
  city?: string;
  province?: string;
  slug?: string;
  providerName?: string | null;
  providerEmail?: string | null;
};

/** The recipient's saved language for mail ("fr" or "en"). Unknown addresses get English. */
async function recipientMailLocale(email: string): Promise<"en" | "fr"> {
  try {
    const sql = await getSql();
    const rows = await sql.query<{ locale: string | null }>(
      `select p.locale from "user" u join profiles p on p.user_id = u.id where lower(u.email) = lower($1) limit 1`,
      [email.trim()],
    );
    return String(rows[0]?.locale || "").toLowerCase().startsWith("fr") ? "fr" : "en";
  } catch {
    return "en";
  }
}

function appOrigin() {
  return process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://kidease.ca";
}

export async function lookupUser(userId: string): Promise<LookupUser> {
  const sql = await getSql();
  const rows = await sql
    .query<{ email: string | null; name: string | null; emailVerified: boolean | null }>(
      `select email, name, "emailVerified" from "user" where id = $1 limit 1`,
      [userId],
    )
    .catch(() => [] as { email: string | null; name: string | null; emailVerified: boolean | null }[]);
  const profiles = await sql
    .query<{ display_name: string | null; phone: string | null; city: string | null }>(
      `select display_name, phone, city from profiles where user_id = $1 limit 1`,
      [userId],
    )
    .catch(() => [] as { display_name: string | null; phone: string | null; city: string | null }[]);
  const accounts = await sql
    .query<{ providerId: string | null }>(`select "providerId" from "account" where "userId" = $1`, [userId])
    .catch(() => [] as { providerId: string | null }[]);
  const display = (profiles[0]?.display_name || "").trim();
  const authName = (rows[0]?.name || "").trim();
  return {
    email: rows[0]?.email ?? null,
    name: display || authName || null,
    emailVerified: Boolean(rows[0]?.emailVerified),
    phone: profiles[0]?.phone?.trim() || null,
    city: profiles[0]?.city?.trim() || null,
    authMethods: accounts.map((a) => a.providerId).filter((id): id is string => Boolean(id)),
  };
}

async function lookupProviderPlace(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ name: string | null; city: string | null; province: string | null }>`
    select d.name, d.city, d.province
    from provider_daycares p
    join daycares d on d.id = p.daycare_id
    where p.user_id = ${userId}
    order by d.created_at desc
    limit 1
  `.catch(() => []);
  return rows[0] ?? null;
}

function listingUrl(slug?: string) {
  const origin = appOrigin();
  if (slug) return `${origin}/daycare/${slug}`;
  return `${origin}/admin`;
}

function eventLink(p: PlatformEvent) {
  if (p.listingUrl) return p.listingUrl;
  const role = p.actorRole || accountRoleFromKind(p.kind);
  if (role && isAccountEventKind(p.kind)) return adminAccountDeepLink(appOrigin(), role);
  return listingUrl(p.slug);
}

function accountInputFromEvent(p: PlatformEvent): AccountNotifyInput {
  const role = p.actorRole || accountRoleFromKind(p.kind) || "parent";
  return {
    role,
    name: p.actorName,
    email: p.actorEmail,
    phone: p.actorPhone,
    city: p.city,
    province: p.province,
    authMethod: p.authMethod,
    daycareName: p.daycareName,
  };
}

function whenClock() {
  return formatInTimeZone(new Date(), null);
}

function defaultTitle(kind: PlatformKind) {
  switch (kind) {
    case "account":
      return "New parent account";
    case "claim":
      return "New daycare listing claimed";
    case "listing":
      return "New daycare listing created";
    case "signup":
      return "New daycare provider account";
    case "spot_request":
      return "New spot request";
    case "payment":
      return "Payment received";
    case "promo":
      return "Priority listing purchased";
    case "contact":
      return "New contact form message";
    case "support":
      return "New support message";
    case "enroll":
      return "Daycare enrol request";
    case "chat":
      return "Live Chat message";
    case "review":
      return "Parent review waiting";
    case "tour_request":
      return "New tour request";
    case "waitlist_request":
      return "New waitlist request";
    case "lead_request":
      return "Lead request update";
    default:
      return "KidEase update";
  }
}

const KIND_LABEL: Record<string, string> = {
  account: "New accounts",
  claim: "Listings claimed",
  signup: "Provider accounts",
  listing: "Listings created",
  spot_request: "Spot requests",
  payment: "Payments",
  promo: "Priority listings",
  contact: "Contact messages",
  support: "Support messages",
  enroll: "Daycare enrolments",
  chat: "Live Chat",
  review: "Parent reviews",
  tour_request: "Tour requests",
  waitlist_request: "Waitlist requests",
  lead_request: "Lead updates",
};

function digestDay() {
  return dayKeyInTimeZone(new Date(), "UTC");
}

function digestClock(iso: string) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  return formatInTimeZone(when, null);
}

function digestCopy(
  day: string,
  rows: Array<{
    kind: string;
    daycare_name: string | null;
    provider_name: string | null;
    provider_email: string | null;
    address: string | null;
    city: string | null;
    slug: string | null;
    created_at: string;
  }>,
) {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  const summary = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${KIND_LABEL[k] || k}: ${n}`)
    .join("\n");
  const lines = rows.map((r) => {
    const who = [r.provider_name, r.provider_email].filter(Boolean).join(" · ") || "—";
    const place = [r.daycare_name, r.city].filter(Boolean).join(" · ") || r.address || "—";
    const when = digestClock(r.created_at);
    return `• ${KIND_LABEL[r.kind] || r.kind}: ${place} (${who}) at ${when}`;
  });
  const title = `KidEase daily digest: ${day}`;
  const admin = `${appOrigin()}/admin`;
  const text = [
    title,
    `${rows.length} event${rows.length === 1 ? "" : "s"} in the last 24 hours.`,
    "",
    summary,
    "",
    lines.join("\n"),
    "",
    `Admin: ${admin}`,
  ].join("\n");
  const htmlSummary = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(
      ([k, n]) =>
        `<td style="padding:10px 12px;border:1px solid #e3ddd3;"><strong>${esc(KIND_LABEL[k] || k)}</strong><br/>${n}</td>`,
    )
    .join("");
  const htmlItems = rows
    .map((r) => {
      const who = [r.provider_name, r.provider_email].filter(Boolean).join(" · ") || "—";
      const place = [r.daycare_name, r.city].filter(Boolean).join(" · ") || r.address || "—";
      const when = digestClock(r.created_at);
      return `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e3ddd3;vertical-align:top;width:38%;">${esc(KIND_LABEL[r.kind] || r.kind)}<br/><span style="color:#5c6578;font-size:12px;">${esc(when)}</span></td>
        <td style="padding:10px 0;border-bottom:1px solid #e3ddd3;">${esc(place)}<br/><span style="color:#5c6578;font-size:12px;">${esc(who)}</span></td>
      </tr>`;
    })
    .join("");
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px 28px 8px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:24px;line-height:1.2;">Daily digest</h1>
      <p style="margin:8px 0 0;color:#5c6578;">${esc(day)} · ${rows.length} event${rows.length === 1 ? "" : "s"} · last 24 hours</p>
    </td></tr>
    <tr><td style="padding:16px 28px 8px;">
      <table width="100%" cellpadding="0" cellspacing="0"><tr>${htmlSummary}</tr></table>
    </td></tr>
    <tr><td style="padding:8px 28px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0">${htmlItems}</table>
      <p style="margin:24px 0 0;">
        <a href="${admin}" style="display:inline-block;background:#1a3790;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;">Open admin</a>
      </p>
    </td></tr>
  </table>
</body></html>`;
  const branded = brandedNotice({
    heading: "Daily digest",
    preheader: `${day} · ${rows.length} events in the last 24 hours`,
    text: [`${rows.length} event${rows.length === 1 ? "" : "s"} in the last 24 hours.`, summary, lines.join("\n")].join("\n\n"),
    cta: { label: "Open admin", href: admin },
    reason: "You get this because you manage KidEase.",
  });
  return { title, text, html, branded };
}

async function ensureDigestTable() {
  if (!import.meta.env.SSR) return;
  const { ensureDigestSends } = await import("./runtime-schema");
  await ensureDigestSends();
}

export async function sendDailyDigest() {
  await ensureEventsTable();
  await ensureDigestTable();
  const sql = await getSql();
  const day = digestDay();
  const already = await sql<{ day: string }>`select day from digest_sends where day = ${day}`.catch(
    () => [] as { day: string }[],
  );
  if (already[0]) return { ok: true as const, skipped: true as const, day, reason: "already-sent" };

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const rows = await sql<{
    kind: string;
    daycare_name: string | null;
    provider_name: string | null;
    provider_email: string | null;
    address: string | null;
    city: string | null;
    slug: string | null;
    created_at: string;
  }>`
    select kind, daycare_name, provider_name, provider_email, address, city, slug, created_at
    from platform_events
    where created_at >= ${since}
    order by created_at desc
    limit 200
  `.catch(() => []);

  if (!rows.length) {
    await sql`insert into digest_sends (day, event_count, email_status) values (${day}, 0, ${"empty"})`.catch(
      () => undefined,
    );
    return { ok: true as const, skipped: true as const, empty: true as const, day };
  }

  const { title, text, html, branded } = digestCopy(day, rows);
  let status = "queued";
  let error: string | null = null;
  try {
    status = await deliverEmail(title, text, html, ADMIN_EMAIL, undefined, { branded });
  } catch (err) {
    status = "failed";
    error = err instanceof Error ? err.message : "send failed";
    console.error("[kidease-digest]", error);
  }
  await sql`insert into digest_sends (day, event_count, email_status) values (${day}, ${rows.length}, ${status})`.catch(
    () => undefined,
  );
  return { ok: true as const, day, count: rows.length, status, error };
}

function emailCopy(p: PlatformEvent) {
  const when = whenClock();
  const title = p.title || defaultTitle(p.kind);
  const link = eventLink(p);
  const account = isAccountEventKind(p.kind);
  const rows: Array<[string, string]> = account
    ? accountNotifyRows(accountInputFromEvent(p), when)
    : [
        ["Who", [p.actorName, p.actorEmail].filter(Boolean).join(" · ") || "—"],
        ["Daycare", p.daycareName || "—"],
        ["Location", [p.address, p.city, p.province].filter(Boolean).join(", ") || "—"],
        ["When", when],
      ];
  if (p.detail && !account) rows.push(["Details", p.detail]);
  const text = account
    ? accountNotifyText(accountInputFromEvent(p), when, link)
    : [title, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", `Open: ${link}`].join("\n");
  const htmlRows = rows
    .map(
      ([k, v]) =>
        `<p style="margin:16px 0 0;"><strong>${esc(k)}</strong><br/>${esc(v).replace(/\n/g, "<br/>")}</p>`,
    )
    .join("");
  const cta = account ? "Open Admin" : "Open KidEase";
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  ${mailPreheaderHtml(title)}
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px 28px 8px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:24px;line-height:1.2;">${esc(title)}</h1>
    </td></tr>
    <tr><td style="padding:8px 28px 28px;">
      ${htmlRows}
      <p style="margin:24px 0 0;">
        <a href="${esc(link)}" style="display:inline-block;background:#1a3790;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;">${esc(cta)}</a>
      </p>
    </td></tr>
  </table>
</body></html>`;
  return { title, text, html };
}

function esc(s: string) {
  return [...s]
    .map((ch) => {
      if (ch === "&") return "&#38;";
      if (ch === "<") return "&#60;";
      if (ch === ">") return "&#62;";
      if (ch === '"') return "&#34;";
      if (ch === "'") return "&#39;";
      return ch;
    })
    .join("");
}

async function deliverEmail(
  subject: string,
  text: string,
  html: string,
  to = ADMIN_EMAIL,
  replyTo?: string,
  opts?: {
    branded?: import("@/lib/email-layout").BrandedEmailInput;
    aboutTestListing?: boolean;
    unsubscribeUrl?: string;
  },
) {
  if (opts?.aboutTestListing && !testListingMailAllowed(to, process.env.QA_SEND_ALLOWLIST)) {
    console.info("[kidease-mail] skipped test listing", subject);
    return "logged";
  }
  const { prepareMailBody } = await import("@/lib/transactional-mail");
  const prepared = await prepareMailBody({
    purpose: "customer_alert",
    to,
    subject,
    text,
    html,
    replyTo,
    unsubscribeUrl: opts?.unsubscribeUrl,
    branded: opts?.branded,
  });
  text = prepared.text;
  html = prepared.html;
  const gated = await gateOutboundEmail({ to, subject, label: "notify" });
  if (!gated.allow) return "logged";
  to = gated.to;
  subject = gated.subject;
  const headers = Object.keys(prepared.headers).length ? prepared.headers : undefined;
  const reply = resolveMailReplyTo(replyTo, ADMIN_EMAIL);
  const resend = process.env.RESEND_API_KEY?.trim();
  if (resend) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: transactionalMailFrom(),
        to: [to],
        reply_to: reply,
        subject,
        text,
        html,
        ...(headers ? { headers } : {}),
        tags: resendCampaignTags("admin-notify"),
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
    return "sent";
  }
  const sendgrid = process.env.SENDGRID_API_KEY?.trim();
  if (sendgrid) {
    const fromMatch = transactionalMailFrom().match(/^(.*)<([^>]+)>$/);
    const fromName = fromMatch?.[1]?.replace(/"/g, "").trim() || "KidEase";
    const fromEmail = fromMatch?.[2]?.trim() || ADMIN_EMAIL;
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${sendgrid}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: fromEmail, name: fromName },
        reply_to: { email: reply },
        subject,
        ...(headers ? { headers } : {}),
        content: [
          { type: "text/plain", value: text },
          { type: "text/html", value: html },
        ],
      }),
    });
    if (!res.ok) throw new Error(`SendGrid ${res.status}: ${await res.text()}`);
    return "sent";
  }
  console.info("[kidease-mail]", ...mailStubLogArgs({ to, subject, text, replyTo: reply }));
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Email is not configured (missing RESEND_API_KEY or SENDGRID_API_KEY)");
  }
  return "logged";
}

function thanksEmailCopy(subject: string, text: string) {
  const paragraphs = text
    .split("\n\n")
    .map((p) => `<p style="margin:16px 0 0;">${esc(p)}</p>`)
    .join("");
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      ${paragraphs}
    </td></tr>
  </table>
</body></html>`;
  return { title: subject, text, html };
}

/** Immediate parent/provider confirmation. Reply-To is the Support inbox. */
async function sendActorConfirmation(kind: string, to: string) {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return;
  const { title, text, html } = thanksEmailCopy(ACTOR_CONFIRM_SUBJECT, actorConfirmationText(kind));
  const { actorConfirmationEmail } = await import("@/lib/notification-templates");
  const mail = actorConfirmationEmail({ locale: await recipientMailLocale(to), kind });
  await deliverEmail(mail.subject || title, mail.text || text, html, to, actorConfirmationReplyTo(SUPPORT_INBOX_EMAIL), {
    branded: mail.branded,
  });
}

async function sendVisitorAutoReply(to: string, name: string, locale: "en" | "fr" = "en") {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return;
  const { contactAutoReplyEmail } = await import("@/lib/notification-templates");
  const { renderBrandedEmail, renderBrandedText } = await import("@/lib/email-layout");
  const mail = contactAutoReplyEmail({ locale, name });
  await deliverEmail(mail.subject, renderBrandedText(mail.branded), renderBrandedEmail(mail.branded), to, SUPPORT_INBOX_EMAIL, {
    branded: mail.branded,
  });
}

/** Parallel to email. sendSms no-ops when FEATURE_SMS is off or Twilio env is missing. */
async function deliverSms(kind: PlatformKind, title: string, detail?: string, bodyOverride?: string) {
  if (!SMS_KINDS.has(kind)) return "skip";
  const snippet = (detail || title).replace(/\s+/g, " ").slice(0, 120);
  const body =
    (bodyOverride || "").trim() ||
    `KidEase ${kind === "chat" ? "Live Chat" : title}: ${snippet}`;
  const to = adminSmsNumber();
  if (!to) {
    console.info("[kidease-sms] admin_sms_unconfigured");
    return "skip";
  }
  const result = await sendSms({ to, body, audience: "internal" });
  if (result.ok) return "sent";
  if (result.skipped) {
    console.info("[kidease-sms]", result.error);
    return "skip";
  }
  throw new Error(result.error);
}

async function ensureEventsTable() {
  if (!import.meta.env.SSR) return;
  const { ensurePlatformEvents } = await import("./runtime-schema");
  await ensurePlatformEvents();
}

export async function notifyPlatform(p: PlatformEvent) {
  const account = isAccountEventKind(p.kind);
  const role = p.actorRole || accountRoleFromKind(p.kind) || undefined;
  const filled: PlatformEvent = {
    ...p,
    title: p.title || (account && role ? accountNotifyTitle(role) : p.title),
    actorRole: role,
    authMethod: p.authMethod,
  };
  const { title, text, html } = emailCopy(filled);
  await ensureEventsTable();
  const sql = await getSql();
  const id = nid("ev");
  if (p.delivery === "digest") {
    await sql
      .query(
        `insert into platform_events (
      id, kind, daycare_name, slug, listing_url, email_to, email_status, detail
    ) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, filled.kind, filled.daycareName ?? null, filled.slug ?? null, eventLink(filled), ADMIN_EMAIL, "digest", filled.detail ?? null],
      )
      .catch((e) => console.error("[platform_events]", e instanceof Error ? e.message : "insert failed"));
    return { id, status: "digest", error: null };
  }
  const persistDetail = account
    ? serializeAccountEventDetail({
        role,
        phone: filled.actorPhone,
        authMethod: filled.authMethod,
      })
    : (filled.detail ?? null);
  const { status, error } = await sendMailThenPersist({
    send: () =>
      deliverEmail(title, text, html, ADMIN_EMAIL, filled.actorEmail ?? undefined, {
        aboutTestListing: !account && isAdminOnlyListing({ name: filled.daycareName, slug: filled.slug }),
        branded: brandedNotice({ heading: title, text }),
      }),
    persist: async ({ status, error }) => {
      await sql.query(
        `insert into platform_events (
      id, kind, daycare_name, address, city, province, slug,
      provider_name, provider_email, listing_url, email_to, email_status, email_error, detail
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          id,
          filled.kind,
          filled.daycareName ?? null,
          filled.address ?? (account ? null : filled.detail ?? null),
          filled.city ?? null,
          filled.province ?? null,
          filled.slug ?? null,
          filled.actorName ?? null,
          filled.actorEmail ?? null,
          eventLink(filled),
          ADMIN_EMAIL,
          status,
          error,
          persistDetail,
        ],
      );
    },
    onMailError: (msg) => console.error("[kidease-mail]", msg),
    onPersistError: (e) => console.error("[platform_events]", e),
  });
  try {
    const sms = account ? accountSmsBody(accountInputFromEvent(filled)) : undefined;
    await deliverSms(filled.kind, title, filled.detail, sms);
  } catch (err) {
    console.error("[kidease-sms]", err instanceof Error ? err.message : err);
  }
  const actorEmail = (p.actorEmail ?? "").trim();
  await afterEnrollmentAdminNotify({
    kind: p.kind,
    adminStatus: status,
    actorEmail,
    sendConfirmation: () => sendActorConfirmation(p.kind, actorEmail),
    onConfirmationError: (err) => {
      console.error("[kidease-confirm] confirmation failed", err);
    },
  });
  return { id, status, error };
}

export async function notifyAccountCreated(p: {
  name?: string | null;
  email?: string | null;
  role?: "parent" | "provider";
  phone?: string | null;
  city?: string | null;
  province?: string | null;
  authMethod?: string | null;
  daycareName?: string | null;
}) {
  const role: AccountNotifyRole = p.role === "provider" ? "provider" : "parent";
  return notifyPlatform({
    kind: role === "provider" ? "signup" : "account",
    title: accountNotifyTitle(role),
    actorName: p.name,
    actorEmail: p.email,
    actorPhone: p.phone,
    city: p.city ?? undefined,
    province: p.province ?? undefined,
    authMethod: p.authMethod,
    actorRole: role,
    daycareName: p.daycareName ?? undefined,
  });
}

export async function notifyNewAccountFromUser(userId: string, role: AccountNotifyRole) {
  const actor = await lookupUser(userId);
  const place = role === "provider" ? await lookupProviderPlace(userId) : null;
  return notifyAccountCreated({
    role,
    name: actor.name,
    email: actor.email,
    phone: actor.phone,
    city: actor.city || place?.city,
    province: place?.province,
    authMethod: summarizeAuthMethods(actor.authMethods),
    daycareName: place?.name,
  });
}

export async function notifyProviderJoined(p: ProviderJoinPayload) {
  const centre = (p.daycareName || "").trim();
  return notifyPlatform({
    kind: p.kind,
    title: p.kind === "listing" && centre ? `New listing: ${centre}` : undefined,
    daycareName: p.daycareName,
    address: p.address,
    city: p.city,
    province: p.province,
    slug: p.slug,
    actorName: p.providerName,
    actorEmail: p.providerEmail,
    actorRole: p.kind === "signup" ? "provider" : undefined,
  });
}

/**
 * Parent or centre notice for a thread / tour update.
 * Uses Resend/SendGrid when wired; otherwise logs (same as bills).
 */
export async function notifyThreadParty(p: {
  to?: string | null;
  name?: string | null;
  subject: string;
  preview: string;
  previewFr?: string | null;
  preheader?: string | null;
  threadUrl: string;
  daycareName: string;
  aboutTestListing?: boolean;
  /** Recipient's language for the greeting and button. French has its own; others use English. */
  locale?: string | null;
}) {
  const to = (p.to || "").trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    console.info("[kidease-thread] no recipient email — in-app notice only", p.daycareName, p.subject);
    return { status: "skipped" as const };
  }
  const fr = String(p.locale || "").toLowerCase().startsWith("fr");
  const chrome = fr
    ? { hi: "Bonjour", there: "", open: "Ouvrir la conversation", bye: "À bientôt," }
    : { hi: "Hi", there: "there", open: "Open thread", bye: "Talk soon," };
  const who = (p.name || chrome.there).split(" ")[0] || chrome.there;
  const greet = who ? `${chrome.hi} ${who},` : `${chrome.hi},`;
  const french = (p.previewFr || "").trim();
  const text = [
    greet,
    "",
    p.preview,
    ...(french && !fr ? ["", french] : []),
    "",
    `${chrome.open}: ${p.threadUrl}`,
    "",
    chrome.bye,
    "KidEase",
  ].join("\n");
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  ${mailPreheaderHtml(p.preheader || p.preview)}
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:24px;line-height:1.2;">${esc(p.subject)}</h1>
      <p style="margin:16px 0 0;">${esc(greet)}</p>
      <p style="margin:16px 0 0;">${esc(p.preview)}</p>
      ${french && !fr ? `<p style="margin:12px 0 0;">${esc(french)}</p>` : ""}
      <p style="margin:24px 0 0;">
        <a href="${esc(p.threadUrl)}" style="display:inline-block;background:#1a3790;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;">${esc(chrome.open)}</a>
      </p>
    </td></tr>
  </table>
</body></html>`;
  try {
    const status = await deliverEmail(p.subject, text, html, to, ADMIN_EMAIL, {
      aboutTestListing: p.aboutTestListing === true || isAdminOnlyListing({ name: p.daycareName }),
      branded: brandedNotice({
        heading: p.subject,
        text,
        cta: /^https:\/\//i.test(p.threadUrl) ? { label: chrome.open, href: p.threadUrl } : undefined,
      }),
    });
    return { status };
  } catch (err) {
    console.error("[kidease-thread] mail failed", err);
    return { status: "failed" as const };
  }
}

/**
 * Parent notice when a centre Sends a bill. Uses Resend/SendGrid when wired; otherwise logs.
 * Recipient's own language (EN/FR), due date in local Canadian time with the
 * zone, signed by the KidEase team.
 */
export async function notifyParentBill(p: {
  to?: string | null;
  parentName?: string | null;
  daycareName: string;
  amountLabel: string;
  period: string;
  dueAt?: string | null;
  payUrl: string;
  locale?: "en" | "fr";
  timeZone?: string | null;
}) {
  const to = (p.to || "").trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    console.info("[kidease-bill] no parent email — in-app notice only", p.daycareName, p.amountLabel);
    return { status: "skipped" as const };
  }
  const { billMailCopy } = await import("@/lib/bill-mail-copy");
  const letter = billMailCopy({
    locale: p.locale === "fr" ? "fr" : "en",
    parentName: p.parentName,
    daycareName: p.daycareName,
    amountLabel: p.amountLabel,
    period: p.period,
    dueAt: p.dueAt,
    timeZone: p.timeZone,
    payUrl: p.payUrl,
  });
  const title = letter.subject;
  const text = letter.text;
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:24px;line-height:1.2;">${esc(letter.subject)}</h1>
      <p style="margin:16px 0 0;">${esc(letter.greeting)}</p>
      <p style="margin:16px 0 0;">${esc(letter.body)}${letter.due ? ` ${esc(letter.due)}` : ""}</p>
      <p style="margin:24px 0 0;">
        <a href="${esc(p.payUrl)}" style="display:inline-block;background:#1a3790;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;">${esc(letter.cta)}</a>
      </p>
      <p style="margin:24px 0 0;">${esc(letter.signoff)}</p>
    </td></tr>
  </table>
</body></html>`;
  try {
    const status = await deliverEmail(title, text, html, to, ADMIN_EMAIL, {
      aboutTestListing: isAdminOnlyListing({ name: p.daycareName }),
      branded: brandedNotice({
        heading: title,
        text: [letter.greeting, "", `${letter.body}${letter.due ? ` ${letter.due}` : ""}`, "", letter.payLine].join("\n"),
        signoff: letter.signoff,
        locale: p.locale === "fr" ? "fr" : "en",
        cta: /^https:\/\//i.test(p.payUrl) ? { label: letter.cta, href: p.payUrl } : undefined,
      }),
    });
    return { status };
  } catch (err) {
    console.error("[kidease-bill] parent mail failed", err);
    return { status: "failed" as const };
  }
}

/** Bill payment state notice (failed / confirm with your bank). Same mail path as notifyParentBill. */
export async function notifyParentBillState(p: {
  to?: string | null;
  title: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  daycareName: string;
}) {
  const to = (p.to || "").trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { status: "skipped" as const };
  const text = [p.body, "", "KidEase"].join("\n");
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:24px;line-height:1.2;">${esc(p.title)}</h1>
      <p style="margin:16px 0 0;">${esc(p.body)}</p>
      <p style="margin:24px 0 0;">
        <a href="${esc(p.ctaUrl)}" style="display:inline-block;background:#1a3790;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;">${esc(p.ctaLabel)}</a>
      </p>
    </td></tr>
  </table>
</body></html>`;
  try {
    const status = await deliverEmail(p.title, text, html, to, ADMIN_EMAIL, {
      aboutTestListing: isAdminOnlyListing({ name: p.daycareName }),
      // The layout signs as the KidEase team, so the branded body is the message alone.
      branded: brandedNotice({
        heading: p.title,
        text: p.body,
        cta: /^https:\/\//i.test(p.ctaUrl) ? { label: p.ctaLabel, href: p.ctaUrl } : undefined,
      }),
    });
    return { status };
  } catch (err) {
    console.error("[kidease-bill] payment state mail failed", err);
    return { status: "failed" as const };
  }
}

export const submitPublicMessage = createServerFn({ method: "POST" })
  .validator((input: {
    kind: "contact" | "support" | "enroll";
    name: string;
    email: string;
    subject?: string;
    body: string;
    centre?: string;
    phone?: string;
    city?: string;
    turnstileToken?: string;
    intent?: string;
    /** Which page sent it, for the GoHighLevel form tag. */
    form?: "contact" | "help" | "report";
    /** Page language, for the visitor's acknowledgement email. */
    locale?: string;
  }) => {
    const name = input.name.trim();
    const email = input.email.trim();
    const body = input.body.trim();
    if (!name || !email || !body) throw new Error("Missing fields");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email");
    return {
      kind: input.kind,
      name: name.slice(0, 120),
      email: email.slice(0, 200),
      subject: (input.subject || "").trim().slice(0, 160),
      body: body.slice(0, 4000),
      centre: (input.centre || "").trim().slice(0, 160),
      phone: (input.phone || "").trim().slice(0, 40),
      city: (input.city || "").trim().slice(0, 80),
      turnstileToken: String(input.turnstileToken || ""),
      intent: input.intent === "job-interest" ? ("job-interest" as const) : undefined,
      form: input.form === "report" || input.form === "help" || input.form === "contact" ? input.form : undefined,
      locale: input.locale === "fr" ? ("fr" as const) : ("en" as const),
    };
  })
  .handler(async ({ data }) => {
    if (data.intent === "job-interest") {
      const { assertRuntimeSwitch } = await import("@/lib/runtime-switches");
      assertRuntimeSwitch("FEATURE_JOB_INTEREST");
    }
    const { assertTurnstileToken } = await import("@/lib/server/turnstile");
    await assertTurnstileToken(data.turnstileToken);
    const title =
      data.kind === "enroll"
        ? `Enrol now: ${data.centre || data.name}`
        : data.kind === "contact"
          ? `Contact: ${data.subject || "Message"}`
          : "New support message";
    const result = await notifyPlatform({
      kind: data.kind,
      title,
      actorName: data.name,
      actorEmail: data.email,
      daycareName: data.centre || undefined,
      city: data.city || undefined,
      detail: [data.centre && `Centre: ${data.centre}`, data.city && `City: ${data.city}`, data.phone && `Phone: ${data.phone}`, data.subject, data.body]
        .filter(Boolean)
        .join("\n"),
    });
    // KidEase's own CRM. The admin notice above still goes out. Never a centre CRM.
    const { publicMessageForm } = await import("@/lib/ghl-form-lead");
    const ghlForm = publicMessageForm({ kind: data.kind, form: data.form });
    if (ghlForm) {
      const { captureFormLead } = await import("@/lib/server/ghl-form-lead");
      await captureFormLead({
        form: ghlForm,
        email: data.email,
        name: data.name,
        phone: data.phone,
        company: data.centre,
        // GHL is the company CRM only: never the visitor's own typed words.
        subject: data.kind === "contact" ? "Contact form" : title,
      });
    }
    return afterPublicAdminNotify({
      adminStatus: result.status,
      adminError: result.error,
      sendAutoReply: async () => {
        if (data.kind === "contact" || data.kind === "support") {
          await sendVisitorAutoReply(data.email, data.name, data.locale);
        }
      },
      onAutoReplyError: (err) =>
        console.error("[kidease-contact] auto-reply failed", err),
    });
  });

export const listPlatformEvents = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { requireAdmin } = await import("@/lib/server/roles");
    await requireAdmin(context.userId);
    await ensureEventsTable();
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      kind: string;
      daycare_name: string | null;
      address: string | null;
      city: string | null;
      province: string | null;
      slug: string | null;
      provider_name: string | null;
      provider_email: string | null;
      listing_url: string | null;
      email_status: string;
      detail: string | null;
      created_at: string;
      profile_role: string | null;
    }>`
      select e.id, e.kind, e.daycare_name, e.address, e.city, e.province, e.slug,
             e.provider_name, e.provider_email, e.listing_url, e.email_status, e.detail, e.created_at,
             p.role as profile_role
      from platform_events e
      left join lateral (
        select pr.role
        from "user" u
        join profiles pr on pr.user_id = u.id
        where e.provider_email is not null
          and lower(u.email) = lower(e.provider_email)
        limit 1
      ) p on true
      order by e.created_at desc
      limit 100
    `.catch(() => []);
    return rows;
  });
