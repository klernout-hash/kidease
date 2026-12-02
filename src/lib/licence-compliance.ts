/**
 * Licence compliance: one rule for the daycare desk, Admin and the government desk.
 * Pure, with no imports, so Node tests load this file directly.
 *
 * The dates here are the ones on the KidEase listing: entered by the centre or
 * recorded by a KidEase reviewer. The province is the authority. For that reason
 * parents are never shown an "expired" label: an affected listing just shows no badge.
 */

/** Time a centre has to upload a renewed licence after the date on file passes. */
export const LICENCE_GRACE_MONTHS = 2;
/** A licence this close to its date is listed as due soon. */
export const LICENCE_DUE_SOON_DAYS = 60;

export type LicenceComplianceState =
  /** A date is on file and it is more than LICENCE_DUE_SOON_DAYS away. */
  | "ok"
  /** No expiry date on the listing, and nothing marks the licence as bad. */
  | "no_date"
  | "due_soon"
  /** Past the date on file (inside the renewal period), or marked expired by a reviewer. */
  | "expired"
  /** Past the date on file and past the renewal period. */
  | "past_grace"
  | "suspended"
  | "revoked";

export type LicenceCompliance = {
  state: LicenceComplianceState;
  /** YYYY-MM-DD on the listing, or null. */
  expiry: string | null;
  /** Last day of the renewal period. Only set once the date on file has passed. */
  graceEndsOn: string | null;
  /** Whole days until the date on file. Negative once it has passed. */
  daysToExpiry: number | null;
  /** Whole days until the renewal period ends. Negative once it has ended. */
  daysToGraceEnd: number | null;
  /** True for expired, past_grace, suspended and revoked. */
  nonCompliant: boolean;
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
  past_grace: 2,
  expired: 3,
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

/** Calendar months, clamped to the end of a shorter month. Same result as Postgres `date + interval`. */
export function addMonthsIso(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10);
}

export function licenceCompliance(input: LicenceComplianceInput, now: Date = new Date()): LicenceCompliance {
  const status = String(input.licenseStatus ?? "").trim().toLowerCase();
  const expiry = isoDay(input.licenseExpiry);
  const today = now.toISOString().slice(0, 10);
  const daysToExpiry = expiry ? dayNumber(expiry) - dayNumber(today) : null;
  // A licence is good through its expiry day. It has passed on the day after.
  const passed = daysToExpiry != null && daysToExpiry < 0;
  const graceEndsOn = expiry && passed ? addMonthsIso(expiry, LICENCE_GRACE_MONTHS) : null;
  const daysToGraceEnd = graceEndsOn ? dayNumber(graceEndsOn) - dayNumber(today) : null;

  let state: LicenceComplianceState;
  if (status === "revoked") state = "revoked";
  else if (status === "suspended") state = "suspended";
  else if (passed && daysToGraceEnd != null && daysToGraceEnd < 0) state = "past_grace";
  else if (passed || status === "expired") state = "expired";
  else if (!expiry) state = "no_date";
  else if (daysToExpiry != null && daysToExpiry <= LICENCE_DUE_SOON_DAYS) state = "due_soon";
  else state = "ok";

  return {
    state,
    expiry,
    graceEndsOn,
    daysToExpiry,
    daysToGraceEnd,
    nonCompliant: state === "revoked" || state === "suspended" || state === "past_grace" || state === "expired",
  };
}

/* ---------- Daycare desk notice ---------- */

export type LicenceNoticeTone = "danger" | "warning";

/** Copy keys in copy-en / copy-fr and the eight packs. */
export type LicenceNoticeKey =
  | "licenceNoticeExpired"
  | "licenceNoticeExpiredNoDate"
  | "licenceNoticePastGrace"
  | "licenceNoticeSuspended"
  | "licenceNoticeRevoked"
  | "licenceNoticeDue";

export type LicenceNoticeLabelKey =
  | "licenceNoticeExpiredLabel"
  | "licenceNoticeSuspendedLabel"
  | "licenceNoticeRevokedLabel"
  | "licenceNoticeDueLabel";

export type LicenceNotice = {
  tone: LicenceNoticeTone;
  labelKey: LicenceNoticeLabelKey;
  sentenceKey: LicenceNoticeKey;
  /** Date on file, for {date}. */
  expiry: string | null;
  /** End of the renewal period, for {deadline}. */
  deadline: string | null;
};

/**
 * What the centre is told. Null means nothing to show.
 * A missing date is not a notice here: Admin follows those up.
 */
export function licenceNotice(compliance: LicenceCompliance): LicenceNotice | null {
  const { state, expiry, graceEndsOn } = compliance;
  if (state === "revoked") {
    return { tone: "danger", labelKey: "licenceNoticeRevokedLabel", sentenceKey: "licenceNoticeRevoked", expiry, deadline: null };
  }
  if (state === "suspended") {
    return { tone: "danger", labelKey: "licenceNoticeSuspendedLabel", sentenceKey: "licenceNoticeSuspended", expiry, deadline: null };
  }
  if (state === "past_grace") {
    return { tone: "danger", labelKey: "licenceNoticeExpiredLabel", sentenceKey: "licenceNoticePastGrace", expiry, deadline: graceEndsOn };
  }
  if (state === "expired") {
    return graceEndsOn
      ? { tone: "danger", labelKey: "licenceNoticeExpiredLabel", sentenceKey: "licenceNoticeExpired", expiry, deadline: graceEndsOn }
      : { tone: "danger", labelKey: "licenceNoticeExpiredLabel", sentenceKey: "licenceNoticeExpiredNoDate", expiry, deadline: null };
  }
  if (state === "due_soon") {
    return { tone: "warning", labelKey: "licenceNoticeDueLabel", sentenceKey: "licenceNoticeDue", expiry, deadline: null };
  }
  return null;
}

/** Fill {name}, {date} and {deadline}. Unknown values leave no braces behind. */
export function fillLicenceNotice(template: string, values: { name: string; date?: string | null; deadline?: string | null }): string {
  return template
    .replaceAll("{name}", values.name)
    .replaceAll("{date}", values.date || "")
    .replaceAll("{deadline}", values.deadline || "");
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
  graceEndsOn: string | null;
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
  return { revoked: 0, suspended: 0, past_grace: 0, expired: 0, due_soon: 0, no_date: 0 };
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
  due_soon: { en: "Expires within 60 days", fr: "Expire d’ici 60 jours" },
  expired: { en: "Expired, in renewal period", fr: "Expiré, période de renouvellement" },
  past_grace: { en: "Expired, renewal period over", fr: "Expiré, période de renouvellement terminée" },
  suspended: { en: "Suspended", fr: "Suspendu" },
  revoked: { en: "Revoked", fr: "Révoqué" },
};

export function licenceStateLabel(state: LicenceComplianceState, locale: string): string {
  return STATE_LABEL[state][locale === "fr" ? "fr" : "en"];
}
