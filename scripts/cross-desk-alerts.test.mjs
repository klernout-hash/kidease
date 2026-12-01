/**
 * Cross-desk alerts: the bell persists, held alerts still show, check-ins reach the
 * guardian's bell, and notice mail goes to the real recipient in their language.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isoOrNull, isoTime, outboxRowInBell } from "../src/lib/notifications.ts";
import { guardianCheckText } from "../src/lib/attendance-notices.ts";
import { decisionCopy } from "../src/lib/claim-decision-mail.ts";

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("bell timestamps are ISO even when the driver returns Date objects", () => {
  const at = new Date("2026-12-01T15:20:00Z");
  // String(Date) is what the projections used to store. Postgres refuses it as timestamptz.
  assert.match(String(at), /\(.*\)$/);
  assert.equal(isoTime(at), "2026-12-01T15:20:00.000Z");
  assert.equal(isoTime(String(at)), "2026-12-01T15:20:00.000Z");
  assert.equal(isoTime("2026-12-01T15:20:00.000Z"), "2026-12-01T15:20:00.000Z");
  assert.equal(isoTime("not a date", "fallback"), "fallback");
  assert.equal(isoOrNull(null), null);
  assert.equal(isoOrNull(at), "2026-12-01T15:20:00.000Z");
  const server = src("src/lib/server/notifications.ts");
  assert.doesNotMatch(server, /createdAt: String\(/, "projections must not store String(Date)");
  assert.match(server, /created_at: isoTime\(row\.createdAt\)/);
});

test("projected bell rows persist through the real insert (PGlite)", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("@electric-sql/pglite is not installed here");
    return;
  }
  const pg = new PGlite();
  await pg.exec(src("migrations/0045_user_notifications.sql"));
  await pg.exec("create unique index if not exists user_notifications_source_uidx on user_notifications (user_id, source_key)");
  const insert = (batch) =>
    pg.query(
      `insert into user_notifications (id, user_id, kind, title_key, href, source_key, daycare_name, status, created_at, read_at)
       select id, 'u1', kind, title_key, href, source_key, daycare_name, status, created_at, read_at
       from jsonb_to_recordset($1::jsonb) as incoming(
         id text, kind text, title_key text, href text, source_key text,
         daycare_name text, status text, created_at timestamptz, read_at timestamptz)
       on conflict (user_id, source_key) do nothing`,
      [JSON.stringify(batch)],
    );
  const at = new Date("2026-12-01T15:20:00Z");
  const row = (createdAt, key) => ({ id: key, kind: "lead", title_key: "notifLeadNew", href: "/inbox", source_key: key, daycare_name: null, status: null, created_at: createdAt, read_at: null });
  await assert.rejects(insert([row(String(at), "old")]), /timestamp/i, "the old String(Date) value is refused");
  await insert([row(isoTime(at), "new")]);
  const stored = await pg.query("select source_key from user_notifications");
  assert.deepEqual(stored.rows.map((r) => r.source_key), ["new"]);
  await pg.close();
});

test("held and saved-centre spot alerts reach the bell; search spot alerts do not double up", () => {
  assert.equal(outboxRowInBell({ category: "billing" }), true);
  assert.equal(outboxRowInBell({ category: "spot_opened", dedupe_key: "saved-spot:c1:u1:2026-12-01" }), true);
  assert.equal(outboxRowInBell({ category: "spot_opened", dedupe_key: "open-spot:osp1:u1" }), true);
  assert.equal(outboxRowInBell({ category: "spot_opened", dedupe_key: "search:abc" }), false);
  assert.equal(outboxRowInBell({ category: "message", dedupe_key: "message:m1:u1" }), false);
  const server = src("src/lib/server/notifications.ts");
  assert.doesNotMatch(server, /sent_at is not null/, "quiet hours hold push and email, not the bell");
  assert.match(server, /coalesce\(sent_at, created_at\)/);
});

test("saving more open spots on the listing tells the parents who follow the centre", () => {
  const claims = src("src/lib/server/claims.ts");
  assert.match(claims, /notifySavedSpotOpened\(\{ daycareId: data\.daycareId, before: openBefore, after: openAfter \}\)/);
  assert.match(claims, /select spots_infant, spots_toddler, spots_preschool from daycares/);
});

test("a check-in or pickup reaches the guardian's bell in their language", () => {
  assert.equal(guardianCheckText({ locale: "en", childName: "Leo", centreName: "Oaks", action: "check_in" }), "Leo checked in at Oaks");
  assert.equal(guardianCheckText({ locale: "fr", childName: "Leo", centreName: "Oaks", action: "check_in" }), "Arrivée de Leo à Oaks");
  assert.equal(guardianCheckText({ locale: "fr-CA", childName: "Leo", centreName: "Oaks", action: "check_out" }), "Départ de Leo de Oaks");
  assert.equal(guardianCheckText({ locale: "de", childName: "Leo", centreName: "Oaks", action: "check_out" }), "Leo was picked up from Oaks");
  const server = src("src/lib/server/attendance-handoff.ts");
  assert.match(server, /bellGuardian\(sql/);
  assert.match(server, /input\.guardianUserId === input\.actorId/, "no bell for the person who tapped");
  assert.match(server, /if \(notice !== "held"\)/, "demo centres stay quiet");
  // Email and push for attendance stay held as before.
  assert.doesNotMatch(server, /sendTransactionalMail|sendSms|sendEmail|web-push/i);
});

test("notice mail goes to the recipient in the recipient's language and respects their alert settings", () => {
  const tours = src("src/lib/server/tours.ts");
  assert.match(tours, /savedLocale\(sql, r\.userId\)/, "each centre owner gets their own language");
  assert.match(tours, /emailAllowed\(r\.userId, "enquiry"\)/);
  assert.doesNotMatch(tours, /const frenchMail = locale === "fr"/, "the parent's language no longer picks the centre's mail");
  const inbox = src("src/lib/server/inbox.ts");
  assert.match(inbox, /emailAllowed\(row\.user_id, "message"\)/);
  assert.match(inbox, /emailAllowed\(r\.userId, "message"\)/);
  assert.match(inbox, /packLine\(locale, "notifInbox"/);
  const mail = src("src/lib/server/recipient-mail.ts");
  assert.match(mail, /readAlertPrefs/);
  assert.match(mail, /loadExtraCopy/);
  const notify = src("src/lib/server/notify.ts");
  assert.match(notify, /Ouvrir la conversation/);
});

test("approving a claim mails the claimant once, in their language", () => {
  assert.equal(decisionCopy("approve", "Oaks").subject, "Oaks is live on KidEase");
  assert.equal(decisionCopy("approve", "Oaks", "fr").subject, "Oaks est en ligne sur KidEase");
  for (const d of ["approve", "decline", "waiting", "needs_docs"]) {
    assert.match(decisionCopy(d, "Oaks", "fr").text, /^Bonjour/);
    assert.match(decisionCopy(d, "Oaks").text, /^Hi/);
  }
  const admin = src("src/lib/server/admin-centres.ts");
  assert.match(admin, /savedLocale\(sql, claimantId\)/);
  assert.match(admin, /emailAllowed\(claimantId, "claim"\)/);
  assert.match(admin, /testListingMailAllowed\(to, process\.env\.QA_SEND_ALLOWLIST\)/);
  const approve = src("src/lib/server/approve-centre.ts");
  assert.match(approve, /claim-approved:[^\n]*\n[\s\S]{0,200}emailFallback: false/, "no second, English-only fallback copy");
});

test("the loopback fixture enrols a child, follows a centre, files a claim, and can save a language", () => {
  const seed = src("src/routes/api/e2e-seed.ts");
  assert.match(seed, /e2e-enrolled-leo/);
  assert.match(seed, /insert into saved_daycares/);
  assert.match(seed, /e2e-claim-centre-claim/);
  assert.match(seed, /isShippedLocale\(wanted\)/);
  // Still loopback-only.
  assert.match(seed, /e2eLoopbackFixtureRequest\(request\)/);
});
