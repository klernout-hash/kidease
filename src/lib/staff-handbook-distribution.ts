/**
 * HR-02 handbook distribution: pure logic only. No server, database or
 * `node:` imports, so Node tests and the browser can both load this file.
 *
 * During this pause every notice is a stub. In-app delivery rows are planned
 * and written by the caller's store, but no email, SMS or push goes out.
 * FEATURE_HANDBOOK_EMAIL defaults off, and even when it is on the email path
 * returns `{ deliver: false, reason: "held" }`. This file never imports the
 * mailer, SMS or push code.
 */

import {
  HANDBOOK_STAFF_HREF,
  canonicalJson,
  decideHandbookEdit,
  handbookRetentionUntil,
  type HandbookActor,
  type HandbookDecision,
} from "./staff-handbook.ts";
import { ACCESS_NOT_FOUND } from "./access-control.ts";

/** Target for staff handbook banners and bell notices. */
export const HANDBOOK_DISTRIBUTION_READ_HREF = HANDBOOK_STAFF_HREF;

export const HANDBOOK_EMAIL_FLAG = "FEATURE_HANDBOOK_EMAIL";

/** Roles an owner can target. The owner row is never a recipient. */
export const HANDBOOK_AUDIENCE_ROLES = ["manager", "staff", "read_only"] as const;
export type HandbookAudienceRole = (typeof HANDBOOK_AUDIENCE_ROLES)[number];

export type HandbookAudience =
  | { kind: "all" }
  | { kind: "role"; roles: HandbookAudienceRole[] }
  | { kind: "people"; memberIds: string[] };

/** One `centre_members` row joined to a display name. */
export type HandbookMember = {
  id: string;
  daycareId: string;
  userId: string;
  role: string;
  status: string;
  name: string;
};

export type HandbookRecipient = Pick<HandbookMember, "id" | "userId" | "role" | "name">;

const MAX_PEOPLE = 500;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * Settings Kyle has not decided yet. They are passed in by the caller, never
 * fixed here. `HANDBOOK_DISTRIBUTION_PLACEHOLDER` is a starting point only.
 */
export type HandbookDistributionConfig = {
  /** Days after sending for the default due date. Null: no default, the owner picks one. */
  defaultDueDays: number | null;
  status: "confirmed" | "placeholder";
};

export const HANDBOOK_DISTRIBUTION_PLACEHOLDER: HandbookDistributionConfig = {
  defaultDueDays: null,
  status: "placeholder",
};

// ---------------------------------------------------------------------------
// Audience
// ---------------------------------------------------------------------------

function isAudienceRole(value: unknown): value is HandbookAudienceRole {
  return (HANDBOOK_AUDIENCE_ROLES as readonly unknown[]).includes(value);
}

/** Clean client input. Sorted and unique, so the same set always looks the same. */
export function parseHandbookAudience(raw: unknown): HandbookAudience | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  if (source.kind === "all") return { kind: "all" };
  if (source.kind === "role") {
    const list = Array.isArray(source.roles) ? source.roles : [];
    const roles = [...new Set(list.filter(isAudienceRole))].sort();
    return roles.length ? { kind: "role", roles } : null;
  }
  if (source.kind === "people") {
    const list = Array.isArray(source.memberIds) ? source.memberIds : [];
    const ids = list
      .filter((id): id is string => typeof id === "string" && ID_PATTERN.test(id.trim()))
      .map((id) => id.trim());
    const memberIds = [...new Set(ids)].sort().slice(0, MAX_PEOPLE);
    return memberIds.length ? { kind: "people", memberIds } : null;
  }
  return null;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Stable hash of an audience. The same set in any order gives the same hash. */
export async function audienceHash(audience: HandbookAudience): Promise<string> {
  const clean = parseHandbookAudience(audience);
  if (!clean) throw new Error("invalid_audience");
  return sha256Hex(canonicalJson(clean));
}

/**
 * Who gets it. Only active members of this centre count. Ids from another
 * centre, revoked members and the owner row are dropped, even if passed in.
 */
export function resolveHandbookAudience(input: {
  daycareId: string;
  audience: HandbookAudience;
  members: readonly HandbookMember[];
}): HandbookRecipient[] {
  const audience = parseHandbookAudience(input.audience);
  if (!audience) return [];
  const picked = audience.kind === "people" ? new Set(audience.memberIds) : null;
  const roles = audience.kind === "role" ? new Set<string>(audience.roles) : null;
  const seen = new Set<string>();
  const out: HandbookRecipient[] = [];
  for (const row of input.members) {
    if (row.daycareId !== input.daycareId || row.status !== "active") continue;
    if (!isAudienceRole(row.role) || !row.userId || seen.has(row.id)) continue;
    if (picked && !picked.has(row.id)) continue;
    if (roles && !roles.has(row.role)) continue;
    seen.add(row.id);
    out.push({ id: row.id, userId: row.userId, role: row.role, name: row.name.trim() });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Count and names for the confirm sheet ("Send v2.0 to 14 people"). */
export function previewHandbookAudience(input: {
  daycareId: string;
  audience: HandbookAudience;
  members: readonly HandbookMember[];
}): { count: number; names: string[] } {
  const recipients = resolveHandbookAudience(input);
  return { count: recipients.length, names: recipients.map((row) => row.name) };
}

/** Does a member fall inside an audience by its rule (not a fixed list of people)? */
function audienceRuleIncludes(audience: HandbookAudience, role: string): boolean {
  if (audience.kind === "all") return isAudienceRole(role);
  if (audience.kind === "role") return audience.roles.some((value) => value === role);
  return false;
}

// ---------------------------------------------------------------------------
// Due date
// ---------------------------------------------------------------------------

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isRealDay(day: string): boolean {
  if (!DAY.test(day)) return false;
  const date = new Date(`${day}T12:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Due date from the config, or null when Kyle's default is not set. */
export function defaultHandbookDueOn(
  today: string,
  config: HandbookDistributionConfig,
): string | null {
  const days = config.defaultDueDays;
  if (days === null || !Number.isInteger(days) || days < 1 || !isRealDay(today)) return null;
  const date = new Date(`${today}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A due date is optional. When given it must be a real day, today or later. */
export function parseHandbookDueOn(
  raw: unknown,
  today: string,
): { ok: true; dueOn: string | null } | { ok: false } {
  if (raw === null || raw === undefined || raw === "") return { ok: true, dueOn: null };
  if (typeof raw !== "string" || !isRealDay(raw) || raw < today) return { ok: false };
  return { ok: true, dueOn: raw };
}

// ---------------------------------------------------------------------------
// Send (idempotent) and lazy delivery for new members
// ---------------------------------------------------------------------------

export type HandbookDistributionRow = {
  id: string;
  versionId: string;
  daycareId: string;
  audience: HandbookAudience;
  audienceHash: string;
  dueOn: string | null;
  sentBy: string;
  sentAt: string;
};

export type HandbookDeliveryRow = {
  id: string;
  distributionId: string;
  memberId: string;
  userId: string;
  channel: "in_app";
  deliveredAt: string;
  openedAt: string | null;
  /** Always "held" in this pause. */
  emailStatus: "held";
};

/** Earliest retention date for a delivery, including its open record. */
export function handbookDeliveryRetentionUntil(
  delivery: Pick<HandbookDeliveryRow, "deliveredAt" | "openedAt">,
): Date | null {
  return handbookRetentionUntil(delivery.openedAt ?? delivery.deliveredAt);
}

/** What the server's database layer provides. Inserts must ignore conflicts on the unique keys. */
export type HandbookDistributionStore = {
  findDistribution(
    versionId: string,
    audienceHash: string,
  ): Promise<HandbookDistributionRow | null>;
  listDistributions(versionId: string): Promise<HandbookDistributionRow[]>;
  insertDistribution(row: HandbookDistributionRow): Promise<HandbookDistributionRow>;
  listDeliveries(distributionId: string): Promise<HandbookDeliveryRow[]>;
  listMemberDeliveries(memberId: string, versionId: string): Promise<HandbookDeliveryRow[]>;
  insertDeliveries(rows: HandbookDeliveryRow[]): Promise<void>;
};

/** In-app notice stub. It may write a bell row; it never sends email, SMS or push. */
export type HandbookInAppNotice = (notice: {
  userId: string;
  deliveryId: string;
  sourceKey: string;
}) => Promise<void> | void;

export type HandbookEmailPlan = { deliver: false; reason: "held"; emailStatus: "held" };

/** Pause guard. Email is held whether the flag is on or off. */
export function handbookEmailPlan(_input: { flagOn: boolean }): HandbookEmailPlan {
  return { deliver: false, reason: "held", emailStatus: "held" };
}

/** Bell source key, one per delivery, so the projection never doubles a notice. */
export function handbookNoticeSourceKey(deliveryId: string): string {
  return `handbook:${deliveryId}`;
}

type SendDeps = {
  store: HandbookDistributionStore;
  notifyInApp: HandbookInAppNotice;
  newId: (prefix: string) => string;
  now: () => Date;
};

export type HandbookSendResult = {
  distributionId: string;
  created: boolean;
  recipients: number;
  newDeliveries: number;
  email: HandbookEmailPlan;
};

/**
 * Write one distribution row and one in-app delivery per selected recipient.
 * Sending the same audience for the same version again adds no rows. The
 * caller has already checked the role gate and that the version is published
 * at `daycareId`.
 */
export async function sendHandbook(
  input: {
    versionId: string;
    daycareId: string;
    audience: HandbookAudience;
    dueOn: string | null;
    sentBy: string;
    members: readonly HandbookMember[];
    emailFlagOn: boolean;
  },
  deps: SendDeps,
): Promise<{ ok: true; result: HandbookSendResult } | { ok: false; error: "audience" | "empty" }> {
  const audience = parseHandbookAudience(input.audience);
  if (!audience) return { ok: false, error: "audience" };
  const recipients = resolveHandbookAudience({
    daycareId: input.daycareId,
    audience,
    members: input.members,
  });
  if (!recipients.length) return { ok: false, error: "empty" };
  const hash = await audienceHash(audience);
  const at = deps.now().toISOString();
  let distribution = await deps.store.findDistribution(input.versionId, hash);
  const created = !distribution;
  if (!distribution) {
    distribution = await deps.store.insertDistribution({
      id: deps.newId("hbd"),
      versionId: input.versionId,
      daycareId: input.daycareId,
      audience,
      audienceHash: hash,
      dueOn: input.dueOn,
      sentBy: input.sentBy,
      sentAt: at,
    });
  }
  const existing = new Set(
    (await deps.store.listDeliveries(distribution.id)).map((row) => row.memberId),
  );
  const rows: HandbookDeliveryRow[] = recipients
    .filter((row) => !existing.has(row.id))
    .map((row) => ({
      id: deps.newId("hbv"),
      distributionId: distribution.id,
      memberId: row.id,
      userId: row.userId,
      channel: "in_app",
      deliveredAt: at,
      openedAt: null,
      emailStatus: "held",
    }));
  if (rows.length) await deps.store.insertDeliveries(rows);
  for (const row of rows) {
    await deps.notifyInApp({
      userId: row.userId,
      deliveryId: row.id,
      sourceKey: handbookNoticeSourceKey(row.id),
    });
  }
  return {
    ok: true,
    result: {
      distributionId: distribution.id,
      created,
      recipients: recipients.length,
      newDeliveries: rows.length,
      email: handbookEmailPlan({ flagOn: input.emailFlagOn }),
    },
  };
}

/**
 * Lazy "ensure delivery" on a member's desk load (not a cron). A member who
 * joined after a send gets the current published version once. They are only
 * added to a send whose rule covers them ("all" or their role). A send to
 * chosen people is never widened.
 */
export async function ensureHandbookDelivery(
  input: { member: HandbookMember; daycareId: string; currentVersionId: string | null },
  deps: SendDeps,
): Promise<{ added: boolean; deliveryId: string | null }> {
  const { member } = input;
  if (!input.currentVersionId) return { added: false, deliveryId: null };
  if (
    member.daycareId !== input.daycareId ||
    member.status !== "active" ||
    !isAudienceRole(member.role)
  ) {
    return { added: false, deliveryId: null };
  }
  const mine = await deps.store.listMemberDeliveries(member.id, input.currentVersionId);
  if (mine.length) return { added: false, deliveryId: null };
  const target = (await deps.store.listDistributions(input.currentVersionId))
    .filter(
      (row) => row.daycareId === input.daycareId && audienceRuleIncludes(row.audience, member.role),
    )
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
  if (!target) return { added: false, deliveryId: null };
  const row: HandbookDeliveryRow = {
    id: deps.newId("hbv"),
    distributionId: target.id,
    memberId: member.id,
    userId: member.userId,
    channel: "in_app",
    deliveredAt: deps.now().toISOString(),
    openedAt: null,
    emailStatus: "held",
  };
  await deps.store.insertDeliveries([row]);
  await deps.notifyInApp({
    userId: row.userId,
    deliveryId: row.id,
    sourceKey: handbookNoticeSourceKey(row.id),
  });
  return { added: true, deliveryId: row.id };
}

// ---------------------------------------------------------------------------
// Role gates
// ---------------------------------------------------------------------------

const NOT_FOUND = { ok: false, status: 404, error: ACCESS_NOT_FOUND } as const;

/**
 * Choose recipients, send, see the dashboard. Same table as handbook edit:
 * owner and manager preset yes, members without the `handbook` edit grant 403,
 * everyone else 404 (Admin and support too). A distribution from another
 * centre is 404.
 */
export function decideHandbookDistributionManage(
  input: HandbookActor & {
    flagOn: boolean;
    targetDaycareId: string;
    distributionDaycareId?: string | null;
  },
): HandbookDecision {
  if (input.membership && input.membership.daycareId !== input.targetDaycareId) return NOT_FOUND;
  const decision = decideHandbookEdit(input);
  if (!decision.ok) return decision;
  if (
    input.distributionDaycareId != null &&
    input.distributionDaycareId !== input.targetDaycareId
  ) {
    return NOT_FOUND;
  }
  return decision;
}

/** Mark opened. Only the member who owns the delivery. Anyone else gets 404. */
export function decideMarkHandbookOpened(input: {
  flagOn: boolean;
  appRole: string | null | undefined;
  actorUserId: string | null | undefined;
  actorMemberId: string | null | undefined;
  delivery: Pick<HandbookDeliveryRow, "memberId" | "userId" | "openedAt"> | null;
  now: Date;
}): { ok: true; openedAt: string; changed: boolean } | typeof NOT_FOUND {
  const { delivery } = input;
  if (!input.flagOn || input.appRole !== "provider" || !delivery) return NOT_FOUND;
  if (!input.actorUserId || delivery.userId !== input.actorUserId) return NOT_FOUND;
  if (!input.actorMemberId || delivery.memberId !== input.actorMemberId) return NOT_FOUND;
  if (delivery.openedAt) return { ok: true, openedAt: delivery.openedAt, changed: false };
  return { ok: true, openedAt: input.now.toISOString(), changed: true };
}

/** Staff only ever see their own rows. */
export function ownHandbookDeliveries<T extends Pick<HandbookDeliveryRow, "userId">>(
  rows: readonly T[],
  userId: string | null | undefined,
): T[] {
  if (!userId) return [];
  return rows.filter((row) => row.userId === userId);
}

// ---------------------------------------------------------------------------
// Dashboard and copy
// ---------------------------------------------------------------------------

export type HandbookDeliveryStatus = "delivered" | "opened" | "signed";

export const HANDBOOK_STATUS_LABELS: Record<HandbookDeliveryStatus, { en: string; fr: string }> = {
  delivered: { en: "Delivered", fr: "Livré" },
  opened: { en: "Opened", fr: "Ouvert" },
  signed: { en: "Signed", fr: "Signé" },
};

export const HANDBOOK_DASHBOARD_EMPTY = {
  en: "Nobody yet. Send your first handbook.",
  fr: "Personne pour l’instant. Envoyez votre premier guide.",
} as const;

export type HandbookDashboard = {
  total: number;
  delivered: number;
  opened: number;
  signed: number;
  empty: boolean;
  rows: { deliveryId: string; name: string; status: HandbookDeliveryStatus }[];
};

/**
 * One card with a 3-step bar and a list. Each step counts everyone who
 * reached it or a later one. `signedMemberIds` comes from HR-03 when it ships.
 */
export function summarizeHandbookDeliveries(input: {
  deliveries: readonly Pick<HandbookDeliveryRow, "id" | "memberId" | "openedAt">[];
  names: ReadonlyMap<string, string>;
  signedMemberIds?: ReadonlySet<string>;
}): HandbookDashboard {
  const rows = input.deliveries.map((row) => {
    const status: HandbookDeliveryStatus = input.signedMemberIds?.has(row.memberId)
      ? "signed"
      : row.openedAt
        ? "opened"
        : "delivered";
    return { deliveryId: row.id, name: (input.names.get(row.memberId) ?? "").trim(), status };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.deliveryId.localeCompare(b.deliveryId));
  const opened = rows.filter((row) => row.status !== "delivered").length;
  const signed = rows.filter((row) => row.status === "signed").length;
  return {
    total: rows.length,
    delivered: rows.length,
    opened,
    signed,
    empty: rows.length === 0,
    rows,
  };
}

/** "Dec 10" / "10 déc." The day is read as a calendar day, not a moment. */
export function formatHandbookDueDay(dueOn: string, language: "en" | "fr"): string {
  if (!isRealDay(dueOn)) return "";
  return new Date(`${dueOn}T12:00:00.000Z`).toLocaleDateString(
    language === "fr" ? "fr-CA" : "en-CA",
    {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    },
  );
}

/** Staff banner and bell text. */
export function handbookBannerText(input: {
  label: string;
  dueOn: string | null;
  language: "en" | "fr";
}): string {
  const day = input.dueOn ? formatHandbookDueDay(input.dueOn, input.language) : "";
  if (input.language === "fr") {
    if (!day) return `Nouveau guide ${input.label}. Lisez-le et signez-le.`;
    return `Nouveau guide ${input.label}. Lisez-le et signez-le d’ici le ${day}${day.endsWith(".") ? "" : "."}`;
  }
  if (!day) return `New handbook ${input.label}. Please read and sign it.`;
  return `New handbook ${input.label}. Please read and sign by ${day}.`;
}

/** Confirm sheet title: "Send v2.0 to 14 people". */
export function handbookSendTitle(input: {
  label: string;
  count: number;
  language: "en" | "fr";
}): string {
  if (input.language === "fr") {
    return `Envoyer ${input.label} à ${input.count} ${input.count === 1 ? "personne" : "personnes"}`;
  }
  return `Send ${input.label} to ${input.count} ${input.count === 1 ? "person" : "people"}`;
}
