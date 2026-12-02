/**
 * Call notes in a message thread, and the card shown on an incoming call.
 *
 * Kyle, Dec 2 2026: an incoming call shows who is calling (name, photo, centre),
 * a missed call leaves a notice in the app, and every call is logged.
 *
 * A call note is one row in `messages` with kind `call_note`. The stored body is a
 * fixed English sentence (the same approach as the "Video call started" note); the
 * thread shows it in the reader's language from `parseCallNote`.
 *
 * No path aliases: Node tests load this file directly.
 */

export const CALL_NOTE_KIND = "call_note";

export type CallNoteMedia = "voice" | "video";
export type CallNoteOutcome = "missed" | "completed";

export type CallNote = {
  media: CallNoteMedia;
  outcome: CallNoteOutcome;
  /** Whole minutes talked. 0 for a missed call. */
  minutes: number;
};

const MISSED_VOICE = "Missed voice call";
const MISSED_VIDEO = "Missed video call";

/** Whole minutes for a call that connected: every started minute counts, at least 1. */
export function callNoteMinutes(seconds: unknown): number {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.max(1, Math.ceil(value / 60));
}

/** Twilio's DialCallStatus. Only a connected call is "completed"; everything else was not answered. */
export function voiceCallOutcome(dialStatus: string | null | undefined): CallNoteOutcome {
  const status = String(dialStatus || "").trim().toLowerCase();
  return status === "completed" || status === "answered" ? "completed" : "missed";
}

export function callNoteBody(note: { media: CallNoteMedia; outcome: CallNoteOutcome; seconds?: unknown }): string {
  if (note.outcome === "missed") return note.media === "video" ? MISSED_VIDEO : MISSED_VOICE;
  const minutes = callNoteMinutes(note.seconds);
  return `${note.media === "video" ? "Video" : "Voice"} call, ${minutes} min`;
}

export function parseCallNote(body: string | null | undefined): CallNote | null {
  const text = String(body || "").trim();
  if (text === MISSED_VOICE) return { media: "voice", outcome: "missed", minutes: 0 };
  if (text === MISSED_VIDEO) return { media: "video", outcome: "missed", minutes: 0 };
  const done = /^(Voice|Video) call, (\d{1,4}) min$/.exec(text);
  if (!done) return null;
  return { media: done[1] === "Video" ? "video" : "voice", outcome: "completed", minutes: Number(done[2]) };
}

/**
 * Who the note is "from" in the thread.
 * A missed call is from the caller's side, so the other side's bell and unread count pick
 * it up like a message. A finished call is the app speaking: both sides were on it, so it
 * must not show as unread to anyone. A KidEase admin's call is always the app speaking.
 */
export function callNoteSender(input: {
  outcome: CallNoteOutcome;
  callerUserId: string | null | undefined;
  parentUserId: string | null | undefined;
  callerIsAdmin?: boolean;
}): "parent" | "provider" | "system" {
  if (input.outcome !== "missed" || input.callerIsAdmin) return "system";
  const caller = String(input.callerUserId || "").trim();
  if (!caller) return "system";
  return caller === String(input.parentUserId || "").trim() ? "parent" : "provider";
}

/** One note per call, however often the webhook or the client repeats. */
export function callNoteMessageId(ref: string): string {
  const safe = String(ref || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 80);
  return safe ? `msg_call_${safe}` : "";
}

export type CallerRole = "centre" | "parent" | "support";

export type CallerCard = {
  role: CallerRole;
  /** The centre's name, the parent's name, or "KidEase". */
  name: string;
  /** The centre this thread is about. Shown under a parent's name on the daycare desk. */
  centreName: string;
  /** A same-site or media-host photo, or null when there is none. Never a child's photo. */
  image: string | null;
};

/**
 * The card for the person on the other end of a thread.
 * The reader is always a party to the thread (the server checks that first).
 */
export function callerCardFor(input: {
  viewerIsParent: boolean;
  callerIsAdmin?: boolean;
  parentName: string | null | undefined;
  parentImage: string | null | undefined;
  centreName: string | null | undefined;
  centreImage: string | null | undefined;
}): CallerCard {
  const centreName = String(input.centreName || "").trim();
  if (input.callerIsAdmin) return { role: "support", name: "KidEase", centreName, image: null };
  if (input.viewerIsParent) {
    return { role: "centre", name: centreName, centreName, image: safeCardImage(input.centreImage) };
  }
  return {
    role: "parent",
    name: String(input.parentName || "").trim(),
    centreName,
    image: safeCardImage(input.parentImage),
  };
}

/** Only an https or same-site image is ever put on the card. */
export function safeCardImage(value: string | null | undefined): string | null {
  const url = String(value || "").trim();
  if (!url || url.length > 600) return null;
  if (/^\/(?!\/)[^\s"'<>]*$/.test(url)) return url;
  if (/^https:\/\/[^\s"'<>]+$/i.test(url)) return url;
  return null;
}
