/**
 * Call, Text and Email links that open the phone's own apps (Phone,
 * Messages / Google Messages, Mail / Gmail). KidEase has no in-app dialer.
 * Pure: scripts/native-feel.test.mjs loads it in Node.
 *
 * Canadian numbers are NANP: optional 1, then a 3-digit area code and a
 * 7-digit number whose first digits are 2-9. Extensions ("ext.", "x",
 * "poste", "#") ride as a dial pause (",") so both iOS and Android dial
 * them after the call connects. A number with an extension, or a toll-free
 * number, gets no Text link: neither takes a text message.
 */

import type { UiPlatform } from "./ui-platform.ts";

export type ParsedPhone = {
  /** +12045550123, or + and digits for a non-NANP number. */
  e164: string;
  /** NANP national digits (10), or "" for a non-NANP number. */
  national: string;
  ext: string;
  tollFree: boolean;
  nanp: boolean;
};

const TOLL_FREE = new Set(["800", "833", "844", "855", "866", "877", "888"]);
const EXT_SPLIT = /\s*(?:,|;|#|\bext\.?|\bextension\b|\bx\b|\bposte\b|\bp\.)\s*(\d{1,6})\s*$/i;

export function parsePhone(raw: string | null | undefined): ParsedPhone | null {
  let text = String(raw ?? "").trim();
  if (!text) return null;
  let ext = "";
  // "204-555-0123x45" (no space) as well as "ext. 45" / "poste 45".
  const tight = /^(.*\d)\s*x(\d{1,6})$/i.exec(text);
  const split = EXT_SPLIT.exec(text);
  if (split) {
    ext = split[1];
    text = text.slice(0, split.index);
  } else if (tight) {
    ext = tight[2];
    text = tight[1];
  }
  if (/[a-wyz]/i.test(text)) return null;
  const plus = text.trimStart().startsWith("+");
  let digits = text.replace(/\D/g, "");
  if (plus && !digits.startsWith("1")) {
    if (digits.length < 7 || digits.length > 15) return null;
    return { e164: `+${digits}`, national: "", ext, tollFree: false, nanp: false };
  }
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  return { e164: `+1${digits}`, national: digits, ext, tollFree: TOLL_FREE.has(digits.slice(0, 3)), nanp: true };
}

/** tel:+12045550123 or tel:+12045550123,45 (pause, then the extension). */
export function telHref(raw: string | null | undefined): string | null {
  const phone = parsePhone(raw);
  if (!phone) return null;
  return `tel:${phone.e164}${phone.ext ? `,${phone.ext}` : ""}`;
}

/** True when a Text button makes sense for this number. */
export function canText(raw: string | null | undefined): boolean {
  const phone = parsePhone(raw);
  return Boolean(phone && !phone.ext && !phone.tollFree);
}

/**
 * sms: link with an optional prefilled message. iOS Messages reads
 * "&body=", Android (Google Messages, Samsung Messages) reads "?body=".
 */
export function smsHref(raw: string | null | undefined, body = "", platform: UiPlatform = "web"): string | null {
  const phone = parsePhone(raw);
  if (!phone || phone.ext || phone.tollFree) return null;
  const text = body.trim().slice(0, 300);
  if (!text) return `sms:${phone.e164}`;
  const join = platform === "ios" ? "&" : "?";
  return `sms:${phone.e164}${join}body=${encodeURIComponent(text)}`;
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

export function isEmailAddress(raw: string | null | undefined): boolean {
  return EMAIL.test(String(raw ?? "").trim());
}

/** mailto: with subject and body encoded as %20, never "+". */
export function mailtoHref(raw: string | null | undefined, opts: { subject?: string; body?: string } = {}): string | null {
  const email = String(raw ?? "").trim();
  if (!isEmailAddress(email)) return null;
  const params: string[] = [];
  if (opts.subject?.trim()) params.push(`subject=${encodeURIComponent(opts.subject.trim())}`);
  if (opts.body?.trim()) params.push(`body=${encodeURIComponent(opts.body.trim())}`);
  return `mailto:${email}${params.length ? `?${params.join("&")}` : ""}`;
}

/**
 * Display form. English: (204) 555-0123 ext. 45. French (OQLF):
 * 204 555-0123, poste 45. Non-NANP numbers keep their + form.
 */
export function formatPhone(raw: string | null | undefined, locale = "en"): string {
  const phone = parsePhone(raw);
  if (!phone) return String(raw ?? "").trim();
  const fr = locale === "fr";
  let main: string;
  if (phone.nanp) {
    const n = phone.national;
    main = fr ? `${n.slice(0, 3)} ${n.slice(3, 6)}-${n.slice(6)}` : `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
    if (phone.tollFree) main = `1 ${fr ? main : `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}`}`;
  } else {
    main = phone.e164;
  }
  if (!phone.ext) return main;
  return fr ? `${main}, poste ${phone.ext}` : `${main} ext. ${phone.ext}`;
}
