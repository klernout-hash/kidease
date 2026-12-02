import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  OFFLINE_QUEUE_MAX,
  drainWrites,
  enqueueWrite,
  isNetworkFailure,
  journalIdForKey,
  newDedupeKey,
  parseQueue,
  retryDelayMs,
  snapshotKey,
  validDedupeKey,
} from "../src/lib/offline-queue.ts";
import { FEATURE_FLAG_CATALOG, FLAG_DEFAULTS } from "../src/lib/flags.ts";
import { offlineQueueEnabled } from "../src/lib/features.ts";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

function write(key, at, extra = {}) {
  return { key, kind: "check", payload: { bookingId: "bk_1", action: "check_in" }, at, tries: 0, nextAt: 0, ...extra };
}

test("FEATURE_OFFLINE_QUEUE is off by default and documented", () => {
  assert.equal(FLAG_DEFAULTS.FEATURE_OFFLINE_QUEUE, false);
  assert.equal(offlineQueueEnabled({}), false);
  assert.equal(offlineQueueEnabled({ FEATURE_OFFLINE_QUEUE: "1" }), true);
  assert.equal(FEATURE_FLAG_CATALOG.find((row) => row.key === "FEATURE_OFFLINE_QUEUE")?.defaultOn, false);
  assert.match(read(".env.example"), /^FEATURE_OFFLINE_QUEUE=0$/m);
  assert.match(read("docs/flags.md"), /## Offline queue \(`FEATURE_OFFLINE_QUEUE`\)/);
  assert.match(read("docs/flags.md"), /`FEATURE_OFFLINE_QUEUE` is off/);
});

test("dedupe keys: the same key is one write, keys are plain tokens", () => {
  assert.equal(validDedupeKey("abc"), null);
  assert.equal(validDedupeKey("1f0e8c2a-77aa-4f61-a3a2-d6a5c1d2e3f4"), "1f0e8c2a-77aa-4f61-a3a2-d6a5c1d2e3f4");
  assert.equal(validDedupeKey("bad key with spaces"), null);
  assert.equal(validDedupeKey("x'; drop table--"), null);
  assert.ok(validDedupeKey(newDedupeKey()));
  assert.ok(validDedupeKey(newDedupeKey(() => "")));
  const once = enqueueWrite([], write("key-aaaaaaaa", "2026-11-30T15:00:00.000Z"));
  const twice = enqueueWrite(once, write("key-aaaaaaaa", "2026-11-30T15:00:01.000Z"));
  assert.equal(twice.length, 1);
  let big = [];
  for (let i = 0; i < OFFLINE_QUEUE_MAX + 5; i += 1) big = enqueueWrite(big, write(`key-${String(i).padStart(8, "0")}`, "2026-11-30T15:00:00.000Z"));
  assert.equal(big.length, OFFLINE_QUEUE_MAX);
  assert.equal(journalIdForKey("key-aaaaaaaa"), "dj_q_key-aaaaaaaa");
  assert.equal(snapshotKey("inbox-family", "u1"), "kidease.offlineCopy.v1:inbox-family:u1");
});

test("drain sends oldest tap first, keeps a retry with backoff, and stops while offline", async () => {
  const now = Date.parse("2026-11-30T16:00:00.000Z");
  const queue = [
    write("key-bbbbbbbb", "2026-11-30T15:10:00.000Z"),
    write("key-aaaaaaaa", "2026-11-30T15:00:00.000Z"),
    write("key-cccccccc", "2026-11-30T15:20:00.000Z"),
  ];
  const seen = [];
  const result = await drainWrites(
    queue,
    async (row) => {
      seen.push(row.key);
      return row.key === "key-bbbbbbbb" ? "retry" : "done";
    },
    now,
  );
  assert.deepEqual(seen, ["key-aaaaaaaa", "key-bbbbbbbb"]);
  assert.equal(result.sent, 1);
  assert.deepEqual(result.left.map((row) => row.key), ["key-bbbbbbbb", "key-cccccccc"]);
  assert.equal(result.left[0].tries, 1);
  assert.equal(result.left[0].nextAt, now + retryDelayMs(1));
  const again = await drainWrites(result.left, async () => "done", now + 1);
  assert.equal(again.sent, 1, "the retried write waits for its backoff");
  assert.deepEqual(again.left.map((row) => row.key), ["key-bbbbbbbb"]);
  const later = await drainWrites(again.left, async () => "done", now + retryDelayMs(1) + 1);
  assert.equal(later.left.length, 0);
});

test("drain drops writes older than a day and app errors, and a throw is a retry", async () => {
  const now = Date.parse("2026-11-30T16:00:00.000Z");
  const stale = await drainWrites([write("key-oldoldold", "2026-11-28T16:00:00.000Z")], async () => "done", now);
  assert.equal(stale.dropped, 1);
  assert.equal(stale.left.length, 0);
  const dropped = await drainWrites([write("key-dropdrop", "2026-11-30T15:00:00.000Z")], async () => "drop", now);
  assert.equal(dropped.dropped, 1);
  const thrown = await drainWrites(
    [write("key-throwthrow", "2026-11-30T15:00:00.000Z")],
    async () => {
      throw new TypeError("Failed to fetch");
    },
    now,
  );
  assert.equal(thrown.left.length, 1);
  assert.equal(retryDelayMs(30), 120000);
});

test("network failures are told apart from app errors", () => {
  assert.equal(isNetworkFailure(new TypeError("Failed to fetch")), true);
  assert.equal(isNetworkFailure(new Error("Load failed")), true);
  assert.equal(isNetworkFailure(new Error("net::ERR_INTERNET_DISCONNECTED")), true);
  assert.equal(isNetworkFailure(new Error("Choose a pickup person.")), false);
  assert.equal(isNetworkFailure(new Error("Choose a pickup person."), false), true);
});

test("stored queue is validated on read", () => {
  assert.deepEqual(parseQueue("not json"), []);
  assert.deepEqual(parseQueue([{ key: "short", kind: "check", payload: {}, at: "x" }]), []);
  assert.deepEqual(parseQueue([{ key: "key-aaaaaaaa", kind: "evil", payload: {}, at: "x" }]), []);
  const ok = parseQueue(JSON.stringify([write("key-aaaaaaaa", "2026-11-30T15:00:00.000Z")]));
  assert.equal(ok.length, 1);
  assert.equal(ok[0].kind, "check");
});

test("server writes are idempotent for a repeated dedupe key", () => {
  const daily = read("src/lib/server/daily-care.ts");
  assert.match(daily, /async function queuedJournalId/);
  assert.equal((daily.match(/const queued = await queuedJournalId\(sql, data\.clientKey, context\.userId\);/g) || []).length, 2);
  assert.match(daily, /if \(rows\[0\]\.author_user_id !== authorUserId\) throw/);
  const checkin = read("src/lib/server/attendance-handoff.ts");
  assert.match(checkin, /idempotencyKey\(booking\.id, localDay, input\.action\)/);
  assert.match(read("src/lib/server/child-checkin.ts"), /offlineQueueEnabled\(\)\) \? clampTapTime\(data\.at, Date\.now\(\)\)/);
});

test("client wiring: check-in, journal and care logs go through the queue; reads keep a copy", () => {
  assert.match(read("src/components/child-checkin-desk.tsx"), /sendOrQueue\(\s*"check"/);
  const care = read("src/components/daily-care-desk.tsx");
  assert.match(care, /sendOrQueue\(\s*"journal"/);
  assert.equal((care.match(/sendOrQueue\(\s*"care_log"/g) || []).length, 2);
  assert.match(read("src/components/parent-home-care.tsx"), /cachedRead\("child-day", userId/);
  assert.match(read("src/components/inbox-list.tsx"), /cachedRead\(`inbox-\$\{view\}`, user\.id/);
  assert.match(read("src/routes/__root.tsx"), /<OfflineBoot \/>/);
  const client = read("src/lib/offline-client.ts");
  // Flag off is a straight pass-through.
  assert.match(client, /if \(!\(await offlineQueueOn\(\)\)\) return \{ queued: false, result: await send\(payload\) \};/);
  assert.match(read("src/lib/offline-store.ts"), /@capacitor\/preferences/);
  assert.match(read("src/lib/offline-store.ts"), /indexedDB\.open/);
});
