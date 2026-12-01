/**
 * Compliance reminder copy (compliance calendar, staff screening) in the
 * recipient's own language. Pure: loaded by scripts/notification-routing.test.mjs.
 */

import { tx } from "./copy.ts";

type Locale = "en" | "fr";

export function complianceDateMail(locale: Locale, input: { kind: string; days: number }) {
  return {
    subject: tx(locale, "complianceDateSubject"),
    heading: tx(locale, "complianceDateHeading"),
    text: tx(locale, "complianceDateText")
      .replaceAll("{kind}", input.kind.replaceAll("_", " "))
      .replaceAll("{days}", String(input.days)),
    cta: tx(locale, "complianceDateCta"),
    reason: tx(locale, "complianceDateReason"),
  };
}

export function screeningDueMail(locale: Locale) {
  return {
    subject: tx(locale, "screeningDueSubject"),
    heading: tx(locale, "screeningDueHeading"),
    text: tx(locale, "screeningDueText"),
    cta: tx(locale, "screeningDueCta"),
    reason: tx(locale, "screeningDueReason"),
    sms: tx(locale, "screeningDueSms"),
  };
}
