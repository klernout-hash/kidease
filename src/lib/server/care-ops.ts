import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { centreCanWriteCare } from "@/lib/centre-roles";
import { assertCanWrite } from "@/lib/server/centre-access";
import {
  careStatusBody,
  clampRoomCapacity,
  incidentPostReady,
  isIncidentKind,
  isMedLogStatus,
  medicationActiveOnDay,
  medicationPostReady,
  parseScheduleTimes,
  serializeScheduleTimes,
  todayYmd,
  type IncidentKind,
  type MedLogStatus,
} from "@/lib/daily-care";
import { dailyLogsEnabled } from "@/lib/features";
import { nid } from "@/lib/utils";
import { INVOICE_READ_MODEL_SQL } from "@/lib/invoice-read-model";
import { careMonthBill, type CareMonthBill, type CareMonthBillRow } from "@/lib/care-month-bill";
import { listAccessibleDaycareIds, loadCentreRole } from "./centre-access";
import { insertCareStatusMessage, loadEnrolledBooking } from "./daily-care";
import {
  canWriteDayNote,
  dayNoteReady,
  isProgramKind,
  isRatioAgeGroup,
  mergeMonthAttendance,
  normalizeSplit,
  type ProgramKind,
} from "@/lib/licensed-day";
import { lookupUser } from "./notify";

export type CareRoomRow = {
  id: string;
  daycareId: string;
  daycareName: string;
  province: string;
  name: string;
  capacity: number;
  ageGroup: string | null;
};

export type CareStaffRow = {
  userId: string;
  daycareId: string;
  name: string;
  role: string;
};

export type CareChildRoomRow = {
  daycareId: string;
  roomId: string;
  bookingId: string | null;
  childName: string;
  parentUserId: string | null;
};

export type CareRosterRow = {
  id: string;
  daycareId: string;
  roomId: string;
  staffUserId: string;
  staffName: string;
  day: string;
};

export type CareMedicationRow = {
  id: string;
  daycareId: string;
  daycareName: string;
  bookingId: string | null;
  conversationId: string | null;
  childName: string;
  parentUserId: string | null;
  name: string;
  dosage: string;
  instructions: string;
  times: string[];
  startDay: string;
  endDay: string | null;
  createdBy: string;
};

export type CareMedicationLogRow = {
  id: string;
  medicationId: string;
  daycareId: string;
  childName: string;
  day: string;
  scheduledTime: string;
  status: MedLogStatus;
  notes: string;
  givenByName: string;
  createdAt: string;
};

export type CareIncidentRow = {
  id: string;
  daycareId: string;
  daycareName: string;
  bookingId: string | null;
  conversationId: string | null;
  childName: string;
  parentUserId: string | null;
  day: string;
  occurredAt: string;
  location: string;
  kind: IncidentKind;
  description: string;
  actionTaken: string;
  firstAid: boolean;
  authorName: string;
  createdAt: string;
};

export type CareDayNoteRow = {
  daycareId: string;
  bookingId: string | null;
  childName: string;
  day: string;
  food: string;
  nap: string;
  incident: string;
  photo: string;
};

export type CareSplitRow = {
  bookingId: string;
  daycareId: string;
  childName: string;
  parentDailyCents: number;
  programDailyCents: number;
  programKind: ProgramKind;
  programLabel: string;
};

export type CareOpsPayload = {
  day: string;
  role: "parent" | "provider";
  rooms: CareRoomRow[];
  staff: CareStaffRow[];
  assignments: CareChildRoomRow[];
  roster: CareRosterRow[];
  medications: CareMedicationRow[];
  logs: CareMedicationLogRow[];
  incidents: CareIncidentRow[];
  dayNotes: CareDayNoteRow[];
  splits: CareSplitRow[];
};

async function ensureCareOpsTables(sql: Awaited<ReturnType<typeof getSql>>) {
  if (!import.meta.env.SSR) return;
  const { ensureCareOps } = await import("./runtime-schema");
  await ensureCareOps(sql);
}


async function actorName(userId: string) {
  const user = await lookupUser(userId).catch(() => ({ name: null, email: null }));
  return (user.name || user.email || "Staff").trim() || "Staff";
}

async function requireStaffWrite(userId: string, daycareId: string) {
  const sql = await getSql();
  await assertCanWrite(sql, userId, daycareId, "care");
  return sql;
}

export const listCareOps = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input?: { daycareId?: string; day?: string }) => ({
    daycareId: String(input?.daycareId || "").trim() || undefined,
    day: String(input?.day || "").trim() || undefined,
  }))
  .handler(async ({ context, data }): Promise<CareOpsPayload> => {
    const sql = await getSql();
    await ensureCareOpsTables(sql);
    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    const accessible = data.daycareId
      ? (await loadCentreRole(sql, context.userId, data.daycareId))
        ? [data.daycareId]
        : []
      : await listAccessibleDaycareIds(sql, context.userId);
    const isProvider = accessible.length > 0;

    const roomsP = sql
      .query<{
        id: string;
        daycare_id: string;
        daycare_name: string;
        province: string | null;
        name: string;
        capacity: number;
        age_group: string | null;
      }>(
        `select r.id, r.daycare_id, d.name as daycare_name, d.province, r.name, r.capacity, r.age_group
         from care_rooms r
         join daycares d on d.id = r.daycare_id
         where r.archived_at is null
           and (
             r.daycare_id in (select daycare_id from provider_daycares where user_id = $1)
             or r.daycare_id in (
               select daycare_id from centre_members
               where user_id = $1 and status = 'active'
             )
             or r.daycare_id in (
               select daycare_id from bookings
               where user_id = $1 and status in ('accepted', 'active')
             )
           )
           ${data.daycareId ? "and r.daycare_id = $2" : ""}
         order by d.name, r.sort_order, r.name`,
        data.daycareId ? [context.userId, data.daycareId] : [context.userId],
      )
      .catch(() => []);

    const assignmentsP = sql
      .query<{
        daycare_id: string;
        room_id: string;
        booking_id: string | null;
        child_name: string;
        parent_user_id: string | null;
      }>(
        `select a.daycare_id, a.room_id, a.booking_id, a.child_name, a.parent_user_id
         from care_child_room_assignments a
         where (
             a.daycare_id in (select daycare_id from provider_daycares where user_id = $1)
             or a.daycare_id in (
               select daycare_id from centre_members
               where user_id = $1 and status = 'active'
             )
             or a.parent_user_id = $1
           )
           ${data.daycareId ? "and a.daycare_id = $2" : ""}`,
        data.daycareId ? [context.userId, data.daycareId] : [context.userId],
      )
      .catch(() => []);

    const rosterP = sql
      .query<{
        id: string;
        daycare_id: string;
        room_id: string;
        staff_user_id: string;
        staff_name: string;
        day: string;
      }>(
        `select id, daycare_id, room_id, staff_user_id, staff_name, day::text as day
         from care_roster_assignments
         where day = $1
           and (
             daycare_id in (select daycare_id from provider_daycares where user_id = $2)
             or daycare_id in (
               select daycare_id from centre_members
               where user_id = $2 and status = 'active'
             )
             or daycare_id in (
               select daycare_id from bookings
               where user_id = $2 and status in ('accepted', 'active')
             )
           )
           ${data.daycareId ? "and daycare_id = $3" : ""}
         order by staff_name`,
        data.daycareId ? [day, context.userId, data.daycareId] : [day, context.userId],
      )
      .catch(() => []);

    const staffP = isProvider
      ? sql
          .query<{ user_id: string; daycare_id: string; name: string | null; email: string | null; role: string }>(
            `select m.user_id, m.daycare_id, coalesce(nullif(btrim(u.name), ''), u.email) as name,
                    u.email, m.role
             from centre_members m
             left join "user" u on u.id = m.user_id
             where m.status = 'active'
               and m.daycare_id = any($1::text[])
             order by name`,
            [accessible],
          )
          .catch(() => [])
      : Promise.resolve([]);

    const medicationsP = sql
      .query<{
        id: string;
        daycare_id: string;
        daycare_name: string;
        booking_id: string | null;
        conversation_id: string | null;
        child_name: string;
        parent_user_id: string | null;
        name: string;
        dosage: string;
        instructions: string;
        schedule_times: unknown;
        start_day: string;
        end_day: string | null;
        created_by: string;
        archived_at: string | null;
      }>(
        `select m.id, m.daycare_id, d.name as daycare_name, m.booking_id, m.conversation_id,
                m.child_name, m.parent_user_id, m.name, m.dosage, m.instructions, m.schedule_times,
                m.start_day::text as start_day, m.end_day::text as end_day, m.created_by,
                m.archived_at::text as archived_at
         from care_medications m
         join daycares d on d.id = m.daycare_id
         where m.archived_at is null
           and (
             m.parent_user_id = $1
             or m.created_by = $1
             or m.daycare_id in (select daycare_id from provider_daycares where user_id = $1)
             or m.daycare_id in (
               select daycare_id from centre_members
               where user_id = $1 and status = 'active'
             )
           )
           ${data.daycareId ? "and m.daycare_id = $2" : ""}
         order by m.child_name, m.name`,
        data.daycareId ? [context.userId, data.daycareId] : [context.userId],
      )
      .catch(() => []);

    const logsP = sql
      .query<{
        id: string;
        medication_id: string;
        daycare_id: string;
        child_name: string;
        day: string;
        scheduled_time: string;
        status: string;
        notes: string;
        given_by_name: string;
        created_at: string;
      }>(
        `select id, medication_id, daycare_id, child_name, day::text as day, scheduled_time,
                status, notes, given_by_name, created_at::text as created_at
         from care_medication_logs
         where day = $1
           and (
             parent_user_id = $2
             or given_by = $2
             or daycare_id in (select daycare_id from provider_daycares where user_id = $2)
             or daycare_id in (
               select daycare_id from centre_members
               where user_id = $2 and status = 'active'
             )
           )
           ${data.daycareId ? "and daycare_id = $3" : ""}
         order by created_at desc`,
        data.daycareId ? [day, context.userId, data.daycareId] : [day, context.userId],
      )
      .catch(() => []);

    const incidentsP = sql
      .query<{
        id: string;
        daycare_id: string;
        daycare_name: string;
        booking_id: string | null;
        conversation_id: string | null;
        child_name: string;
        parent_user_id: string | null;
        day: string;
        occurred_at: string;
        location: string;
        kind: string;
        description: string;
        action_taken: string;
        first_aid: boolean;
        author_name: string;
        created_at: string;
      }>(
        `select i.id, i.daycare_id, d.name as daycare_name, i.booking_id, i.conversation_id,
                i.child_name, i.parent_user_id, i.day::text as day,
                i.occurred_at::text as occurred_at, i.location, i.kind, i.description,
                i.action_taken, i.first_aid, i.author_name, i.created_at::text as created_at
         from care_incidents i
         join daycares d on d.id = i.daycare_id
         where i.day = $1
           and (
             i.parent_user_id = $2
             or i.author_user_id = $2
             or i.daycare_id in (select daycare_id from provider_daycares where user_id = $2)
             or i.daycare_id in (
               select daycare_id from centre_members
               where user_id = $2 and status = 'active'
             )
           )
           ${data.daycareId ? "and i.daycare_id = $3" : ""}
         order by i.created_at desc`,
        data.daycareId ? [day, context.userId, data.daycareId] : [day, context.userId],
      )
      .catch(() => []);

    const dayNotesP = sql
      .query<{
        daycare_id: string;
        booking_id: string | null;
        child_name: string;
        day: string;
        food: string;
        nap: string;
        incident: string;
        photo: string;
      }>(
        `select daycare_id, booking_id, child_name, day::text as day, food, nap, incident, photo
         from care_day_notes
         where day = $1
           and (
             daycare_id in (select daycare_id from provider_daycares where user_id = $2)
             or daycare_id in (
               select daycare_id from centre_members
               where user_id = $2 and status = 'active'
             )
             or booking_id in (
               select id from bookings
               where user_id = $2 and status in ('accepted', 'active')
             )
             or (
               (daycare_id, child_name) in (
                 select b.daycare_id, coalesce(ch.name, b.parent_name, 'Child')
                 from bookings b
                 left join children ch on ch.id = b.child_id
                 where b.user_id = $2 and b.status in ('accepted', 'active')
               )
               and (
                 booking_id is null
                 or booking_id in (select id from bookings where user_id = $2)
               )
             )
           )
           ${data.daycareId ? "and daycare_id = $3" : ""}`,
        data.daycareId ? [day, context.userId, data.daycareId] : [day, context.userId],
      )
      .catch(() => []);

    const splitsP = sql
      .query<{
        booking_id: string;
        daycare_id: string;
        child_name: string;
        parent_daily_cents: number;
        program_daily_cents: number;
        program_kind: string;
        program_label: string;
      }>(
        `select booking_id, daycare_id, child_name, parent_daily_cents, program_daily_cents, program_kind, program_label
         from care_enrolment_splits
         where (
             daycare_id in (select daycare_id from provider_daycares where user_id = $1)
             or daycare_id in (
               select daycare_id from centre_members
               where user_id = $1 and status = 'active'
             )
             or booking_id in (
               select id from bookings
               where user_id = $1 and status in ('accepted', 'active')
             )
           )
           ${data.daycareId ? "and daycare_id = $2" : ""}`,
        data.daycareId ? [context.userId, data.daycareId] : [context.userId],
      )
      .catch(() => []);

    const [rooms, assignments, roster, staff, medications, logs, incidents, dayNotes, splits] = await Promise.all([
      roomsP,
      assignmentsP,
      rosterP,
      staffP,
      medicationsP,
      logsP,
      incidentsP,
      dayNotesP,
      splitsP,
    ]);

    const visibleRooms = isProvider
      ? rooms
      : rooms.filter((room) =>
          assignments.some((a) => a.room_id === room.id && a.parent_user_id === context.userId),
        );
    const visibleRoomIds = new Set(visibleRooms.map((room) => room.id));

    return {
      day,
      role: isProvider ? "provider" : "parent",
      rooms: visibleRooms.map((r) => ({
        id: r.id,
        daycareId: r.daycare_id,
        daycareName: r.daycare_name,
        province: (r.province || "").trim().toUpperCase(),
        name: r.name,
        capacity: clampRoomCapacity(r.capacity),
        ageGroup: isRatioAgeGroup(r.age_group) ? r.age_group : null,
      })),
      staff: staff.map((s) => ({
        userId: s.user_id,
        daycareId: s.daycare_id,
        name: (s.name || s.email || "Staff").trim() || "Staff",
        role: s.role,
      })),
      assignments: assignments
        .filter((a) => isProvider || a.parent_user_id === context.userId)
        .map((a) => ({
          daycareId: a.daycare_id,
          roomId: a.room_id,
          bookingId: a.booking_id,
          childName: a.child_name,
          parentUserId: a.parent_user_id,
        })),
      roster: roster
        .filter((r) => isProvider || visibleRoomIds.has(r.room_id))
        .map((r) => ({
        id: r.id,
        daycareId: r.daycare_id,
        roomId: r.room_id,
        staffUserId: r.staff_user_id,
        staffName: r.staff_name,
        day: r.day,
      })),
      medications: medications
        .filter((m) =>
          medicationActiveOnDay({
            startDay: m.start_day,
            endDay: m.end_day,
            archivedAt: m.archived_at,
            day,
          }),
        )
        .map((m) => ({
          id: m.id,
          daycareId: m.daycare_id,
          daycareName: m.daycare_name,
          bookingId: m.booking_id,
          conversationId: m.conversation_id,
          childName: m.child_name,
          parentUserId: m.parent_user_id,
          name: m.name,
          dosage: m.dosage,
          instructions: m.instructions || "",
          times: parseScheduleTimes(m.schedule_times),
          startDay: m.start_day,
          endDay: m.end_day,
          createdBy: m.created_by,
        })),
      logs: logs.flatMap((l) => {
        if (!isMedLogStatus(l.status)) return [];
        const row: CareMedicationLogRow = {
          id: l.id,
          medicationId: l.medication_id,
          daycareId: l.daycare_id,
          childName: l.child_name,
          day: l.day,
          scheduledTime: l.scheduled_time,
          status: l.status,
          notes: l.notes || "",
          givenByName: l.given_by_name || "",
          createdAt: l.created_at,
        };
        return [row];
      }),
      incidents: incidents.flatMap((i) => {
        if (!isIncidentKind(i.kind)) return [];
        const row: CareIncidentRow = {
          id: i.id,
          daycareId: i.daycare_id,
          daycareName: i.daycare_name,
          bookingId: i.booking_id,
          conversationId: i.conversation_id,
          childName: i.child_name,
          parentUserId: i.parent_user_id,
          day: i.day,
          occurredAt: i.occurred_at,
          location: i.location || "",
          kind: i.kind,
          description: i.description,
          actionTaken: i.action_taken || "",
          firstAid: Boolean(i.first_aid),
          authorName: i.author_name || "",
          createdAt: i.created_at,
        };
        return [row];
      }),
      dayNotes: dayNotes.map((n) => ({
        daycareId: n.daycare_id,
        bookingId: n.booking_id,
        childName: n.child_name,
        day: n.day,
        food: n.food || "",
        nap: n.nap || "",
        incident: n.incident || "",
        photo: n.photo || "",
      })),
      splits: splits.flatMap((s) => {
        if (!isProgramKind(s.program_kind)) return [];
        const row: CareSplitRow = {
          bookingId: s.booking_id,
          daycareId: s.daycare_id,
          childName: s.child_name,
          parentDailyCents: Number(s.parent_daily_cents) || 0,
          programDailyCents: Number(s.program_daily_cents) || 0,
          programKind: s.program_kind,
          programLabel: s.program_label || "",
        };
        return [row];
      }),
    };
  });

export const saveCareRoom = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId: string; name: string; capacity?: number; ageGroup?: string | null }) => input)
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const name = String(data.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!daycareId || !name) throw new Error("Name a room");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    const id = nid("rm");
    const capacity = clampRoomCapacity(data.capacity);
    const ageGroup = isRatioAgeGroup(data.ageGroup) ? data.ageGroup : null;
    await sql`
      insert into care_rooms (id, daycare_id, name, capacity, age_group)
      values (${id}, ${daycareId}, ${name}, ${capacity}, ${ageGroup})
    `;
    return { ok: true as const, id };
  });

export const setCareRoomAge = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId: string; roomId: string; ageGroup: string }) => input)
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const roomId = String(data.roomId || "").trim();
    if (!daycareId || !roomId || !isRatioAgeGroup(data.ageGroup)) throw new Error("Pick an age group");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    await sql`
      update care_rooms
      set age_group = ${data.ageGroup}, updated_at = now()
      where id = ${roomId} and daycare_id = ${daycareId} and archived_at is null
    `;
    return { ok: true as const };
  });

export const saveEnrolmentSplit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      bookingId: string;
      childName: string;
      parentDailyCents: number;
      programDailyCents: number;
      programKind: string;
      programLabel?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const bookingId = String(data.bookingId || "").trim();
    const childName = String(data.childName || "").trim();
    const split = normalizeSplit(data);
    if (!daycareId || !bookingId || !childName || !split) throw new Error("Enter the daily amounts");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    const booking = await sql<{ id: string }>`
      select id from bookings
      where id = ${bookingId} and daycare_id = ${daycareId}
        and status in ('accepted', 'active')
      limit 1
    `;
    if (!booking[0]) throw new Error("Daily care is for enrolled children");
    await sql`
      insert into care_enrolment_splits (
        booking_id, daycare_id, child_name, parent_daily_cents, program_daily_cents,
        program_kind, program_label, updated_by
      )
      values (
        ${bookingId}, ${daycareId}, ${childName}, ${split.parentDailyCents}, ${split.programDailyCents},
        ${split.programKind}, ${split.programLabel}, ${context.userId}
      )
      on conflict (booking_id) do update set
        child_name = excluded.child_name,
        parent_daily_cents = excluded.parent_daily_cents,
        program_daily_cents = excluded.program_daily_cents,
        program_kind = excluded.program_kind,
        program_label = excluded.program_label,
        updated_by = excluded.updated_by,
        updated_at = now()
    `;
    return { ok: true as const };
  });

export const saveDayNote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      bookingId?: string | null;
      childName: string;
      day: string;
      food?: string;
      nap?: string;
      incident?: string;
      photo?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const childName = String(data.childName || "").trim();
    const day = String(data.day || "").trim();
    if (!daycareId || !childName || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Pick the day");
    const logsOn = dailyLogsEnabled();
    const food = logsOn ? String(data.food || "").trim().slice(0, 500) : "";
    const nap = logsOn ? String(data.nap || "").trim().slice(0, 500) : "";
    const incident = String(data.incident || "").trim().slice(0, 2000);
    const photo = String(data.photo || "").trim();
    if (photo && (photo.length > 2_500_000 || !photo.startsWith("data:image/") && !/^https?:\/\//i.test(photo) && !photo.startsWith("/img?"))) {
      throw new Error("Use one photo");
    }
    if (!dayNoteReady({ food, nap, incident, photo })) throw new Error("Add food, nap, an incident, or a photo");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    const marked = await sql<{ status: string }>`
      select status from attendance
      where daycare_id = ${daycareId} and day = ${day}
        and (booking_id = ${data.bookingId || null} or (booking_id is null and child_name = ${childName}))
      order by (booking_id is null)
      limit 1
    `;
    if (!canWriteDayNote(marked[0]?.status)) throw new Error("Mark the day before the note");
    const id = nid("dn");
    await sql`
      insert into care_day_notes (
        id, daycare_id, booking_id, child_name, day, food, nap, incident, photo, author_user_id
      )
      values (
        ${id}, ${daycareId}, ${data.bookingId ?? null}, ${childName}, ${day},
        ${food}, ${nap}, ${incident}, ${photo}, ${context.userId}
      )
      on conflict (daycare_id, child_name, day) do update set
        food = excluded.food,
        nap = excluded.nap,
        incident = excluded.incident,
        photo = excluded.photo,
        booking_id = coalesce(excluded.booking_id, care_day_notes.booking_id),
        author_user_id = excluded.author_user_id,
        updated_at = now()
    `;
    return { ok: true as const };
  });

/** Month rows for one enrolment. Older rows with no booking match by name on days the booking has none. */
function monthRowsForBooking<T extends { daycare_id: string; booking_id: string | null; child_name: string; day: string }>(
  rows: T[],
  kid: { booking_id: string; daycare_id: string; child_name: string },
): T[] {
  const linked = rows.filter((r) => r.booking_id === kid.booking_id);
  const linkedDays = new Set(linked.map((r) => r.day));
  const unlinked = rows.filter(
    (r) => !r.booking_id && r.daycare_id === kid.daycare_id && r.child_name === kid.child_name && !linkedDays.has(r.day),
  );
  return [...linked, ...unlinked];
}

export type LicensedMonthChild = {
  bookingId: string;
  daycareId: string;
  daycareName: string;
  childName: string;
  parentUserId: string | null;
  days: Array<{ day: string; status: string }>;
  split: CareSplitRow | null;
  /** The sent bill for this child and month, from the same invoices rows as Pay (P1-6). */
  bill: CareMonthBill | null;
};

export const getLicensedMonth = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input?: { daycareId?: string; month?: string }) => ({
    daycareId: String(input?.daycareId || "").trim() || undefined,
    month: String(input?.month || "").trim() || undefined,
  }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureCareOpsTables(sql);
    const month = /^\d{4}-\d{2}$/.test(data.month || "") ? data.month! : todayYmd().slice(0, 7);
    const start = `${month}-01`;
    const kids = await sql<{
      booking_id: string;
      daycare_id: string;
      daycare_name: string;
      child_name: string;
      parent_user_id: string;
    }>`
      select b.id as booking_id, b.daycare_id, d.name as daycare_name,
             coalesce(ch.name, b.parent_name, 'Child') as child_name,
             b.user_id as parent_user_id
      from bookings b
      join daycares d on d.id = b.daycare_id
      left join children ch on ch.id = b.child_id
      where b.status in ('accepted', 'active')
        and (
          b.user_id = ${context.userId}
          or b.daycare_id in (select daycare_id from provider_daycares where user_id = ${context.userId})
          or b.daycare_id in (
            select daycare_id from centre_members
            where user_id = ${context.userId} and status = 'active'
          )
        )
        and (${data.daycareId ?? ""} = '' or b.daycare_id = ${data.daycareId ?? ""})
      order by child_name
    `;
    const rows = await sql<{
      daycare_id: string;
      booking_id: string | null;
      child_name: string;
      day: string;
      status: string;
    }>`
      select daycare_id, booking_id, child_name, day::text as day, status
      from attendance
      where day >= ${start}::date and day < (${start}::date + interval '1 month')
        and (
          parent_user_id = ${context.userId}
          or daycare_id in (select daycare_id from provider_daycares where user_id = ${context.userId})
          or daycare_id in (
            select daycare_id from centre_members
            where user_id = ${context.userId} and status = 'active'
          )
        )
    `.catch(() => []);
    const checks = await sql<{
      booking_id: string;
      day: string;
      action: string;
    }>`
      select booking_id, local_day::text as day, action
      from child_check_events
      where local_day >= ${start}::date and local_day < (${start}::date + interval '1 month')
        and (
          parent_user_id = ${context.userId}
          or booking_id in (
            select id from bookings
            where user_id = ${context.userId} and status in ('accepted', 'active')
          )
          or daycare_id in (select daycare_id from provider_daycares where user_id = ${context.userId})
          or daycare_id in (
            select daycare_id from centre_members
            where user_id = ${context.userId} and status = 'active'
          )
        )
    `.catch(() => [] as { booking_id: string; day: string; action: string }[]);
    const splitRows = await sql<{
      booking_id: string;
      daycare_id: string;
      child_name: string;
      parent_daily_cents: number;
      program_daily_cents: number;
      program_kind: string;
      program_label: string;
    }>`
      select booking_id, daycare_id, child_name, parent_daily_cents, program_daily_cents, program_kind, program_label
      from care_enrolment_splits
      where (
          daycare_id in (select daycare_id from provider_daycares where user_id = ${context.userId})
          or daycare_id in (
            select daycare_id from centre_members
            where user_id = ${context.userId} and status = 'active'
          )
          or booking_id in (
            select id from bookings
            where user_id = ${context.userId} and status in ('accepted', 'active')
          )
        )
    `.catch(() => []);
    const { familyScopeFor } = await import("./coparent");
    const { daycareIdsForArea } = await import("./centre-access");
    const homeId = (await familyScopeFor(context.userId)).dataUserId;
    const billingCentres = await daycareIdsForArea(sql, context.userId, "bills", "view");
    const billRows = kids.length
      ? await sql.query<CareMonthBillRow>(
          `select id, booking_id, period, status, settlement_status, read_amount_cents as amount_cents, total, currency, created_at
           from ${INVOICE_READ_MODEL_SQL} i
           where booking_id = any($1::text[]) and period = $2 and status <> 'draft'
             and (parent_user_id = $3 or daycare_id = any($4::text[]))`,
          [kids.map((kid) => kid.booking_id), month, homeId, billingCentres],
        ).catch(() => [] as CareMonthBillRow[])
      : [];
    const children: LicensedMonthChild[] = kids.map((kid) => {
      const splitHit = splitRows.find((s) => s.booking_id === kid.booking_id);
      const kind = splitHit && isProgramKind(splitHit.program_kind) ? splitHit.program_kind : null;
      return {
        bookingId: kid.booking_id,
        daycareId: kid.daycare_id,
        daycareName: kid.daycare_name,
        childName: kid.child_name,
        parentUserId: kid.parent_user_id,
        days: mergeMonthAttendance(
          monthRowsForBooking(rows, kid).map((r) => ({ day: r.day, status: r.status })),
          checks
            .filter((r) => r.booking_id === kid.booking_id)
            .map((r) => ({ day: r.day, action: r.action })),
        ),
        split:
          splitHit && kind
            ? {
                bookingId: splitHit.booking_id,
                daycareId: splitHit.daycare_id,
                childName: splitHit.child_name,
                parentDailyCents: Number(splitHit.parent_daily_cents) || 0,
                programDailyCents: Number(splitHit.program_daily_cents) || 0,
                programKind: kind,
                programLabel: splitHit.program_label || "",
              }
            : null,
        bill: careMonthBill(billRows, kid.booking_id, month),
      };
    });
    return { month, children };
  });

export const assignChildRoom = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      roomId: string;
      bookingId?: string | null;
      childName: string;
      parentUserId?: string | null;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const roomId = String(data.roomId || "").trim();
    const childName = String(data.childName || "").trim();
    if (!daycareId || !roomId || !childName) throw new Error("Pick a room");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    const room = await sql<{ id: string }>`
      select id from care_rooms
      where id = ${roomId} and daycare_id = ${daycareId} and archived_at is null
      limit 1
    `;
    if (!room[0]) throw new Error("Unknown room");
    await loadEnrolledBooking(sql, {
      daycareId,
      bookingId: data.bookingId,
      parentUserId: null,
    }).catch(() => null);
    const id = nid("cra");
    await sql`
      insert into care_child_room_assignments (
        id, daycare_id, room_id, booking_id, child_name, parent_user_id, assigned_by
      )
      values (
        ${id}, ${daycareId}, ${roomId}, ${data.bookingId ?? null}, ${childName},
        ${data.parentUserId ?? null}, ${context.userId}
      )
      on conflict (daycare_id, child_name)
      do update set
        room_id = excluded.room_id,
        booking_id = coalesce(excluded.booking_id, care_child_room_assignments.booking_id),
        parent_user_id = coalesce(excluded.parent_user_id, care_child_room_assignments.parent_user_id),
        assigned_by = excluded.assigned_by,
        updated_at = now()
    `;
    return { ok: true as const };
  });

export const assignCareRoster = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: { daycareId: string; roomId: string; staffUserId: string; day?: string }) => input,
  )
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const roomId = String(data.roomId || "").trim();
    const staffUserId = String(data.staffUserId || "").trim();
    if (!daycareId || !roomId || !staffUserId) throw new Error("Pick staff and a room");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    const room = await sql<{ id: string }>`
      select id from care_rooms
      where id = ${roomId} and daycare_id = ${daycareId} and archived_at is null
      limit 1
    `;
    if (!room[0]) throw new Error("Unknown room");
    const member = await sql<{ user_id: string }>`
      select user_id from centre_members
      where daycare_id = ${daycareId} and user_id = ${staffUserId} and status = 'active'
      limit 1
    `;
    const owner = member[0]
      ? []
      : await sql<{ user_id: string }>`
          select user_id from provider_daycares
          where daycare_id = ${daycareId} and user_id = ${staffUserId}
          limit 1
        `;
    if (!member[0] && !owner[0]) throw new Error("Staff only");
    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    const staffName = await actorName(staffUserId);
    const id = nid("rr");
    await sql`
      insert into care_roster_assignments (
        id, daycare_id, room_id, staff_user_id, staff_name, day, assigned_by
      )
      values (${id}, ${daycareId}, ${roomId}, ${staffUserId}, ${staffName}, ${day}, ${context.userId})
      on conflict (room_id, staff_user_id, day) do nothing
    `;
    return { ok: true as const, id };
  });

export const saveCareMedication = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      bookingId?: string | null;
      conversationId?: string | null;
      childName: string;
      parentUserId?: string | null;
      name: string;
      dosage: string;
      instructions?: string;
      times: string[] | string;
      startDay?: string;
      endDay?: string | null;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureCareOpsTables(sql);
    const daycareId = String(data.daycareId || "").trim();
    const childName = String(data.childName || "").trim();
    const name = String(data.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const dosage = String(data.dosage || "").replace(/\s+/g, " ").trim().slice(0, 80);
    const times = parseScheduleTimes(data.times);
    if (!daycareId || !childName) throw new Error("Pick a child");
    if (!medicationPostReady({ name, dosage, times })) throw new Error("Add medicine, dose, and times");
    const centreRole = await loadCentreRole(sql, context.userId, daycareId);
    if (centreRole === "read_only") {
      const { centreActionDenied } = await import("@/lib/centre-roles");
      throw centreActionDenied("write");
    }
    const staffOk = centreCanWriteCare(centreRole);
    const booking = await loadEnrolledBooking(sql, {
      daycareId,
      bookingId: data.bookingId,
      parentUserId: staffOk ? null : context.userId,
    });
    if (!staffOk && !booking) throw new Error("Not allowed");
    const day = data.startDay && /^\d{4}-\d{2}-\d{2}$/.test(data.startDay) ? data.startDay : todayYmd();
    const endDay = data.endDay && /^\d{4}-\d{2}-\d{2}$/.test(data.endDay) ? data.endDay : null;
    const id = nid("md");
    await sql`
      insert into care_medications (
        id, daycare_id, booking_id, conversation_id, child_name, parent_user_id,
        name, dosage, instructions, schedule_times, start_day, end_day, created_by
      )
      values (
        ${id}, ${daycareId}, ${booking ? booking.id : null},
        ${booking ? booking.conversation_id : (data.conversationId ?? null)},
        ${booking ? booking.child_name : childName},
        ${booking ? booking.user_id : (data.parentUserId ?? null)},
        ${name}, ${dosage}, ${String(data.instructions || "").trim().slice(0, 1000)},
        ${serializeScheduleTimes(times)}::jsonb, ${day}, ${endDay}, ${context.userId}
      )
    `;
    return { ok: true as const, id };
  });

export const logCareMedicationDose = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      medicationId: string;
      scheduledTime: string;
      status: MedLogStatus;
      notes?: string;
      day?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await ensureCareOpsTables(sql);
    if (!isMedLogStatus(data.status)) throw new Error("Pick given, missed, refused, or held");
    const times = parseScheduleTimes([data.scheduledTime]);
    if (!times[0]) throw new Error("Pick a scheduled time");
    const med = await sql<{
      id: string;
      daycare_id: string;
      booking_id: string | null;
      conversation_id: string | null;
      child_name: string;
      parent_user_id: string | null;
      name: string;
      start_day: string;
      end_day: string | null;
      archived_at: string | null;
    }>`
      select id, daycare_id, booking_id, conversation_id, child_name, parent_user_id, name,
             start_day::text as start_day, end_day::text as end_day, archived_at::text as archived_at
      from care_medications
      where id = ${data.medicationId}
      limit 1
    `;
    if (!med[0]) throw new Error("Unknown medication");
    await requireStaffWrite(context.userId, med[0].daycare_id);
    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    if (
      !medicationActiveOnDay({
        startDay: med[0].start_day,
        endDay: med[0].end_day,
        archivedAt: med[0].archived_at,
        day,
      })
    ) {
      throw new Error("This schedule is not active today");
    }
    const givenByName = await actorName(context.userId);
    const id = nid("ml");
    await sql`
      insert into care_medication_logs (
        id, medication_id, daycare_id, booking_id, conversation_id, child_name, parent_user_id,
        day, scheduled_time, status, notes, given_by, given_by_name
      )
      values (
        ${id}, ${med[0].id}, ${med[0].daycare_id}, ${med[0].booking_id}, ${med[0].conversation_id},
        ${med[0].child_name}, ${med[0].parent_user_id}, ${day}, ${times[0]}, ${data.status},
        ${String(data.notes || "").trim().slice(0, 500)}, ${context.userId}, ${givenByName}
      )
    `;
    const centre = await sql<{ name: string }>`select name from daycares where id = ${med[0].daycare_id} limit 1`;
    const daycareName = centre[0]?.name || "the centre";
    await insertCareStatusMessage({
      conversationId: med[0].conversation_id,
      daycareId: med[0].daycare_id,
      daycareName,
      parentUserId: med[0].parent_user_id,
      body: careStatusBody({
        kind: "medication",
        childName: med[0].child_name,
        daycareName,
        medicationName: med[0].name,
        doseStatus: data.status,
      }),
      actorUserId: context.userId,
    }).catch(() => undefined);
    return { ok: true as const, id };
  });

export const submitCareIncident = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      bookingId?: string | null;
      conversationId?: string | null;
      childName: string;
      parentUserId?: string | null;
      kind: IncidentKind;
      location?: string;
      description: string;
      actionTaken?: string;
      firstAid?: boolean;
      occurredAt?: string;
      day?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const childName = String(data.childName || "").trim();
    const description = String(data.description || "").replace(/\s+/g, " ").trim().slice(0, 4000);
    if (!daycareId || !childName) throw new Error("Pick a child");
    if (!incidentPostReady({ kind: data.kind, description })) throw new Error("Add what happened");
    const sql = await requireStaffWrite(context.userId, daycareId);
    await ensureCareOpsTables(sql);
    await loadEnrolledBooking(sql, {
      daycareId,
      bookingId: data.bookingId,
      parentUserId: null,
    }).catch(() => null);
    const day = data.day && /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : todayYmd();
    const occurredAt = data.occurredAt && !Number.isNaN(Date.parse(data.occurredAt)) ? data.occurredAt : new Date().toISOString();
    const authorName = await actorName(context.userId);
    const id = nid("inc");
    await sql`
      insert into care_incidents (
        id, daycare_id, booking_id, conversation_id, child_name, parent_user_id,
        day, occurred_at, location, kind, description, action_taken, first_aid,
        author_user_id, author_name, parent_notified_at
      )
      values (
        ${id}, ${daycareId}, ${data.bookingId ?? null}, ${data.conversationId ?? null},
        ${childName}, ${data.parentUserId ?? null}, ${day}, ${occurredAt},
        ${String(data.location || "").trim().slice(0, 120)}, ${data.kind}, ${description},
        ${String(data.actionTaken || "").trim().slice(0, 2000)}, ${Boolean(data.firstAid)},
        ${context.userId}, ${authorName}, ${null}
      )
    `;
    const centre = await sql<{ name: string }>`select name from daycares where id = ${daycareId} limit 1`;
    const daycareName = centre[0]?.name || "the centre";
    const noted = await insertCareStatusMessage({
      conversationId: data.conversationId ?? null,
      daycareId,
      daycareName,
      parentUserId: data.parentUserId ?? null,
      body: careStatusBody({
        kind: "incident",
        childName,
        daycareName,
        incidentKind: data.kind,
      }),
      actorUserId: context.userId,
    }).catch(() => false);
    if (noted) {
      await sql`update care_incidents set parent_notified_at = now() where id = ${id}`.catch(() => undefined);
    }
    return { ok: true as const, id };
  });
