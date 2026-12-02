/**
 * Calls: who is calling, missed-call notice, and the call log in the thread.
 * Kyle, Dec 2 2026: an incoming call shows the caller's profile, a missed call
 * leaves a notice in the app, and every call is logged. Twilio stays the provider.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  CALL_NOTE_KIND,
  callNoteBody,
  callNoteMessageId,
  callNoteMinutes,
  callNoteSender,
  callerCardFor,
  parseCallNote,
  safeCardImage,
  voiceCallOutcome,
} from "../src/lib/call-notes.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("only a connected call counts as completed; everything else was missed", () => {
  assert.equal(voiceCallOutcome("completed"), "completed");
  assert.equal(voiceCallOutcome(" Answered "), "completed");
  for (const status of ["no-answer", "busy", "failed", "canceled", "", null, undefined, "ringing"]) {
    assert.equal(voiceCallOutcome(status), "missed");
  }
});

test("a call note round-trips, and minutes count every started minute", () => {
  assert.equal(callNoteMinutes(1), 1);
  assert.equal(callNoteMinutes(60), 1);
  assert.equal(callNoteMinutes(61), 2);
  assert.equal(callNoteMinutes("239"), 4);
  assert.equal(callNoteMinutes(0), 1);
  assert.equal(callNoteMinutes("nope"), 1);
  assert.equal(callNoteBody({ media: "voice", outcome: "missed" }), "Missed voice call");
  assert.equal(callNoteBody({ media: "video", outcome: "missed" }), "Missed video call");
  assert.equal(callNoteBody({ media: "voice", outcome: "completed", seconds: 239 }), "Voice call, 4 min");
  assert.deepEqual(parseCallNote("Missed voice call"), { media: "voice", outcome: "missed", minutes: 0 });
  assert.deepEqual(parseCallNote("Missed video call"), { media: "video", outcome: "missed", minutes: 0 });
  assert.deepEqual(parseCallNote("Voice call, 4 min"), { media: "voice", outcome: "completed", minutes: 4 });
  assert.deepEqual(parseCallNote(" Video call, 12 min "), { media: "video", outcome: "completed", minutes: 12 });
  // Ordinary chat text is never read as a call note.
  for (const text of ["", "Missed voice call from Sam", "Voice call, four min", "Call me", null]) {
    assert.equal(parseCallNote(text), null);
  }
  for (const input of [
    { media: "voice", outcome: "missed" },
    { media: "video", outcome: "missed" },
    { media: "voice", outcome: "completed", seconds: 1790 },
  ]) {
    const parsed = parseCallNote(callNoteBody(input));
    assert.equal(parsed.media, input.media);
    assert.equal(parsed.outcome, input.outcome);
  }
});

test("a missed call is from the caller's side so the other side sees it unread; a finished call is the app", () => {
  assert.equal(callNoteSender({ outcome: "missed", callerUserId: "p1", parentUserId: "p1" }), "parent");
  assert.equal(callNoteSender({ outcome: "missed", callerUserId: "staff9", parentUserId: "p1" }), "provider");
  assert.equal(callNoteSender({ outcome: "completed", callerUserId: "p1", parentUserId: "p1" }), "system");
  assert.equal(callNoteSender({ outcome: "missed", callerUserId: "admin", parentUserId: "p1", callerIsAdmin: true }), "system");
  assert.equal(callNoteSender({ outcome: "missed", callerUserId: "", parentUserId: "p1" }), "system");
});

test("one note per call: the id comes from the call or ring reference", () => {
  assert.equal(callNoteMessageId("CA0123abc"), "msg_call_CA0123abc");
  assert.equal(callNoteMessageId("ring_0f0f"), "msg_call_ring_0f0f");
  assert.equal(callNoteMessageId("CA1'; drop table messages;--"), "msg_call_CA1droptablemessages");
  assert.equal(callNoteMessageId(""), "");
});

test("the caller card names the other side of the thread and never carries a phone number", () => {
  const row = {
    parentName: "Maya Chen",
    parentImage: "https://media.kidease.ca/avatars/maya.jpg",
    centreName: "Maple Grove Early Learning Centre",
    centreImage: "/photos/buildings/mb-1206.jpg",
  };
  assert.deepEqual(callerCardFor({ viewerIsParent: true, ...row }), {
    role: "centre",
    name: "Maple Grove Early Learning Centre",
    centreName: "Maple Grove Early Learning Centre",
    image: "/photos/buildings/mb-1206.jpg",
  });
  assert.deepEqual(callerCardFor({ viewerIsParent: false, ...row }), {
    role: "parent",
    name: "Maya Chen",
    centreName: "Maple Grove Early Learning Centre",
    image: "https://media.kidease.ca/avatars/maya.jpg",
  });
  assert.deepEqual(callerCardFor({ viewerIsParent: true, callerIsAdmin: true, ...row }), {
    role: "support",
    name: "KidEase",
    centreName: "Maple Grove Early Learning Centre",
    image: null,
  });
  assert.deepEqual(Object.keys(callerCardFor({ viewerIsParent: false, ...row })).sort(), ["centreName", "image", "name", "role"]);
  // Only https or same-site images. No inline data, no script, no protocol-relative host.
  assert.equal(safeCardImage("data:image/png;base64,AAAA"), null);
  assert.equal(safeCardImage("javascript:alert(1)"), null);
  assert.equal(safeCardImage("//evil.example/x.png"), null);
  assert.equal(safeCardImage("http://plain.example/x.png"), null);
  assert.equal(safeCardImage("/photos/a b.jpg"), null);
  assert.equal(safeCardImage(""), null);
});

test("the voice webhook writes the note after settling, and can never fail the webhook", () => {
  const route = read("src/routes/api/voice.status.ts");
  const settle = route.indexOf("await settleVoiceCall(");
  const note = route.indexOf("await postVoiceCallNote(");
  assert.ok(settle > 0 && note > settle);
  assert.match(route.slice(settle, route.indexOf("await logSecurityEvent({ kind: \"webhook_accept\"")), /try \{[\s\S]+postVoiceCallNote[\s\S]+\} catch \{/);
  // Still signed: the note is only written after authorizeTwilioPost passes.
  assert.ok(route.indexOf("authorizeTwilioPost(") < note);
  const server = read("src/lib/server/call-notes.server.ts");
  assert.match(server, /from media_sessions\s+where kind = 'voice' and twilio_sid = \$\{callSid\}/);
  assert.match(server, /insert into messages \(id, conversation_id, sender, body, kind\)\s+values \(\$\{id\}, \$\{conversationId\}, \$\{sender\}, \$\{sealMessageBody\(body\)\}, \$\{CALL_NOTE_KIND\}\)\s+on conflict \(id\) do nothing/);
  assert.equal(CALL_NOTE_KIND, "call_note");
});

test("a video ring that nobody answered becomes a missed call; an answered one does not", () => {
  const fns = read("src/lib/server/call-ring-fns.ts");
  const cancel = fns.slice(fns.indexOf("export const cancelCallRing"), fns.indexOf("export type IncomingVideoRing"));
  assert.match(cancel, /rows\[0\]\.media === "video" &&\s+rows\[0\]\.caller_user_id === context\.userId &&\s+\(data\.reason === "timeout" \|\| data\.reason === "hangup"\)/);
  assert.match(cancel, /select id from call_rings where id like \$\{data\.ringId \+ "_%"\} and status = 'answered' limit 1/);
  assert.match(cancel, /if \(!answered\.length\) \{[\s\S]{0,160}postMissedVideoNote/);
  // If that check itself fails, assume it was answered: never invent a missed call.
  assert.match(cancel, /\.catch\(\(\) => \[\{ id: "unknown" \}\]\)/);
});

test("the caller card is only given to a party to the thread", () => {
  const server = read("src/lib/server/call-notes.server.ts");
  const card = server.slice(server.indexOf("export async function loadCallerCard"));
  assert.match(card, /const viewerIsParent = row\.user_id === input\.userId;\s+if \(!viewerIsParent\) \{[\s\S]{0,200}hasCentreDeskAccess\(sql, input\.userId, row\.daycare_id\)\)\) return null;/);
  assert.doesNotMatch(card, /phone|mobile|email/i);
  const fns = read("src/lib/server/call-ring-fns.ts");
  assert.match(fns, /export const getCallerCard = createServerFn\(\{ method: "GET" \}\)\s+\.middleware\(\[authMiddleware\]\)/);
});

test("both banners show the card, and the thread shows the note in the reader's language", () => {
  assert.match(read("src/components/incoming-call-listener.tsx"), /<CallerCardView card=\{caller\} \/>/);
  assert.match(read("src/components/incoming-video-alert.tsx"), /<CallerCardView card=\{ring\.caller\} fallbackName=\{ring\.callerName\} \/>/);
  const thread = read("src/components/thread-chrome.tsx");
  assert.match(thread, /m\.kind === "call_note" \? \(\s+<CallNoteLine body=\{m\.body\} \/>/);
  assert.match(thread, /m\.kind !== "call_note" && mineOf\(viewerRole, m\.sender\)/);
  const keys = ["callerRoleCentre", "callerRoleParent", "callerRoleSupport", "callNoteMissedVoice", "callNoteMissedVideo", "callNoteVoiceEnded", "callNoteVideoEnded"];
  for (const file of ["src/lib/copy-en.ts", "src/lib/copy-fr.ts"]) {
    const text = read(file);
    for (const key of keys) assert.match(text, new RegExp(`\\n\\s+${key}: "`), `${file} ${key}`);
  }
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    for (const key of keys) assert.ok(String(pack[key] || "").trim(), `${lang} ${key}`);
    for (const key of ["callNoteVoiceEnded", "callNoteVideoEnded"]) assert.ok(pack[key].includes("{minutes}"), `${lang} ${key}`);
  }
});
