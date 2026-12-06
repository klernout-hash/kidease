import test from "node:test";
import assert from "node:assert/strict";
import { EDIT_WINDOW_MS, UNSEND_WINDOW_MS, MAX_MESSAGE_EDITS, messagePermissions, MESSAGE_REACTIONS, nextReaction } from "../src/lib/message-actions.ts";
import { interpretSendResult } from "../src/lib/message-send-result.ts";
import { visibleThreadMessages } from "../src/lib/thread-history.ts";

const now = Date.parse("2026-12-06T06:00:00Z");
const at = (age) => new Date(now - age).toISOString();
const allowed = (overrides = {}) => messagePermissions({ createdAt: at(0), kind: "chat", mine: true, ...overrides }, now);

test("authors on either side can edit individual chat messages for 15 minutes, up to five times", () => {
  assert.equal(allowed({ createdAt: at(EDIT_WINDOW_MS - 1), editCount: MAX_MESSAGE_EDITS - 1 }).edit, true);
  assert.equal(allowed({ createdAt: at(EDIT_WINDOW_MS) }).edit, false);
  assert.equal(allowed({ editCount: MAX_MESSAGE_EDITS }).edit, false);
  assert.equal(allowed({ mine: false }).edit, false);
  assert.equal(allowed({ createdAt: at(-1) }).edit, false);
});

test("authors can unsend individual chat messages for 10 minutes unless reported or flagged", () => {
  assert.equal(allowed({ createdAt: at(UNSEND_WINDOW_MS - 1) }).unsend, true);
  assert.equal(allowed({ createdAt: at(UNSEND_WINDOW_MS) }).unsend, false);
  assert.equal(allowed({ locked: true }).unsend, false);
  assert.equal(allowed({ mine: false }).unsend, false);
  for (const kind of ["bill", "quote", "booking", "notify", "system", "status", "video_call", "call_note"]) {
    assert.deepEqual(allowed({ kind }), { react: false, edit: false, unsend: false });
  }
});

test("each participant has one reaction, replaced by a different emoji or removed by tapping it again", () => {
  assert.deepEqual(MESSAGE_REACTIONS, ["😊", "❤️", "👍", "👏", "🤣"]);
  assert.equal(nextReaction(undefined, "❤️"), "❤️");
  assert.equal(nextReaction("❤️", "❤️"), null);
  assert.equal(nextReaction("❤️", "👏"), "👏");
  assert.equal(nextReaction("❤️", "🦄"), undefined);
  assert.equal(allowed({ mine: false }).react, true);
  assert.equal(allowed({ blocked: true }).react, false);
  assert.equal(allowed({ deleted: true }).react, false);
});

test("send adapter accepts both screening refusal shapes, paused sends, and ordinary outcomes", () => {
  assert.deepEqual(interpretSendResult({ ok: false, held: true, action: "edit", reasons: ["phone", "link"] }),
    { status: "blocked", reason: "phone", reasons: ["phone", "link"] });
  assert.deepEqual(interpretSendResult({ status: "blocked", reason: "threat" }),
    { status: "blocked", reason: "threat", reasons: [] });
  assert.deepEqual(interpretSendResult({ ok: false, paused: true, pausedUntil: "2026-12-07" }),
    { status: "paused", until: "2026-12-07" });
  assert.deepEqual(interpretSendResult({ ok: true }), { status: "sent" });
  assert.deepEqual(interpretSendResult({ ok: false }), { status: "failed" });
  // #1395 contract: the contract reason code wins over the raw category list.
  assert.deepEqual(interpretSendResult({ ok: false, status: "blocked", reason: "contact_details", held: true, action: "block", reasons: ["phone"] }),
    { status: "blocked", reason: "contact_details", reasons: ["phone"] });
  assert.deepEqual(interpretSendResult({ ok: false, status: "blocked", reason: "suspended", paused: true, pausedUntil: null }),
    { status: "paused", until: undefined });
});

test("hidden and unsent messages survive transcript filtering without a body", () => {
  const blank = { kind: "chat", sender: "provider", body: "" };
  assert.equal(visibleThreadMessages([blank, { ...blank, hidden: true }, { ...blank, deleted: true }]).length, 2);
});
