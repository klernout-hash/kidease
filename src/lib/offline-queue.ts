/**
 * Offline write queue: pure logic, no storage and no network.
 * FEATURE_OFFLINE_QUEUE (default off) decides whether anything is queued.
 *
 * Every queued write carries a dedupe key. The server treats a repeat of the
 * same key as the same write (check-in/out per booking, day and action; daily
 * notes by a fixed row id), so a retry after a lost reply never doubles a row.
 */

export type OfflineWriteKind = "check" | "journal" | "care_log";

export type QueuedWrite = {
  /** Dedupe key, sent to the server with the write. */
  key: string;
  kind: OfflineWriteKind;
  payload: Record<string, unknown>;
  /** When the person tapped (ISO). Check-in keeps this as the tap time. */
  at: string;
  tries: number;
  /** Epoch ms before which this write is not retried. */
  nextAt: number;
};

export const OFFLINE_QUEUE_MAX = 200;
/** A write older than this is dropped instead of synced (check-in keeps 24 h too). */
export const OFFLINE_QUEUE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const OFFLINE_QUEUE_STORE_KEY = "kidease.offlineQueue.v1";

/** Letters, digits and dashes, 8 to 64 long. Anything else is not a dedupe key. */
export function validDedupeKey(raw: unknown): string | null {
  const key = String(raw ?? "").trim();
  return /^[A-Za-z0-9-]{8,64}$/.test(key) ? key : null;
}

function defaultRandom(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

export function newDedupeKey(random: () => string = defaultRandom): string {
  const key = random().replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
  return validDedupeKey(key) ?? `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/** Add a write. The same key twice stays one write. Oldest drop past the cap. */
export function enqueueWrite(queue: readonly QueuedWrite[], write: QueuedWrite): QueuedWrite[] {
  if (queue.some((row) => row.key === write.key)) return [...queue];
  return [...queue, write].slice(-OFFLINE_QUEUE_MAX);
}

/** 2 s, 4 s, 8 s … capped at 2 minutes. */
export function retryDelayMs(tries: number): number {
  return Math.min(120_000, 1000 * 2 ** Math.max(0, Math.min(tries, 7)));
}

export type SendOutcome = "done" | "retry" | "drop";

/**
 * Send every due write once, oldest tap first. "done" and "drop" leave the
 * queue; "retry" (or a throw) stays with a later nextAt. Stops at the first
 * retry so the rest are not hammered while the network is down.
 */
export async function drainWrites(
  queue: readonly QueuedWrite[],
  send: (write: QueuedWrite) => Promise<SendOutcome>,
  now: number = Date.now(),
): Promise<{ left: QueuedWrite[]; sent: number; dropped: number }> {
  const ordered = [...queue].sort((a, b) => a.at.localeCompare(b.at));
  const left: QueuedWrite[] = [];
  let sent = 0;
  let dropped = 0;
  let stopped = false;
  for (const write of ordered) {
    const age = now - Date.parse(write.at);
    if (Number.isFinite(age) && age > OFFLINE_QUEUE_MAX_AGE_MS) {
      dropped += 1;
      continue;
    }
    if (stopped || write.nextAt > now) {
      left.push(write);
      continue;
    }
    let outcome: SendOutcome;
    try {
      outcome = await send(write);
    } catch {
      outcome = "retry";
    }
    if (outcome === "done") sent += 1;
    else if (outcome === "drop") dropped += 1;
    else {
      const tries = write.tries + 1;
      left.push({ ...write, tries, nextAt: now + retryDelayMs(tries) });
      stopped = true;
    }
  }
  return { left, sent, dropped };
}

/** A request that never reached the server (offline, DNS, reset), not an app error. */
export function isNetworkFailure(err: unknown, online: boolean = true): boolean {
  if (!online) return true;
  if (!err) return false;
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /Failed to fetch|NetworkError|Load failed|network ?request failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ECONNRESET|ECONNREFUSED|fetch failed|The Internet connection appears to be offline/i.test(
    text,
  );
}

export function parseQueue(raw: unknown): QueuedWrite[] {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const out: QueuedWrite[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const item = row as Partial<QueuedWrite>;
    const key = validDedupeKey(item.key);
    const kind = item.kind === "check" || item.kind === "journal" || item.kind === "care_log" ? item.kind : null;
    if (!key || !kind || typeof item.at !== "string" || !item.payload || typeof item.payload !== "object") continue;
    out.push({
      key,
      kind,
      payload: item.payload as Record<string, unknown>,
      at: item.at,
      tries: Number(item.tries) || 0,
      nextAt: Number(item.nextAt) || 0,
    });
  }
  return out.slice(-OFFLINE_QUEUE_MAX);
}

/** Saved copy for read screens (child's day, Messages). */
export type OfflineSnapshot<T> = { savedAt: string; data: T };

export function snapshotKey(scope: string, userId: string): string {
  return `kidease.offlineCopy.v1:${scope}:${userId}`;
}

/** Stable row id for a queued daily note: the same key always maps to the same row. */
export function journalIdForKey(key: string): string {
  return `dj_q_${key}`.slice(0, 72);
}
