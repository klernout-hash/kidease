/**
 * HR-03 staff handbook acknowledgement: pure logic only. No server or database
 * imports, so Node tests and the browser can both load this file.
 * Uses FEATURE_STAFF_HANDBOOK (default off). Nothing here sends anything.
 *
 * Copy never says the typed name is a legally valid e-signature: that claim is
 * unverified (HR-03 facts table #1). The wording only says "I have read" this
 * exact version.
 *
 * Kyle's decisions (Nov 28, 2026):
 * - Managers see team status the same as owners, through the manager preset
 *   (`handbook: "edit"`, HR-01). It stays configurable per member: an owner
 *   can lower one manager with a custom grant, and callers can pass a config.
 * - Records are kept at least HANDBOOK_RETENTION_YEARS (7) years, the HR-01
 *   default. A caller may pass a longer period; never shorter. No purge job
 *   in the MVP.
 * - Staff read and sign on their own staff page (the staff-facing
 *   "My shift" / staff desk surface), not on `desk=employees`. No UI here.
 *
 * Still passed in as config: reminder timings (a default is offered, callers
 * override it) and whether managers may open other people's records (off
 * unless the caller turns it on).
 */

import { ACCESS_NOT_FOUND } from "./access-control.ts";
import {
  formatHandbookVersion,
  handbookRetentionUntil,
  HANDBOOK_FOOTER_EN,
  HANDBOOK_FOOTER_FR,
  HANDBOOK_FOOTER_KEY,
  handbookNeedsResign,
  type HandbookActor,
  type HandbookChangeType,
  type HandbookDecision,
  type HandbookLanguage,
  type HandbookSection,
  type HandbookVersionNumber,
} from "./staff-handbook.ts";
import { allows, grantsForMember, STAFF_AREA_DENIED, type StaffArea } from "./staff-permissions.ts";

export { HANDBOOK_FLAG } from "./staff-handbook.ts";

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

/** A published row of `handbook_versions`, as the server reads it. */
export type PublishedHandbookVersion = {
  id: string;
  version: HandbookVersionNumber;
  changeType: HandbookChangeType;
  contentSha256: string;
};

export type HandbookAckRowStatus = "signed" | "rejected";

/** One row of `handbook_acknowledgements`. Unique per (versionId, memberId). */
export type HandbookAcknowledgement = {
  id: string;
  versionId: string;
  memberId: string;
  userId: string;
  daycareId: string;
  typedName: string;
  /** Always copied from the server's version row, never from the client. */
  contentSha256: string;
  /** ISO 8601, UTC. */
  signedAt: string;
  locale: HandbookLanguage;
  /** Short hash prefix only. Null when the centre keeps no IP hash. */
  ipHashPrefix: string | null;
  userAgent: string | null;
  pdfR2Key: string | null;
  status: HandbookAckRowStatus;
  rejectedReason: string | null;
  rejectedBy: string | null;
  rejectedAt: string | null;
};

export const ACK_NAME_MIN = 2;
export const ACK_NAME_MAX = 120;
export const ACK_USER_AGENT_MAX = 512;
export const ACK_REJECT_REASON_MAX = 300;
/** Hex characters of the salted IP hash that are kept. */
export const ACK_IP_HASH_PREFIX_LENGTH = 16;

function cleanSha(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/** Order two version numbers: negative when a is older. */
export function compareHandbookVersions(
  a: HandbookVersionNumber,
  b: HandbookVersionNumber,
): number {
  return a.major - b.major || a.minor - b.minor;
}

// ---------------------------------------------------------------------------
// Copy (EN/FR). Plain "I have read this version" wording only.
// ---------------------------------------------------------------------------

export type AckMessageKey =
  | "name_required"
  | "name_short"
  | "name_long"
  | "agree_required"
  | "newer_version"
  | "not_found"
  | "reason_required";

export const ACK_MESSAGES: Record<AckMessageKey, Record<HandbookLanguage, string>> = {
  name_required: { en: "Type your full name.", fr: "Écrivez votre nom complet." },
  name_short: {
    en: `Your name needs at least ${ACK_NAME_MIN} letters.`,
    fr: `Votre nom doit avoir au moins ${ACK_NAME_MIN} lettres.`,
  },
  name_long: {
    en: `Your name can have up to ${ACK_NAME_MAX} characters.`,
    fr: `Votre nom peut avoir au plus ${ACK_NAME_MAX} caractères.`,
  },
  agree_required: {
    en: "Tick the box to say you read this version.",
    fr: "Cochez la case pour dire que vous avez lu cette version.",
  },
  newer_version: {
    en: "A newer version is out. Please read it first.",
    fr: "Une version plus récente est publiée. Lisez-la d’abord.",
  },
  not_found: {
    en: "We could not find this handbook.",
    fr: "Nous n’avons pas trouvé ce guide.",
  },
  reason_required: {
    en: "Say why, so the person knows what to fix.",
    fr: "Dites pourquoi, pour que la personne sache quoi corriger.",
  },
};

export function ackMessage(key: AckMessageKey, language: HandbookLanguage): string {
  return ACK_MESSAGES[key][language];
}

/** Checkbox text next to the typed name. */
export function ackCheckboxLabel(input: {
  centreName: string;
  version: HandbookVersionNumber;
  language: HandbookLanguage;
}): string {
  const centre = input.centreName.trim();
  const label = formatHandbookVersion(input.version);
  return input.language === "fr"
    ? `J’ai lu et compris le guide ${label} de ${centre}.`
    : `I have read and understand ${centre} handbook ${label}.`;
}

// ---------------------------------------------------------------------------
// Typed name + checkbox
// ---------------------------------------------------------------------------

export type AckInputResult =
  | { ok: true; typedName: string }
  | {
      ok: false;
      errors: { field: "typedName" | "agreed"; key: AckMessageKey; message: string }[];
    };

/** Check the typed name (2–120 characters, at least one letter) and the checkbox. */
export function validateAckInput(input: {
  typedName: unknown;
  agreed: unknown;
  language: HandbookLanguage;
}): AckInputResult {
  const typedName =
    typeof input.typedName === "string"
      ? input.typedName
          .replace(/\p{Cc}/gu, " ")
          .replace(/\s+/g, " ")
          .trim()
      : "";
  const errors: Extract<AckInputResult, { ok: false }>["errors"] = [];
  const add = (field: "typedName" | "agreed", key: AckMessageKey) =>
    errors.push({ field, key, message: ackMessage(key, input.language) });
  const letters = typedName.match(/\p{L}/gu)?.length ?? 0;
  if (!typedName) add("typedName", "name_required");
  else if (typedName.length < ACK_NAME_MIN || letters < ACK_NAME_MIN)
    add("typedName", "name_short");
  else if (typedName.length > ACK_NAME_MAX) add("typedName", "name_long");
  if (input.agreed !== true) add("agreed", "agree_required");
  return errors.length ? { ok: false, errors } : { ok: true, typedName };
}

// ---------------------------------------------------------------------------
// Sign decision (server truth for the version and the hash)
// ---------------------------------------------------------------------------

export type AckSignDecision =
  /** No row yet: insert one. */
  | { ok: true; action: "insert" }
  /** The owner rejected the old row: reset that same row (unique key stays). */
  | { ok: true; action: "resign"; existingId: string }
  /** Repeat tap: return the row that is already there. Nothing is written. */
  | { ok: true; action: "existing"; record: HandbookAcknowledgement }
  | { ok: false; status: 404; error: "not_found" }
  | { ok: false; status: 409; error: "newer_version" | "hash_mismatch" };

/**
 * `current` is the centre's current published version, read on the server.
 * `existing` is this member's row for `request.versionId`, if any.
 */
export function decideHandbookSign(input: {
  current: PublishedHandbookVersion | null;
  request: { versionId: unknown; sha: unknown };
  existing: HandbookAcknowledgement | null;
}): AckSignDecision {
  const { current, existing } = input;
  if (!current) return { ok: false, status: 404, error: "not_found" };
  if (input.request.versionId !== current.id) {
    return { ok: false, status: 409, error: "newer_version" };
  }
  if (cleanSha(input.request.sha) !== cleanSha(current.contentSha256)) {
    return { ok: false, status: 409, error: "hash_mismatch" };
  }
  if (existing && existing.versionId === current.id) {
    if (existing.status === "signed") return { ok: true, action: "existing", record: existing };
    return { ok: true, action: "resign", existingId: existing.id };
  }
  return { ok: true, action: "insert" };
}

/** Salted SHA-256 of the client address, cut to a short prefix. Null if either part is missing. */
export async function hashIpPrefix(ip: unknown, salt: unknown): Promise<string | null> {
  if (typeof ip !== "string" || !ip.trim() || typeof salt !== "string" || !salt) return null;
  const bytes = new TextEncoder().encode(`${salt}:${ip.trim()}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, ACK_IP_HASH_PREFIX_LENGTH);
}

/** The row to write. The hash and version come from the server's version row. */
export function buildHandbookAcknowledgement(input: {
  id: string;
  version: PublishedHandbookVersion;
  memberId: string;
  userId: string;
  daycareId: string;
  typedName: string;
  locale: HandbookLanguage;
  now: Date;
  ipHashPrefix?: string | null;
  userAgent?: string | null;
}): HandbookAcknowledgement {
  const agent = typeof input.userAgent === "string" ? input.userAgent.trim() : "";
  return {
    id: input.id,
    versionId: input.version.id,
    memberId: input.memberId,
    userId: input.userId,
    daycareId: input.daycareId,
    typedName: input.typedName,
    contentSha256: cleanSha(input.version.contentSha256),
    signedAt: input.now.toISOString(),
    locale: input.locale === "fr" ? "fr" : "en",
    ipHashPrefix: input.ipHashPrefix
      ? input.ipHashPrefix.slice(0, ACK_IP_HASH_PREFIX_LENGTH)
      : null,
    userAgent: agent ? agent.slice(0, ACK_USER_AGENT_MAX) : null,
    pdfR2Key: null,
    status: "signed",
    rejectedReason: null,
    rejectedBy: null,
    rejectedAt: null,
  };
}

/** Owner rejects a row (e.g. wrong person). The person then signs again. */
export function rejectHandbookAcknowledgement(input: {
  record: HandbookAcknowledgement;
  reason: unknown;
  rejectedBy: string;
  now: Date;
  language: HandbookLanguage;
}):
  | { ok: true; record: HandbookAcknowledgement }
  | { ok: false; key: "reason_required"; message: string } {
  const reason = typeof input.reason === "string" ? input.reason.replace(/\s+/g, " ").trim() : "";
  if (reason.length < 2) {
    return {
      ok: false,
      key: "reason_required",
      message: ackMessage("reason_required", input.language),
    };
  }
  return {
    ok: true,
    record: {
      ...input.record,
      status: "rejected",
      rejectedReason: reason.slice(0, ACK_REJECT_REASON_MAX),
      rejectedBy: input.rejectedBy,
      rejectedAt: input.now.toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// Status per staff member and owner summary
// ---------------------------------------------------------------------------

/**
 * The oldest version a signature can be on and still count: the newest
 * version that needed signing (the first one, or the newest major one).
 */
export function handbookSignBaseline(
  versions: readonly PublishedHandbookVersion[],
): PublishedHandbookVersion | null {
  const sorted = [...versions].sort((a, b) => compareHandbookVersions(a.version, b.version));
  let baseline: PublishedHandbookVersion | null = null;
  sorted.forEach((row, index) => {
    if (index === 0 || handbookNeedsResign(row.changeType)) baseline = row;
  });
  return baseline;
}

export type StaffAckState = "signed_current" | "needs_resign" | "not_signed";

export type StaffAckStatus = {
  memberId: string;
  name: string;
  state: StaffAckState;
  /** Unsigned and past the due date. */
  overdue: boolean;
  dueOn: string | null;
  signedVersionId: string | null;
  signedAt: string | null;
};

/**
 * Signed on the baseline or later: signed. Signed only an older version (a
 * major change came out since): needs re-sign. Rejected rows do not count.
 */
export function staffHandbookStatus(input: {
  memberId: string;
  name: string;
  versions: readonly PublishedHandbookVersion[];
  acknowledgements: readonly HandbookAcknowledgement[];
  /** Due date (YYYY-MM-DD) of this member's open due item, if any. */
  dueOn?: string | null;
  today: string;
}): StaffAckStatus {
  const byId = new Map(input.versions.map((row) => [row.id, row]));
  const baseline = handbookSignBaseline(input.versions);
  const signed = input.acknowledgements
    .filter(
      (row) =>
        row.memberId === input.memberId && row.status === "signed" && byId.has(row.versionId),
    )
    .sort((a, b) =>
      compareHandbookVersions(byId.get(b.versionId)!.version, byId.get(a.versionId)!.version),
    );
  const latest = signed[0] ?? null;
  const state: StaffAckState = !latest
    ? "not_signed"
    : baseline &&
        compareHandbookVersions(byId.get(latest.versionId)!.version, baseline.version) >= 0
      ? "signed_current"
      : "needs_resign";
  const dueOn = state === "signed_current" ? null : (input.dueOn ?? null);
  return {
    memberId: input.memberId,
    name: input.name,
    state,
    overdue: Boolean(dueOn && dueOn < input.today),
    dueOn,
    signedVersionId: latest?.versionId ?? null,
    signedAt: latest?.signedAt ?? null,
  };
}

export type HandbookTeamSummary = {
  total: number;
  signed: number;
  needsResign: number;
  notSigned: number;
  overdue: number;
  /** Overdue first, then needs re-sign, then not signed, then signed; by name inside each. */
  rows: StaffAckStatus[];
};

const STATE_ORDER: Record<StaffAckState, number> = {
  needs_resign: 1,
  not_signed: 2,
  signed_current: 3,
};

export function summarizeHandbookTeam(rows: readonly StaffAckStatus[]): HandbookTeamSummary {
  const sorted = [...rows].sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      a.name.localeCompare(b.name, "en-CA"),
  );
  return {
    total: rows.length,
    signed: rows.filter((row) => row.state === "signed_current").length,
    needsResign: rows.filter((row) => row.state === "needs_resign").length,
    notSigned: rows.filter((row) => row.state === "not_signed").length,
    overdue: rows.filter((row) => row.overdue).length,
    rows: sorted,
  };
}

/**
 * Due items to add when a version is published. Major: everyone still active
 * who signed the previous version. Minor: none. Members who already have a due
 * item for this version are skipped, so running it twice adds nothing.
 */
export function planResignDueItems(input: {
  versionId: string;
  changeType: HandbookChangeType;
  previousSignerIds: readonly string[];
  activeMemberIds: readonly string[];
  existingDueMemberIds?: readonly string[];
  dueOn: string;
}): { versionId: string; memberId: string; dueOn: string }[] {
  if (!handbookNeedsResign(input.changeType)) return [];
  const active = new Set(input.activeMemberIds);
  const skip = new Set(input.existingDueMemberIds ?? []);
  const out: { versionId: string; memberId: string; dueOn: string }[] = [];
  for (const memberId of input.previousSignerIds) {
    if (!active.has(memberId) || skip.has(memberId)) continue;
    skip.add(memberId);
    out.push({ versionId: input.versionId, memberId, dueOn: input.dueOn });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Who can see what. Actor fields are relative to the record's own centre.
// ---------------------------------------------------------------------------

export type HandbookAckAccessConfig = {
  /**
   * Grant a manager needs to see the team status. The default (handbook view)
   * is met by the manager preset, so managers see it the same as owners.
   * Null: managers never see it.
   */
  managerTeamGrant: { area: StaffArea; level: "view" | "edit" } | null;
  /** Managers opening other people's records. Off until Kyle decides. */
  managerCanOpenRecords: boolean;
};

/**
 * Default only. Callers pass the centre's own setting when there is one.
 * The manager preset has `handbook: "edit"`, so a manager passes by preset.
 */
export const DEFAULT_HANDBOOK_ACK_ACCESS: HandbookAckAccessConfig = {
  managerTeamGrant: { area: "handbook", level: "view" },
  managerCanOpenRecords: false,
};

export type HandbookAckAction =
  | { kind: "sign" }
  | { kind: "team_status" }
  /** Open one record or its receipt. `actorMemberId` is the caller's own member id. */
  | { kind: "record"; recordMemberId: string; actorMemberId: string | null };

const NOT_FOUND = { ok: false, status: 404, error: ACCESS_NOT_FOUND } as const;
const FORBIDDEN = { ok: false, status: 403, error: STAFF_AREA_DENIED } as const;

/**
 * HR-03 role table. Guests, parents, Government, Admin and support: 404.
 * Staff sign (on their staff page) and open only their own record; the team
 * list is 403 for them. Owner sees everything for their centre. A manager
 * sees the team list the same as the owner by the manager preset (still the
 * configured grant, so an owner can lower one manager), and others' records
 * only if config allows.
 */
export function decideHandbookAckAccess(
  input: HandbookActor & {
    flagOn: boolean;
    action: HandbookAckAction;
    config?: HandbookAckAccessConfig;
  },
): HandbookDecision {
  const config = input.config ?? DEFAULT_HANDBOOK_ACK_ACCESS;
  if (!input.flagOn || input.appRole !== "provider") return NOT_FOUND;
  const isOwner = input.ownsTarget || input.membership?.role === "owner";
  if (!isOwner && !input.membership) return NOT_FOUND;
  const managerHas = (grant: HandbookAckAccessConfig["managerTeamGrant"]) =>
    Boolean(
      grant &&
      input.membership?.role === "manager" &&
      allows(grantsForMember(input.membership), grant.area, grant.level),
    );
  const action = input.action;
  if (action.kind === "sign") return { ok: true };
  if (action.kind === "team_status") {
    if (isOwner || managerHas(config.managerTeamGrant)) return { ok: true };
    return FORBIDDEN;
  }
  if (isOwner) return { ok: true };
  if (action.actorMemberId && action.actorMemberId === action.recordMemberId) return { ok: true };
  if (config.managerCanOpenRecords && managerHas(config.managerTeamGrant)) return { ok: true };
  // Someone else's record: do not reveal that it exists.
  return NOT_FOUND;
}

// ---------------------------------------------------------------------------
// Reminders (in-app rows only; email is stubbed in HR-02)
// ---------------------------------------------------------------------------

export type HandbookReminderConfig = {
  /** Days relative to the due date, e.g. -3 and 0. */
  offsetsDays: number[];
  /** After the due date, repeat every N days. Null: no repeats. */
  repeatEveryDays: number | null;
};

/**
 * Product default from the HR-03 spec (−3 days, due day, then every 7 days).
 * Not a rule and not confirmed by Kyle: callers pass the owner's setting.
 */
export const DEFAULT_HANDBOOK_REMINDERS: HandbookReminderConfig = {
  offsetsDays: [-3, 0],
  repeatEveryDays: 7,
};

const REMINDER_OFFSET_LIMIT = 90;

/** Keep whole-day offsets within ±90 days, sorted and unique; repeat 1–90 days or null. */
export function sanitizeReminderConfig(raw: unknown): HandbookReminderConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_HANDBOOK_REMINDERS };
  const source = raw as Record<string, unknown>;
  const offsets = Array.isArray(source.offsetsDays) ? source.offsetsDays : [];
  const clean = [
    ...new Set(
      offsets.filter(
        (value): value is number =>
          Number.isInteger(value) && Math.abs(value as number) <= REMINDER_OFFSET_LIMIT,
      ),
    ),
  ].sort((a, b) => a - b);
  const repeat = source.repeatEveryDays;
  return {
    offsetsDays: clean,
    repeatEveryDays:
      Number.isInteger(repeat) &&
      (repeat as number) >= 1 &&
      (repeat as number) <= REMINDER_OFFSET_LIMIT
        ? (repeat as number)
        : null,
  };
}

const DAY_MS = 86_400_000;

function dayNumber(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / DAY_MS) : null;
}

function dayString(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export type HandbookReminderRow = { dueItemId: string; sendOn: string; channel: "in_app" };

/**
 * In-app reminder rows for one due item, between `fromOn` and `throughOn`
 * (YYYY-MM-DD, inclusive). Slots already in `existing` are skipped, so a
 * second run adds nothing. A closed due item gets none.
 */
export function planHandbookReminders(input: {
  dueItemId: string;
  dueOn: string;
  closed: boolean;
  fromOn: string;
  throughOn: string;
  config: HandbookReminderConfig;
  existing?: readonly { sendOn: string; channel: string }[];
}): HandbookReminderRow[] {
  const due = dayNumber(input.dueOn);
  const from = dayNumber(input.fromOn);
  const through = dayNumber(input.throughOn);
  if (input.closed || due === null || from === null || through === null || through < from)
    return [];
  const config = sanitizeReminderConfig(input.config);
  const days = new Set(config.offsetsDays.map((offset) => due + offset));
  if (config.repeatEveryDays) {
    for (let day = due + config.repeatEveryDays; day <= through; day += config.repeatEveryDays) {
      days.add(day);
    }
  }
  const taken = new Set(
    (input.existing ?? []).filter((row) => row.channel === "in_app").map((row) => row.sendOn),
  );
  return [...days]
    .filter((day) => day >= from && day <= through)
    .sort((a, b) => a - b)
    .map(dayString)
    .filter((sendOn) => !taken.has(sendOn))
    .map((sendOn) => ({ dueItemId: input.dueItemId, sendOn, channel: "in_app" as const }));
}

/**
 * First day (YYYY-MM-DD, UTC) a record may be deleted. Default: signed date
 * plus HANDBOOK_RETENTION_YEARS (7) from HR-01. `retentionDays` is an
 * optional override; it can make the period longer, never shorter than the
 * 7-year floor. A missing or bad override uses the default. A bad `signedAt`
 * returns null (keep). No purge job in the MVP.
 */
export function handbookAckRetentionEndsOn(
  signedAt: string,
  retentionDays?: number | null,
): string | null {
  const ms = Date.parse(signedAt);
  if (!Number.isFinite(ms)) return null;
  const floor = handbookRetentionUntil(ms);
  if (!floor) return null;
  const floorDay = Math.floor(floor.getTime() / DAY_MS);
  const override =
    Number.isInteger(retentionDays) && (retentionDays as number) > 0
      ? Math.floor(ms / DAY_MS) + (retentionDays as number)
      : floorDay;
  return dayString(Math.max(floorDay, override));
}

// ---------------------------------------------------------------------------
// Receipt data (fields only; the PDF renderer comes with the UI PR)
// ---------------------------------------------------------------------------

export type HandbookAckReceipt = {
  language: HandbookLanguage;
  title: string;
  centreName: string;
  versionLabel: string;
  changeNote: string;
  sections: { title: string; body: string }[];
  statement: string;
  typedName: string;
  signedAtUtc: string;
  signedAtLocal: string;
  timeZone: string;
  ipHashPrefix: string | null;
  /** Footer hash. Equals `content_sha256` on the version and the record. */
  contentSha256: string;
  advisorNote: string;
  labels: Record<"name" | "signedLocal" | "signedUtc" | "ipHash" | "sha", string>;
};

const RECEIPT_LABELS: Record<HandbookLanguage, HandbookAckReceipt["labels"] & { title: string }> = {
  en: {
    title: "Handbook read record",
    name: "Typed name",
    signedLocal: "Signed (local time)",
    signedUtc: "Signed (UTC)",
    ipHash: "Network ID (hashed)",
    sha: "Version fingerprint (SHA-256)",
  },
  fr: {
    title: "Attestation de lecture du guide",
    name: "Nom écrit",
    signedLocal: "Signé (heure locale)",
    signedUtc: "Signé (UTC)",
    ipHash: "Identifiant réseau (haché)",
    sha: "Empreinte de la version (SHA-256)",
  },
};

/**
 * Fields for the signed record PDF. Fails if the record is not signed or its
 * hash does not match the version, so the footer always matches the database.
 */
export function buildHandbookAckReceipt(input: {
  record: HandbookAcknowledgement;
  version: PublishedHandbookVersion;
  centreName: string;
  changeNote: string;
  sections: readonly HandbookSection[];
  language: HandbookLanguage;
  /** IANA zone of the centre, e.g. "America/Winnipeg". */
  timeZone: string;
}):
  { ok: true; receipt: HandbookAckReceipt } | { ok: false; error: "not_signed" | "hash_mismatch" } {
  const { record, version, language } = input;
  if (record.status !== "signed") return { ok: false, error: "not_signed" };
  const sha = cleanSha(version.contentSha256);
  if (record.versionId !== version.id || cleanSha(record.contentSha256) !== sha) {
    return { ok: false, error: "hash_mismatch" };
  }
  const { title, ...labels } = RECEIPT_LABELS[language];
  const signed = new Date(record.signedAt);
  const local = new Intl.DateTimeFormat(language === "fr" ? "fr-CA" : "en-CA", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: input.timeZone,
  }).format(signed);
  return {
    ok: true,
    receipt: {
      language,
      title,
      centreName: input.centreName.trim(),
      versionLabel: formatHandbookVersion(version.version),
      changeNote: input.changeNote.trim(),
      sections: input.sections
        .filter((row) => row.key !== HANDBOOK_FOOTER_KEY)
        .map((row) => ({
          title: language === "fr" ? row.title_fr || row.title_en : row.title_en || row.title_fr,
          body: language === "fr" ? row.body_fr || row.body_en : row.body_en || row.body_fr,
        })),
      statement: ackCheckboxLabel({
        centreName: input.centreName,
        version: version.version,
        language,
      }),
      typedName: record.typedName,
      signedAtUtc: signed.toISOString().replace("T", " ").slice(0, 16) + " UTC",
      signedAtLocal: local,
      timeZone: input.timeZone,
      ipHashPrefix: record.ipHashPrefix,
      contentSha256: sha,
      advisorNote: language === "fr" ? HANDBOOK_FOOTER_FR : HANDBOOK_FOOTER_EN,
      labels,
    },
  };
}
