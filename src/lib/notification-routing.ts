/**
 * Kyle's approved notification blueprint, as code. Every alert asks this
 * module four questions: which tier is it, who gets it, on which channels,
 * and may it leave the building right now.
 *
 * Pure: no database, no env. scripts/notification-routing.test.mjs loads it
 * in Node. Feature flags (FEATURE_PUSH, FEATURE_SMS, ...) are passed in by the
 * caller; this file never reads or changes them.
 *
 * Tiers
 *  1 Safety: incident or injury, late pickup, child not arrived 30 min after
 *    expected, emergency closure, ratio about to break. In-app + push + email,
 *    plus SMS as a fallback only when SMS is enabled. Cannot be turned off.
 *    Ignores quiet hours.
 *  2 Action needed: tour request, spot offer, reply waiting, bill due or
 *    failed, document request, licence / insurance / certificate expiring at
 *    30, 7 and 1 days. In-app + push + email. Push and email can be turned
 *    off; in-app always stays.
 *  3 Updates: daily notes, photos, check-in and pickup, tour reminders (24 h
 *    and 2 h), request status changes. In-app + push. Adjustable.
 *  4 Marketing: spots near you, tips, claim reminders. Email only with
 *    express consent, push only when opted in, always with unsubscribe.
 *
 * Every alert: the recipient's own language, local Canadian time with the
 * zone, quiet hours 21:00–07:00 for tiers 3 and 4, one alert per event, a
 * deep link to the exact screen, and a bell row the badge counts.
 * Nobody is ever notified about their own action.
 */

import { formatStamp, hourInTimeZone, isValidTimeZone } from "./family-time.ts";
import { grantsForMember, allows, type StaffArea } from "./staff-permissions.ts";

export type Tier = 1 | 2 | 3 | 4;
export type Channel = "in_app" | "push" | "email" | "sms";
export type RecipientRole =
  | "parent"
  | "owner"
  | "centre_staff"
  | "admin"
  | "government";
export type RouteLocale = "en" | "fr";

export const QUIET_START_HOUR = 21;
export const QUIET_END_HOUR = 7;

export type TierRule = {
  tier: Tier;
  label: string;
  /** Channels used when nothing is muted. */
  channels: readonly Channel[];
  /** Channels the recipient can switch off. In-app is never in this list for tiers 1 and 2. */
  mutable: readonly Channel[];
  quietHours: boolean;
  /** SMS only as a fallback, and only when SMS is enabled. */
  smsFallback: boolean;
  /** Marketing needs express consent (email) or an opt-in (push). */
  needsConsent: boolean;
};

export const TIER_RULES: Record<Tier, TierRule> = {
  1: {
    tier: 1,
    label: "Safety",
    channels: ["in_app", "push", "email", "sms"],
    mutable: [],
    quietHours: false,
    smsFallback: true,
    needsConsent: false,
  },
  2: {
    tier: 2,
    label: "Action needed",
    channels: ["in_app", "push", "email"],
    mutable: ["push", "email"],
    quietHours: false,
    smsFallback: false,
    needsConsent: false,
  },
  3: {
    tier: 3,
    label: "Updates",
    channels: ["in_app", "push"],
    mutable: ["in_app", "push"],
    quietHours: true,
    smsFallback: false,
    needsConsent: false,
  },
  4: {
    tier: 4,
    label: "Marketing",
    channels: ["email", "push"],
    mutable: ["email", "push"],
    quietHours: true,
    smsFallback: false,
    needsConsent: true,
  },
};

export function isTier(value: unknown): value is Tier {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function quietHoursApply(tier: Tier): boolean {
  return TIER_RULES[tier].quietHours;
}

export function canMute(tier: Tier, channel: Channel): boolean {
  return TIER_RULES[tier].mutable.includes(channel);
}

/** 21:00–07:00 in the recipient's zone. No valid zone means not quiet. */
export function isBlueprintQuietHour(now: Date, timeZone: string | null | undefined): boolean {
  if (!isValidTimeZone(timeZone)) return false;
  const hour = hourInTimeZone(now, timeZone);
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

export type ChannelPrefs = Partial<Record<Channel, boolean>>;

/**
 * Channels for one recipient. Flags are inputs: a channel whose flag is off is
 * dropped here exactly as the sender would drop it.
 */
export function channelsFor(input: {
  tier: Tier;
  prefs?: ChannelPrefs;
  pushEnabled: boolean;
  smsEnabled: boolean;
  emailConsent?: boolean;
  pushOptIn?: boolean;
}): Channel[] {
  const rule = TIER_RULES[input.tier];
  const out: Channel[] = [];
  for (const channel of rule.channels) {
    if (channel === "push" && !input.pushEnabled) continue;
    if (channel === "sms" && !(rule.smsFallback && input.smsEnabled)) continue;
    if (rule.needsConsent && channel === "email" && input.emailConsent !== true) continue;
    if (rule.needsConsent && channel === "push" && input.pushOptIn !== true) continue;
    if (canMute(input.tier, channel) && input.prefs?.[channel] === false) continue;
    out.push(channel);
  }
  return out;
}

export type DeliveryDecision =
  | { action: "send" }
  | { action: "hold"; until: "morning" }
  | { action: "in_app_only"; reason: "muted" }
  | { action: "skip"; reason: "muted" | "self" };

/**
 * May a push / SMS / email leave right now? In-app rows are written either way
 * for tiers 1 and 2, so a muted action-needed alert still shows in the bell.
 */
export function deliveryDecision(input: {
  tier: Tier;
  now: Date;
  timeZone?: string | null;
  prefOn: boolean;
  recipientId?: string | null;
  actorId?: string | null;
}): DeliveryDecision {
  if (input.actorId && input.recipientId && input.actorId === input.recipientId) {
    return { action: "skip", reason: "self" };
  }
  if (!input.prefOn && input.tier !== 1) {
    return input.tier === 2 ? { action: "in_app_only", reason: "muted" } : { action: "skip", reason: "muted" };
  }
  if (quietHoursApply(input.tier) && isBlueprintQuietHour(input.now, input.timeZone)) {
    return { action: "hold", until: "morning" };
  }
  return { action: "send" };
}

/** SMS: safety ignores quiet hours; every other text waits for morning. */
export function smsAllowedNow(input: { tier: Tier; now: Date; timeZone?: string | null }): boolean {
  if (input.tier === 1) return true;
  return !isBlueprintQuietHour(input.now, input.timeZone);
}

/* ---------------------------------------------------------------- recipients */

export type CentreRecipientRow = {
  userId: string | null;
  email: string | null;
  name: string | null;
  /** "owner" for provider_daycares rows; otherwise the centre_members role. */
  role: string;
  preset?: string | null;
  permissions?: unknown;
  locale?: string | null;
  localeChosen?: unknown;
};

export type CentreRecipient = {
  userId: string | null;
  email: string;
  name: string | null;
  role: "owner" | "centre_staff";
  locale: RouteLocale;
};

/** Saved French choice wins; anything else is English. */
export function recipientLocale(row: { locale?: string | null; localeChosen?: unknown } | null | undefined): RouteLocale {
  if (!row) return "en";
  const raw = String(row.locale || "").trim().toLowerCase();
  const isFr = raw === "fr" || raw.startsWith("fr-");
  if (!isFr) return "en";
  const flag = row.localeChosen;
  if (flag === undefined || flag === null) return "fr";
  const chosen = flag === true || flag === 1 || flag === "t" || flag === "true" || flag === "1";
  return chosen ? "fr" : "en";
}

/**
 * Owners always. Managers and staff only with the grant for this area at this
 * centre (staff/managers who manage tours, messages, listing, documents...).
 * Read-only logins count when the area needs only "view". The actor is
 * dropped, and one person is listed once even with two logins on one mailbox.
 */
export function selectCentreRecipients(
  rows: readonly CentreRecipientRow[],
  input: { area: StaffArea; need?: "view" | "edit"; actorUserId?: string | null; actorEmail?: string | null },
): CentreRecipient[] {
  const need = input.need ?? "view";
  const actorId = String(input.actorUserId || "").trim();
  const actorEmail = String(input.actorEmail || "").trim().toLowerCase();
  const out: CentreRecipient[] = [];
  const seenUsers = new Set<string>();
  const seenEmails = new Set<string>();
  const ordered = [...rows].sort((a, b) => (a.role === "owner" ? 0 : 1) - (b.role === "owner" ? 0 : 1));
  for (const row of ordered) {
    const userId = String(row.userId || "").trim() || null;
    const email = String(row.email || "").trim();
    if (!userId && !email) continue;
    if (userId && actorId && userId === actorId) continue;
    if (email && actorEmail && email.toLowerCase() === actorEmail) continue;
    const owner = row.role === "owner";
    if (!owner) {
      const grants = grantsForMember({ role: row.role, preset: row.preset ?? null, permissions: row.permissions });
      if (!allows(grants, input.area, need)) continue;
    }
    if (userId && seenUsers.has(userId)) continue;
    if (email && seenEmails.has(email.toLowerCase())) continue;
    if (userId) seenUsers.add(userId);
    if (email) seenEmails.add(email.toLowerCase());
    out.push({
      userId,
      email,
      name: row.name ?? null,
      role: owner ? "owner" : "centre_staff",
      locale: recipientLocale({ locale: row.locale, localeChosen: row.localeChosen }),
    });
  }
  return out;
}

/** Drop the person who acted. Works on any list with userId and/or email. */
export function withoutActor<T extends { userId?: string | null; email?: string | null }>(
  list: readonly T[],
  actor: { userId?: string | null; email?: string | null },
): T[] {
  const id = String(actor.userId || "").trim();
  const mail = String(actor.email || "").trim().toLowerCase();
  return list.filter((row) => {
    if (id && String(row.userId || "").trim() === id) return false;
    if (mail && String(row.email || "").trim().toLowerCase() === mail) return false;
    return true;
  });
}

/* ------------------------------------------------------------------- events */

export type RecipientSpec = {
  role: RecipientRole;
  /** For centre staff: the grant that makes them a recipient. */
  area?: StaffArea;
  need?: "view" | "edit";
};

export type EventRule = {
  id: string;
  label: string;
  tier: Tier;
  recipients: readonly RecipientSpec[];
  /** Push / outbox category used for preferences and unsubscribe. */
  category: string | null;
  /** Bell row written for every in-app recipient. */
  bell: boolean;
  /** Deep link pattern for the recipient's screen. */
  deepLink: string;
  /** Repeats allowed per event (dedupe): always 1 except timed reminders. */
  perEvent: 1;
  /** Flag the route rides behind today. Never switched on here. */
  flag?: string;
};

const CENTRE_REQUESTS: RecipientSpec[] = [
  { role: "owner" },
  { role: "centre_staff", area: "requests", need: "view" },
];
const CENTRE_MESSAGES: RecipientSpec[] = [
  { role: "owner" },
  { role: "centre_staff", area: "messages", need: "view" },
];

export const NOTIFICATION_EVENTS: readonly EventRule[] = [
  { id: "E01", label: "Parent request", tier: 2, recipients: CENTRE_REQUESTS, category: "enquiry", bell: true, deepLink: "/inbox/{conversationId}?view=centre&detail=1", perEvent: 1 },
  { id: "E02", label: "Tour request", tier: 2, recipients: CENTRE_REQUESTS, category: "enquiry", bell: true, deepLink: "/inbox/{conversationId}?view=centre&detail=1", perEvent: 1 },
  { id: "E03", label: "Open tour slot booked", tier: 2, recipients: CENTRE_REQUESTS, category: "enquiry", bell: true, deepLink: "/inbox/{conversationId}?view=centre&detail=1", perEvent: 1, flag: "FEATURE_TOUR_CALENDAR" },
  { id: "E04", label: "Tour confirmed or declined", tier: 3, recipients: [{ role: "parent" }, ...CENTRE_REQUESTS], category: "tour", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1 },
  { id: "E05", label: "New tour time proposed", tier: 3, recipients: [{ role: "parent" }], category: "tour", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1 },
  { id: "E06", label: "Tour cancelled", tier: 3, recipients: [{ role: "parent" }, ...CENTRE_REQUESTS], category: "tour", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1 },
  { id: "E07", label: "Tour hold expired", tier: 3, recipients: [{ role: "parent" }, ...CENTRE_REQUESTS], category: "tour", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1 },
  { id: "E08", label: "Tour reminder (24 h and 2 h)", tier: 3, recipients: [{ role: "parent" }, { role: "owner" }, { role: "centre_staff", area: "calendar", need: "view" }], category: "tour", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1, flag: "FEATURE_TOUR_CALENDAR" },
  { id: "E10", label: "Parent message", tier: 2, recipients: CENTRE_MESSAGES, category: "message", bell: true, deepLink: "/inbox/{conversationId}?view=centre&detail=1", perEvent: 1 },
  { id: "E11", label: "Daycare reply", tier: 2, recipients: [{ role: "parent" }], category: "message", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1 },
  { id: "E12", label: "Request status change", tier: 3, recipients: [{ role: "parent" }], category: "waitlist", bell: true, deepLink: "/inbox/{conversationId}", perEvent: 1 },
  { id: "E13", label: "48-hour spot offer", tier: 2, recipients: [{ role: "parent" }], category: "waitlist", bell: true, deepLink: "/parent?tab=requests", perEvent: 1, flag: "FEATURE_WAITLIST_SPOTS" },
  { id: "E14", label: "Spot offer answered", tier: 3, recipients: CENTRE_REQUESTS, category: null, bell: true, deepLink: "/provider?tab=requests", perEvent: 1, flag: "FEATURE_WAITLIST_SPOTS" },
  { id: "E15", label: "Spot offer lapsed", tier: 3, recipients: [{ role: "parent" }, ...CENTRE_REQUESTS], category: null, bell: true, deepLink: "/provider?tab=requests", perEvent: 1, flag: "FEATURE_WAITLIST_SPOTS" },
  { id: "E16", label: "Saved centre opened a spot", tier: 4, recipients: [{ role: "parent" }], category: "spot_opened", bell: true, deepLink: "/daycare/{slug}", perEvent: 1 },
  { id: "E22", label: "Listing needs attention", tier: 3, recipients: [{ role: "owner" }, { role: "centre_staff", area: "listing", need: "edit" }], category: "listing_attention", bell: true, deepLink: "/provider", perEvent: 1 },
  { id: "E24", label: "Review reply", tier: 3, recipients: [{ role: "parent" }], category: "review_reply", bell: true, deepLink: "/daycare/{slug}#listing-reviews", perEvent: 1, flag: "FEATURE_REVIEW_REPLIES" },
  { id: "E30", label: "New bill", tier: 2, recipients: [{ role: "parent" }], category: "billing", bell: true, deepLink: "/pay/bill/{billId}", perEvent: 1 },
  { id: "E31", label: "Bill payment failed", tier: 2, recipients: [{ role: "parent" }], category: "billing", bell: true, deepLink: "/pay/bill/{billId}", perEvent: 1 },
  { id: "E32", label: "Bill paid", tier: 3, recipients: [{ role: "owner" }, { role: "centre_staff", area: "bills", need: "view" }], category: "billing", bell: true, deepLink: "/provider?tab=bills", perEvent: 1 },
  { id: "E33", label: "Autopay ended", tier: 2, recipients: [{ role: "parent" }], category: "billing", bell: true, deepLink: "/account?section=wallet", perEvent: 1 },
  { id: "E40", label: "Licence, insurance or certificate expiring (30/7/1 days)", tier: 2, recipients: [{ role: "owner" }, { role: "centre_staff", area: "documents", need: "edit" }], category: "document_expiry", bell: true, deepLink: "/provider", perEvent: 1 },
  { id: "E45", label: "Child checked in or picked up", tier: 3, recipients: [{ role: "parent" }], category: "checkin", bell: true, deepLink: "/parent", perEvent: 1, flag: "FEATURE_CHILD_CHECKIN" },
  { id: "E54", label: "Centre notice (child profile, withdrawal, change request, claim)", tier: 3, recipients: [{ role: "owner" }, { role: "centre_staff", area: "children", need: "view" }], category: null, bell: true, deepLink: "/provider", perEvent: 1 },
  { id: "E63", label: "Serious incident", tier: 1, recipients: [{ role: "parent" }], category: null, bell: true, deepLink: "/parent", perEvent: 1, flag: "FEATURE_INCIDENTS" },
  { id: "E74", label: "Reply waiting 24 h (owner nudge)", tier: 2, recipients: [{ role: "owner" }], category: "message", bell: true, deepLink: "/inbox/{conversationId}?view=centre&detail=1", perEvent: 1 },
  { id: "E75", label: "Reply waiting 48 h (admin queue)", tier: 2, recipients: [{ role: "admin" }], category: null, bell: true, deepLink: "/admin?tab=queue", perEvent: 1 },
];

export function eventRule(id: string): EventRule | null {
  return NOTIFICATION_EVENTS.find((row) => row.id === id) ?? null;
}

/** Fill {placeholders} and refuse anything that is not an app path. */
export function deepLinkFor(rule: EventRule, vars: Record<string, string | null | undefined>): string {
  let missing = false;
  const filled = rule.deepLink.replace(/\{(\w+)\}/g, (_m, key: string) => {
    const value = String(vars[key] || "").trim();
    if (!value) missing = true;
    return encodeURIComponent(value);
  });
  if (missing || !filled.startsWith("/") || filled.startsWith("//")) return "/notifications";
  return filled;
}

/* -------------------------------------------------------------- default tiers */

/** The tier a push category has when the sender does not say. */
export const CATEGORY_TIER: Record<string, Tier> = {
  enquiry: 2,
  message: 2,
  claim: 2,
  document_expiry: 2,
  billing: 2,
  waitlist: 3,
  tour: 3,
  saved_listing: 3,
  licence_status: 3,
  listing_attention: 3,
  open_spots: 3,
  review_reply: 3,
  checkin: 3,
  spot_opened: 4,
  match: 4,
  still_looking: 4,
};

export function tierForCategory(category: string, explicit?: Tier | null): Tier {
  if (explicit && isTier(explicit)) return explicit;
  return CATEGORY_TIER[category] ?? 3;
}

/* ------------------------------------------------------------ expiry alerts */

export const EXPIRY_MILESTONES = [30, 7, 1] as const;

/**
 * Licence / insurance / certificate expiry: one alert at 30, 7 and 1 days.
 * 0 means it already expired (shown once). null means not inside 30 days.
 */
export function expiryMilestone(expiresOn: string | null | undefined, now: Date): 30 | 7 | 1 | 0 | null {
  const day = String(expiresOn || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const exp = Date.parse(`${day}T18:00:00Z`);
  if (!Number.isFinite(exp)) return null;
  const days = Math.floor((exp - now.getTime()) / (24 * 60 * 60 * 1000));
  if (days < 0) return 0;
  if (days <= 1) return 1;
  if (days <= 7) return 7;
  if (days <= 30) return 30;
  return null;
}

/* --------------------------------------------------------------------- time */

/** "Dec 2, 2026, 3:00 p.m. CST" in the recipient's language and zone. */
export function formatLocalWhen(
  at: string | Date | null | undefined,
  timeZone: string | null | undefined,
  locale: RouteLocale,
): string {
  if (!at) return "";
  const date = at instanceof Date ? at : new Date(String(at));
  if (!Number.isFinite(date.getTime())) return String(at);
  const zone = isValidTimeZone(timeZone) ? timeZone : "America/Toronto";
  return formatStamp(date, zone, locale === "fr" ? "fr-CA" : "en-CA");
}

/** Province → zone for centres that have not stored one. Never a single city default for families. */
export function provinceTimeZone(province: string | null | undefined): string {
  const code = String(province || "").trim().toUpperCase();
  const zones: Record<string, string> = {
    BC: "America/Vancouver",
    AB: "America/Edmonton",
    SK: "America/Regina",
    MB: "America/Winnipeg",
    ON: "America/Toronto",
    QC: "America/Toronto",
    NB: "America/Moncton",
    NS: "America/Halifax",
    PE: "America/Halifax",
    NL: "America/St_Johns",
    YT: "America/Whitehorse",
    NT: "America/Yellowknife",
    NU: "America/Iqaluit",
  };
  return zones[code] || "America/Toronto";
}

/* ---------------------------------------------------------------- reply SLA */

export const REPLY_NUDGE_MS = 24 * 60 * 60 * 1000;
export const REPLY_FLAG_MS = 48 * 60 * 60 * 1000;

export type ReplySlaStage = "none" | "nudge_owner" | "flag_admin";

/** A parent message with no centre reply: nudge the owner at 24 h, flag admin at 48 h. */
export function replySlaStage(input: {
  parentMessageAt: string | Date | null | undefined;
  centreReplyAt?: string | Date | null;
  now: Date;
}): ReplySlaStage {
  const asked = input.parentMessageAt ? new Date(input.parentMessageAt as string).getTime() : NaN;
  if (!Number.isFinite(asked)) return "none";
  const replied = input.centreReplyAt ? new Date(input.centreReplyAt as string).getTime() : NaN;
  if (Number.isFinite(replied) && replied >= asked) return "none";
  const waited = input.now.getTime() - asked;
  if (waited >= REPLY_FLAG_MS) return "flag_admin";
  if (waited >= REPLY_NUDGE_MS) return "nudge_owner";
  return "none";
}

/* -------------------------------------------------------------------- admin */

/**
 * Admin is not told about each message. Only escalations, reported threads,
 * SLA breaches, safety reports and platform-wide payment failures go out in
 * real time. Everything else waits for the daily digest email.
 */
export const ADMIN_REALTIME_KINDS = [
  "escalation",
  "reported_thread",
  "reply_sla",
  "safety_report",
  "platform_payment_failed",
] as const;

export function adminRealtime(kind: string): boolean {
  return (ADMIN_REALTIME_KINDS as readonly string[]).includes(kind);
}

/** Parent ↔ daycare messages: in-app thread, push to notify. Never an SMS bridge, never per-message admin mail. */
export const MESSAGE_POLICY = {
  thread: "in_app",
  notify: ["in_app", "push", "email"] as const,
  smsBridge: false,
  adminPerMessage: false,
} as const;

/* --------------------------------------------------------------- government */

/** Government gets an aggregate weekly digest only: no child data, nothing real time. */
export const GOVERNMENT_POLICY = {
  realtime: false,
  digest: "weekly",
  childData: false,
  flag: "FEATURE_GOV_OVERSIGHT",
  flagDefault: false,
  /** Serious-incident routing to the province stays behind its flag and off. */
  seriousIncidentRouting: "documented_only",
} as const;

/* ---------------------------------------------------------------------- GHL */

/** GHL is KidEase's company CRM. Contact identity and tags only. */
export const GHL_ALLOWED_FIELDS = [
  "locationId",
  "email",
  "firstName",
  "lastName",
  "name",
  "phone",
  "companyName",
  "tags",
  "pipelineId",
  "pipelineStageId",
  "contactId",
  "status",
  "source",
  "monetaryValue",
  "dnd",
  "dndSettings",
] as const;

const GHL_FORBIDDEN_KEY = /(message|body|note|detail|transcript|child|kid|allerg|medical|incident|birth|thread)/i;

/** Keys that must never reach GHL. Empty means the payload is safe. */
export function ghlPayloadLeaks(body: unknown, path = ""): string[] {
  if (!body || typeof body !== "object") return [];
  const out: string[] = [];
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    const here = path ? `${path}.${key}` : key;
    // dndSettings is GHL's own do-not-disturb shape; its "message" is KidEase's fixed suppression text.
    if (key === "dndSettings") continue;
    if (GHL_FORBIDDEN_KEY.test(key)) out.push(here);
    else if (value && typeof value === "object" && !Array.isArray(value)) out.push(...ghlPayloadLeaks(value, here));
  }
  return out;
}
