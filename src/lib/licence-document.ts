/**
 * Licence document: the centre uploads its licence, KidEase reads the expiry date
 * from the file, and a KidEase reviewer confirms it before it counts.
 *
 * Kyle, Dec 2 2026: the centre does not type the date. The system puts it in and
 * greys it out, so a centre cannot give itself a later date.
 *
 * Pure. The model only proposes a date: `acceptLicenceRead` decides whether to keep it,
 * and nothing reaches the listing until an admin approves the document.
 */
import { z } from "zod";

export const LICENCE_DOC_KIND = "licence";
export const LICENCE_DOC_FEATURE = "licence-date";
/** A licence dated further ahead than this is treated as a misread. */
export const LICENCE_READ_MAX_YEARS_AHEAD = 10;

export const licenceReadSchema = z
  .object({
    isLicence: z.boolean(),
    expiryDate: z.string().nullable(),
    licenceNumber: z.string().nullable(),
  })
  .strict();

export type LicenceReadModel = z.infer<typeof licenceReadSchema>;

export const LICENCE_READ_SYSTEM = [
  "You read one photo of a child care licence, permit or certificate. Reply with JSON only.",
  "Keys: isLicence, expiryDate, licenceNumber.",
  "isLicence is true only when the photo is a government child care licence, permit or certificate.",
  "expiryDate is the day the licence expires or is valid until, as YYYY-MM-DD. Use null when no expiry date is printed, when only an issue date is printed, or when you cannot read it clearly.",
  "A numeric date such as 03/04/2027 is ambiguous. Use null unless the document itself states the order or the month is written in words.",
  "licenceNumber is the licence or permit number exactly as printed, or null.",
  "Never guess. Never work out a date from an issue date. Do not name any person.",
].join(" ");

export const LICENCE_READ_USER = "Read the expiry date and the licence number from this document.";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function realDay(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  if (!ISO_DAY.test(text)) return null;
  const at = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(at)) return null;
  return new Date(at).toISOString().slice(0, 10) === text ? text : null;
}

export type LicenceRead = {
  /** YYYY-MM-DD the model read and this code accepted, or null. */
  expiresOn: string | null;
  licenceNumber: string | null;
  /** "model" when a date was read, "none" when a reviewer has to enter it. */
  source: "model" | "none";
};

/**
 * Keep the model's date only when the photo is a licence, the date is a real day,
 * and it is not absurdly far ahead. A past date is kept: that is what the paper says,
 * and it leaves the listing off the site.
 */
export function acceptLicenceRead(model: LicenceReadModel | null | undefined, now: Date = new Date()): LicenceRead {
  const none: LicenceRead = { expiresOn: null, licenceNumber: null, source: "none" };
  if (!model || model.isLicence !== true) return none;
  const number = String(model.licenceNumber ?? "").trim().slice(0, 80) || null;
  const day = realDay(model.expiryDate);
  if (!day) return { expiresOn: null, licenceNumber: number, source: "none" };
  const limit = new Date(Date.UTC(now.getUTCFullYear() + LICENCE_READ_MAX_YEARS_AHEAD, now.getUTCMonth(), now.getUTCDate()));
  if (Date.parse(`${day}T00:00:00Z`) > limit.getTime()) return { expiresOn: null, licenceNumber: number, source: "none" };
  if (day < "2000-01-01") return { expiresOn: null, licenceNumber: number, source: "none" };
  return { expiresOn: day, licenceNumber: number, source: "model" };
}

/** A reviewer's date: a real calendar day, nothing else. */
export function reviewerLicenceDate(value: string | null | undefined): string | null {
  return realDay(value);
}

export type LicenceDocReview = "pending" | "approved" | "rejected";

export type LicenceDocumentView = {
  id: string;
  filename: string | null;
  /** Date read from the file, or entered by the reviewer. */
  expiresOn: string | null;
  reviewStatus: LicenceDocReview;
  reviewReason: string | null;
  uploadedAt: string | null;
};

export type LicenceDocumentState = {
  /** False when private file storage is not set up: the centre keeps the typed date field. */
  uploadAvailable: boolean;
  /** Expiry date on the listing today. */
  expiryOnFile: string | null;
  /** Newest upload for this centre, any review state. */
  latest: LicenceDocumentView | null;
};

export type AdminLicenceDocument = LicenceDocumentView & {
  daycareId: string;
  centreName: string;
  city: string;
  province: string;
  expiryOnFile: string | null;
  licenseStatus: string;
};

export const LICENCE_UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
export const LICENCE_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

export function isImageMime(mime: string | null | undefined): boolean {
  return /^image\/(jpeg|png|webp)$/i.test(String(mime || "").trim());
}
