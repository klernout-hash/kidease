import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  filterInboxList,
  inboxRelationshipKey,
  inboxStatusLine,
  messageFilterCopyKey,
  readByNames,
  rowTitle,
  systemNoteText,
  threadSlotLabel,
  threadStatusSummary,
  withYouPrefix,
} from "../src/lib/inbox-thread-ui.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

test("message filters use Canada labels and hide archived rows", () => {
  assert.equal(messageFilterCopyKey("requests", "family"), "inboxFilterRequests");
  assert.equal(messageFilterCopyKey("requests", "centre"), "inboxFilterInquiries");
  assert.equal(messageFilterCopyKey("archived", "family"), "inboxFilterArchived");
  const rows = [
    { id: "1", parentName: "Melissa", preview: "Hi", daycareName: "Casa", unread: true, status: "requested", archived: false },
    { id: "2", parentName: "Carol", preview: "Thanks", daycareName: "Casa", unread: false, status: "accepted", archived: true },
    { id: "3", parentName: "Alan", preview: "Tour", daycareName: "Casa", unread: false, tourStatus: "accepted", archived: false },
  ];
  assert.deepEqual(filterInboxList(rows, { filter: "all" }).map((row) => row.id), ["1", "3"]);
  assert.deepEqual(filterInboxList(rows, { filter: "unread" }).map((row) => row.id), ["1"]);
  assert.deepEqual(filterInboxList(rows, { filter: "requests" }).map((row) => row.id), ["1"]);
  assert.deepEqual(filterInboxList(rows, { filter: "archived" }).map((row) => row.id), ["2"]);
});

test("status line and You prefix stay honest", () => {
  assert.deepEqual(inboxStatusLine({ status: "accepted" }), { key: "inboxStatusEnrolled", dot: "ok" });
  assert.deepEqual(inboxStatusLine({ tourStatus: "accepted" }), { key: "inboxStatusTourBooked", dot: "ok" });
  assert.deepEqual(inboxStatusLine({ status: "requested" }), { key: "inboxStatusRequestPending", dot: "wait" });
  assert.equal(withYouPrefix(true, "Your very welcome!", "You: "), "You: Your very welcome!");
  assert.equal(withYouPrefix(false, "Great", "You: "), "Great");
  assert.equal(withYouPrefix(true, "You: already", "You: "), "You: already");
});

test("read receipts skip the viewer and people who have not caught up", () => {
  const names = readByNames(
    [
      { userId: "me", name: "Me", lastReadAt: "2026-10-16T20:00:00.000Z" },
      { userId: "alan", name: "Alan", lastReadAt: "2026-10-16T20:05:00.000Z" },
      { userId: "carol", name: "Carol", lastReadAt: "2026-10-16T19:00:00.000Z" },
    ],
    "2026-10-16T20:01:00.000Z",
    "me",
  );
  assert.deepEqual(names, ["Alan"]);
});

test("star, archive, and unread are per user and admin can set them without a reply", () => {
  const migration = src("migrations/0088_conversation_user_state.sql");
  assert.match(migration, /conversation_user_state/);
  assert.match(migration, /starred/);
  assert.match(migration, /archived_at/);
  assert.match(migration, /marked_unread/);
  const state = src("src/lib/server/conversation-state.ts");
  assert.match(state, /requireConversationRead/);
  assert.doesNotMatch(state, /requireConversationWrite/);
  const access = src("src/lib/server/thread-access.ts");
  assert.match(access, /marked_unread = false/);
});

test("in-app chat never shows SMS STOP wording", () => {
  const files = [
    "src/components/thread-chrome.tsx",
    "src/components/inbox-row.tsx",
    "src/components/conversation-details.tsx",
    "src/components/inbox-list.tsx",
    "src/components/centre-inbox.tsx",
    "src/routes/inbox.$id.tsx",
  ];
  for (const file of files) {
    const text = src(file);
    assert.doesNotMatch(text, /Reply STOP|unsubscribe|opt out/i, file);
  }
  assert.match(src("src/routes/inbox.$id.tsx"), /chatBodyWithoutSmsFooter/);
  assert.match(src("src/components/thread-chrome.tsx"), /chatBodyWithoutSmsFooter/);
});

test("an enquiry is not called enrolled, and block stays out of the thread header", () => {
  assert.equal(inboxRelationshipKey({ status: "requested" }), "inboxStatusRequestPending");
  assert.equal(inboxRelationshipKey({}), "inboxRelationshipMessage");
  assert.equal(inboxRelationshipKey({ status: "accepted" }), "inboxStatusEnrolled");
  const header = src("src/components/thread-chrome.tsx");
  assert.doesNotMatch(header, /BlockMessagesButton|ThreadCallActions/);
  assert.match(src("src/routes/inbox.$id.tsx"), /data-ke="inbox-safety"[\s\S]*BlockMessagesButton/);
  assert.match(src("src/components/centre-inbox.tsx"), /data-ke="inbox-safety"[\s\S]*BlockMessagesButton/);
});

test("parent thread labels use each participant name once", () => {
  assert.equal(rowTitle({ viewerIsParent: true, memberNames: "Sam, Sam, SAM, Lou" }), "Sam, Lou");
  assert.equal(rowTitle({ viewerIsParent: true, memberNames: " ", centreName: "Little Learners" }), "Little Learners");
  assert.doesNotMatch(src("src/lib/server/conversation-state.ts"), /message_push_state|phoneAlerts/);
});

test("the thread status line names the request state and only a time that is on record", () => {
  const one = [{ date: "2026-12-03", time: "10:00" }];
  const three = [...one, { date: "2026-12-04", time: "14:00" }, { date: "2026-12-05", time: "09:00" }];
  assert.deepEqual(threadStatusSummary({ tourStatus: "accepted", preferredTimes: one }), {
    key: "inboxTourConfirmedBanner",
    dot: "ok",
    tour: true,
    slot: { date: "2026-12-03", time: "10:00" },
  });
  // Several offered times are not a confirmed time: no time is shown.
  assert.equal(threadStatusSummary({ tourStatus: "accepted", preferredTimes: three })?.slot, null);
  assert.equal(threadStatusSummary({ tourStatus: "pending", preferredTimes: three })?.slot, null);
  assert.deepEqual(threadStatusSummary({ tourStatus: "pending", preferredTimes: one }), {
    key: "inboxStatusTourRequested",
    dot: "wait",
    tour: true,
    slot: { date: "2026-12-03", time: "10:00" },
  });
  // Every outcome a parent waits on has its own wording: yes, no, waitlist.
  assert.equal(threadStatusSummary({ status: "accepted", tourStatus: "accepted" })?.key, "inboxStatusEnrolled");
  assert.equal(threadStatusSummary({ status: "waitlist" })?.key, "inboxStatusWaitlist");
  assert.equal(threadStatusSummary({ status: "requested" })?.key, "inboxStatusRequestPending");
  assert.deepEqual(threadStatusSummary({ tourStatus: "declined", preferredTimes: one }), {
    key: "tourDeclined",
    dot: "closed",
    tour: true,
    slot: null,
  });
  // A booking line never borrows the tour's time.
  assert.equal(threadStatusSummary({ status: "waitlist", tourStatus: "pending", preferredTimes: one })?.slot, null);
  // The time is short enough for one row on a phone; the year only when it is not this year.
  const dec2026 = new Date("2026-12-01T12:00:00");
  assert.equal(threadSlotLabel({ date: "2026-12-03", time: "10:00" }, "en", dec2026), "Dec 3, 10:00 a.m.");
  assert.match(threadSlotLabel({ date: "2027-01-05", time: "14:30" }, "en", dec2026), /2027/);
  assert.match(threadSlotLabel({ date: "2026-12-03", time: "10:00" }, "fr", dec2026), /3 déc/);
  assert.equal(threadSlotLabel({ date: "soon", time: "" }, "en", dec2026), "soon");
  // No record, no line. Lost and no-show keep the pipeline badge on the page.
  assert.equal(threadStatusSummary({}), null);
  assert.equal(threadStatusSummary({ tourStatus: "lost" }), null);
  const page = src("src/routes/inbox.$id.tsx");
  assert.match(page, /<ThreadStatusLine/);
  assert.match(page, /<PipelineBadge/);
  assert.match(src("src/components/centre-inbox.tsx"), /<ThreadStatusLine/);
  // Daycare desk: the Details button stays until the rail itself is on screen (xl), so
  // Report and Block are reachable at every width; and a phone never scrolls sideways.
  const centre = src("src/components/centre-inbox.tsx");
  assert.match(centre, /xl:hidden"\s*\n\s*data-ke="inbox-detail-open"/);
  assert.match(centre, /xl:block">\{detailPane\(\)\}/);
  assert.match(centre, /data-ke="centre-inbox"\s*\n\s*className="grid min-h-0 flex-1 grid-cols-\[minmax\(0,1fr\)\]/);
  for (const lang of ["src/lib/copy-en.ts", "src/lib/copy-fr.ts"]) {
    for (const key of ["inboxTourConfirmedBanner", "inboxShowTour", "tourDeclined", "inboxStatusTourRequested", "inboxStatusWaitlist"]) {
      assert.match(src(lang), new RegExp(`\\b${key}:`), `${lang} ${key}`);
    }
  }
});

test("a request note is a quiet centred line with no empty brackets or raw pipes", () => {
  assert.equal(
    systemNoteText("A parent requested a spot for child ().\nStart date: October 1, 2026 | Schedule: Full-time"),
    "A parent requested a spot for child.\nStart date: October 1, 2026 · Schedule: Full-time",
  );
  assert.equal(systemNoteText("Sam requested a spot for Leo (2 yr 3 mo)."), "Sam requested a spot for Leo (2 yr 3 mo).");
  assert.equal(systemNoteText(""), "");
  const chrome = src("src/components/thread-chrome.tsx");
  assert.match(chrome, /m\.kind === "system" \?[\s\S]{0,400}data-ke="thread-system-note"/);
  // A system note never joins a run of bubbles and is never "mine".
  assert.match(chrome, /m\.kind === "chat" \|\| m\.kind === "notify" \? m\.sender : `note-/);
  assert.match(chrome, /m\.kind !== "system" &&/);
  // New notes are written without the empty brackets in the first place.
  const templates = src("src/lib/templates.ts");
  assert.doesNotMatch(templates, /\(\$\{p\.age\}\)/);
  assert.match(templates, /return age \? `\$\{p\.childName\} \(\$\{age\}\)` : p\.childName;/);
  assert.ok((templates.match(/\$\{childWithAge\(p\)\}/g) || []).length >= 6);
});
