/**
 * Renders every customer email template in English and French and compares
 * subject + plain text + HTML with the files in
 * scripts/__snapshots__/transactional-email/. Nothing is sent.
 *
 * After an intended copy or layout change, regenerate and review the diff:
 *   UPDATE_EMAIL_SNAPSHOTS=1 node --experimental-strip-types --test scripts/transactional-email-snapshots.test.mjs
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { renderBrandedEmail, renderBrandedText } from "../src/lib/email-layout.ts";
import {
  actorConfirmationEmail,
  billReminderEmail,
  contactAutoReplyEmail,
  openSpotsCheckinEmail,
  parentBillEmail,
  spotOfferEmail,
  threadMessageEmail,
  withdrawalCancelledEmail,
  withdrawalNoticeEmail,
  formatDeadline,
  provinceTimeZone,
} from "../src/lib/notification-templates.ts";
import { claimCodeMail, claimUnmatchedMail, passwordResetMail, verifyEmailMail } from "../src/lib/account-mail-templates.ts";

const dir = new URL("./__snapshots__/transactional-email/", import.meta.url);
const update = process.env.UPDATE_EMAIL_SNAPSHOTS === "1";

const withdrawal = (locale) => ({
  locale,
  parentName: "Sam Rivera",
  childName: "Emma",
  centreName: "Little Oaks Child Care",
  lastDay: "2026-12-18",
  reason: "We are moving to Brandon.",
  href: "https://www.kidease.ca/provider/withdrawal",
});

/** Fixed inputs only: no clock, no env, no network. */
const TEMPLATES = {
  "verify-email": (locale) => verifyEmailMail({ locale, url: "https://www.kidease.ca/verify?token=preview", name: "Sam Rivera", notLiveLine: true }),
  "password-reset": (locale) => passwordResetMail({ locale, url: "https://www.kidease.ca/reset-password?token=preview" }),
  "claim-code": (locale) => claimCodeMail({ locale, centreName: "Little Oaks Child Care", code: "482913" }),
  "claim-unmatched": (locale) => claimUnmatchedMail({ locale, centreName: "Little Oaks Child Care", claimUrl: "https://www.kidease.ca/claim" }),
  "actor-confirmation": (locale) => actorConfirmationEmail({ locale, kind: "tour_request" }),
  "contact-auto-reply": (locale) => contactAutoReplyEmail({ locale, name: "Sam Rivera" }),
  "thread-message": (locale) =>
    threadMessageEmail({
      locale,
      name: "Sam Rivera",
      subject: locale === "fr" ? "Nouveau message de Little Oaks" : "New message from Little Oaks",
      preview: "We can do a tour on Tuesday at 10.",
      previewFr: "Nous pouvons faire une visite mardi à 10 h.",
      threadUrl: "https://www.kidease.ca/inbox/t_preview",
    }),
  "parent-bill": (locale) =>
    parentBillEmail({
      locale,
      parentName: "Sam Rivera",
      daycareName: "Little Oaks Child Care",
      amountLabel: locale === "fr" ? "450,00 $" : "$450.00",
      period: "December 2026",
      dueAt: "2026-12-05",
      payUrl: "https://www.kidease.ca/pay/bill/b_preview",
    }),
  "bill-reminder": (locale) =>
    billReminderEmail({
      locale,
      parentName: "Sam Rivera",
      childName: "Emma",
      centreName: "Little Oaks Child Care",
      centreEmail: "office@littleoaks.example",
      number: "INV-1042",
      amountCents: 45000,
      dueDate: "2026-12-05",
      payOnline: true,
      billHref: "https://www.kidease.ca/pay/bill/b_preview",
    }),
  "spot-offer": (locale) =>
    spotOfferEmail({
      locale,
      parentName: "Sam Rivera",
      childName: "Emma",
      centreName: "Little Oaks Child Care",
      ageGroup: "toddler",
      startDate: "2027-01-04",
      expiresAt: DEADLINE_AT,
      province: "MB",
      href: "https://www.kidease.ca/offer/o_preview",
    }),
  "open-spots-checkin": (locale) =>
    openSpotsCheckinEmail({
      locale,
      centreName: "Little Oaks Child Care",
      views: 12,
      links: {
        0: "https://www.kidease.ca/api/spots?n=0&token=preview",
        1: "https://www.kidease.ca/api/spots?n=1&token=preview",
        2: "https://www.kidease.ca/api/spots?n=2&token=preview",
        3: "https://www.kidease.ca/api/spots?n=3&token=preview",
      },
    }),
  "withdrawal-notice": (locale) => withdrawalNoticeEmail(withdrawal(locale)),
  "withdrawal-cancelled": (locale) => withdrawalCancelledEmail(withdrawal(locale)),
};

/** ICU versions differ in which space they put before "p.m." and "$". Compare words, not space kinds. */
function normalize(value) {
  return value.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\r\n/g, "\n");
}

/** Time-zone names come from the machine's tz database, so the deadline is checked on its own below. */
const DEADLINE_AT = "2026-12-04T03:00:00Z";
function deadlineText(locale) {
  return normalize(formatDeadline(DEADLINE_AT, locale, provinceTimeZone("MB")));
}

function snapshotOf(mail, locale = mail.branded.locale) {
  const html = renderBrandedEmail(mail.branded);
  const text = renderBrandedText(mail.branded);
  const deadline = deadlineText(locale === "fr" ? "fr" : "en");
  const file = normalize(`subject: ${mail.subject}\n\n----- text -----\n${text}\n\n----- html -----\n${html}\n`).split(deadline).join("{{deadline}}");
  return { html, text, file };
}

const TEAM = { en: "The KidEase team", fr: "L’équipe KidEase" };
const MARKETING = /\b(promo(tion)?s?|discount|coupon|limited time|special offer|newsletter|upgrade now|buy now)\b/i;

for (const [name, build] of Object.entries(TEMPLATES)) {
  for (const locale of ["en", "fr"]) {
    test(`email ${name} (${locale}): branded layout, one button, matching text, snapshot`, () => {
      const mail = build(locale);
      const b = mail.branded;
      const { html, text, file } = snapshotOf(mail);

      // Recipient's language.
      assert.equal(b.locale, locale);
      assert.match(html, new RegExp(`<html lang="${locale === "fr" ? "fr-CA" : "en-CA"}"`));

      // One layout: logo, brand name, footer with sender identity and contact.
      assert.match(html, /logo-transparent\.png/);
      assert.match(html, />KidEase</);
      assert.match(html, /support@kidease\.ca/);
      assert.match(html, /Winnipeg/);
      assert.match(text, /support@kidease\.ca/);

      // At most one primary button.
      assert.ok((html.match(/class="ke-btn"/g) ?? []).length <= 1, "more than one primary button");

      // Signed by the team, never a person.
      if (b.signoff !== false) {
        assert.ok(html.includes(TEAM[locale]), "team sign-off");
        assert.ok(text.includes(TEAM[locale]), "team sign-off in text");
      }
      assert.doesNotMatch(`${html}\n${text}`, /\bKyle\b/);

      // Plain text carries what the HTML asks the reader to do.
      assert.ok(text.includes(b.heading), "heading in text");
      if (b.cta) assert.ok(text.includes(b.cta.href), "button link in text");
      for (const block of b.blocks) {
        if (block.kind === "code") assert.ok(text.includes(block.text), "code in text");
        if (block.kind === "p") assert.ok(text.includes(block.text), `paragraph in text: ${block.text}`);
      }

      // Opt-in mail has CASL unsubscribe + mailing address; service mail has neither and no marketing.
      if (b.unsubscribeUrl) {
        assert.ok(html.includes(b.unsubscribeUrl) && text.includes(b.unsubscribeUrl), "unsubscribe link");
        assert.match(html, /10037493 Manitoba Ltd\./);
      } else {
        assert.doesNotMatch(html, /unsubscribe|désabonner/i);
        assert.doesNotMatch(`${html}\n${text}`, MARKETING);
      }

      const path = new URL(`${name}.${locale}.snap`, dir);
      if (update || !existsSync(path)) {
        assert.ok(update, `Missing snapshot ${name}.${locale}.snap. Run with UPDATE_EMAIL_SNAPSHOTS=1 and review it.`);
        mkdirSync(dir, { recursive: true });
        writeFileSync(path, file);
        return;
      }
      assert.equal(file, normalize(readFileSync(path, "utf8")), `${name}.${locale} changed. Review, then UPDATE_EMAIL_SNAPSHOTS=1.`);
    });
  }
}

test("deadlines show local time with the zone", () => {
  for (const locale of ["en", "fr"]) {
    const { text } = snapshotOf(TEMPLATES["spot-offer"](locale));
    const deadline = deadlineText(locale);
    assert.ok(normalize(text).includes(deadline), "deadline in text");
    // Local clock time plus a zone name (CST/CDT, HNC/HAC, or the tz database's equivalent).
    assert.match(deadline, locale === "fr" ? /\d{1,2} h \d{2} [A-Z]{2,5}$/ : /\d{1,2}:\d{2} [ap]\.m\. [A-Z]{2,5}$/);
  }
});

test("every template is listed for both languages", () => {
  assert.ok(Object.keys(TEMPLATES).length >= 13);
});
