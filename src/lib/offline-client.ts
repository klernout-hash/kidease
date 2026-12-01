/**
 * Browser side of FEATURE_OFFLINE_QUEUE (default off).
 *
 * - sendOrQueue: try a write now; when the device is offline (or the request
 *   never reaches the server) keep it in the device queue and say so.
 * - drainOfflineQueue: replay the queue on reconnect, oldest tap first.
 * - cachedRead: remember the last good copy of a read screen and show it,
 *   marked with its time, when the device is offline.
 *
 * Flag off: every function is a pass-through. Nothing is stored.
 */
import {
  OFFLINE_QUEUE_STORE_KEY,
  drainWrites,
  enqueueWrite,
  isNetworkFailure,
  newDedupeKey,
  parseQueue,
  snapshotKey,
  type OfflineSnapshot,
  type OfflineWriteKind,
  type QueuedWrite,
  type SendOutcome,
} from "./offline-queue.ts";
import { offlineGet, offlineSet } from "./offline-store.ts";

const FLAG_KEY = "ke-offline-queue-flag";
let flagTask: Promise<boolean> | null = null;
const listeners = new Set<() => void>();
let pending = 0;

function emit() {
  for (const fn of listeners) fn();
}

/** Last known flag value: the server, or the copy saved on this device when offline. */
export function offlineQueueOn(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (!flagTask) {
    flagTask = import("./server/offline-queue")
      .then(({ readOfflineQueueFlag }) => readOfflineQueueFlag())
      .then((on) => {
        try {
          window.localStorage.setItem(FLAG_KEY, on ? "1" : "0");
        } catch {
          /* blocked */
        }
        return on === true;
      })
      .catch(() => {
        flagTask = null;
        try {
          return window.localStorage.getItem(FLAG_KEY) === "1";
        } catch {
          return false;
        }
      });
  }
  return flagTask;
}

export function subscribeOfflineQueue(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function pendingOfflineWrites(): number {
  return pending;
}

async function readQueue(): Promise<QueuedWrite[]> {
  return parseQueue(await offlineGet(OFFLINE_QUEUE_STORE_KEY));
}

async function writeQueue(queue: QueuedWrite[]) {
  pending = queue.length;
  await offlineSet(OFFLINE_QUEUE_STORE_KEY, JSON.stringify(queue));
  emit();
}

/** Server writes the queue can replay. Loaded lazily so the flag-off path costs nothing. */
async function sendWrite(write: QueuedWrite): Promise<SendOutcome> {
  const payload = { ...write.payload, clientKey: write.key };
  try {
    if (write.kind === "check") {
      const { recordChildCheck } = await import("./server/child-checkin");
      const res = (await recordChildCheck({ data: { ...payload, at: write.at } as never })) as { ok: boolean; error?: string; reason?: string };
      if (res.ok) return "done";
      // Already saved, or no longer possible: nothing to retry.
      return "drop";
    }
    if (write.kind === "journal") {
      const { postDailyJournal } = await import("./server/daily-care");
      await postDailyJournal({ data: payload as never });
      return "done";
    }
    const { logDailyCare } = await import("./server/daily-care");
    await logDailyCare({ data: payload as never });
    return "done";
  } catch (err) {
    return isNetworkFailure(err, navigator.onLine) ? "retry" : "drop";
  }
}

let draining: Promise<{ sent: number; left: number }> | null = null;

export function drainOfflineQueue(): Promise<{ sent: number; left: number }> {
  if (typeof window === "undefined") return Promise.resolve({ sent: 0, left: 0 });
  if (draining) return draining;
  draining = (async () => {
    const queue = await readQueue();
    if (!queue.length) {
      pending = 0;
      emit();
      return { sent: 0, left: 0 };
    }
    if (!navigator.onLine) {
      pending = queue.length;
      emit();
      return { sent: 0, left: queue.length };
    }
    const result = await drainWrites(queue, sendWrite);
    // A write queued while this ran is kept.
    const latest = await readQueue();
    const handled = new Set(queue.map((row) => row.key));
    const merged = [...result.left, ...latest.filter((row) => !handled.has(row.key))];
    await writeQueue(merged);
    return { sent: result.sent, left: merged.length };
  })().finally(() => {
    draining = null;
  });
  return draining;
}

export type SendOrQueueResult<T> = { queued: true; key: string } | { queued: false; result: T };

/**
 * Flag off: exactly `send(payload)`. Flag on: the payload gets a dedupe key;
 * offline (or a request that never reached the server) queues it instead of
 * failing. App errors (validation, permission) still throw as before.
 */
export async function sendOrQueue<T>(
  kind: OfflineWriteKind,
  payload: Record<string, unknown>,
  send: (payload: Record<string, unknown>) => Promise<T>,
): Promise<SendOrQueueResult<T>> {
  if (!(await offlineQueueOn())) return { queued: false, result: await send(payload) };
  const key = newDedupeKey();
  const withKey = { ...payload, clientKey: key };
  const queueIt = async () => {
    const write: QueuedWrite = { key, kind, payload, at: new Date().toISOString(), tries: 0, nextAt: 0 };
    await writeQueue(enqueueWrite(await readQueue(), write));
    return { queued: true as const, key };
  };
  if (!navigator.onLine) return queueIt();
  try {
    return { queued: false, result: await send(withKey) };
  } catch (err) {
    if (isNetworkFailure(err, navigator.onLine)) return queueIt();
    throw err;
  }
}

/**
 * Flag on: save each good copy, and when the read fails offline return the
 * last saved copy with its time. Flag off, or nothing saved: the error stands.
 */
export async function cachedRead<T>(scope: string, userId: string, load: () => Promise<T>): Promise<{ data: T; savedAt: string | null }> {
  // Start the read at once: the flag check never delays the screen.
  const loading = load();
  loading.catch(() => undefined);
  const on = await offlineQueueOn();
  if (!on || !userId) return { data: await loading, savedAt: null };
  const key = snapshotKey(scope, userId);
  try {
    const data = await loading;
    void offlineSet(key, JSON.stringify({ savedAt: new Date().toISOString(), data } satisfies OfflineSnapshot<T>));
    return { data, savedAt: null };
  } catch (err) {
    if (!isNetworkFailure(err, navigator.onLine)) throw err;
    const raw = await offlineGet(key);
    if (!raw) throw err;
    try {
      const snap = JSON.parse(raw) as OfflineSnapshot<T>;
      if (!snap || typeof snap.savedAt !== "string") throw err;
      return { data: snap.data, savedAt: snap.savedAt };
    } catch {
      throw err;
    }
  }
}
