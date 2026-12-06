/**
 * Shared personal-data patterns for analytics (PostHog) and error reports (Sentry).
 * No @/ imports: the PostHog and Sentry helpers load this file in Node tests.
 *
 * Never send: names, emails, phone numbers, child data, or message text.
 */

/** Property / field names that must never leave the app with a value. */
export const FORBIDDEN_ANALYTICS_KEY =
  /password|passwd|secret|authorization|cookie|token|bearer|api[_-]?key|otp|one[_-]?time|email|e-mail|phone|mobile|sms[_-]?to|^name$|[_-]name$|^(first|last|full|preferred|display|parent|child|guardian|kid)[_-]?name|child(?!ren_tagged_bucket|_count_bucket)|^kid|allerg|medical|medication|medicine|birthdate|birth[_-]?date|date[_-]?of[_-]?birth|^dob$|ssn|sin[_-]?number|health|emergency|doctor|epi-?pen|immuniz|diet|address|street|postal|zip[_-]?code|^body$|message[_-]?(body|text)|^message$|^text$|^content$|^note|[_-]notes?$|comment|^reply$|parent[_-]?note|staff[_-]?note/i;

const EMAIL = /[A-Z0-9._%+-]+(?:@|%40)[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// North American numbers with optional +1, separators, or parentheses. Ten digits in a row too.
// No lookbehind: older iOS Safari cannot parse it, and this file ships to the browser.
const PHONE = /(^|[^\w/])((?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})(?!\w)/g;
const SEALED = /\b(?:km1|ke1):[A-Za-z0-9_-]{16,}/g;

/** Replace emails, phone numbers, and sealed ciphertext inside free text. */
export function scrubPersonalText(value: string): string {
  return String(value)
    .replace(SEALED, "[sealed]")
    .replace(EMAIL, "[email]")
    .replace(PHONE, "$1[phone]");
}

export function looksPersonal(value: string): boolean {
  const text = String(value);
  EMAIL.lastIndex = 0;
  PHONE.lastIndex = 0;
  const hit = EMAIL.test(text) || PHONE.test(text);
  EMAIL.lastIndex = 0;
  PHONE.lastIndex = 0;
  return hit;
}
