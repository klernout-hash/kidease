/**
 * India pilot: what a centre listing, a tour request and a centre's reply may
 * hold. Pure; tested in scripts/india-tables.test.mjs.
 *
 * The pilot is for adults. A request is the adult's own contact details, the
 * centre, a date and a time of day. There is no field for a child's name, age
 * or birth date, no note, and no free text from a family or a centre. A field
 * this file does not name is refused, so a new one cannot slip in unseen.
 */

export const TOUR_SLOTS = ["morning", "afternoon", "evening"] as const;
export type TourSlot = (typeof TOUR_SLOTS)[number];

export const TOUR_REPLY_KINDS = ["confirm", "decline", "propose_time"] as const;
export type TourReplyKind = (typeof TOUR_REPLY_KINDS)[number];

export const TOUR_REQUEST_STATUSES = [
  "requested",
  "confirmed",
  "declined",
  "new_time_proposed",
  "cancelled",
] as const;
export type TourRequestStatus = (typeof TOUR_REQUEST_STATUSES)[number];

/** A centre can still answer a request in one of these states. */
export const ANSWERABLE_STATUSES: readonly TourRequestStatus[] = ["requested", "new_time_proposed"];

export const CENTRE_TYPES = ["daycare", "preschool"] as const;
export type CentreType = (typeof CENTRE_TYPES)[number];

/** How far ahead a tour can be asked for. A product choice, not a legal one. */
export const TOUR_MAX_DAYS_AHEAD = 60;

export const INDIA_TIME_ZONE = "Asia/Kolkata";

/** Today's date in India as YYYY-MM-DD. */
export function indiaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: INDIA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** A real calendar date written YYYY-MM-DD, or null. */
export function isoDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== value) return null;
  return value;
}

function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** A tour date must be after today (India time) and not too far ahead. */
export function tourDateAllowed(date: unknown, today: string): boolean {
  const day = isoDate(date);
  if (!day || !isoDate(today)) return false;
  return day > today && day <= addDays(today, TOUR_MAX_DAYS_AHEAD);
}

export function isTourSlot(value: unknown): value is TourSlot {
  return typeof value === "string" && (TOUR_SLOTS as readonly string[]).includes(value);
}

/**
 * An Indian phone number as +91 and ten digits, or null. Accepts spaces,
 * dashes, a leading 0 and a leading 91 or +91.
 */
export function indiaPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || /[^0-9+\-\s()]/.test(raw)) return null;
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    if (!digits.startsWith("91")) return null;
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.length === 10 ? `+91${digits}` : null;
}

/** Six digits. */
export function indiaPinCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const pin = value.replace(/\s/g, "");
  return /^[0-9]{6}$/.test(pin) ? pin : null;
}

function contactEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/**
 * The adult's own name. Letters, spaces and the marks names use. Digits in any
 * script are refused so the field cannot carry a birth date, an age or a
 * phone number, and so is more than one line.
 */
function adultName(value: unknown): string | null {
  if (typeof value !== "string" || /[\n\r\t]/.test(value)) return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) return null;
  if (/[\p{Nd}<>@:/\\]/u.test(name)) return null;
  return name;
}

export type TourRequestInput = {
  centreId: string;
  adultName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  preferredDate: string;
  preferredSlot: TourSlot;
};

/** The only fields a tour request may carry. */
export const TOUR_REQUEST_FIELDS = [
  "centreId",
  "adultName",
  "contactPhone",
  "contactEmail",
  "preferredDate",
  "preferredSlot",
] as const;

export type TourFieldError =
  | "not-an-object"
  | "unknown-field"
  | "centreId"
  | "adultName"
  | "contact"
  | "contactPhone"
  | "contactEmail"
  | "preferredDate"
  | "preferredSlot"
  | "kind"
  | "proposedDate"
  | "proposedSlot";

export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: TourFieldError[] };

function plainObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function blank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && !value.trim());
}

/**
 * Check a tour request before it is stored. Any field not in
 * TOUR_REQUEST_FIELDS is refused (a child's name, an age, a note), not dropped
 * quietly, so the form and the server cannot drift apart.
 */
export function parseTourRequest(input: unknown, today: string): Parsed<TourRequestInput> {
  const body = plainObject(input);
  if (!body) return { ok: false, errors: ["not-an-object"] };
  const errors: TourFieldError[] = [];
  if (Object.keys(body).some((key) => !(TOUR_REQUEST_FIELDS as readonly string[]).includes(key))) {
    errors.push("unknown-field");
  }
  const centreId =
    typeof body.centreId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.centreId)
      ? body.centreId
      : null;
  if (!centreId) errors.push("centreId");
  const name = adultName(body.adultName);
  if (!name) errors.push("adultName");
  const phone = blank(body.contactPhone) ? null : indiaPhone(body.contactPhone);
  if (!blank(body.contactPhone) && !phone) errors.push("contactPhone");
  const email = blank(body.contactEmail) ? null : contactEmail(body.contactEmail);
  if (!blank(body.contactEmail) && !email) errors.push("contactEmail");
  if (blank(body.contactPhone) && blank(body.contactEmail)) errors.push("contact");
  if (!tourDateAllowed(body.preferredDate, today)) errors.push("preferredDate");
  if (!isTourSlot(body.preferredSlot)) errors.push("preferredSlot");
  if (errors.length > 0 || !centreId || !name) return { ok: false, errors };
  return {
    ok: true,
    value: {
      centreId,
      adultName: name,
      contactPhone: phone,
      contactEmail: email,
      preferredDate: body.preferredDate as string,
      preferredSlot: body.preferredSlot as TourSlot,
    },
  };
}

export type TourReplyInput =
  | { kind: "confirm" | "decline"; proposedDate: null; proposedSlot: null }
  | { kind: "propose_time"; proposedDate: string; proposedSlot: TourSlot };

/** The only fields a centre's reply may carry. No message text. */
export const TOUR_REPLY_FIELDS = ["kind", "proposedDate", "proposedSlot"] as const;

export function parseTourReply(input: unknown, today: string): Parsed<TourReplyInput> {
  const body = plainObject(input);
  if (!body) return { ok: false, errors: ["not-an-object"] };
  const errors: TourFieldError[] = [];
  if (Object.keys(body).some((key) => !(TOUR_REPLY_FIELDS as readonly string[]).includes(key))) {
    errors.push("unknown-field");
  }
  const kind = body.kind;
  if (kind !== "confirm" && kind !== "decline" && kind !== "propose_time") {
    return { ok: false, errors: [...errors, "kind"] };
  }
  if (kind === "propose_time") {
    if (!tourDateAllowed(body.proposedDate, today)) errors.push("proposedDate");
    if (!isTourSlot(body.proposedSlot)) errors.push("proposedSlot");
    if (errors.length > 0) return { ok: false, errors };
    return {
      ok: true,
      value: {
        kind,
        proposedDate: body.proposedDate as string,
        proposedSlot: body.proposedSlot as TourSlot,
      },
    };
  }
  if (!blank(body.proposedDate)) errors.push("proposedDate");
  if (!blank(body.proposedSlot)) errors.push("proposedSlot");
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { kind, proposedDate: null, proposedSlot: null } };
}

/** The request status a reply leaves behind. */
export function statusAfterReply(kind: TourReplyKind): TourRequestStatus {
  if (kind === "confirm") return "confirmed";
  if (kind === "decline") return "declined";
  return "new_time_proposed";
}

/** The facts that decide whether a centre is on the public list. */
export type CentreListingFacts = {
  cityId: string;
  status: string;
  verifiedAt: unknown;
  verifiedBy: string | null;
  evidenceSource: string | null;
  /** YYYY-MM-DD, or null when the evidence has no end date. */
  evidenceExpiresOn: string | null;
  isSynthetic: boolean;
};

export type ListingRefusal =
  | "other-city"
  | "not-active"
  | "not-verified"
  | "evidence-expired"
  | "synthetic-in-production";

/**
 * May this centre be shown to the public? Only an active centre in the served
 * city with a complete, unexpired verification record. Fake staging data is
 * never shown in production. The SQL in india-store.ts applies the same rule.
 */
export function centreListing(
  centre: CentreListingFacts,
  context: { cityId: string; today: string; production: boolean },
): { listed: true } | { listed: false; reason: ListingRefusal } {
  if (centre.cityId !== context.cityId) return { listed: false, reason: "other-city" };
  if (centre.status !== "active") return { listed: false, reason: "not-active" };
  if (!centre.verifiedAt || !centre.verifiedBy || !centre.evidenceSource) {
    return { listed: false, reason: "not-verified" };
  }
  if (centre.evidenceExpiresOn !== null && centre.evidenceExpiresOn < context.today) {
    return { listed: false, reason: "evidence-expired" };
  }
  if (centre.isSynthetic && context.production) {
    return { listed: false, reason: "synthetic-in-production" };
  }
  return { listed: true };
}
