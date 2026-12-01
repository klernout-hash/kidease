/**
 * New-bill email copy in the parent's own language (EN/FR), due date in local
 * Canadian time with the zone, signed by the KidEase team.
 * Pure: scripts/notification-routing.test.mjs loads this in Node.
 */

import { tx } from "./copy.ts";
import { formatLocalWhen, type RouteLocale } from "./notification-routing.ts";

function fill(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) out = out.replaceAll(`{${key}}`, value);
  return out;
}

/** Date-only due dates ("2026-12-01") are shown as that calendar day, never shifted by UTC. */
function dueLabel(dueAt: string, timeZone: string | null | undefined, locale: RouteLocale): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dueAt.trim());
  if (dateOnly) {
    const [y, m, d] = dueAt.trim().split("-").map(Number);
    const at = new Date(Date.UTC(y, m - 1, d, 12));
    return new Intl.DateTimeFormat(locale === "fr" ? "fr-CA" : "en-CA", {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(at);
  }
  return formatLocalWhen(dueAt, timeZone, locale);
}

export function billMailCopy(input: {
  locale: RouteLocale;
  parentName?: string | null;
  daycareName: string;
  amountLabel: string;
  period: string;
  dueAt?: string | null;
  timeZone?: string | null;
  payUrl: string;
}) {
  const locale = input.locale;
  const first = (input.parentName || "").trim().split(/\s+/)[0] || (locale === "fr" ? "" : "there");
  const subject = fill(tx(locale, "billNewMailSubject"), { name: input.daycareName });
  const greeting = first
    ? fill(tx(locale, "billNewMailHi"), { name: first })
    : tx(locale, "billNewMailHiPlain");
  const body = fill(tx(locale, "billNewMailBody"), {
    name: input.daycareName,
    amount: input.amountLabel,
    period: input.period,
  });
  const due = input.dueAt ? fill(tx(locale, "billNewMailDue"), { due: dueLabel(String(input.dueAt), input.timeZone, locale) }) : "";
  const payLine = fill(tx(locale, "billNewMailPay"), { url: input.payUrl });
  const cta = tx(locale, "billNewMailCta");
  const signoff = tx(locale, "mailSignoffTeam");
  const text = [greeting, "", `${body}${due ? ` ${due}` : ""}`, "", payLine, "", signoff].join("\n");
  return { subject, greeting, body, due, payLine, cta, signoff, text };
}
