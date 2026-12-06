import { openHealth, sealHealth } from "@/lib/child-health-crypto";
import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { assertCanWrite } from "@/lib/server/centre-access";
import {
  careStatusBody,
  isEnrolledBookingStatus,
  isMealSlot,
  isNapState,
  journalPostReady,
  mealLogLine,
  mealLogReady,
  napLogLine,
  napLogReady,
  normalizeJournalBody,
  parseJournalPhotos,
  serializeJournalPhotos,
  todayYmd,
  type JournalPhoto,
} from "@/lib/daily-care";
import { dailyLogsEnabled, privateMediaEnabled, privatePhotoFeedEnabled } from "@/lib/features";
import { classroomPhotoAllowed } from "@/lib/private-photo-feed";
import { carePhotosForViewer, clampPrivateTtl, isPrivateMediaKey, privatePhotoAccepted } from "@/lib/private-media";
import { nid } from "@/lib/utils";
import { journalIdForKey, validDedupeKey } from "@/lib/offline-queue";
import { lookupUser, notifyThreadParty } from "./notify";
import { markConversationRead } from "./thread-access";
import { sealMessageBody } from "@/lib/message-crypto";

export type DailyJournalRow = {
  id: string;
  daycareId: string;
  daycareName: string;
  bookingId: string | null;
  conversationId: string | null;
  childId: string | null;
  childName: string;
  parentUserId: string | null;
  authorUserId: string;
  day: string;
  body: string;
  photos: JournalPhoto[];
  createdAt: string;
};

async function ensureJournalTable(sql: Awaited<ReturnType<typeof getSql>>) {
  if (!import.meta.env.SSR) return;
  const { ensureDailyJournals } = await import("./runtime-schema");
  await ensureDailyJournals(sql);
}

async function postCareThreadNotice(input: {
  sql: Awaited<ReturnType<typeof getSql>>;
  conversationId: string | null;
  daycareId: string;
  daycareName: string;
  parentUserId: string | null;
  body: string;
  actorUserId: string;
  /** Daily logs stay in the thread. They do not send email. */
  email?: boolean;
}): Promise<boolean> {
  const conversationId = (input.conversationId || "").trim();
  const parentUserId = (input.parentUserId || "").trim();
  if (!conversationId || !parentUserId) return false;
  // The thread must be this family's thread with this centre, checked in the same statement as the write.
  const saved = await input.sql<{ id: string }>`
    insert into messages (id, conversation_id, sender, body, kind)
    select ${nid("msg")}, c.id, ${"system"}, ${sealMessageBody(input.body)}, ${"status"}
    from conversations c
    where c.id = ${conversationId}
      and c.daycare_id = ${input.daycareId}
      and c.user_id = ${parentUserId}
    returning id
  `
    .then((rows) => rows.length > 0)
    .catch(() => false);
  if (!saved) return false;
  await input.sql`update conversations set last_at = now() where id = ${conversationId}`.catch(() => undefined);
  await markConversationRead(input.sql, conversationId, input.actorUserId).catch(() => undefined);

  const origin = process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://kidease.ca";
  const threadUrl = `${origin}/inbox/${conversationId}`;
  const parent = await lookupUser(parentUserId).catch(() => ({ email: null, name: null }));
  if (input.email !== false && parent?.email) {
    void notifyThreadParty({
      to: parent.email,
      name: parent.name,
      subject: `Daily care update from ${input.daycareName}`,
      preview: input.body.slice(0, 240),
      threadUrl,
      daycareName: input.daycareName,
    }).catch(() => undefined);
  }
  return true;
}

export type EnrolledBooking = {
  id: string;
  user_id: string;
  conversation_id: string | null;
  child_id: string | null;
  child_name: string;
};

/**
 * One read binds the booking, its family, thread, and child name so writes use
 * this row instead of request fields. `parentUserId: null` is for centre staff;
 * otherwise the booking must belong to that user.
 */
export async function loadEnrolledBooking(
  sql: Awaited<ReturnType<typeof getSql>>,
  input: { daycareId: string; bookingId?: string | null; parentUserId: string | null },
): Promise<EnrolledBooking | null> {
  const bookingId = String(input.bookingId || "").trim();
  if (!bookingId) return null;
  const booking = await sql<EnrolledBooking & { status: string }>`
    select b.id, b.user_id, b.status, b.conversation_id, b.child_id,
           coalesce(ch.name, b.parent_name, 'Child') as child_name
    from bookings b
    left join children ch on ch.id = b.child_id
    where b.id = ${bookingId} and b.daycare_id = ${input.daycareId}
    limit 1
  `;
  const row = booking[0];
  if (!row || !isEnrolledBookingStatus(row.status)) {
    throw new Error("Daily care is for enrolled children");
  }
  if (input.parentUserId !== null && row.user_id !== input.parentUserId) {
    throw new Error("Not allowed");
  }
  return {
    id: row.id,
    user_id: row.user_id,
    conversation_id: row.conversation_id,
    child_id: row.child_id,
    child_name: row.child_name,
  };
}

/** Staff care writes always land on an enrolment at this centre, never on request ids. */
export async function requireEnrolledBooking(
  sql: Awaited<ReturnType<typeof getSql>>,
  input: { daycareId: string; bookingId?: string | null; parentUserId: string | null },
): Promise<EnrolledBooking> {
  const booking = await loadEnrolledBooking(sql, input);
  if (!booking) throw new Error("Daily care is for enrolled children");
  return booking;
}

/** In-app note only. Attendance, medication, and incident lines do not email. */
export async function insertCareStatusMessage(input: {
  conversationId: string | null;
  daycareId: string;
  daycareName: string;
  parentUserId: string | null;
  body: string;
  actorUserId: string;
}): Promise<boolean> {
  const sql = await getSql();
  return postCareThreadNotice({ sql, ...input, email: false });
}


/**
 * FEATURE_OFFLINE_QUEUE: a queued note carries a dedupe key. The row id is
 * fixed by that key, so a retry after a lost reply finds the same row and
 * never saves the note twice. Another author's row with that id is refused.
 */
async function queuedJournalId(
  sql: Awaited<ReturnType<typeof getSql>>,
  clientKey: unknown,
  authorUserId: string,
): Promise<{ id: string; duplicate: boolean }> {
  const key = validDedupeKey(clientKey);
  if (!key) return { id: nid("dj"), duplicate: false };
  const id = journalIdForKey(key);
  const rows = await sql<{ author_user_id: string }>`
    select author_user_id from daily_journals where id = ${id} limit 1
  `.catch(() => [] as { author_user_id: string }[]);
  if (!rows[0]) return { id, duplicate: false };
  if (rows[0].author_user_id !== authorUserId) throw new Error("That note could not be saved. Try again.");
  return { id, duplicate: true };
}

export const listDailyJournals = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input?: { daycareId?: string; day?: string; bookingId?: string }) => ({
    daycareId: String(input?.daycareId || "").trim() || undefined,
    day: String(input?.day || "").trim() || undefined,
    bookingId: String(input?.bookingId || "").trim() || undefined,
  }))
  .handler(async ({ context, data }) => {
    if (!dailyLogsEnabled()) return { day: data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd(), items: [] as DailyJournalRow[] };
    const sql = await getSql();
    await ensureJournalTable(sql);
    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    const params: unknown[] = [day, context.userId];
    let extra = "";
    if (data.daycareId) {
      params.push(data.daycareId);
      extra += ` and j.daycare_id = $${params.length}`;
    }
    if (data.bookingId) {
      params.push(data.bookingId);
      extra += ` and j.booking_id = $${params.length}`;
    }
    const parentClause = privatePhotoFeedEnabled()
      ? `j.parent_user_id = $2
             and exists (
               select 1 from bookings b
               where b.user_id = $2
                 and b.daycare_id = j.daycare_id
                 and b.status in ('accepted', 'active')
             )`
      : `j.parent_user_id = $2`;
    const rows = await sql
      .query<{
        id: string;
        daycare_id: string;
        daycare_name: string;
        booking_id: string | null;
        conversation_id: string | null;
        child_id: string | null;
        child_name: string;
        parent_user_id: string | null;
        author_user_id: string;
        day: string;
        body: string;
        photos: unknown;
        created_at: string;
      }>(
        `select j.id, j.daycare_id, d.name as daycare_name, j.booking_id, j.conversation_id,
                j.child_id, j.child_name, j.parent_user_id, j.author_user_id,
                j.day::text as day, j.body, j.photos, j.created_at::text as created_at
         from daily_journals j
         join daycares d on d.id = j.daycare_id
         where j.day = $1
           and (
             ${parentClause}
             or j.author_user_id = $2
             or j.daycare_id in (select daycare_id from provider_daycares where user_id = $2)
             or j.daycare_id in (
               select daycare_id from centre_members
               where user_id = $2 and status = 'active'
             )
           )${extra}
         order by j.created_at desc`,
        params,
      )
      .catch(() => []);

    const items: DailyJournalRow[] = await Promise.all(rows.map(async (r) => ({
      id: r.id,
      daycareId: r.daycare_id,
      daycareName: r.daycare_name,
      bookingId: r.booking_id,
      conversationId: r.conversation_id,
      childId: r.child_id,
      childName: r.child_name,
      parentUserId: r.parent_user_id,
      authorUserId: r.author_user_id,
      day: r.day,
      body: openHealth(r.body),
      photos: await presentJournalPhotos(parseJournalPhotos(r.photos)),
      createdAt: r.created_at,
    })));
    return { day, items };
  });

export const postDailyJournal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      bookingId?: string | null;
      conversationId?: string | null;
      childId?: string | null;
      childName: string;
      parentUserId?: string | null;
      day?: string;
      body: string;
      photos?: JournalPhoto[];
      /** Offline queue dedupe key. */
      clientKey?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    if (!dailyLogsEnabled()) throw new Error("Daily logs are not open yet.");
    const sql = await getSql();
    await ensureJournalTable(sql);
    const daycareId = String(data.daycareId || "").trim();
    if (!daycareId) throw new Error("Pick a child");
    await assertCanWrite(sql, context.userId, daycareId, "care");
    const booking = await requireEnrolledBooking(sql, { daycareId, bookingId: data.bookingId, parentUserId: null });

    const photos = parseJournalPhotos(data.photos ?? []);
    const body = normalizeJournalBody(data.body);
    if (privatePhotoFeedEnabled() && photos.length) {
      const consent = await sql<{ status: string; photo_consent_at: string | Date | null }>`
        select status, photo_consent_at from bookings
        where id = ${booking.id} and daycare_id = ${daycareId} and user_id = ${booking.user_id}
        limit 1
      `.catch(() => []);
      const row = consent[0];
      const consentAt = row?.photo_consent_at instanceof Date ? row.photo_consent_at.toISOString() : row?.photo_consent_at || null;
      const allowed = classroomPhotoAllowed({
        enabled: true,
        enrolled: Boolean(row && isEnrolledBookingStatus(row.status)),
        consentAt,
        photoCount: photos.length,
      });
      if (!allowed.ok) {
        throw new Error(allowed.reason === "consent" ? "Photo consent is needed first" : "Photos are for enrolled children");
      }
    }
    const privateOn = privateMediaEnabled();
    if (privateOn && photos.some((photo) => !privatePhotoAccepted(photo.src, true))) {
      throw new Error("Add a private photo");
    }
    if (privateOn) {
      if (!body && photos.length === 0) throw new Error("Add a note or a photo");
      if (photos.some((photo) => !isPrivateMediaKey(photo.src))) throw new Error("Add a private photo");
    } else if (!journalPostReady({ body, photos })) throw new Error("Add a note or a photo");

    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    const queued = await queuedJournalId(sql, data.clientKey, context.userId);
    if (queued.duplicate) return { ok: true as const, id: queued.id, duplicate: true };
    const id = queued.id;

    await sql`
      insert into daily_journals (
        id, daycare_id, booking_id, conversation_id, child_id, child_name,
        parent_user_id, author_user_id, day, body, photos, media_private
      )
      values (
        ${id}, ${daycareId}, ${booking.id}, ${booking.conversation_id}, ${booking.child_id}, ${booking.child_name},
        ${booking.user_id}, ${context.userId}, ${day}, ${sealHealth(body) ?? ""}, ${serializeJournalPhotos(photos)}::jsonb,
        ${privateOn}
      )
    `;

    const centre = await sql<{ name: string }>`select name from daycares where id = ${daycareId} limit 1`;
    const daycareName = centre[0]?.name || "the centre";
    await postCareThreadNotice({
      sql,
      conversationId: booking.conversation_id,
      daycareId,
      daycareName,
      parentUserId: booking.user_id,
      body: careStatusBody({ kind: "journal", childName: booking.child_name, daycareName }),
      actorUserId: context.userId,
      email: false,
    });

    return { ok: true as const, id, duplicate: false };
  });

export const logDailyCare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      bookingId?: string | null;
      conversationId?: string | null;
      childName: string;
      parentUserId?: string | null;
      day?: string;
      kind: "meal" | "nap";
      slot?: string;
      note?: string;
      state?: string;
      minutes?: number;
      locale?: string;
      /** Offline queue dedupe key. */
      clientKey?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    if (!dailyLogsEnabled()) throw new Error("Daily logs are not open yet.");
    const sql = await getSql();
    await ensureJournalTable(sql);
    const daycareId = String(data.daycareId || "").trim();
    if (!daycareId) throw new Error("Pick a child");
    await assertCanWrite(sql, context.userId, daycareId, "care");
    const booking = await requireEnrolledBooking(sql, { daycareId, bookingId: data.bookingId, parentUserId: null });
    const locale = data.locale === "fr" ? "fr" : "en";
    let body = "";
    let kind: "meal" | "nap" = "meal";
    if (data.kind === "nap") {
      const state = String(data.state || "");
      const minutes = Number(data.minutes);
      if (!napLogReady({ state, minutes }) || !isNapState(state)) throw new Error("Add the nap");
      body = napLogLine({ state, minutes, locale });
      kind = "nap";
    } else {
      const slot = String(data.slot || "");
      const note = String(data.note || "");
      if (!mealLogReady({ slot, note }) || !isMealSlot(slot)) throw new Error("Add the meal");
      body = mealLogLine({ slot, note, locale });
    }
    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    const queued = await queuedJournalId(sql, data.clientKey, context.userId);
    if (queued.duplicate) return { ok: true as const, id: queued.id, duplicate: true };
    const id = queued.id;
    await sql`
      insert into daily_journals (
        id, daycare_id, booking_id, conversation_id, child_id, child_name,
        parent_user_id, author_user_id, day, body, photos, media_private
      )
      values (
        ${id}, ${daycareId}, ${booking.id}, ${booking.conversation_id}, ${booking.child_id}, ${booking.child_name},
        ${booking.user_id}, ${context.userId}, ${day}, ${sealHealth(body) ?? ""}, ${"[]"}::jsonb, ${false}
      )
    `;
    const centre = await sql<{ name: string }>`select name from daycares where id = ${daycareId} limit 1`;
    const daycareName = centre[0]?.name || "the centre";
    await postCareThreadNotice({
      sql,
      conversationId: booking.conversation_id,
      daycareId,
      daycareName,
      parentUserId: booking.user_id,
      body: careStatusBody({ kind, childName: booking.child_name, daycareName, locale }),
      actorUserId: context.userId,
      email: false,
    });
    return { ok: true as const, id, duplicate: false };
  });

export const photoFeedGate = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!privatePhotoFeedEnabled()) return { enabled: false as const, bookingId: null };
    const sql = await getSql();
    const rows = await sql<{ id: string }>`
      select id from bookings
      where user_id = ${context.userId} and status in ('accepted', 'active')
      order by created_at desc
      limit 1
    `.catch(() => [] as { id: string }[]);
    return { enabled: true as const, bookingId: rows[0]?.id ?? null };
  });

export const grantPhotoConsent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId: string }) => input)
  .handler(async ({ context, data }) => {
    if (!privatePhotoFeedEnabled()) return { ok: false as const };
    const sql = await getSql();
    const wrote = await sql<{ id: string }>`
      update bookings
      set photo_consent_at = now()
      where id = ${data.bookingId}
        and user_id = ${context.userId}
        and status in ('accepted', 'active')
      returning id
    `.catch(() => [] as { id: string }[]);
    if (!wrote[0]) throw new Error("Enrolment not found");
    return { ok: true as const };
  });
async function presentJournalPhotos(photos: JournalPhoto[]): Promise<JournalPhoto[]> {
  if (!privateMediaEnabled()) return photos;
  const { presignR2Get } = await import("./r2.server");
  const expiresIn = clampPrivateTtl();
  return carePhotosForViewer(photos, {
    enabled: true,
    expiresIn,
    sign: (key, ttl) => {
      try {
        return presignR2Get(key, ttl).url;
      } catch {
        return null;
      }
    },
  }).map((photo) => ({ src: photo.src, ...(photo.name ? { name: photo.name } : {}) }));
}
