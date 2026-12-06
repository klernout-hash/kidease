import { intlLocale } from "./languages.ts";
/**
 * Pure inbox presentation: filters, status lines, day separators, read receipts.
 * No database. scripts/inbox-thread-ui.test.mjs loads this in Node.
 */

import type { BookingStatus, TourStatus } from "./types.ts";

export const MESSAGE_FILTERS = ["all", "tours", "booked", "unread", "requests", "archived"] as const;
export type MessageFilter = (typeof MESSAGE_FILTERS)[number];

export type InboxRead = {
  userId: string;
  name: string;
  lastReadAt: string;
};

export type InboxParticipantRole = "parent" | "owner" | "staff";

export type InboxParticipant = {
  id: string;
  name: string;
  image: string | null;
  role: InboxParticipantRole;
};

export type InboxStatusKey =
  | "inboxStatusEnrolled"
  | "inboxStatusTourBooked"
  | "inboxStatusWaitlist"
  | "inboxStatusRequestPending"
  | "inboxStatusTourRequested";

export type ConversationDetails = {
  conversationId: string;
  viewerRole: "parent" | "centre" | "admin" | "none";
  daycareName: string;
  daycareSlug: string;
  photo: string;
  childName: string | null;
  status: BookingStatus | null;
  tourStatus: string | null;
  startDate: string | null;
  preferredTimes: Array<{ date: string; time: string }>;
  participants: InboxParticipant[];
  reads: InboxRead[];
  assignedUserId?: string | null;
  starred: boolean;
  archived: boolean;
  markedUnread: boolean;
};

export type InboxListRow = {
  id: string;
  parentName: string;
  preview: string;
  daycareName: string;
  unread: boolean;
  archived?: boolean;
  status?: BookingStatus | string | null;
  tourStatus?: TourStatus | string | null;
  stage?: string | null;
  centreName?: string | null;
  memberNames?: string | null;
  childName?: string | null;
};

const REQUEST_BOOKING = new Set(["requested", "under_review"]);
const ENROLLED_BOOKING = new Set(["accepted", "active"]);

export function parseMessageFilter(raw: unknown): MessageFilter {
  const value = typeof raw === "string" ? raw : "";
  return (MESSAGE_FILTERS as readonly string[]).includes(value) ? (value as MessageFilter) : "all";
}

export function messageFilterCopyKey(filter: MessageFilter, role: "family" | "centre") {
  if (filter === "tours") return "inboxFilterTours" as const;
  if (filter === "booked") return "inboxFilterBooked" as const;
  if (filter === "unread") return "inboxFilterUnread" as const;
  if (filter === "archived") return "inboxFilterArchived" as const;
  if (filter === "requests") return role === "centre" ? ("inboxFilterInquiries" as const) : ("inboxFilterRequests" as const);
  return "inboxFilterAll" as const;
}

export function isInboxRequest(row: Pick<InboxListRow, "status" | "tourStatus" | "stage">): boolean {
  const booking = String(row.status || "").toLowerCase();
  const tour = String(row.tourStatus || "").toLowerCase();
  const stage = String(row.stage || "");
  if (REQUEST_BOOKING.has(booking)) return true;
  if (tour === "pending") return true;
  if (stage === "new_inquiry" || stage === "tour_requested") return true;
  return false;
}

/**
 * Names and the latest preview match immediately. Older message text matches
 * only when the server says that thread id contains it. The clock label is
 * not part of the search.
 */
export function inboxListMatches(
  row: Pick<InboxListRow, "id" | "parentName" | "preview" | "daycareName" | "centreName" | "memberNames" | "childName">,
  query: string,
  bodyMatchIds?: ReadonlySet<string>,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (bodyMatchIds?.has(row.id)) return true;
  const hay = [row.parentName, row.preview, row.daycareName, row.centreName, row.memberNames, row.childName]
    .map((part) => (part || "").toLowerCase())
    .join("\n");
  return hay.includes(q);
}

export function filterInboxList<T extends InboxListRow>(
  rows: T[],
  input: { filter: MessageFilter; query?: string; bodyMatchIds?: ReadonlySet<string> },
): T[] {
  const query = (input.query || "").trim().toLowerCase();
  return rows.filter((row) => {
    if (query && !inboxListMatches(row, query, input.bodyMatchIds)) return false;
    const archived = Boolean(row.archived);
    if (input.filter === "archived") return archived;
    if (archived) return false;
    if (input.filter === "tours") return ["pending", "accepted", "completed"].includes(String(row.tourStatus));
    if (input.filter === "booked") return ENROLLED_BOOKING.has(String(row.status)) || row.tourStatus === "enrolled";
    if (input.filter === "unread") return row.unread;
    if (input.filter === "requests") return isInboxRequest(row);
    return true;
  });
}

/** Green when care is confirmed. Pending stays a quieter dot so it is not "all set". */
export function inboxStatusLine(input: {
  status?: string | null;
  tourStatus?: string | null;
}): { key: InboxStatusKey; dot: "ok" | "wait" } | null {
  const booking = String(input.status || "").toLowerCase();
  const tour = String(input.tourStatus || "").toLowerCase();
  if (ENROLLED_BOOKING.has(booking) || tour === "enrolled") return { key: "inboxStatusEnrolled", dot: "ok" };
  if (tour === "accepted" || tour === "completed") return { key: "inboxStatusTourBooked", dot: "ok" };
  if (booking === "waitlist") return { key: "inboxStatusWaitlist", dot: "wait" };
  if (tour === "pending") return { key: "inboxStatusTourRequested", dot: "wait" };
  if (REQUEST_BOOKING.has(booking)) return { key: "inboxStatusRequestPending", dot: "wait" };
  return null;
}

export type ThreadStatusKey = InboxStatusKey | "inboxTourConfirmedBanner" | "tourDeclined";

/**
 * The one quiet line at the top of a thread: where the request stands, and
 * the visit time when exactly one time is on record. Several offered times
 * are not a confirmed time, so none is shown. Null when the record has no
 * state this line can name (the caller keeps its own badge for those).
 */
export function threadStatusSummary(input: {
  status?: string | null;
  tourStatus?: string | null;
  preferredTimes?: ReadonlyArray<{ date: string; time: string }> | null;
}): { key: ThreadStatusKey; dot: "ok" | "wait" | "closed"; tour: boolean; slot: { date: string; time: string } | null } | null {
  const line = inboxStatusLine(input);
  const tourStatus = String(input.tourStatus || "").toLowerCase();
  if (!line) {
    return tourStatus === "declined" ? { key: "tourDeclined", dot: "closed", tour: true, slot: null } : null;
  }
  const tour = line.key === "inboxStatusTourBooked" || line.key === "inboxStatusTourRequested";
  const times = input.preferredTimes ?? [];
  const only = times.length === 1 ? times[0] : undefined;
  const slot = tour && only && only.date && only.time ? { date: only.date, time: only.time } : null;
  const key: ThreadStatusKey = line.key === "inboxStatusTourBooked" && tourStatus === "accepted" ? "inboxTourConfirmedBanner" : line.key;
  return { key, dot: line.dot, tour, slot };
}

/**
 * "Dec 3, 10:00 a.m." for the status line: short enough to sit on one row of a
 * phone. The year shows only when it is not this year. Wall time as stored.
 */
export function threadSlotLabel(slot: { date: string; time: string }, locale = "en", now = new Date()): string {
  const raw = `${slot.date} ${slot.time}`.trim();
  // Only a real calendar date and clock time is formatted; anything else is shown as stored.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slot.date) || !/^\d{1,2}:\d{2}$/.test(slot.time)) return raw;
  const d = new Date(`${slot.date}T${slot.time.padStart(5, "0")}:00`);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(intlLocale(locale), {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const }),
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * A request note as it was stored can carry empty brackets ("for Leo ().") or a
 * raw pipe between facts. Show it clean; the stored row is left alone.
 */
export function systemNoteText(body: string): string {
  return String(body || "")
    .replace(/[ \t]*\(\s*\)/g, "")
    .replace(/[ \t]*\|[ \t]*/g, " · ")
    .trim();
}

/** A message or enquiry is not a confirmed spot. Enrolled only when the record says so. */
export function inboxRelationshipKey(input: {
  status?: string | null;
  tourStatus?: string | null;
}): InboxStatusKey | "inboxRelationshipMessage" {
  return inboxStatusLine(input)?.key ?? "inboxRelationshipMessage";
}

export function lastMessageFromViewer(viewerIsParent: boolean, sender: string | null | undefined): boolean {
  if (!sender || sender === "system") return false;
  return viewerIsParent ? sender === "parent" : sender === "provider";
}

export function withYouPrefix(fromYou: boolean, body: string, prefix: string): string {
  const text = body.replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (!fromYou) return text;
  const lead = prefix.trim().toLowerCase();
  if (text.toLowerCase().startsWith(lead)) return text;
  return `${prefix}${text}`;
}

/**
 * Thread list time. Today shows the clock; anything older shows the date.
 * Days are counted in the centre's zone (America/Winnipeg by default), so a
 * Nov 23 message never reads as a time today (B03a).
 */
export function inboxTimeLabel(iso: string, now = new Date(), locale = "en", timeZone = "America/Winnipeg"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const loc = intlLocale(locale);
  const zone = safeZone(timeZone);
  const day = zoneDay(d.toISOString(), zone);
  const today = zoneDay(now.toISOString(), zone);
  if (day && day === today) return d.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit", timeZone: zone });
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString(
    loc,
    sameYear ? { month: "short", day: "numeric", timeZone: zone } : { month: "short", day: "numeric", year: "numeric", timeZone: zone },
  );
}

function safeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return timeZone;
  } catch {
    return "America/Winnipeg";
  }
}

export function messageClock(iso: string, locale = "en", timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(intlLocale(locale), {
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  });
}

function zoneDay(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function messageDayLabel(
  iso: string,
  now = new Date(),
  locale = "en",
  timeZone?: string,
): { today: boolean; yesterday: boolean; text: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { today: false, yesterday: false, text: "" };
  const text = d.toLocaleDateString(intlLocale(locale), {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
    ...(timeZone ? { timeZone } : {}),
  });
  if (timeZone) {
    const today = zoneDay(now.toISOString(), timeZone);
    const day = zoneDay(iso, timeZone);
    const yesterdayDate = new Date(now.getTime() - 86_400_000);
    return { today: day === today, yesterday: day === zoneDay(yesterdayDate.toISOString(), timeZone), text };
  }
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  return { today: diff === 0, yesterday: diff === 1, text };
}

export function formatStayDate(iso: string | null | undefined, locale = "en"): string {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(intlLocale(locale), { month: "short", day: "numeric" });
}

export function readByNames(reads: InboxRead[], messageAt: string, viewerId: string): string[] {
  const at = new Date(messageAt).getTime();
  if (Number.isNaN(at)) return [];
  const names: string[] = [];
  for (const read of reads) {
    if (!read.userId || read.userId === viewerId) continue;
    const when = new Date(read.lastReadAt).getTime();
    if (Number.isNaN(when) || when < at) continue;
    const name = (read.name || "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

export function joinNames(names: string[], andWord: string): string {
  const clean = names.map((name) => name.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] || "";
  if (clean.length === 2) return `${clean[0]} ${andWord} ${clean[1]}`;
  return `${clean.slice(0, -1).join(", ")} ${andWord} ${clean[clean.length - 1]}`;
}

export function participantInitials(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  const letters = `${parts[0]?.[0] || ""}${parts[1]?.[0] || ""}`.toUpperCase();
  return letters || "?";
}

export function rowTitle(input: { viewerIsParent: boolean; memberNames?: string | null; centreName?: string | null; parentName?: string | null }): string {
  if (input.viewerIsParent) {
    const names = new Map<string, string>();
    for (const entry of input.memberNames?.split(", ") ?? []) {
      const name = entry.trim();
      const key = name.toLowerCase();
      if (name && !names.has(key)) names.set(key, name);
    }
    return [...names.values()].join(", ") || input.centreName?.trim() || "";
  }
  return (input.parentName || "").trim();
}
