/**
 * iMessage / Google Messages layout rules for a thread, with no DOM:
 * - Bubbles from the same sender within a few minutes form one group. Only
 *   the last bubble in a group gets the tail and the face.
 * - A centred time stamp appears when the day changes or after a long gap,
 *   not above every bubble.
 * - One status line under the newest bubble you sent: Sending, Sent /
 *   Delivered, Read, or Not delivered.
 * scripts/native-feel.test.mjs covers this file.
 */

export const GROUP_GAP_MS = 5 * 60 * 1000;
export const STAMP_GAP_MS = 60 * 60 * 1000;

export type GroupInput = {
  id: string;
  sender: string;
  createdAt: string;
  mine: boolean;
};

export type GroupedRow<T extends GroupInput> = T & {
  /** First bubble of a run from one sender. */
  groupStart: boolean;
  /** Last bubble of the run: tail, face, sender name. */
  groupEnd: boolean;
  /** Centred time stamp above this bubble. */
  stamp: boolean;
};

function at(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function groupMessages<T extends GroupInput>(
  rows: T[],
  opts: { dayKey?: (iso: string) => string; groupGapMs?: number; stampGapMs?: number } = {},
): GroupedRow<T>[] {
  const groupGap = opts.groupGapMs ?? GROUP_GAP_MS;
  const stampGap = opts.stampGapMs ?? STAMP_GAP_MS;
  const dayKey = opts.dayKey ?? ((iso: string) => iso.slice(0, 10));
  const out: GroupedRow<T>[] = [];
  rows.forEach((row, index) => {
    const prev = rows[index - 1];
    const next = rows[index + 1];
    const t = at(row.createdAt);
    const stamp = !prev || dayKey(prev.createdAt) !== dayKey(row.createdAt) || t - at(prev.createdAt) >= stampGap;
    const joinsPrev = Boolean(prev && !stamp && prev.sender === row.sender && t - at(prev.createdAt) < groupGap);
    const nextStamp = !next || dayKey(next.createdAt) !== dayKey(row.createdAt) || at(next.createdAt) - t >= stampGap;
    const joinsNext = Boolean(next && !nextStamp && next.sender === row.sender && at(next.createdAt) - t < groupGap);
    out.push({ ...row, groupStart: !joinsPrev, groupEnd: !joinsNext, stamp });
  });
  return out;
}

export type DeliveryState = "sending" | "failed" | "sent" | "read";

/** A message you just sent that the server has not stored yet (or could not). */
export type PendingMessage = { id: string; body: string; createdAt: string; state: "sending" | "failed" };

/**
 * Status for the newest bubble you sent. `readers` are the other people
 * whose last read time is at or after it (inbox-thread-ui readByNames).
 */
export function deliveryState(input: { pending?: "sending" | "failed" | null; readers: string[] }): DeliveryState {
  if (input.pending === "sending") return "sending";
  if (input.pending === "failed") return "failed";
  return input.readers.length ? "read" : "sent";
}

/** Index of the newest bubble from the viewer, or -1. */
export function lastMineIndex(rows: Array<{ mine: boolean }>): number {
  for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i].mine) return i;
  return -1;
}

/**
 * Swipe to reply follows reading direction: drag toward the inline end
 * (right in English, left in Arabic). Returns how far the drag has gone
 * toward reply, never negative.
 */
export function replyDragDistance(dx: number, dir: "ltr" | "rtl"): number {
  const toward = dir === "rtl" ? -dx : dx;
  return toward > 0 ? toward : 0;
}

export const SWIPE_REPLY_TRIGGER_PX = 56;
export const SWIPE_REPLY_MAX_PX = 80;

/** Quote a bubble for a reply: one short line, no nested quotes. */
export function quoteForReply(body: string, max = 80): string {
  const line = body
    .split("\n")
    .filter((part) => !part.trimStart().startsWith(">"))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!line) return "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** The body that is sent: a "> quote" line, a blank line, then the reply. */
export function withReplyQuote(reply: string, quote: string): string {
  const text = reply.trim();
  const q = quote.trim();
  if (!q) return text;
  return `> ${q}\n\n${text}`;
}

/** Split a received body back into its quote line and the rest. */
export function splitReplyQuote(body: string): { quote: string; rest: string } {
  const match = /^> ([^\n]+)\n\n([\s\S]*)$/.exec(body);
  if (!match) return { quote: "", rest: body };
  return { quote: match[1], rest: match[2] };
}

/**
 * Photo links in a message body that are safe to show inline: KidEase's own
 * media host only, so a bubble never loads a tracking pixel from elsewhere.
 * The text keeps the link; the photo shows under it.
 */
export const INLINE_PHOTO_ORIGINS = ["https://media.kidease.ca"] as const;

export function inlinePhotoUrls(body: string, origins: readonly string[] = INLINE_PHOTO_ORIGINS, max = 4): string[] {
  const out: string[] = [];
  const re = /https:\/\/[^\s<>"')]+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) && out.length < max) {
    const raw = match[0].replace(/[.,;:!?]+$/, "");
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (!origins.includes(url.origin)) continue;
    if (url.username || url.password) continue;
    if (!/\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname)) continue;
    if (!out.includes(url.toString())) out.push(url.toString());
  }
  return out;
}
