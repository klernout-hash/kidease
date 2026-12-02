/**
 * Licence compliance: one rule for the public site, the daycare desk, Admin and the government desk.
 * Pure, with no imports, so Node tests load this file directly.
 *
 * Kyle, Dec 2 2026:
 *   - The centre is warned from 2 months before the date on file.
 *   - The last 14 days are a daily countdown: "you're at risk of losing your listing".
 *   - The day after the licence expires the listing is not live. There is no grace period.
 *   - A licence a reviewer marked expired, suspended or revoked is not live either.
 *
 * The dates are the ones on the KidEase listing: entered by the centre or recorded by a
 * KidEase reviewer. Parents are never shown an "expired" label: the listing is simply
 * not on the site.
 */

/** The warning to the centre starts this many calendar months before the date on file. */
export const LICENCE_WARN_MONTHS = 2;
/** The last days before the listing comes off are a countdown. */
export const LICENCE_COUNTDOWN_DAYS = 14;
/**
 * "Today" is the Pacific date, the last Canadian zone to reach midnight. A listing
 * therefore never comes off before the day after expiry has started for its own province.
 */
export const LICENCE_TIME_ZONE = "America/Vancouver";

export type LicenceComplianceState =
  /** A date is on file and it is more than LICENCE_WARN_MONTHS away. */
  | "ok"
  /** No expiry date on the listing, and nothing marks the licence as bad. */
  | "no_date"
  /** Inside the 2-month warning, with more than 14 days to go. */
  | "due_soon"
  /** 14 days or fewer until the listing comes off. */
  | "final_days"
  /** Past the date on file, or marked expired by a reviewer. Not live. */
  | "expired"
  | "suspended"
  | "revoked";

export type LicenceCompliance = {
  state: LicenceComplianceState;
  /** YYYY-MM-DD on the listing, or null. */
  expiry: string | null;
  /** First day the listing is not live: the day after the date on file. */
  offLiveOn: string | null;
  /** Whole days until the date on file. Negative once it has passed. */
  daysToExpiry: number | null;
  /** Days the listing is still live, counting today. 1 on the expiry day. Null when not counting. */
  daysLeft: number | null;
  /** A reviewer marked the licence expired. A new date alone does not clear that. */
  markedExpired: boolean;
  /** Expired, suspended or revoked: the listing is not on the public site. */
  offLive: boolean;
};

export type LicenceComplianceInput = {
  licenseStatus?: string | null;
  licenseExpiry?: string | null;
};

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Sort order for lists: the most serious first. */
export const LICENCE_STATE_RANK: Record<LicenceComplianceState, number> = {
  revoked: 0,
  suspended: 1,
  expired: 2,
  final_days: 3,
  due_soon: 4,
  no_date: 5,
  ok: 6,
};

function isoDay(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim().slice(0, 10);
  if (!ISO_DAY.test(text)) return null;
  const at = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(at)) return null;
  // Reject dates the calendar does not have (2026-02-31 parses to March in some engines).
  return new Date(at).toISOString().slice(0, 10) === text ? text : null;
}

function dayNumber(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
}

let pacificParts: Intl.DateTimeFormat | null = null;

/** Today's date in LICENCE_TIME_ZONE, as YYYY-MM-DD. */
export function licenceToday(now: Date = new Date()): string {
  try {
    pacificParts ??= new Intl.DateTimeFormat("en-CA", { timeZone: LICENCE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
    const parts = pacificParts.formatToParts(now);
    const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    const iso = `${pick("year")}-${pick("month")}-${pick("day")}`;
    if (ISO_DAY.test(iso)) return iso;
  } catch {
    // A runtime without that zone falls through to UTC minus 8 hours.
  }
  return new Date(now.getTime() - 8 * 3_600_000).toISOString().slice(0, 10);
}

/** Calendar months, clamped to the end of a shorter month. Same result as Postgres `date + interval`. */
export function addMonthsIso(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Kyle, Dec 2 2026: approving a centre's licence document also gives it "Licence verified".
 * Only for a centre that is already claimed (an unclaimed centre gets the badge when its
 * claim is approved), only while the approved date has not passed, and never over a
 * suspended or revoked licence.
 */
export function licenceApprovalGrantsBadge(
  input: { licenseStatus?: string | null; claimed: boolean; expiresOn: string | null | undefined },
  now: Date = new Date(),
): boolean {
  if (!input.claimed) return false;
  const status = String(input.licenseStatus ?? "").trim().toLowerCase();
  if (status === "suspended" || status === "revoked") return false;
  const expiry = isoDay(input.expiresOn);
  if (!expiry) return false;
  return expiry >= licenceToday(now);
}

export function licenceCompliance(input: LicenceComplianceInput, now: Date = new Date()): LicenceCompliance {
  const status = String(input.licenseStatus ?? "").trim().toLowerCase();
  const expiry = isoDay(input.licenseExpiry);
  const today = licenceToday(now);
  const daysToExpiry = expiry ? dayNumber(expiry) - dayNumber(today) : null;
  // A licence is good through its expiry day. The listing comes off the day after.
  const passed = daysToExpiry != null && daysToExpiry < 0;
  const markedExpired = status === "expired";

  let state: LicenceComplianceState;
  if (status === "revoked") state = "revoked";
  else if (status === "suspended") state = "suspended";
  else if (passed || markedExpired) state = "expired";
  else if (!expiry || daysToExpiry == null) state = "no_date";
  else if (daysToExpiry + 1 <= LICENCE_COUNTDOWN_DAYS) state = "final_days";
  else if (today >= addMonthsIso(expiry, -LICENCE_WARN_MONTHS)) state = "due_soon";
  else state = "ok";

  const counting = state === "final_days" || state === "due_soon";
  return {
    state,
    expiry,
    offLiveOn: expiry ? addDaysIso(expiry, 1) : null,
    daysToExpiry,
    daysLeft: counting && daysToExpiry != null ? daysToExpiry + 1 : null,
    markedExpired,
    offLive: state === "revoked" || state === "suspended" || state === "expired",
  };
}

/** True when the listing must not be on the public site: expired, suspended or revoked. */
export function licenceOffLive(input: LicenceComplianceInput | null | undefined, now: Date = new Date()): boolean {
  if (!input) return false;
  if (!input.licenseStatus && !input.licenseExpiry) return false;
  return licenceCompliance(input, now).offLive;
}

/**
 * The same rule in Postgres, for a query over `daycares`. True means not live.
 * Kept next to the JS rule so the two change together (a test compares them).
 * license_expiry is a date column (migration 0023). The cast through text keeps
 * the predicate valid on a scratch database that created it as text.
 */
export const LICENCE_OFF_LIVE_SQL = `(
  lower(btrim(coalesce(license_status, ''))) in ('expired', 'suspended', 'revoked')
  or (
    license_expiry is not null
    and nullif(btrim(license_expiry::text), '')::date < (now() at time zone '${LICENCE_TIME_ZONE}')::date
  )
)`;

/* ---------- Daycare desk notice ---------- */

export type LicenceNoticeTone = "danger" | "warning";

/** Copy keys in copy-en / copy-fr and the eight packs. */
export type LicenceNoticeKey =
  | "licenceNoticeExpired"
  | "licenceNoticeExpiredNoDate"
  | "licenceNoticeFinal"
  | "licenceNoticeSuspended"
  | "licenceNoticeRevoked"
  | "licenceNoticeDue";

export type LicenceNoticeLabelKey =
  | "licenceNoticeExpiredLabel"
  | "licenceNoticeFinalLabel"
  | "licenceNoticeSuspendedLabel"
  | "licenceNoticeRevokedLabel"
  | "licenceNoticeDueLabel";

export type LicenceNotice = {
  tone: LicenceNoticeTone;
  labelKey: LicenceNoticeLabelKey;
  sentenceKey: LicenceNoticeKey;
  /** Date on file, for {date}. */
  expiry: string | null;
  /** Days the listing is still live, for {days}. Only in the countdown. */
  daysLeft: number | null;
};

/**
 * What the centre is told. Null means nothing to show.
 * A missing date is not a notice here: Admin follows those up.
 */
export function licenceNotice(compliance: LicenceCompliance): LicenceNotice | null {
  const { state, expiry } = compliance;
  if (state === "revoked") {
    return { tone: "danger", labelKey: "licenceNoticeRevokedLabel", sentenceKey: "licenceNoticeRevoked", expiry, daysLeft: null };
  }
  if (state === "suspended") {
    return { tone: "danger", labelKey: "licenceNoticeSuspendedLabel", sentenceKey: "licenceNoticeSuspended", expiry, daysLeft: null };
  }
  if (state === "expired") {
    // A reviewer's mark is cleared by a reviewer, so that sentence sends the centre to support.
    const dated = Boolean(expiry) && !compliance.markedExpired;
    return {
      tone: "danger",
      labelKey: "licenceNoticeExpiredLabel",
      sentenceKey: dated ? "licenceNoticeExpired" : "licenceNoticeExpiredNoDate",
      expiry,
      daysLeft: null,
    };
  }
  if (state === "final_days") {
    return { tone: "danger", labelKey: "licenceNoticeFinalLabel", sentenceKey: "licenceNoticeFinal", expiry, daysLeft: compliance.daysLeft };
  }
  if (state === "due_soon") {
    return { tone: "warning", labelKey: "licenceNoticeDueLabel", sentenceKey: "licenceNoticeDue", expiry, daysLeft: null };
  }
  return null;
}

/** Fill {name}, {date} and {days}. Unknown values leave no braces behind. */
export function fillLicenceNotice(template: string, values: { name: string; date?: string | null; days?: number | null }): string {
  return template
    .replaceAll("{name}", values.name)
    .replaceAll("{date}", values.date || "")
    .replaceAll("{days}", values.days == null ? "" : String(values.days));
}

/* ---------- Admin and government lists ---------- */

export type LicenceComplianceRow = {
  id: string;
  slug: string;
  name: string;
  city: string;
  province: string;
  licenseNumber: string | null;
  state: LicenceComplianceState;
  expiry: string | null;
  /** First day the listing is not live: the day after the date on file. */
  offLiveOn: string | null;
  /** Shown to parents in search today. */
  live: boolean;
  /** A centre account manages this listing. */
  claimed: boolean;
};

export type LicenceComplianceCounts = Record<Exclude<LicenceComplianceState, "ok">, number>;

export type LicenceComplianceReport = {
  /** False when the list could not be read. The screen says so instead of showing zero. */
  available: boolean;
  generatedAt: string;
  /** "ALL" or a province code. */
  province: string;
  rows: LicenceComplianceRow[];
  counts: LicenceComplianceCounts;
  /** Real listings in scope, and how many of them have an expiry date on file. */
  listings: number;
  datesOnFile: number;
  /** True when more rows matched than the list can show. */
  truncated: boolean;
};

export function emptyLicenceCounts(): LicenceComplianceCounts {
  return { revoked: 0, suspended: 0, expired: 0, final_days: 0, due_soon: 0, no_date: 0 };
}

export function countLicenceStates(rows: readonly { state: LicenceComplianceState }[]): LicenceComplianceCounts {
  const counts = emptyLicenceCounts();
  for (const row of rows) {
    if (row.state !== "ok") counts[row.state] += 1;
  }
  return counts;
}

export function sortLicenceRows<T extends { state: LicenceComplianceState; expiry: string | null; name: string }>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      LICENCE_STATE_RANK[a.state] - LICENCE_STATE_RANK[b.state] ||
      String(a.expiry || "9999").localeCompare(String(b.expiry || "9999")) ||
      a.name.localeCompare(b.name),
  );
}

const STATE_LABEL: Record<LicenceComplianceState, { en: string; fr: string }> = {
  ok: { en: "Current", fr: "À jour" },
  no_date: { en: "No expiry date on file", fr: "Aucune date d’expiration au dossier" },
  due_soon: { en: "Expires within 2 months", fr: "Expire d’ici 2 mois" },
  final_days: { en: "Expires within 14 days", fr: "Expire d’ici 14 jours" },
  expired: { en: "Expired, not live", fr: "Expiré, hors ligne" },
  suspended: { en: "Suspended, not live", fr: "Suspendu, hors ligne" },
  revoked: { en: "Revoked, not live", fr: "Révoqué, hors ligne" },
};

export function licenceStateLabel(state: LicenceComplianceState, locale: string): string {
  return STATE_LABEL[state][locale === "fr" ? "fr" : "en"];
}
