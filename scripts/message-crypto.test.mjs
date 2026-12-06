/**
 * Parent ↔ daycare message bodies are encrypted at rest when MESSAGE_BODY_KEY
 * is set (Kyle, 30 Nov 2026). Unset: stored exactly as before. Older plaintext
 * rows stay readable and are sealed lazily. Admin reads only reported threads,
 * and every opening is audit-logged.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  isSealedMessageBody,
  messageBodyKey,
  messageBodyMatches,
  messageRowsToSeal,
  openMessageBody,
  openMessageRows,
  sealMessageBody,
} from "../src/lib/message-crypto.ts";
import {
  ADMIN_THREAD_OPEN_ACTION,
  openThreadReportId,
  recordAdminThreadOpen,
} from "../src/lib/server/admin-thread-audit.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");
const KEY = { MESSAGE_BODY_KEY: "b".repeat(64) };
const OTHER = { MESSAGE_BODY_KEY: "c".repeat(64) };

test("a body seals with AES-256-GCM and opens only with the same key", () => {
  const sealed = sealMessageBody("Can Leo start Monday? He has a peanut allergy.", KEY);
  assert.match(sealed, /^km1:[A-Za-z0-9_-]+$/);
  assert.equal(sealed.includes("peanut"), false);
  assert.equal(isSealedMessageBody(sealed), true);
  assert.equal(openMessageBody(sealed, KEY), "Can Leo start Monday? He has a peanut allergy.");
  assert.notEqual(sealMessageBody("same text", KEY), sealMessageBody("same text", KEY), "a fresh IV every time");
  assert.equal(openMessageBody(sealed, OTHER), "", "a wrong key never shows ciphertext");
  assert.equal(openMessageBody(sealed, {}), "", "no key never shows ciphertext");
  // Change one character in the middle. Swapping the last two characters could, about one
  // run in a thousand, rebuild the same text and let the "tampered" copy open.
  const mid = Math.floor(sealed.length / 2);
  const tampered = `${sealed.slice(0, mid)}${sealed[mid] === "A" ? "B" : "A"}${sealed.slice(mid + 1)}`;
  assert.notEqual(tampered, sealed);
  assert.equal(openMessageBody(tampered, KEY), "");
  assert.equal(openMessageBody("km1:", KEY), "");
  assert.equal(sealMessageBody(sealed, KEY), sealed, "never double-sealed");
});

test("without MESSAGE_BODY_KEY nothing changes, and plaintext rows stay readable", () => {
  assert.equal(messageBodyKey({}), null);
  assert.equal(messageBodyKey({ MESSAGE_BODY_KEY: "short" }), null);
  assert.equal(messageBodyKey({ MESSAGE_BODY_KEY: Buffer.alloc(32, 7).toString("base64") })?.length, 32);
  assert.equal(sealMessageBody("hello", {}), "hello");
  assert.equal(sealMessageBody("", KEY), "");
  assert.equal(openMessageBody("hello", KEY), "hello");
  assert.equal(openMessageBody(null, KEY), "");
  assert.deepEqual(openMessageRows([{ id: "1", body: sealMessageBody("hi", KEY) }, { id: "2", body: "yo" }], KEY), [
    { id: "1", body: "hi" },
    { id: "2", body: "yo" },
  ]);
});

test("lazy migration seals only plaintext rows, and only when a key is set", () => {
  const rows = [
    { id: "a", body: "old plaintext" },
    { id: "b", body: sealMessageBody("already sealed", KEY) },
    { id: "c", body: "" },
  ];
  assert.deepEqual(messageRowsToSeal(rows, {}), []);
  const plan = messageRowsToSeal(rows, KEY);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].id, "a");
  assert.equal(plan[0].plain, "old plaintext");
  assert.equal(openMessageBody(plan[0].sealed, KEY), "old plaintext");
});

test("search matches inside sealed bodies after opening them", () => {
  const sealed = sealMessageBody("Bring the blue folder", KEY);
  assert.equal(messageBodyMatches(sealed, "BLUE folder", KEY), true);
  assert.equal(messageBodyMatches(sealed, "red", KEY), false);
  assert.equal(messageBodyMatches(sealed, "blue", {}), false);
  assert.equal(messageBodyMatches("plain blue", "blue", {}), true);
});

test("every server write to messages seals the body", () => {
  const dir = join(root, "src/lib/server");
  const files = readdirSync(dir, { recursive: true }).filter((name) => String(name).endsWith(".ts"));
  let inserts = 0;
  for (const name of files) {
    const text = readFileSync(join(dir, String(name)), "utf8");
    for (const match of text.matchAll(/insert into messages \(id, conversation_id, sender, body(?:, kind)?\)\s*(?:values|select)\s*\(?([\s\S]*?)(?:`|from conversations)/gi)) {
      inserts += 1;
      assert.match(match[1], /sealMessageBody\(/, `${name}: insert into messages must seal the body`);
    }
  }
  assert.ok(inserts >= 15, `found ${inserts} message inserts`);
});

test("every server read that shows or searches a body opens it", () => {
  for (const [file, pattern] of [
    ["src/lib/server/family.ts", /body: viewAsHidden \|\| deleted \? "" : openMessageBody\(m\.body\)/],
    ["src/lib/server/family.ts", /lastBody: viewAsHidden \? "" : openMessageBody\(/],
    ["src/lib/server/inbox.ts", /viewAsHidden \? "" : openMessageBody\(r\.last_body/],
    ["src/lib/server/account-export.ts", /body: openMessageBody\(row\.body\)/],
    ["src/lib/server/reply-drafts.ts", /openMessageBody\(messages\[0\]/],
    ["src/lib/server/engagement.ts", /messageBodyMatches\(row\.body/],
    ["src/lib/server/home-address-privacy.ts", /providerReplyUnlocksAddress\(openMessageBody\(row\.body\)\)/],
  ]) {
    assert.match(read(file), pattern, file);
  }
});

test("admin opens a thread only with an open report, the second factor, and an audit row", async () => {
  const access = read("src/lib/server/thread-access.ts");
  assert.match(access, /adminThreadGrant/);
  assert.match(access, /isCurrentUserTwoFactorVerified/);
  assert.match(access, /openThreadReportId/);
  assert.doesNotMatch(access, /resolveAdminAccess\(userId\)\s*\n?\s*\.then\(\(a\) => a\.ok\)\s*\n?\s*\.catch\(\(\) => false\),\s*\n\s*import/);
  const thread = read("src/lib/server/family.ts");
  assert.match(thread, /access\.role === "admin"[\s\S]{0,400}recordAdminThreadOpen/);
  // Admin moderation of a reported thread never loads the child file: the only two child-file
  // branches in getThread are the parent's own view and the centre's gated view (#1254).
  const getThreadSrc = thread.slice(thread.indexOf("export const getThread"), thread.indexOf("export const openConversation"));
  assert.match(getThreadSrc, /const familyView = access\.role === "parent"/);
  assert.match(getThreadSrc, /if \(b\?\.child_id && familyView\)/);
  assert.match(getThreadSrc, /else if \(b\?\.child_id && access\.role === "centre" && childHealth\)/);
  assert.equal((getThreadSrc.match(/\bchild = /g) ?? []).length, 2);

  const seen = [];
  const sql = (strings, ...values) => {
    const text = strings.join("?");
    seen.push({ text, values });
    if (/from safety_reports/.test(text)) {
      return Promise.resolve(values[0] === "reported" ? [{ id: "sr_1" }] : []);
    }
    return Promise.resolve([]);
  };
  assert.equal(await openThreadReportId(sql, "reported"), "sr_1");
  assert.equal(await openThreadReportId(sql, "quiet"), null);
  assert.equal(await openThreadReportId(sql, ""), null);
  const lookup = seen.find((row) => /from safety_reports/.test(row.text));
  assert.match(lookup.text, /target_kind = 'thread'/);
  assert.match(lookup.text, /status = 'open'/);

  seen.length = 0;
  await recordAdminThreadOpen(sql, { adminUserId: "kyle", conversationId: "c1", reportId: "sr_1", messageCount: 4 });
  const audit = seen.find((row) => /insert into support_audit_log/.test(row.text));
  assert.ok(audit, "one audit row per opening");
  assert.ok(audit.values.includes(ADMIN_THREAD_OPEN_ACTION));
  assert.ok(audit.values.includes("c1"));
  assert.ok(audit.values.includes("kyle"));
  assert.equal(JSON.stringify(audit.values).includes("hello"), false);

  await assert.rejects(
    recordAdminThreadOpen(sql, { adminUserId: "kyle", conversationId: "c1", reportId: null, messageCount: 1 }),
    /Conversation not found/,
  );
  const failing = () => Promise.reject(new Error("db down"));
  const quiet = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      recordAdminThreadOpen(failing, { adminUserId: "kyle", conversationId: "c1", reportId: "sr_1", messageCount: 1 }),
      /Conversation not found/,
      "no audit row, no thread",
    );
  } finally {
    console.error = quiet;
  }
});

test("MESSAGE_BODY_KEY is documented by name only", () => {
  assert.match(read(".env.example"), /^MESSAGE_BODY_KEY=$/m);
  assert.match(read("docs/1password-environments.md"), /MESSAGE_BODY_KEY/);
});
