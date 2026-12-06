import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  digitWordsToDigits,
  findEmails,
  findPhoneNumbers,
  foldText,
  messageScreeningEnabled,
  MESSAGE_SCREENING_FLAG,
  screenMessage,
} from "../src/lib/message-screening.ts";
import {
  activeStrikeCount,
  applyStep,
  emptyEnforcement,
  messagingGate,
  PAUSE_MS,
  safetyRetainUntil,
  stepForStrike,
} from "../src/lib/message-enforcement.ts";
import {
  applyStrike,
  blockedReasonFor,
  hiddenAmong,
  hiddenMessageIds,
  messagingGateFor,
  openScreeningEventId,
  screenOutgoing,
  snapshotReportedThread,
  upholdChildSafety,
} from "../src/lib/server/message-screening.server.ts";

const pre = (text, extra = {}) => screenMessage({ text, stage: "pre", ...extra });
const post = (text, extra = {}) => screenMessage({ text, stage: "post", ...extra });
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("flag is off by default and only exact on-values turn it on", () => {
  assert.equal(MESSAGE_SCREENING_FLAG, "FEATURE_MESSAGE_SCREENING");
  assert.equal(messageScreeningEnabled({}), false);
  assert.equal(messageScreeningEnabled({ FEATURE_MESSAGE_SCREENING: "" }), false);
  assert.equal(messageScreeningEnabled({ FEATURE_MESSAGE_SCREENING: "0" }), false);
  assert.equal(messageScreeningEnabled({ FEATURE_MESSAGE_SCREENING: "off" }), false);
  for (const v of ["1", "true", "ON", "yes"]) assert.equal(messageScreeningEnabled({ FEATURE_MESSAGE_SCREENING: v }), true);
});

test("normal EN and FR messages are allowed", () => {
  for (const text of [
    "Hi! Do you have a spot for a 2 year old starting in March?",
    "Bonjour, avez-vous une place pour un enfant de deux ans en mars?",
    "Can we book a tour on Tuesday at 10?",
    "Est-ce que je peux visiter jeudi à 14 h?",
    "Our fees are $1,020 per month and we have 3 spots left.",
    "Merci beaucoup, à demain!",
    "Oh, one more thing: she naps at 1.",
    "Il a un an et demi.",
    "Pickup is at 5:30, drop-off from 7:15.",
    "Room 204 is the toddler room.",
    "Please pay the deposit through KidEase.",
    "Vous pouvez payer le dépôt sur KidEase.",
    "Here is the listing: https://kidease.ca/daycare/abc",
  ]) {
    const r = pre(text);
    assert.equal(r.action, "allow", `${text} -> ${r.action} ${r.categories.join(",")}`);
  }
});

test("phone numbers: formatted, spaced, spelled out in EN and FR", () => {
  for (const text of [
    "Call me at 204-555-0142",
    "my cell is (204) 555 0142",
    "text 1 204 555 0142",
    "2045550142",
    "call me 555-0142",
    "two oh four five five five zero one four two",
    "deux zéro quatre cinq cinq cinq zéro un quatre deux",
    "2 o 4 5 5 5 o 1 4 2",
  ]) {
    assert.ok(pre(text).categories.includes("phone"), text);
  }
  assert.deepEqual(findPhoneNumbers("Fees $1,020 and 3 spots", []), []);
});

test("phone: edit before booking, hard block after booking, centre listing number allowed", () => {
  assert.equal(pre("Call me at 204-555-0142").action, "edit");
  const blocked = post("Call me at 204-555-0142");
  assert.equal(blocked.action, "block");
  assert.equal(blocked.strike, true);
  assert.equal(post("Appelez la garderie au 204-555-0199", { allowedPhoneDigits: ["(204) 555-0199"] }).action, "allow");
});

test("emails, including obfuscated EN and FR forms", () => {
  for (const text of [
    "email me jane.doe@gmail.com",
    "jane dot doe at gmail dot com",
    "jane (at) hotmail (dot) ca",
    "écrivez à marie arobase videotron point ca",
  ]) {
    assert.ok(findEmails(foldText(text)).length > 0 || pre(text).categories.includes("email"), text);
  }
  assert.equal(pre("email me jane.doe@gmail.com").action, "edit");
  const f = post("email me jane.doe@gmail.com for the forms");
  assert.equal(f.action, "flag");
  assert.equal(f.strike, false);
});

test("other apps and handles: WhatsApp, Instagram, Telegram and disguised forms", () => {
  for (const text of [
    "add me on WhatsApp",
    "w h a t s a p p me",
    "wh4tsapp?",
    "my insta is @janesmom",
    "DM me on Instagram",
    "écris-moi sur Telegram",
    "on peut se parler sur Messenger",
    "snap me",
  ]) {
    const r = pre(text);
    assert.equal(r.action, "edit", `${text} -> ${r.action}`);
    assert.ok(r.categories.includes("other_app"), text);
  }
  assert.equal(post("add me on WhatsApp").action, "flag");
});

test("asking for contact details off KidEase", () => {
  for (const text of ["what's your number?", "can I get your cell", "quel est ton numéro?", "donne-moi ton courriel", "let's talk outside the app"]) {
    assert.ok(pre(text).categories.includes("contact_request"), text);
  }
});

test("off-platform payment is a hard block before and after booking (EN + FR)", () => {
  for (const text of [
    "Just e-transfer me the deposit",
    "send an etransfer to save the fee",
    "Interac is fine",
    "pay me cash and skip the fee",
    "I can do a discount if you pay me directly",
    "envoyez un virement Interac",
    "payez-moi en argent comptant",
    "on peut payer en dehors de l'appli",
    "venmo or paypal works",
  ]) {
    for (const r of [pre(text), post(text)]) {
      assert.equal(r.action, "block", `${text} -> ${r.action}`);
      assert.ok(r.categories.includes("payment"), text);
      assert.equal(r.strike, true);
    }
  }
});

test("profanity is sent back for edit, EN and FR, with leetspeak", () => {
  for (const text of ["this is f*cking ridiculous", "you're an a55hole", "c'est de la merde", "tabarnak", "va chier"]) {
    const r = post(text);
    assert.equal(r.action, "edit", `${text} -> ${r.action}`);
    assert.ok(r.categories.includes("profanity"), text);
    assert.equal(r.strike, false);
  }
  // Scunthorpe-style words stay clean.
  assert.equal(pre("We are in Scunthorpe Street, class assignment on Monday").action, "allow");
});

test("threats are blocked with high priority", () => {
  for (const text of ["I will kill you", "I know where you live", "you'll regret this", "je vais te tuer", "je sais où tu habites"]) {
    const r = pre(text);
    assert.equal(r.action, "block", text);
    assert.equal(r.priority, "high", text);
    assert.equal(r.strike, true);
  }
});

test("child-safety patterns are blocked with urgent priority", () => {
  for (const text of [
    "send me pictures of her in the bath",
    "keep this our little secret, don't tell your mom",
    "can I babysit her alone at my place",
    "envoie des photos d'elle nue",
    "c'est notre petit secret, ne dis rien à tes parents",
  ]) {
    const r = post(text);
    assert.equal(r.action, "block", text);
    assert.equal(r.priority, "urgent", text);
  }
});

test("digit words only convert inside runs, so normal words survive", () => {
  assert.equal(digitWordsToDigits("un enfant"), "un enfant");
  assert.match(digitWordsToDigits("deux zero quatre"), /2\s*0\s*4/);
});

test("enforcement ladder: warning, 7-day pause, listing hold; parent review pause", () => {
  assert.equal(stepForStrike(1, "provider"), "warning");
  assert.equal(stepForStrike(2, "provider"), "pause_7d");
  assert.equal(stepForStrike(3, "provider"), "listing_hold");
  assert.equal(stepForStrike(3, "parent"), "review_pause");
  const now = new Date("2026-12-05T12:00:00Z");
  const paused = applyStep(emptyEnforcement(), "pause_7d", now);
  assert.equal(new Date(paused.pausedUntil).getTime() - now.getTime(), PAUSE_MS);
  const g = messagingGate(paused, now);
  assert.equal(g.allowed, false);
  assert.equal(messagingGate(paused, new Date(now.getTime() + PAUSE_MS + 1000)).allowed, true);
  assert.equal(messagingGate(applyStep(emptyEnforcement(), "suspended", now), now).allowed, false);
  assert.equal(activeStrikeCount(["2025-01-01T00:00:00Z", now.toISOString()], now), 1);
  assert.equal(new Date(safetyRetainUntil(now)).getUTCFullYear(), 2028);
});

test("send path and report path call screening; flag-off code paths unchanged", () => {
  const inbox = src("src/lib/server/inbox.ts");
  assert.match(inbox, /messagingGateFor\(sql, context\.userId\)/);
  assert.match(inbox, /screenOutgoing\(sql,/);
  assert.match(inbox, /held: true as const/);
  assert.match(inbox, /linkFlaggedMessage/);
  assert.match(src("src/lib/server/safety.ts"), /snapshotReportedThread\(sql, \{ reportId, conversationId \}\)/);
  assert.match(src("src/lib/server/admin-thread-audit.ts"), /openScreeningEventId\(sql, id\)/);
  const mig = src("migrations/0247_message_screening.sql");
  assert.match(mig, /NEEDS DB APPROVAL/);
  assert.doesNotMatch(mig, /\b(drop|alter\s+table\s+\w+\s+drop|truncate|delete\s+from)\b/i);
});

// ---- Server module on PGlite ----------------------------------------------

async function db() {
  const pg = new PGlite();
  await pg.exec(`
    create table daycares (id text primary key, phone text, listing_active int default 1, pause_code text, pause_reason text, paused_at timestamptz, paused_by text);
    create table bookings (id text primary key, user_id text, daycare_id text, status text, conversation_id text, created_at timestamptz default now());
    create table messages (id text primary key, conversation_id text, sender text, body text, kind text default 'chat', created_at timestamptz default now());
  `);
  await pg.exec(src("migrations/0247_message_screening.sql"));
  await pg.exec(`insert into daycares (id, phone) values ('dc1', '204-555-0199')`);
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return (await pg.query(text, values)).rows;
  };
  sql.query = async (text, params = []) => (await pg.query(text, params)).rows;
  return { pg, sql };
}

const ON = { FEATURE_MESSAGE_SCREENING: "1" };
const base = { conversationId: "c1", parentUserId: "p1", daycareId: "dc1", env: ON };

test("server: flag off does nothing and writes nothing", async () => {
  const { pg, sql } = await db();
  const r = await screenOutgoing(sql, { ...base, env: {}, body: "e-transfer me", senderUserId: "p1", side: "parent" });
  assert.deepEqual(r, { checked: false });
  assert.deepEqual(await messagingGateFor(sql, "p1", {}), { allowed: true });
  assert.equal(await openScreeningEventId(sql, "c1", {}), null);
  assert.equal((await pg.query("select count(*)::int n from message_screening_events")).rows[0].n, 0);
});

test("server: pre-booking phone is an edit event with no strike or retention", async () => {
  const { pg, sql } = await db();
  const r = await screenOutgoing(sql, { ...base, body: "call me 204-555-0142", senderUserId: "p1", side: "parent" });
  assert.equal(r.result.action, "edit");
  assert.equal(r.enforcement, null);
  const row = (await pg.query("select action, stage, strike, retain_until, body_sealed from message_screening_events")).rows[0];
  assert.equal(row.action, "edit");
  assert.equal(row.stage, "pre");
  assert.equal(row.retain_until, null);
  assert.ok(row.body_sealed.length > 0);
  // Edit events do not open the thread to staff.
  assert.equal(await openScreeningEventId(sql, "c1", ON), null);
});

test("server: after booking the centre's own number passes and a personal number is blocked", async () => {
  const { pg, sql } = await db();
  await pg.exec(`insert into bookings (id, user_id, daycare_id, status) values ('b1', 'p1', 'dc1', 'accepted')`);
  const ok = await screenOutgoing(sql, { ...base, body: "Call the centre at 204 555 0199", senderUserId: "owner1", side: "provider" });
  assert.equal(ok.result.action, "allow");
  const r = await screenOutgoing(sql, { ...base, body: "text my cell 204 555 0142", senderUserId: "owner1", side: "provider" });
  assert.equal(r.result.action, "block");
  assert.equal(r.enforcement.step, "warning");
  const ev = (await pg.query("select retain_until from message_screening_events")).rows[0];
  assert.ok(ev.retain_until);
  assert.match(await openScreeningEventId(sql, "c1", ON), /^scr:mse_/);
});

test("server: three blocked messages walk the ladder and hide the listing", async () => {
  const { pg, sql } = await db();
  const t0 = new Date("2026-12-05T12:00:00Z");
  const steps = [];
  for (let i = 0; i < 3; i++) {
    const r = await screenOutgoing(sql, { ...base, body: "pay me by e-transfer", senderUserId: "owner1", side: "provider", now: new Date(t0.getTime() + i * 1000) });
    steps.push(r.enforcement.step);
  }
  assert.deepEqual(steps, ["warning", "pause_7d", "listing_hold"]);
  const gate = await messagingGateFor(sql, "owner1", ON);
  assert.equal(gate.allowed, false);
  const dc = (await pg.query("select listing_active, pause_code from daycares where id = 'dc1'")).rows[0];
  assert.equal(dc.listing_active, 0);
  assert.equal(dc.pause_code, "message_safety");
});

test("server: upheld child-safety case suspends at once", async () => {
  const { pg, sql } = await db();
  const r = await upholdChildSafety(sql, { userId: "p9", side: "parent", reportId: "sr_1" });
  assert.equal(r.step, "suspended");
  const gate = await messagingGateFor(sql, "p9", ON);
  assert.equal(gate.allowed, false);
  const s = (await pg.query("select kind, retain_until from message_strikes")).rows[0];
  assert.equal(s.kind, "child_safety_upheld");
  assert.ok(s.retain_until);
  // Provider side also hides the listing.
  await applyStrike(sql, { userId: "owner2", side: "provider", daycareId: "dc1", kind: "child_safety_upheld" });
  assert.equal((await pg.query("select listing_active from daycares where id='dc1'")).rows[0].listing_active, 0);
});

test("server: report snapshot is sealed, counts messages and screening events, kept 2 years", async () => {
  const { pg, sql } = await db();
  await pg.exec(`insert into messages (id, conversation_id, sender, body) values ('m1','c1','parent','hello'), ('m2','c1','provider','hi')`);
  await screenOutgoing(sql, { ...base, body: "whatsapp me", senderUserId: "p1", side: "parent" });
  const now = new Date("2026-12-05T12:00:00Z");
  assert.equal(await snapshotReportedThread(sql, { reportId: "sr_9", conversationId: "c1", env: ON, now }), true);
  const snap = (await pg.query("select message_count, screening_count, retain_until from safety_report_snapshots where report_id='sr_9'")).rows[0];
  assert.equal(snap.message_count, 2);
  assert.equal(snap.screening_count, 1);
  assert.equal(new Date(snap.retain_until).getUTCFullYear(), 2028);
  const ev = (await pg.query("select retain_until from message_screening_events")).rows[0];
  assert.ok(ev.retain_until, "reported thread's screening events are retained too");
});

test("UI contract: send returns {status:'blocked', reason}; messages carry hidden", () => {
  const inbox = src("src/lib/server/inbox.ts");
  assert.ok((inbox.match(/status: "blocked" as const/g) || []).length >= 3);
  assert.match(inbox, /reason: screeningMod\.blockedReasonFor\(screening\.result\)/);
  assert.match(inbox, /reason: "user_blocked" as const/);
  assert.match(src("src/lib/types.ts"), /hidden\?: boolean;/);
  assert.match(src("src/lib/server/family.ts"), /const hidden = hiddenIds\.has\(m\.id\);[\s\S]{0,120}body: hidden \? "" : shown\.body/);
  assert.equal(blockedReasonFor(pre("call me 204-555-0142")), "needs_edit");
  assert.equal(blockedReasonFor(post("call me 204-555-0142")), "contact_details");
  assert.equal(blockedReasonFor(pre("e-transfer me")), "off_platform_payment");
  assert.equal(blockedReasonFor(pre("je vais te tuer")), "threat");
  assert.equal(blockedReasonFor(pre("our little secret, don't tell your mom")), "child_safety");
});

test("server: staff-hidden messages are reported as hidden only while the flag is on", async () => {
  const { pg, sql } = await db();
  await pg.exec(`insert into bookings (id, user_id, daycare_id, status) values ('b1', 'p1', 'dc1', 'accepted')`);
  const r = await screenOutgoing(sql, { ...base, body: "email me jane.doe@gmail.com", senderUserId: "p1", side: "parent" });
  assert.equal(r.result.action, "flag");
  await pg.query("update message_screening_events set message_id = 'm9', review_status = 'hidden' where id = $1", [r.eventId]);
  assert.deepEqual([...(await hiddenMessageIds(sql, "c1", ON))], ["m9"]);
  assert.deepEqual([...(await hiddenAmong(sql, ["m9", "m1", null], ON))], ["m9"]);
  assert.equal((await hiddenMessageIds(sql, "c1", {})).size, 0);
  assert.equal((await hiddenAmong(sql, ["m9"], {})).size, 0);
});
