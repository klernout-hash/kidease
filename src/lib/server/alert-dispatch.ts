/**
 * Category prefs, quiet-hours queue, native push, and email fallback.
 * FEATURE_PUSH still gates the device send. Billing never sends while
 * SUBSCRIPTIONS_ENABLED is off. Web subscriptions are stored for later
 * delivery. This file does not invent seats, fees, or police checks.
 */

import { customerAlertCutoffMs } from "@/lib/customer-alert-policy";
import { getSql } from "@/lib/db";
import { nid } from "@/lib/utils";
import { subscriptionsEnabled } from "@/lib/features";
import { pushArmed } from "@/lib/channel-readiness";
import { pushLive } from "@/lib/push";
import { isAllowedWebPushEndpoint } from "@/lib/web-push";
import {
  ALERT_CATEGORIES,
  alertEmailLetter,
  alertPushCopy,
  alertQuietNow,
  decideCustomerAlert,
  isAlertCategory,
  isCriticalAlert,
  nextAlertSendAt,
  normalizeAlertLocale,
  prefEnabled,
  safeAlertHref,
  type AlertCategory,
  type AlertLocale,
  type AlertPrefMap,
  type AlertVars,
} from "@/lib/alert-push";
import {
  ALERT_UNSUB_TTL_MS,
  signAlertUnsubToken,
  verifyAlertUnsubToken,
} from "@/lib/alert-push-token";
import { sendPushNotification } from "@/lib/server/push.server";
import { tierForCategory, type Tier } from "@/lib/notification-routing";

/** Family bills (a centre billing a parent) use this dedupe prefix; they are not the KidEase subscription. */
export const FAMILY_BILL_DEDUPE_PREFIX = "bill:";

function billScopeFor(category: string, dedupeKey: string | null | undefined, explicit?: "subscription" | "family_bill") {
  if (explicit) return explicit;
  if (category === "billing" && String(dedupeKey || "").startsWith(FAMILY_BILL_DEDUPE_PREFIX)) return "family_bill" as const;
  return "subscription" as const;
}

type Sql = Awaited<ReturnType<typeof getSql>>;

export async function writeFamilyTimeZone(userId: string, timeZone: string): Promise<void> {
  const sql = await getSql();
  await sql`update profiles set time_zone = ${timeZone} where user_id = ${userId}`.catch(
    () => undefined,
  );
}

export async function readFamilyTimeZone(
  sql: Sql,
  userId: string,
  strict = false,
): Promise<string | null> {
  const rows = await sql<{ time_zone: string | null }>`
    select time_zone from profiles where user_id = ${userId} limit 1
  `.catch((error) => {
    if (strict) throw error;
    return [] as Array<{ time_zone: string | null }>;
  });
  const zone = (rows[0]?.time_zone || "").trim();
  return zone || null;
}

const ENSURE_SQL = `
create table if not exists notification_prefs (
  user_id text not null,
  category text not null,
  enabled int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);
create table if not exists notification_outbox (
  id text primary key,
  user_id text not null,
  category text not null,
  locale text not null default 'en',
  title text not null,
  body text not null,
  href text not null,
  dedupe_key text not null,
  critical int not null default 0,
  email_fallback int not null default 0,
  send_after timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists notification_outbox_user_dedupe
  on notification_outbox (user_id, dedupe_key);
create table if not exists web_push_subscriptions (
  id text primary key,
  user_id text not null,
  endpoint text not null,
  p256dh text not null,
  auth_key text not null,
  locale text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create unique index if not exists web_push_subscriptions_endpoint_uidx
  on web_push_subscriptions (endpoint);
`;

export type AlertDispatchResult = {
  status: "skipped" | "held" | "delivered";
  reason?: string;
  pushed: boolean;
  emailed: boolean;
  /** Present on isolated dispatches; fixed labels never contain recipient data. */
  errors?: string[];
};

type OutboxRow = {
  id: string;
  user_id: string;
  category: string;
  dedupe_key?: string | null;
  locale: string;
  title: string;
  body: string;
  href: string;
  critical: number | boolean;
  email_fallback: number | boolean;
};

let ensured = false;

async function ensure(sql: Sql, strict = false) {
  if (ensured) return;
  try {
    await sql.query(ENSURE_SQL);
    ensured = true;
  } catch (error) {
    if (strict) throw error;
    /* retry on the next call */
  }
}

function flagOn(value: unknown): boolean {
  return !(value === 0 || value === false || value === "0");
}

function appOrigin() {
  return (process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://www.kidease.ca").replace(
    /\/$/,
    "",
  );
}

function absoluteHref(href: string): string {
  if (href.startsWith("https://")) return href;
  return `${appOrigin()}${href.startsWith("/") ? href : `/${href}`}`;
}

export function alertUnsubUrl(userId: string, category: AlertCategory): string {
  const secret = (process.env.BETTER_AUTH_SECRET || "").trim();
  const token = signAlertUnsubToken(
    { userId, category, exp: Date.now() + ALERT_UNSUB_TTL_MS },
    secret,
  );
  if (!token) return `${appOrigin()}/unsubscribe`;
  return `${appOrigin()}/unsubscribe?token=${encodeURIComponent(token)}`;
}

export async function readAlertPrefs(userId: string, strict = false): Promise<AlertPrefMap> {
  const sql = await getSql();
  await ensure(sql, strict);
  const rows = await sql<{ category: string; enabled: number | boolean }>`
    select category, enabled from notification_prefs where user_id = ${userId}
  `.catch((error) => {
    if (strict) throw error;
    return [] as { category: string; enabled: number | boolean }[];
  });
  const out = {} as AlertPrefMap;
  for (const category of ALERT_CATEGORIES) out[category] = true;
  for (const row of rows) {
    if (isAlertCategory(row.category)) out[row.category] = flagOn(row.enabled);
  }
  return out;
}

export async function writeAlertPrefs(
  userId: string,
  updates: Array<{ category: string; enabled: boolean }>,
): Promise<AlertPrefMap> {
  const sql = await getSql();
  await ensure(sql);
  const paid = subscriptionsEnabled();
  for (const item of updates) {
    if (!isAlertCategory(item.category)) continue;
    if (item.category === "billing" && !paid) continue;
    const enabled = item.enabled ? 1 : 0;
    await sql`
      insert into notification_prefs (user_id, category, enabled, updated_at)
      values (${userId}, ${item.category}, ${enabled}, now())
      on conflict (user_id, category) do update
        set enabled = excluded.enabled, updated_at = now()
    `.catch(() => undefined);
  }
  return readAlertPrefs(userId);
}

async function localeFor(
  sql: Sql,
  userId: string,
  explicit?: AlertLocale,
  strict = false,
): Promise<AlertLocale> {
  if (explicit) return explicit;
  const rows = await sql<{ locale: string | null }>`
    select locale from profiles where user_id = ${userId} limit 1
  `.catch((error) => {
    if (strict) throw error;
    return [] as { locale: string | null }[];
  });
  return normalizeAlertLocale(rows[0]?.locale);
}

function webPushPath(href: string): string {
  const safe = safeAlertHref(href);
  if (safe.startsWith("/")) return safe;
  try {
    const url = new URL(safe);
    return `${url.pathname}${url.search}`.slice(0, 300) || "/notifications";
  } catch {
    return "/notifications";
  }
}

async function deliverChannels(
  row: OutboxRow,
  errors?: string[],
): Promise<{ pushed: boolean; emailed: boolean }> {
  const category = isAlertCategory(row.category) ? row.category : null;
  const href = absoluteHref(safeAlertHref(row.href));
  const push = await sendPushNotification({
    userId: row.user_id,
    title: row.title,
    body: row.body,
    url: href,
  }).catch(() => {
    errors?.push("native_push_failed");
    return null;
  });
  if (errors) {
    if (push?.ok && push.failed > 0) errors.push("native_push_failed");
    else if (push && !push.ok && pushLive()) errors.push("native_push_failed");
  }
  const { sendWebPushToUser } = await import("@/lib/server/web-push-send");
  const web = await sendWebPushToUser(
    {
      userId: row.user_id,
      title: row.title,
      body: row.body,
      url: webPushPath(row.href),
    },
    errors ? { strictQuery: true } : undefined,
  ).catch(() => {
    errors?.push("web_push_failed");
    return { sent: 0, failed: 0, reason: "error" };
  });
  if (web.failed > 0 || web.reason === "key_mismatch") errors?.push("web_push_failed");
  const pushed = Boolean(push && push.ok && push.sent > 0) || web.sent > 0;
  let emailed = false;
  if (!pushed && category && flagOn(row.email_fallback)) {
    emailed = await sendFallbackEmail(row, href);
  }
  return { pushed, emailed };
}

async function sendFallbackEmail(row: OutboxRow, href: string): Promise<boolean> {
  const category = isAlertCategory(row.category) ? row.category : null;
  if (!category) return false;
  const { lookupUser } = await import("@/lib/server/notify");
  const user = await lookupUser(row.user_id).catch(() => ({ email: null as string | null }));
  const email = String(user.email || "").trim();
  if (!email || !email.includes("@")) return false;
  const { isSuppressed } = await import("@/lib/server/email-suppressions");
  if (await isSuppressed(email).catch(() => false)) return false;
  const locale = normalizeAlertLocale(row.locale);
  const letter = alertEmailLetter({
    title: row.title,
    body: row.body,
    href,
    unsubUrl: alertUnsubUrl(row.user_id, category),
    locale,
  });
  const { sendTransactionalMail } = await import("@/lib/transactional-mail");
  const { brandedNotice } = await import("@/lib/email-layout");
  const blob = `${row.title}\n${row.body}`;
  const aboutTestListing =
    /[([]\s*(qa|test)\s*[)\]]/i.test(blob) || /\bkidease\s+test\b/i.test(blob);
  const sent = await sendTransactionalMail({
    purpose: "customer_alert",
    to: email,
    subject: letter.subject,
    text: letter.text,
    html: letter.html,
    unsubscribeUrl: alertUnsubUrl(row.user_id, category),
    aboutTestListing,
    branded: brandedNotice({
      heading: letter.subject,
      text: letter.text,
      locale: locale === "fr" ? "fr" : "en",
      cta: /^https:\/\//i.test(href)
        ? { label: locale === "fr" ? "Ouvrir" : "Open", href }
        : undefined,
    }),
  }).catch(() => null);
  return sent?.status === "sent";
}

async function markSent(sql: Sql, id: string, strict = false) {
  await sql`update notification_outbox set sent_at = now() where id = ${id}`.catch((error) => {
    if (strict) throw error;
  });
}

async function deliverStored(
  sql: Sql,
  row: OutboxRow,
  now: Date,
): Promise<{ pushed: boolean; emailed: boolean }> {
  const prefs = await readAlertPrefs(row.user_id);
  const zone = await readFamilyTimeZone(sql, row.user_id);
  const stored = isAlertCategory(row.category) ? prefs[row.category] : false;
  const decision = decideCustomerAlert({
    category: row.category,
    prefEnabled: prefEnabled(stored),
    subscriptionsOn: subscriptionsEnabled(),
    quiet: alertQuietNow(now, zone),
    tier: tierForCategory(row.category),
    billScope: billScopeFor(row.category, row.dedupe_key),
  });
  if (decision.action !== "send") {
    if (decision.action === "skip") await markSent(sql, row.id);
    return { pushed: false, emailed: false };
  }
  const result = await deliverChannels(row);
  await markSent(sql, row.id);
  return result;
}

export async function drainAlertOutbox(opts?: { now?: Date }): Promise<{ drained: number }> {
  const now = opts?.now ?? new Date();
  const sql = await getSql();
  await ensure(sql);
  const cutoff = new Date(customerAlertCutoffMs()).toISOString();
  const rows = await sql<OutboxRow>`
    select id, user_id, category, dedupe_key, locale, title, body, href, critical, email_fallback
    from notification_outbox
    where sent_at is null
      and send_after <= ${now}
      and created_at >= ${cutoff}
    order by send_after asc
    limit 40
  `.catch(() => [] as OutboxRow[]);
  let drained = 0;
  for (const row of rows) {
    await deliverStored(sql, row, now);
    drained += 1;
  }
  return { drained };
}

type CustomerAlertInput = {
  userId: string;
  category: AlertCategory;
  vars?: AlertVars;
  href: string;
  dedupeKey: string;
  emailFallback?: boolean;
  locale?: AlertLocale;
  now?: Date;
  /** Blueprint tier. Defaults to the category's tier (notification-routing CATEGORY_TIER). */
  tier?: Tier;
  /** A centre's bill to a family is never gated on SUBSCRIPTIONS_ENABLED. */
  billScope?: "subscription" | "family_bill";
  /** The person who acted. They are never alerted about their own action. */
  actorUserId?: string | null;
};

export async function dispatchCustomerAlert(
  input: CustomerAlertInput,
): Promise<AlertDispatchResult> {
  return dispatchAlert(input, false);
}

/** Deliver this tour alert only. Never visit the shared outbox drain. */
export async function dispatchTourCustomerAlert(
  input: Omit<CustomerAlertInput, "category" | "emailFallback"> & {
    category: "tour" | "enquiry";
    emailFallback?: false;
  },
): Promise<AlertDispatchResult & { ok: boolean; errors: string[] }> {
  const result = await dispatchAlert(input, true);
  const errors = result.errors ?? (result.reason === "error" ? ["alert_dispatch_failed"] : []);
  return { ...result, ok: errors.length === 0, errors };
}

async function dispatchAlert(
  input: CustomerAlertInput,
  isolated: boolean,
): Promise<AlertDispatchResult> {
  const userId = String(input.userId || "").trim();
  if (!userId || userId.startsWith("guest:")) {
    return { status: "skipped", reason: "no_user", pushed: false, emailed: false };
  }
  if (input.actorUserId && String(input.actorUserId).trim() === userId) {
    return { status: "skipped", reason: "self", pushed: false, emailed: false };
  }
  const tier = tierForCategory(input.category, input.tier);
  const errors: string[] = [];
  let phase = "alert_dispatch_failed";
  try {
    const now = input.now ?? new Date();
    if (!isolated) await drainAlertOutbox({ now });
    phase = "alert_database_failed";
    const sql = await getSql();
    await ensure(sql, isolated);
    phase = "alert_preferences_failed";
    const prefs = await readAlertPrefs(userId, isolated);
    phase = "alert_time_zone_failed";
    const zone = await readFamilyTimeZone(sql, userId, isolated);
    const decision = decideCustomerAlert({
      category: input.category,
      prefEnabled: prefEnabled(prefs[input.category]),
      subscriptionsOn: subscriptionsEnabled(),
      quiet: alertQuietNow(now, zone),
      tier,
      billScope: billScopeFor(input.category, input.dedupeKey, input.billScope),
    });
    // Tier 2 muted: push/email stay off, but the in-app row is still written (blueprint: in-app always).
    const inAppOnly = decision.action === "skip" && decision.reason === "opt_out" && tier <= 2;
    if (decision.action === "skip" && !inAppOnly) {
      return { status: "skipped", reason: decision.reason, pushed: false, emailed: false };
    }
    phase = "alert_locale_failed";
    const locale = await localeFor(sql, userId, input.locale, isolated);
    const copy = alertPushCopy(input.category, locale, input.vars);
    const href = safeAlertHref(input.href);
    const dedupeKey = String(input.dedupeKey || "")
      .trim()
      .slice(0, 180);
    if (!dedupeKey) return { status: "skipped", reason: "dedupe", pushed: false, emailed: false };
    const sendAfter = decision.action === "hold" ? nextAlertSendAt(now, zone) : now;
    const id = nid("nao");
    phase = "alert_outbox_insert_failed";
    const inserted = await sql<{ id: string }>`
      insert into notification_outbox (
        id, user_id, category, locale, title, body, href, dedupe_key,
        critical, email_fallback, send_after
      ) values (
        ${id}, ${userId}, ${input.category}, ${locale}, ${copy.title}, ${copy.body}, ${href}, ${dedupeKey},
        ${isCriticalAlert(input.category) ? 1 : 0}, ${input.emailFallback ? 1 : 0}, ${sendAfter}
      )
      on conflict (user_id, dedupe_key) do nothing
      returning id
    `.catch((error) => {
      if (isolated) throw error;
      return [] as { id: string }[];
    });
    if (!inserted[0])
      return { status: "skipped", reason: "duplicate", pushed: false, emailed: false };
    if (inAppOnly) {
      await markSent(sql, id, isolated);
      return { status: "skipped", reason: "opt_out", pushed: false, emailed: false };
    }
    if (decision.action === "hold") return { status: "held", pushed: false, emailed: false };
    phase = "alert_channels_failed";
    const sent = await deliverChannels(
      {
        id,
        user_id: userId,
        category: input.category,
        locale,
        title: copy.title,
        body: copy.body,
        href,
        critical: isCriticalAlert(input.category) ? 1 : 0,
        email_fallback: input.emailFallback ? 1 : 0,
      },
      isolated ? errors : undefined,
    );
    phase = "alert_outbox_completion_failed";
    await markSent(sql, id, isolated);
    return {
      status: "delivered",
      pushed: sent.pushed,
      emailed: sent.emailed,
      ...(isolated ? { errors: [...new Set(errors)] } : {}),
    };
  } catch (err) {
    console.error("[kidease-alert] dispatch failed", err instanceof Error ? err.name : "error");
    return {
      status: "skipped",
      reason: "error",
      pushed: false,
      emailed: false,
      ...(isolated ? { errors: [...new Set([...errors, phase])] } : {}),
    };
  }
}

export async function applyAlertUnsubscribeToken(
  token: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = (process.env.BETTER_AUTH_SECRET || "").trim();
  const payload = verifyAlertUnsubToken(token, secret);
  if (!payload) return { ok: false, error: "This unsubscribe link is invalid or expired." };
  const sql = await getSql();
  await ensure(sql);
  const categories = payload.category === "all" ? [...ALERT_CATEGORIES] : [payload.category];
  for (const category of categories) {
    await sql`
      insert into notification_prefs (user_id, category, enabled, updated_at)
      values (${payload.userId}, ${category}, 0, now())
      on conflict (user_id, category) do update
        set enabled = 0, updated_at = now()
    `.catch(() => undefined);
  }
  return { ok: true };
}

function validEndpoint(raw: string): string | null {
  const value = raw.trim();
  if (!isAllowedWebPushEndpoint(value)) return null;
  return value;
}

function validKey(raw: string, min: number, max: number): string | null {
  const value = raw.trim();
  if (value.length < min || value.length > max) return null;
  if (!/^[A-Za-z0-9_\-+/=]+$/.test(value)) return null;
  return value;
}

export async function upsertWebPushSubscription(
  userId: string,
  input: { endpoint: string; p256dh: string; authKey: string; locale?: string },
): Promise<{ ok: true; id: string } | { ok: false; skipped: true; error: string }> {
  if (!pushArmed()) {
    return { ok: false, skipped: true, error: "Push registration is off." };
  }
  const endpoint = validEndpoint(input.endpoint);
  const p256dh = validKey(input.p256dh, 16, 200);
  const authKey = validKey(input.authKey, 8, 200);
  if (!endpoint || !p256dh || !authKey) {
    return { ok: false, skipped: true, error: "A valid web push subscription is required." };
  }
  const sql = await getSql();
  await ensure(sql);
  const locale = normalizeAlertLocale(input.locale);
  const existing = await sql<{ id: string }>`
    select id from web_push_subscriptions where endpoint = ${endpoint} limit 1
  `.catch(() => [] as { id: string }[]);
  if (existing[0]) {
    await sql`
      update web_push_subscriptions
      set user_id = ${userId}, p256dh = ${p256dh}, auth_key = ${authKey}, locale = ${locale}, last_seen_at = now()
      where id = ${existing[0].id}
    `;
    return { ok: true, id: existing[0].id };
  }
  const id = nid("wps");
  try {
    await sql`
      insert into web_push_subscriptions (id, user_id, endpoint, p256dh, auth_key, locale)
      values (${id}, ${userId}, ${endpoint}, ${p256dh}, ${authKey}, ${locale})
    `;
  } catch {
    return { ok: false, skipped: true, error: "Push registration is off." };
  }
  return { ok: true, id };
}
