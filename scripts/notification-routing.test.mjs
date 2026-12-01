// Approved notification blueprint: one table-driven check per event.
// For each event: recipients, channels, tier, locale, quiet hours, no
// self-notify, and a bell row. Plus: nothing about messages or children goes
// to GHL. Pure modules and source reads only: no database, no network, no
// real mail, SMS or push.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADMIN_REALTIME_KINDS,
  CATEGORY_TIER,
  GOVERNMENT_POLICY,
  MESSAGE_POLICY,
  NOTIFICATION_EVENTS,
  TIER_RULES,
  adminRealtime,
  channelsFor,
  deepLinkFor,
  deliveryDecision,
  eventRule,
  expiryMilestone,
  formatLocalWhen,
  ghlPayloadLeaks,
  isBlueprintQuietHour,
  recipientLocale,
  replySlaStage,
  selectCentreRecipients,
  smsAllowedNow,
  tierForCategory,
  withoutActor,
} from "../src/lib/notification-routing.ts";
import {
  OUTBOX_BELL_CATEGORIES,
  alertPushCopy,
  decideCustomerAlert,
  isAlertCategory,
  nextAlertSendAt,
  outboxRowInBell,
} from "../src/lib/alert-push.ts";
import { NOTIFICATION_TITLE_KEYS, isAllowedNotificationHref } from "../src/lib/notifications.ts";
import { billMailCopy } from "../src/lib/bill-mail-copy.ts";
import { complianceDateMail, screeningDueMail } from "../src/lib/compliance-mail-copy.ts";
import { ROLE_NOTICE_TITLE_KEYS, localizedNoticeTitle } from "../src/lib/role-notice-titles.ts";
import { providerAttentionFacts } from "../src/lib/attention-list.ts";
import { copy } from "../src/lib/copy.ts";
import { postGhlFormLead } from "../src/lib/ghl-form-lead.ts";
import { ghlSafeBody } from "../src/lib/ghl-api.ts";
import { hourInTimeZone } from "../src/lib/family-time.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

const ZONE = "America/Regina"; // permanent CST (UTC-6): stable across tzdata releases
// 22:30 and 06:30 Regina (CST, UTC-6) are quiet; 07:00 and 12:00 are not.
const NIGHT = new Date("2026-12-02T04:30:00.000Z");
const DAWN = new Date("2026-12-02T12:30:00.000Z");
const SEVEN = new Date("2026-12-02T13:00:00.000Z");
const NOON = new Date("2026-12-02T18:00:00.000Z");

/* ------------------------------------------------------------------ fixtures */

const OWNER = { userId: "u-owner", email: "owner@example.invalid", name: "Owner", role: "owner", locale: "fr", localeChosen: true };
const MANAGER = { userId: "u-manager", email: "manager@example.invalid", name: "Manager", role: "manager", locale: "en", localeChosen: true };
const STAFF = { userId: "u-staff", email: "staff@example.invalid", name: "Staff", role: "staff", locale: "fr", localeChosen: true };
const NO_MESSAGES = {
  userId: "u-nomsg",
  email: "nomsg@example.invalid",
  name: "No messages",
  role: "staff",
  preset: "custom",
  permissions: { messages: "none", requests: "none", calendar: "none" },
};
const CENTRE = [OWNER, MANAGER, STAFF, NO_MESSAGES];

/**
 * The blueprint, event by event. who: the people at the centre that the event
 * must reach (centre events), or "parent" / "admin".
 */
const TABLE = [
  { id: "E01", tier: 2, category: "enquiry", area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E02", tier: 2, category: "enquiry", area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E03", tier: 2, category: "enquiry", area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E04", tier: 3, category: "tour", parent: true, area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E05", tier: 3, category: "tour", parent: true },
  { id: "E06", tier: 3, category: "tour", parent: true, area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E07", tier: 3, category: "tour", parent: true, area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E08", tier: 3, category: "tour", parent: true, area: "calendar", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E10", tier: 2, category: "message", area: "messages", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E11", tier: 2, category: "message", parent: true },
  { id: "E12", tier: 3, category: "waitlist", parent: true },
  { id: "E13", tier: 2, category: "waitlist", parent: true },
  { id: "E14", tier: 3, category: null, area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E15", tier: 3, category: null, parent: true, area: "requests", centre: ["u-owner", "u-manager", "u-staff"] },
  { id: "E16", tier: 4, category: "spot_opened", parent: true },
  { id: "E22", tier: 3, category: "listing_attention", area: "listing", need: "edit", centre: ["u-owner", "u-manager"] },
  { id: "E24", tier: 3, category: "review_reply", parent: true },
  { id: "E30", tier: 2, category: "billing", parent: true },
  { id: "E31", tier: 2, category: "billing", parent: true },
  { id: "E32", tier: 3, category: "billing", area: "bills", centre: ["u-owner", "u-manager"] },
  { id: "E33", tier: 2, category: "billing", parent: true },
  { id: "E40", tier: 2, category: "document_expiry", area: "documents", need: "edit", centre: ["u-owner", "u-manager"] },
  { id: "E45", tier: 3, category: "checkin", parent: true },
  { id: "E54", tier: 3, category: null, area: "children", centre: ["u-owner", "u-manager"] },
  { id: "E63", tier: 1, category: null, parent: true },
  { id: "E74", tier: 2, category: "message", centre: ["u-owner"] },
  { id: "E75", tier: 2, category: null, admin: true },
];

function centreFor(row, actorUserId) {
  const spec = eventRule(row.id).recipients.find((r) => r.role === "centre_staff");
  const people = selectCentreRecipients(CENTRE, {
    area: spec?.area ?? row.area ?? "requests",
    need: spec?.need ?? "view",
    actorUserId,
  });
  return spec ? people : people.filter((p) => p.role === "owner");
}

/* --------------------------------------------------------------- the table */

for (const row of TABLE) {
  test(`${row.id}: tier, recipients, channels, locale, quiet hours, self, bell`, () => {
    const rule = eventRule(row.id);
    assert.ok(rule, `${row.id} is in the blueprint table`);

    // Tier and category
    assert.equal(rule.tier, row.tier, `${row.id} tier`);
    assert.equal(rule.category, row.category, `${row.id} category`);
    if (rule.category && isAlertCategory(rule.category)) {
      assert.ok(CATEGORY_TIER[rule.category], `${row.id} category has a default tier`);
    }

    // Recipients
    const roles = rule.recipients.map((r) => r.role);
    assert.equal(roles.includes("parent"), Boolean(row.parent), `${row.id} parent recipient`);
    assert.equal(roles.includes("admin"), Boolean(row.admin), `${row.id} admin recipient`);
    assert.equal(roles.includes("government"), false, `${row.id} never real-time to government`);
    if (row.centre) {
      assert.ok(roles.includes("owner"), `${row.id} reaches the owner`);
      const ids = centreFor(row).map((p) => p.userId);
      assert.deepEqual(ids, row.centre, `${row.id} centre recipients`);
      assert.ok(!ids.includes("u-nomsg"), `${row.id} skips staff without the grant`);
      const spec = rule.recipients.find((r) => r.role === "centre_staff");
      if (spec) assert.equal(spec.area, row.area, `${row.id} grant area`);
    }

    // Channels per tier (push on, SMS on, nothing muted)
    const channels = channelsFor({ tier: rule.tier, pushEnabled: true, smsEnabled: true, emailConsent: true, pushOptIn: true });
    assert.deepEqual(channels, [...TIER_RULES[rule.tier].channels], `${row.id} channels`);
    if (rule.tier <= 2) assert.ok(channels.includes("in_app"), `${row.id} in-app always`);
    assert.equal(channels.includes("sms"), rule.tier === 1, `${row.id} SMS only as safety fallback`);
    // Flags are respected: push off drops push, SMS off drops SMS.
    const off = channelsFor({ tier: rule.tier, pushEnabled: false, smsEnabled: false, emailConsent: true, pushOptIn: true });
    assert.ok(!off.includes("push") && !off.includes("sms"), `${row.id} FEATURE_PUSH / FEATURE_SMS still gate`);

    // Locale: every centre recipient carries their OWN saved language.
    if (row.centre) {
      for (const person of centreFor(row)) {
        const source = CENTRE.find((p) => p.userId === person.userId);
        assert.equal(person.locale, recipientLocale(source), `${row.id} ${person.userId} locale`);
      }
    }

    // Quiet hours 21:00–07:00: tiers 3–4 wait, tiers 1–2 go now.
    for (const at of [NIGHT, DAWN]) {
      const decision = deliveryDecision({ tier: rule.tier, now: at, timeZone: ZONE, prefOn: true });
      assert.equal(decision.action, rule.tier >= 3 ? "hold" : "send", `${row.id} at ${at.toISOString()}`);
    }
    assert.equal(deliveryDecision({ tier: rule.tier, now: SEVEN, timeZone: ZONE, prefOn: true }).action, "send");
    if (rule.category && isAlertCategory(rule.category)) {
      const quiet = decideCustomerAlert({
        category: rule.category,
        prefEnabled: true,
        subscriptionsOn: false,
        quiet: true,
        tier: rule.tier,
        billScope: "family_bill",
      });
      assert.equal(quiet.action, rule.tier >= 3 ? "hold" : "send", `${row.id} dispatch decision at night`);
    }

    // Muting: tier 1 cannot be muted, tier 2 keeps in-app.
    const muted = deliveryDecision({ tier: rule.tier, now: NOON, timeZone: ZONE, prefOn: false });
    assert.equal(muted.action, rule.tier === 1 ? "send" : rule.tier === 2 ? "in_app_only" : "skip", `${row.id} muted`);

    // No self-notify: the actor is dropped from every list and decision.
    assert.equal(
      deliveryDecision({ tier: rule.tier, now: NOON, timeZone: ZONE, prefOn: true, recipientId: "u-owner", actorId: "u-owner" }).action,
      "skip",
    );
    if (row.centre) {
      assert.ok(!centreFor(row, "u-owner").some((p) => p.userId === "u-owner"), `${row.id} owner acting is not told`);
      if (row.centre.includes("u-staff")) {
        assert.ok(!centreFor(row, "u-staff").some((p) => p.userId === "u-staff"), `${row.id} staff acting is not told`);
      }
    }

    // Bell row + deep link to the exact screen.
    assert.equal(rule.bell, true, `${row.id} has a bell row`);
    const link = deepLinkFor(rule, { conversationId: "c1", slug: "sunny", billId: "b1" });
    assert.ok(isAllowedNotificationHref(link.split("#")[0]), `${row.id} deep link ${link} is an app path`);
    assert.notEqual(link, "/notifications", `${row.id} links to its own screen`);
    assert.equal(rule.perEvent, 1, `${row.id} one alert per event`);
  });
}

test("every blueprint event in the table is checked, and nothing is left out", () => {
  assert.deepEqual(
    NOTIFICATION_EVENTS.map((row) => row.id).sort(),
    TABLE.map((row) => row.id).sort(),
  );
});

/* -------------------------------------------------------------- tier rules */

test("tier rules: safety cannot be muted, marketing needs consent", () => {
  assert.deepEqual(channelsFor({ tier: 1, prefs: { push: false, email: false, in_app: false, sms: false }, pushEnabled: true, smsEnabled: true }), [
    "in_app",
    "push",
    "email",
    "sms",
  ]);
  assert.deepEqual(channelsFor({ tier: 1, pushEnabled: true, smsEnabled: false }), ["in_app", "push", "email"]);
  assert.deepEqual(channelsFor({ tier: 2, prefs: { push: false, email: false, in_app: false }, pushEnabled: true, smsEnabled: true }), ["in_app"]);
  assert.deepEqual(channelsFor({ tier: 3, prefs: { push: false }, pushEnabled: true, smsEnabled: true }), ["in_app"]);
  assert.deepEqual(channelsFor({ tier: 4, pushEnabled: true, smsEnabled: true }), []);
  assert.deepEqual(channelsFor({ tier: 4, pushEnabled: true, smsEnabled: true, emailConsent: true, pushOptIn: true }), ["email", "push"]);
  assert.equal(tierForCategory("billing"), 2);
  assert.equal(tierForCategory("billing", 3), 3);
  assert.equal(tierForCategory("spot_opened"), 4);
});

test("quiet hours are 21:00 to 07:00 in the recipient's zone", () => {
  assert.equal(hourInTimeZone(NIGHT, ZONE), 22);
  assert.equal(isBlueprintQuietHour(NIGHT, ZONE), true);
  assert.equal(isBlueprintQuietHour(DAWN, ZONE), true);
  assert.equal(isBlueprintQuietHour(SEVEN, ZONE), false);
  assert.equal(isBlueprintQuietHour(NIGHT, "Asia/Tokyo"), false, "13:30 in Tokyo is not quiet");
  assert.equal(isBlueprintQuietHour(NIGHT, null), false, "no zone never holds");
  assert.equal(hourInTimeZone(nextAlertSendAt(NIGHT, ZONE), ZONE), 7);
  // Old callers without a tier keep holding every category at night.
  assert.equal(decideCustomerAlert({ category: "message", prefEnabled: true, subscriptionsOn: false, quiet: true }).action, "hold");
  // A centre's bill to a family is not the KidEase subscription.
  assert.equal(decideCustomerAlert({ category: "billing", prefEnabled: true, subscriptionsOn: false, quiet: false }).reason, "billing_off");
  assert.equal(
    decideCustomerAlert({ category: "billing", prefEnabled: true, subscriptionsOn: false, quiet: false, billScope: "family_bill" }).action,
    "send",
  );
});

test("SMS: safety ignores quiet hours, every other text waits", () => {
  assert.equal(smsAllowedNow({ tier: 1, now: NIGHT, timeZone: ZONE }), true);
  for (const tier of [2, 3, 4]) {
    assert.equal(smsAllowedNow({ tier, now: NIGHT, timeZone: ZONE }), false, `tier ${tier} at night`);
    assert.equal(smsAllowedNow({ tier, now: NOON, timeZone: ZONE }), true, `tier ${tier} at noon`);
  }
  const sms = src("src/lib/server/sms-notify.ts");
  assert.match(sms, /smsAllowedNow\(/);
  assert.match(sms, /recipientLocale\(/);
  assert.match(sms, /listCentreRecipients\(/);
});

/* -------------------------------------------------------------- recipients */

test("centre recipients: owners always, staff by grant, actor and duplicate mailboxes dropped", () => {
  const dup = { userId: "u-dup", email: "OWNER@example.invalid", name: "Dup", role: "manager" };
  const bills = selectCentreRecipients([...CENTRE, dup], { area: "bills" });
  assert.deepEqual(bills.map((p) => p.userId), ["u-owner", "u-manager"], "staff do not see bills");
  const reads = selectCentreRecipients([{ userId: "u-ro", email: "ro@example.invalid", name: null, role: "read_only" }], { area: "requests" });
  assert.equal(reads.length, 1, "read-only logins can view requests");
  assert.deepEqual(
    withoutActor([{ userId: "a", email: "a@x" }, { userId: "b", email: "B@x" }], { email: "b@x" }).map((r) => r.userId),
    ["a"],
  );
  assert.equal(selectCentreRecipients(CENTRE, { area: "requests", actorEmail: "OWNER@example.invalid" })[0].userId, "u-manager");
});

test("recipient locale is the recipient's own saved choice, never the actor's", () => {
  assert.equal(recipientLocale({ locale: "fr", localeChosen: true }), "fr");
  assert.equal(recipientLocale({ locale: "fr-CA", localeChosen: 1 }), "fr");
  assert.equal(recipientLocale({ locale: "fr", localeChosen: false }), "en", "a default profile value is not a choice");
  assert.equal(recipientLocale({ locale: "en", localeChosen: true }), "en");
  assert.equal(recipientLocale(null), "en");
  // The senders build copy per recipient, not once from the parent's profile.
  const lead = src("src/lib/server/lead-requests.ts");
  assert.doesNotMatch(lead, /savedFrLocale\(localeRows\[0\]\)/);
  assert.match(lead, /letterFor\(r\.locale\)/);
  const tours = src("src/lib/server/tours.ts");
  assert.match(tours, /formatPreferredTimes\(times, r\.locale\)/);
  assert.match(src("src/lib/server/tour-hold-notify.ts"), /tourMailSubject\(input\.subjectKind, input\.daycareName, locale\)/);
  assert.match(src("src/lib/server/family.ts"), /emailSubjectNewRequest\(copy, person\.locale\)/);
  assert.match(src("src/lib/server/inbox.ts"), /parentMessageSms\(row\.name, locale\)/);
  assert.match(src("src/lib/server/inbox.ts"), /daycareReplySms\(row\.name, locale\)/);
});

test("staff and managers with a grant are in every centre route (bell, email, push, SMS)", () => {
  for (const file of [
    "src/lib/server/lead-requests.ts",
    "src/lib/server/tours.ts",
    "src/lib/server/tour-hold-notify.ts",
    "src/lib/server/tour-calendar.ts",
    "src/lib/server/inbox.ts",
    "src/lib/server/alert-fanout.ts",
    "src/lib/server/sms-notify.ts",
    "src/lib/server/family.ts",
  ]) {
    const text = src(file);
    assert.match(text, /listCentreRecipients/, `${file} uses the shared recipient list`);
    assert.doesNotMatch(text, /listCentreOwnerEmails\(/, `${file} no longer reads owners only`);
  }
  const bell = src("src/lib/server/notifications.ts");
  assert.match(bell, /from centre_members m\s+where m\.user_id = \$\{userId\} and m\.daycare_id = l\.daycare_id/);
  assert.match(bell, /from centre_members cm/);
  assert.match(bell, /centresForBell\(sql, userId, "requests"\)/);
  assert.match(bell, /centresForBell\(sql, userId, "messages"\)/);
});

/* --------------------------------------------------------------- bell rows */

test("bell rows: saved-centre spots, check-in, bills, provider notices, SLA", () => {
  assert.equal(outboxRowInBell("spot_opened", "saved-spot:c1:u1:2026-12-02"), true, "saved-centre spot alert is in the bell");
  assert.equal(outboxRowInBell("spot_opened", "open-spot:c1:u1"), false, "saved-search spots already have a search notice");
  for (const category of ["checkin", "billing", "review_reply", "document_expiry", "listing_attention"]) {
    assert.ok(OUTBOX_BELL_CATEGORIES.includes(category), `${category} is projected`);
  }
  for (const key of ["notifTourReminder", "notifReplyNudge", "notifReplyOverdue"]) {
    assert.ok(NOTIFICATION_TITLE_KEYS.includes(key), key);
  }
  assert.equal(isAllowedNotificationHref("/pay/bill/b1"), true);
  const bell = src("src/lib/server/notifications.ts");
  assert.match(bell, /projectFromRoleInbox\(sql, userId\)/, "provider notices count in the bell");
  assert.match(bell, /role in \('provider', 'parent'\)/);
  assert.match(bell, /projectFromReplySla\(sql, isAdmin\)/);
  assert.match(bell, /coalesce\(sent_at, created_at\)/, "a push held for quiet hours is still in the bell now");
});

/* ------------------------------------------------------- copy and language */

test("new copy exists in English, French and all 8 language packs", () => {
  const keys = [
    "notifTourReminder",
    "notifReplyNudge",
    "notifReplyOverdue",
    "tourMailConfirmed",
    "tourMailDeclined",
    "tourMailMoved",
    "tourMailCancelled",
    "tourMailExpired",
    "billNewMailSubject",
    "billNewMailBody",
    "mailSignoffTeam",
    "complianceDateSubject",
    "screeningDueSubject",
    ...Object.values(ROLE_NOTICE_TITLE_KEYS),
  ];
  for (const key of keys) {
    assert.ok(copy.en[key], `en ${key}`);
    assert.ok(copy.fr[key], `fr ${key}`);
    assert.notEqual(copy.fr[key], copy.en[key], `fr ${key} is translated`);
    for (const lang of ["zh", "yue", "pa", "es", "ar", "tl", "it", "de"]) {
      const pack = JSON.parse(src(`src/lib/i18n/${lang}.json`));
      assert.ok(pack[key], `${lang} ${key}`);
    }
  }
});

test("new-bill email: own language, local due date with zone, signed by the KidEase team", () => {
  const en = billMailCopy({
    locale: "en",
    parentName: "Pat Fake",
    daycareName: "Sunny",
    amountLabel: "$400",
    period: "December",
    dueAt: "2026-12-15T18:00:00.000Z",
    timeZone: ZONE,
    payUrl: "https://www.kidease.ca/pay/bill/b1",
  });
  assert.equal(en.subject, "New bill from Sunny");
  assert.match(en.due, /CST/);
  assert.match(en.text, /The KidEase team/);
  assert.doesNotMatch(en.text, /Kyle/);
  const fr = billMailCopy({ locale: "fr", parentName: "Pat", daycareName: "Sunny", amountLabel: "400 $", period: "décembre", dueAt: "2026-12-15", payUrl: "https://www.kidease.ca/pay/bill/b1" });
  assert.equal(fr.subject, "Nouvelle facture de Sunny");
  assert.match(fr.due, /15 décembre 2026/);
  assert.match(fr.text, /L’équipe KidEase/);
  assert.doesNotMatch(src("src/lib/server/notify.ts"), /"Kyle",\n\s*"KidEase"/);
});

test("compliance, notice-centre and push copy follow the recipient's language", () => {
  assert.match(complianceDateMail("fr", { kind: "fire_drill", days: 7 }).subject, /conformité/);
  assert.match(complianceDateMail("en", { kind: "fire_drill", days: 7 }).text, /fire drill date is in 7 days/);
  assert.match(screeningDueMail("fr").sms, /STOP/);
  assert.equal(localizedNoticeTitle("Child profile updated", "fr"), "Profil de l’enfant mis à jour");
  assert.equal(localizedNoticeTitle("Something new", "fr"), "Something new");
  assert.match(alertPushCopy("waitlist", "fr", { name: "Sunny", status: "offer:2 déc. 2026, 15 h 00 HNC" }).body, /Répondez avant/);
  assert.match(alertPushCopy("waitlist", "en", { name: "Sunny", status: "offer:Dec 2, 2026, 3:00 p.m. CST" }).body, /Reply by Dec 2, 2026, 3:00 p.m. CST/);
  assert.equal(alertPushCopy("checkin", "en", { name: "Sunny", status: "pickup" }).title, "Picked up");
  assert.equal(alertPushCopy("checkin", "fr", { name: "Sunny", status: "checkin" }).title, "Arrivée à la garderie");
  assert.equal(alertPushCopy("billing", "en", { name: "Sunny", status: "failed" }).title, "Payment did not go through");
  assert.equal(alertPushCopy("enquiry", "fr", { name: "Sunny", status: "offer_lapsed" }).title, "Offre de place expirée");
  // No child name in a check-in push.
  assert.doesNotMatch(JSON.stringify(alertPushCopy("checkin", "en", { name: "Sunny", status: "checkin" })), /Mia/);
  assert.match(src("src/lib/server/wiring/runtime.ts"), /localizedNoticeTitle\(input\.title, recipientLocale\)/);
});

test("local time is shown with the Canadian zone", () => {
  assert.match(formatLocalWhen("2026-12-02T21:00:00.000Z", ZONE, "en"), /CST/);
  assert.match(formatLocalWhen("2026-07-02T21:00:00.000Z", "America/Toronto", "en"), /EDT/);
  assert.equal(formatLocalWhen(null, ZONE, "en"), "");
});

/* ---------------------------------------------------------- routes and jobs */

test("reply SLA: owner nudge at 24 h, admin flag at 48 h, nothing after a reply", () => {
  const asked = "2026-12-01T12:00:00.000Z";
  assert.equal(replySlaStage({ parentMessageAt: asked, now: new Date("2026-12-02T11:00:00.000Z") }), "none");
  assert.equal(replySlaStage({ parentMessageAt: asked, now: new Date("2026-12-02T12:00:00.000Z") }), "nudge_owner");
  assert.equal(replySlaStage({ parentMessageAt: asked, now: new Date("2026-12-03T12:00:00.000Z") }), "flag_admin");
  assert.equal(
    replySlaStage({ parentMessageAt: asked, centreReplyAt: "2026-12-01T13:00:00.000Z", now: new Date("2026-12-04T00:00:00.000Z") }),
    "none",
  );
  const job = src("src/lib/server/reply-sla.ts");
  assert.match(job, /role === "owner"/, "the nudge goes to the owner");
  assert.match(job, /kind: "reply_sla"/);
  assert.match(job, /7 \* 24 \* 60 \* 60 \* 1000/, "never replays an old backlog");
  assert.match(src("vercel.json"), /\/api\/automations\?job=reply-sla/);
});

test("document expiry alerts at 30, 7 and 1 days", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  assert.equal(expiryMilestone("2027-02-01", now), null);
  assert.equal(expiryMilestone("2026-12-25", now), 30);
  assert.equal(expiryMilestone("2026-12-06", now), 7);
  assert.equal(expiryMilestone("2026-12-02", now), 1);
  assert.equal(expiryMilestone("2026-11-29", now), 0);
  assert.match(src("src/lib/server/alert-fanout.ts"), /m\$\{task\.milestone\}/);
});

test("new routes are wired: tour reminder to the centre, lapsed offer, bill paid, check-in, review reply, spot offer push", () => {
  assert.match(src("src/lib/server/tour-reminders.ts"), /listCentreRecipients\(sql, tour\.daycare_id, \{ area: "calendar" \}\)/);
  assert.match(src("src/lib/server/spot-offers.ts"), /notifyLapsed\(sql, row\.daycare_id, lapsed\)/);
  assert.match(src("src/lib/server/spot-offers.ts"), /status: `offer:\$\{until\}`/);
  assert.match(src("src/lib/server/spot-offers.ts"), /emailFallback: !mailed/, "email on by default while the rich mail flag is off");
  assert.match(src("src/lib/server/pipeline-notifications.ts"), /row\.status === "expired" \? "notifSpotOfferEnded"/);
  assert.match(src("src/lib/server/billing.ts"), /notifyCentreBillPaid\(sql, fresh\)/);
  assert.match(src("src/lib/server/child-checkin.ts"), /category: "checkin"/);
  assert.match(src("src/lib/server/reviews.ts"), /notifyReviewReply\(/);
});

test("bill pushes go through the alert path with the billing type", () => {
  for (const file of ["src/lib/server/billing.ts", "src/lib/server/connect-payments.ts"]) {
    const text = src(file);
    assert.doesNotMatch(text, /sendPushNotification/, `${file} never pushes around prefs and quiet hours`);
    assert.match(text, /category: "billing"/);
    assert.match(text, /billScope: "family_bill"/);
  }
  assert.match(src("src/lib/server/billing.ts"), /tier: 2,\n\s*billScope: "family_bill",\n\s*locale,\n\s*vars: \{ name: bill\.daycareName, status: state === "failed"/);
});

test("payroll-due attention item appears only when its feature is on", () => {
  const items = [{ id: "p1", centreId: "c1", title: "Pay day", href: "/provider?desk=pay", resolvedAt: null }];
  assert.equal(providerAttentionFacts({ payroll: { enabled: false, items } }).length, 0);
  const on = providerAttentionFacts({ payroll: { enabled: true, items } });
  assert.equal(on.length, 1);
  assert.equal(on[0].detail, "payrollDue");
});

/* ------------------------------------------------------- admin, gov, GHL */

test("admin is not notified per message; only escalations, reports, SLA, safety, platform payments", () => {
  assert.equal(adminRealtime("chat"), false);
  for (const kind of ADMIN_REALTIME_KINDS) assert.equal(adminRealtime(kind), true);
  assert.equal(MESSAGE_POLICY.smsBridge, false);
  assert.equal(MESSAGE_POLICY.adminPerMessage, false);
  const inbox = src("src/lib/server/inbox.ts");
  assert.match(inbox, /kind: "chat",\n\s*delivery: "digest"/);
  const notify = src("src/lib/server/notify.ts");
  assert.match(notify, /if \(p\.delivery === "digest"\)/);
  assert.match(notify, /return \{ id, status: "digest", error: null \}/, "digest-only events send no admin mail or SMS");
});

test("government: aggregate weekly digest only, no child data, no real-time, flag untouched", () => {
  assert.equal(GOVERNMENT_POLICY.realtime, false);
  assert.equal(GOVERNMENT_POLICY.childData, false);
  assert.equal(GOVERNMENT_POLICY.digest, "weekly");
  assert.equal(GOVERNMENT_POLICY.flagDefault, false);
  for (const rule of NOTIFICATION_EVENTS) {
    assert.ok(!rule.recipients.some((r) => r.role === "government"), `${rule.id} has no government recipient`);
  }
  assert.doesNotMatch(src("src/lib/flags.ts"), /FEATURE_GOV_OVERSIGHT[^\n]*true/);
});

test("GHL never receives message content or child data", async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), body });
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    if (String(url).endsWith("/contacts/upsert")) return json({ contact: { id: "contact_fake_1" } });
    if (String(url).includes("/tags")) return json({ tags: [] });
    if (String(url).includes("/opportunities/search")) return json({ opportunities: [] });
    if (String(url).endsWith("/opportunities/")) return json({ opportunity: { id: "opp_fake_1" } }, 201);
    return json({}, 404);
  };
  const env = {
    FEATURE_GHL_LEAD_PUSH: "1",
    GHL_API_TOKEN: "pit-fake-token",
    GHL_SITE_PIPELINE_ID: "pipe_fake_site",
    GHL_SITE_SUPPORT_STAGE_ID: "stage_fake_support",
  };
  for (const form of ["tour", "spot", "waitlist", "info", "contact", "help"]) {
    const result = await postGhlFormLead({ form, email: "parent.fake@example.com", name: "Pat Fake", phone: "+12045550100", env, fetchImpl });
    assert.equal(result.ok, true, form);
  }
  assert.ok(calls.length > 0);
  for (const call of calls) {
    assert.deepEqual(ghlPayloadLeaks(call.body), [], `${call.url} payload keys`);
    const blob = JSON.stringify(call.body || {});
    assert.doesNotMatch(blob, /child|allerg|message|thread/i, `${call.url} carries no child or message data`);
  }
  // Defence in depth: even a careless caller cannot leak.
  const safe = ghlSafeBody({ email: "a@x", message: "Hi, Mia has a nut allergy", childName: "Mia", notes: "x", tags: ["form:tour"] });
  assert.deepEqual(Object.keys(safe).sort(), ["email", "tags"]);
  // dndSettings (GHL's own shape) is kept.
  assert.ok(ghlSafeBody({ dndSettings: { Email: { status: "permanent", message: "fixed" } } }).dndSettings);
  // No caller passes a message body, child or the visitor's typed subject.
  const callers = [
    "src/lib/server/tours.ts",
    "src/lib/server/family.ts",
    "src/lib/server/lead-requests.ts",
    "src/lib/server/spot-offers.ts",
    "src/lib/server/waitlist-api.ts",
    "src/lib/server/notify.ts",
  ];
  for (const file of callers) {
    for (const call of src(file).matchAll(/captureFormLead\(\{([\s\S]*?)\}\)/g)) {
      assert.doesNotMatch(call[1], /body|message|child|note|detail/i, `${file} captureFormLead args`);
    }
  }
  assert.match(src("src/lib/server/notify.ts"), /subject: data\.kind === "contact" \? "Contact form" : title/);
  assert.match(src("src/lib/ghl-api.ts"), /JSON\.stringify\(ghlSafeBody\(input\.body\)\)/);
});
