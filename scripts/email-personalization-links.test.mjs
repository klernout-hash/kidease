/**
 * Every customer email template: personalised and fully linked. Nothing is sent.
 *
 * For each template, in English and French, rendered with a known recipient and with none:
 *  - the greeting uses the recipient's first name ("Hi Sam," / "Bonjour Sam,"), and falls back to
 *    "Hi there," / "Bonjour," when there is no name (sign-in code emails carry no greeting);
 *  - every href in the HTML is an absolute https (or mailto) link, never "#" and never relative;
 *  - no raw URL is shown as text in the HTML body (links are buttons or words);
 *  - every button's link is also in the plain-text part, which keeps the URLs.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { absoluteHref, brandedNotice, firstNameOf, renderBrandedEmail, renderBrandedText } from "../src/lib/email-layout.ts";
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
} from "../src/lib/notification-templates.ts";
import { claimCodeMail, claimUnmatchedMail, passwordResetMail, verifyEmailMail } from "../src/lib/account-mail-templates.ts";
import { tourNextStepLetter } from "../src/lib/tour-phase0.ts";
import { areaWaitlistLetter } from "../src/lib/area-waitlist.ts";
import {
  claimListingLetter,
  invoiceLetter,
  manualInvoiceReminderLetter,
  missingInfoLetter,
  onboardingLetter,
  parentProfileLetter,
  reviewRequestLetter,
  staleSpotLetter,
  tourFollowupLetter,
} from "../src/lib/automations.ts";

const NAME = "Sam Rivera";
const SITE = "https://www.kidease.ca";
const links = {
  0: `${SITE}/api/spots?n=0&token=t`,
  1: `${SITE}/api/spots?n=1&token=t`,
  2: `${SITE}/api/spots?n=2&token=t`,
  3: `${SITE}/api/spots?n=3&token=t`,
};
const withdrawal = (locale) => ({
  locale,
  parentName: "Sam Rivera",
  childName: "Emma",
  centreName: "Little Oaks Child Care",
  lastDay: "2026-12-18",
  reason: "We are moving to Brandon.",
  href: `${SITE}/provider/withdrawal`,
});

/**
 * name: how the greeting is checked.
 *   "recipient": the template is given the recipient's name by the sender, so it must say "Hi Sam,".
 *   "layout": the template has no name of its own; the layout greets from `recipientName` (the sender
 *             looks the name up from the account) and falls back to "Hi there,".
 *   "none": a sign-in style code mail, no greeting by design.
 */
const TEMPLATES = {
  "verify-email": ["recipient", (l) => verifyEmailMail({ locale: l, url: `${SITE}/verify?token=t`, name: NAME })],
  "password-reset": ["layout", (l) => passwordResetMail({ locale: l, url: `${SITE}/reset-password?token=t` })],
  "claim-code": ["none", (l) => claimCodeMail({ locale: l, centreName: "Little Oaks Child Care", code: "482913" })],
  "claim-unmatched": ["layout", (l) => claimUnmatchedMail({ locale: l, centreName: "Little Oaks Child Care", claimUrl: `${SITE}/claim` })],
  "actor-confirmation": ["layout", (l) => actorConfirmationEmail({ locale: l, kind: "tour_request" })],
  "contact-auto-reply": ["recipient", (l) => contactAutoReplyEmail({ locale: l, name: NAME })],
  "thread-message": [
    "recipient",
    (l) => threadMessageEmail({ locale: l, name: NAME, subject: "New message", preview: "See you Tuesday.", previewFr: "À mardi.", threadUrl: `${SITE}/inbox/t1` }),
  ],
  "parent-bill": [
    "recipient",
    (l) => parentBillEmail({ locale: l, parentName: NAME, daycareName: "Little Oaks Child Care", amountLabel: "$450.00", period: "December 2026", dueAt: "2026-12-05", payUrl: `${SITE}/pay/bill/b1` }),
  ],
  "bill-reminder": [
    "recipient",
    (l) =>
      billReminderEmail({ locale: l, parentName: NAME, childName: "Emma", centreName: "Little Oaks Child Care", centreEmail: "office@littleoaks.example", number: "INV-1042", amountCents: 45000, dueDate: "2026-12-05", payOnline: true, billHref: `${SITE}/pay/bill/b1` }),
  ],
  "spot-offer": [
    "recipient",
    (l) =>
      spotOfferEmail({ locale: l, parentName: NAME, childName: "Emma", centreName: "Little Oaks Child Care", ageGroup: "toddler", startDate: "2027-01-04", expiresAt: "2026-12-04T03:00:00Z", province: "MB", href: `${SITE}/offer/o1` }),
  ],
  "open-spots-checkin": ["layout", (l) => openSpotsCheckinEmail({ locale: l, centreName: "Little Oaks Child Care", views: 12, links })],
  "withdrawal-notice": ["layout", (l) => withdrawalNoticeEmail(withdrawal(l))],
  "withdrawal-cancelled": ["layout", (l) => withdrawalCancelledEmail(withdrawal(l))],
  "tour-followup-after-visit": [
    "recipient",
    (l) =>
      tourNextStepLetter({ locale: l, centre: "Little Oaks Child Care", applyPath: `/daycare/little-oaks`, parentName: NAME, tourAt: "2026-12-08T16:00:00Z", timeZone: "America/Winnipeg", address: "123 Main St, Winnipeg, MB" }),
  ],
  "area-waitlist": [
    "layout",
    (l) => areaWaitlistLetter({ locale: l, centre: "Little Oaks Child Care", city: "Winnipeg", place: "Osborne", km: 2, ageBand: "toddler", url: `${SITE}/daycare/little-oaks`, manageUrl: `${SITE}/account?section=alerts` }),
  ],
  "automation-missing-info": ["layout", (l) => missingInfoLetter({ locale: l, centreName: "Little Oaks Child Care", missing: ["hours", "photos"] })],
  "automation-parent-profile": ["layout", (l) => parentProfileLetter(l)],
  "automation-onboarding-d0": ["layout", (l) => onboardingLetter({ locale: l, centreName: "Little Oaks Child Care", step: "d0" })],
  "automation-onboarding-d7": ["layout", (l) => onboardingLetter({ locale: l, centreName: "Little Oaks Child Care", step: "d7" })],
  "automation-claim-listing": ["layout", (l) => claimListingLetter({ locale: l, centreName: "Little Oaks Child Care", daycareId: "d1" })],
  "automation-stale-spot": ["layout", (l) => staleSpotLetter({ locale: l, centreName: "Little Oaks Child Care" })],
  "automation-invoice-reminder": ["layout", (l) => invoiceLetter({ locale: l, centreName: "Little Oaks Child Care", number: "INV-1042", stage: "due", kind: "remind" })],
  "automation-invoice-dunning": ["layout", (l) => invoiceLetter({ locale: l, centreName: "Little Oaks Child Care", number: "INV-1042", stage: "fail_0", kind: "dunning", billId: "b1" })],
  "automation-invoice-manual": ["layout", (l) => manualInvoiceReminderLetter({ locale: l, centreName: "Little Oaks Child Care", number: "INV-1042" })],
  "automation-tour-followup": ["layout", (l) => tourFollowupLetter({ locale: l, centreName: "Little Oaks Child Care", slug: "little-oaks" })],
  "automation-review-request": ["layout", (l) => reviewRequestLetter({ locale: l, centreName: "Little Oaks Child Care", slug: "little-oaks" })],
};

/** Visible text: the HTML without tags, style, head and the hidden preheader (character scan, not regex-stripped). */
function visibleText(html) {
  let rest = html;
  const cut = (open, close) => {
    const i = rest.indexOf(open);
    if (i < 0) return;
    const j = rest.indexOf(close, i);
    rest = j < 0 ? rest.slice(0, i) : rest.slice(0, i) + rest.slice(j + close.length);
  };
  cut("<head>", "</head>");
  for (let i = 0; i < 50 && rest.includes("<!--"); i += 1) cut("<!--", "-->");
  cut('<div style="display:none', "</div>");
  let out = "";
  let inTag = false;
  for (const ch of rest) {
    if (ch === "<") {
      inTag = true;
      out += " ";
    } else if (ch === ">" && inTag) inTag = false;
    else if (!inTag) out += ch;
  }
  return out;
}

function hrefs(html) {
  return [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

for (const [name, [greetKind, build]] of Object.entries(TEMPLATES)) {
  for (const locale of ["en", "fr"]) {
    test(`email ${name} (${locale}): personalised, every link absolute and clickable`, () => {
      const mail = build(locale);
      // The same mail as the sender sends it: with the account's name when the template has none of its own.
      const named = { ...mail.branded, recipientName: mail.branded.recipientName ?? NAME };
      for (const [label, input] of [["as built", mail.branded], ["with the account name", named]]) {
        const html = renderBrandedEmail(input);
        const text = renderBrandedText(input);

        // Greeting.
        if (greetKind !== "none") {
          const first = label === "as built" && greetKind === "layout" ? null : "Sam";
          const want = locale === "en" ? (first ? `Hi ${first},` : "Hi there,") : first ? `Bonjour ${first},` : "Bonjour,";
          assert.ok(html.includes(`>${want}</p>`), `${name} ${label}: html greeting "${want}"`);
          assert.ok(text.includes(want), `${name} ${label}: text greeting "${want}"`);
        } else {
          assert.doesNotMatch(visibleText(html), /\bHi (there|Sam)\b|Bonjour/);
        }

        // Links: absolute, https/mailto, never "#".
        const all = hrefs(html);
        assert.ok(all.length >= 3, `${name}: has links (footer at least)`);
        for (const href of all) {
          assert.match(href, /^(https:\/\/|mailto:)/, `${name} ${label}: href "${href}" is absolute`);
        }
        assert.ok(!all.includes("#"), `${name}: no dead "#" link`);

        // No raw URL shown as text in the body.
        assert.doesNotMatch(visibleText(html), /https?:\/\//, `${name} ${label}: raw URL visible in the HTML body`);

        // The plain text keeps every button's URL.
        const buttons = [input.cta?.href, input.secondary?.href].filter(Boolean).map((href) => absoluteHref(href));
        for (const url of buttons) assert.ok(text.includes(url), `${name} ${label}: text part has ${url}`);
      }
    });
  }
}

test("the tour follow-up email has the heading, greeting, tour details and one button", () => {
  const en = tourNextStepLetter({
    locale: "en",
    centre: "Little Oaks Child Care",
    applyPath: "/daycare/little-oaks",
    parentName: "Sam Rivera",
    tourAt: "2026-12-08T16:00:00Z",
    timeZone: "America/Winnipeg",
    address: "123 Main St, Winnipeg, MB",
  });
  assert.match(en.html, />Thanks for visiting Little Oaks Child Care</);
  assert.match(en.html, />Hi Sam,</);
  // The hour comes from the machine's tz database, so the test checks the shape, not the hour.
  assert.match(en.html, /Tuesday, December 8 at \d{1,2}:00[\s\u00a0\u202f]?[ap]\.m\./);
  assert.match(en.html, /123 Main St, Winnipeg, MB/);
  assert.equal((en.html.match(/class="ke-btn"/g) || []).length, 1);
  assert.match(en.html, /href="https:\/\/www\.kidease\.ca\/daycare\/little-oaks"/);
  assert.equal(en.subject, "Next step after your tour at Little Oaks Child Care");
  const fr = tourNextStepLetter({ locale: "fr", centre: "Les Petits Chênes", applyPath: "/fr/daycare/les-petits-chenes", parentName: "Chloé Martin", tourAt: "2026-12-08T16:00:00Z" });
  assert.match(fr.html, />Merci d’avoir visité Les Petits Chênes</);
  assert.match(fr.html, />Bonjour Chloé,</);
  assert.match(fr.html, /mardi 8 décembre à \d{1,2}[\s\u00a0\u202f]?h[\s\u00a0\u202f]?00|mardi 8 décembre à \d{1,2}:00/);
  // No tour details known: no empty details card, still a greeting.
  const bare = tourNextStepLetter({ locale: "en", centre: "Little Oaks Child Care", applyPath: "/daycare/little-oaks" });
  assert.match(bare.html, />Hi there,</);
  assert.doesNotMatch(bare.html, /class="ke-panel"/);
});

test("the logo keeps the portrait shape of the logo file (673 x 893)", () => {
  const html = renderBrandedEmail(brandedNotice({ heading: "Hello", text: "Hi" }));
  assert.match(html, /<img src="https:\/\/www\.kidease\.ca\/logo-transparent\.png" width="24" height="32"/);
  assert.match(html, /width:24px;height:32px/);
});

test("links: relative paths become absolute, URLs in text become words, emails become mailto", () => {
  const html = renderBrandedEmail(
    brandedNotice({
      heading: "Links",
      text: "Open your tracker: https://www.kidease.ca/parent?tab=tours&x=1\n\nRead https://www.kidease.ca/help first. Write to support@kidease.ca.",
      cta: { label: "Go", href: "/parent?tab=tours" },
      secondary: { label: "More", href: "http://www.kidease.ca/help" },
    }),
  );
  assert.match(html, /<a href="https:\/\/www\.kidease\.ca\/parent\?tab=tours&amp;x=1"[^>]*>Open your tracker<\/a>/);
  assert.match(html, /Read <a href="https:\/\/www\.kidease\.ca\/help"[^>]*>this link<\/a> first/);
  assert.match(html, /<a href="mailto:support@kidease\.ca"[^>]*>support@kidease\.ca<\/a>/);
  assert.match(html, /class="ke-btn" style="[^"]*">Go<\/a>/);
  assert.match(html, /<a href="https:\/\/www\.kidease\.ca\/parent\?tab=tours" class="ke-btn"/);
  assert.match(html, /<a href="https:\/\/www\.kidease\.ca\/help" class="ke-btn2"/);
  assert.doesNotMatch(visibleText(html), /https?:\/\//);
  assert.equal(absoluteHref("/x?y=1"), "https://www.kidease.ca/x?y=1");
  assert.equal(absoluteHref("/x", "https://staging.kidease.ca/"), "https://staging.kidease.ca/x");
  assert.equal(absoluteHref("javascript:alert(1)"), "#");
  assert.equal(absoluteHref("//evil.example/x"), "#");
});

test("French text says ce lien and Ouvrir le lien", () => {
  const html = renderBrandedEmail(brandedNotice({ locale: "fr", heading: "Liens", text: "Voyez https://www.kidease.ca/aide ici.\n\nhttps://www.kidease.ca/aide" }));
  assert.match(html, />ce lien</);
  assert.match(html, />Ouvrir le lien</);
});

test("greeting: first name, graceful fallback, no double greeting, hostile names stay escaped", () => {
  assert.equal(firstNameOf("amelia wright"), "Amelia");
  assert.equal(firstNameOf("  Chloé  Martin "), "Chloé");
  assert.equal(firstNameOf("parent@example.com"), null);
  assert.equal(firstNameOf(""), null);
  assert.equal(firstNameOf(null), null);
  assert.equal(firstNameOf("Parent"), null);
  const input = { locale: "en", preheader: "x", heading: "H", blocks: [{ kind: "p", text: "Body" }] };
  assert.match(renderBrandedEmail({ ...input, recipientName: "Amelia Wright" }), />Hi Amelia,</);
  assert.match(renderBrandedEmail({ ...input, recipientName: "amelia@example.com" }), />Hi there,</);
  assert.match(renderBrandedEmail({ ...input, locale: "fr", recipientName: "Amélie Roy" }), />Bonjour Amélie,</);
  // The sender's own greeting wins; "" means none.
  assert.match(renderBrandedEmail({ ...input, greeting: "Dear team,", recipientName: "Sam" }), />Dear team,</);
  assert.doesNotMatch(renderBrandedEmail({ ...input, greeting: "" }), />Hi there,</);
  // A body that already opens with a greeting is not greeted twice.
  const twice = renderBrandedEmail({ ...input, recipientName: "Sam", blocks: [{ kind: "p", text: "Hi Sam, quick note." }] });
  assert.equal((twice.match(/Hi Sam/g) || []).length, 1);
  // Names are text, never markup.
  const hostile = renderBrandedEmail({ ...input, recipientName: "<script>alert(1)</script> Bob" });
  assert.ok(!hostile.includes("<script"));
  // Quebec bilingual: both halves are greeted.
  const qc = renderBrandedEmail({ ...input, locale: "fr-qc", recipientName: "Chloé Martin", en: { heading: "H", blocks: [{ kind: "p", text: "Body" }] } });
  assert.match(qc, />Bonjour Chloé,</);
  assert.match(qc, />Hi Chloé,</);
});

test("sign-in code emails stay short: no greeting, no sign-off", () => {
  const mail = claimCodeMail({ locale: "en", centreName: "Little Oaks Child Care", code: "482913" });
  const html = renderBrandedEmail({ ...mail.branded, recipientName: "Sam Rivera" });
  assert.doesNotMatch(visibleText(html), /Hi Sam|Hi there/);
});
