/**
 * Timestamped arrival and pickup. FEATURE_CHILD_CHECKIN defaults off.
 * Pickup names are checked only when the parent already saved them.
 */

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { canWrite, maxCentreRole } from "@/lib/centre-roles";
import { getSql } from "@/lib/db";
import { clampTapTime } from "@/lib/centre-tools";
import { childCheckinEnabled, centreToolIds, offlineQueueEnabled } from "@/lib/features";
import { attendancePreviewEnabled, centreLocalDay } from "@/lib/attendance-handoff";
import { parentAbsenceBody } from "@/lib/daily-care";
import {
  childFileDaycareIds,
  listAccessibleDaycareIds,
  listOwnerOrManagerDaycareIds,
  loadCentreRole,
} from "./centre-access";
import {
  cancelParentAbsenceReport,
  commitCorrection,
  commitHandoff,
  readCentreDay,
  readParentAbsenceList,
  readParentDay,
  saveParentAbsenceReport,
  seedDemoChildren,
} from "./attendance-handoff";
import {
  absenceNoticeKey,
  centreAbsenceCancelledNotice,
  centreAbsenceNotice,
  parentAbsenceCancelledBody,
} from "@/lib/absence-notice";
import { readCentreAbsences } from "./wiring/absence-reports";
import type { ParentAbsenceStatus } from "@/lib/daily-care";

type Sql = Awaited<ReturnType<typeof getSql>>;

/** Bell line for each person on the centre desk, in their own language. */
async function alertCentreStaff(
  sql: Sql,
  input: { daycareId: string; bookingId: string; localDay: string; sourceStatus: string; text: (locale: "en" | "fr") => string },
) {
  const staff = await sql<{ user_id: string; locale: string | null; can_review: boolean }>`
    select s.user_id, p.locale, bool_or(s.can_review) as can_review
    from (
      select user_id, true as can_review from provider_daycares where daycare_id = ${input.daycareId}
      union all
      select user_id, (role = 'manager' or permission_preset = 'manager') as can_review
      from centre_members where daycare_id = ${input.daycareId} and status = 'active'
    ) s
    left join profiles p on p.user_id = s.user_id
    group by s.user_id, p.locale
    limit 20
  `.catch(() => []);
  const { saveParentInAppNotice } = await import("./parent-notice");
  for (const person of staff) {
    const locale = person.locale === "fr" ? "fr" : "en";
    await saveParentInAppNotice(sql, {
      userId: person.user_id,
      kind: "inbox",
      titleKey: "notifCare",
      href: person.can_review
        ? `/provider/absence?${new URLSearchParams({ centre: input.daycareId, day: input.localDay, lang: locale })}`
        : "/provider?desk=today",
      sourceKey: absenceNoticeKey({ bookingId: input.bookingId, localDay: input.localDay, status: input.sourceStatus }),
      daycareName: input.text(locale),
      status: "absence",
    }).catch(() => undefined);
  }
}

function doorOn() {
  return childCheckinEnabled() || attendancePreviewEnabled();
}

export const childCheckinFlag = createServerFn({ method: "GET" }).handler(async () => childCheckinEnabled());

function iso(value: string | Date | null | undefined): string {
  if (value instanceof Date) return value.toISOString();
  const text = String(value || "");
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date(0).toISOString();
}

export const listDoorRoster = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!doorOn()) {
      // Door taps are off, but a parent's absence report must still reach Today.
      const sql = await getSql();
      const centres = await listAccessibleDaycareIds(sql, context.userId).catch(() => [] as string[]);
      const absences = await readParentAbsenceList(sql, { centreIds: centres, now: new Date() });
      return { enabled: false as const, children: [], events: [], headcount: 0, canCorrect: false, absences };
    }
    const sql = await getSql();
    const centres = await listAccessibleDaycareIds(sql, context.userId);
    if (!centres.length) return { enabled: true as const, children: [], events: [], headcount: 0, canCorrect: false };
    const roles = await Promise.all(centres.map((id) => loadCentreRole(sql, context.userId, id)));
    const pickupCentreIds = await childFileDaycareIds(sql, context.userId);
    const day = await readCentreDay(sql, {
      centreIds: centres,
      pickupCentreIds,
      role: maxCentreRole(roles),
      now: new Date(),
    });
    return {
      enabled: true as const,
      headcount: day.headcount,
      canCorrect: day.canCorrect,
      children: day.children,
      events: [],
    };
  });

export const recordChildCheck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId?: string; action?: string; pickupName?: string; at?: string }) => ({
    bookingId: String(input?.bookingId || "").trim(),
    action: input?.action === "check_out" ? ("check_out" as const) : ("check_in" as const),
    pickupName: String(input?.pickupName || ""),
    at: String(input?.at || ""),
  }))
  .handler(async ({ context, data }) => {
    if (!doorOn()) return { ok: false as const, reason: "off" as const };
    if (!data.bookingId) return { ok: false as const, error: "That child is not enrolled here." };
    const sql = await getSql();
    const found = await sql<{ daycare_id: string }>`
      select daycare_id from bookings where id = ${data.bookingId} limit 1
    `;
    const role = found[0] ? await loadCentreRole(sql, context.userId, found[0].daycare_id) : null;
    if (role && !canWrite(role, "check_in")) {
      const { centreActionDenied } = await import("@/lib/centre-roles");
      throw centreActionDenied("write");
    }
    const offlineAt =
      data.at && ((centreToolIds() as string[]).includes("offline") || offlineQueueEnabled()) ? clampTapTime(data.at, Date.now()) : null;
    const at = offlineAt ? new Date(offlineAt) : new Date();
    const result = await commitHandoff(sql, {
      actorId: context.userId,
      role,
      bookingId: data.bookingId,
      action: data.action,
      pickupName: data.pickupName,
      now: at,
    });
    if (result.ok && !result.duplicate) {
      await notifyParentOfHandoff(sql, {
        bookingId: data.bookingId,
        action: data.action,
        actorId: context.userId,
        at,
      }).catch(() => undefined);
    }
    return result;
  });

/**
 * E45 (tier 3, every day): the parent is told when their child checks in or is
 * picked up. Bell row + push through the alert path (prefs, quiet hours,
 * unsubscribe). The push names the centre only, never the child.
 */
async function notifyParentOfHandoff(
  sql: Sql,
  input: { bookingId: string; action: "check_in" | "check_out"; actorId: string; at: Date },
) {
  const rows = await sql<{ user_id: string; daycare_id: string; name: string }>`
    select b.user_id, b.daycare_id, d.name
    from bookings b join daycares d on d.id = b.daycare_id
    where b.id = ${input.bookingId}
    limit 1
  `.catch(() => [] as { user_id: string; daycare_id: string; name: string }[]);
  const row = rows[0];
  if (!row?.user_id || row.user_id.startsWith("guest:")) return;
  const { dispatchCustomerAlert } = await import("@/lib/server/alert-dispatch");
  const day = input.at.toISOString().slice(0, 10);
  await dispatchCustomerAlert({
    userId: row.user_id,
    category: "checkin",
    tier: 3,
    actorUserId: input.actorId,
    vars: { name: row.name, status: input.action === "check_out" ? "pickup" : "checkin" },
    href: "/parent",
    dedupeKey: `checkin:${input.bookingId}:${input.action}:${day}`,
    emailFallback: false,
  });
}

export const correctChildCheck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId?: string; action?: string; reason?: string }) => ({
    bookingId: String(input?.bookingId || "").trim(),
    action: input?.action === "check_in" ? ("check_in" as const) : ("check_out" as const),
    reason: String(input?.reason || ""),
  }))
  .handler(async ({ context, data }) => {
    if (!doorOn()) return { ok: false as const, reason: "off" as const };
    const sql = await getSql();
    const found = await sql<{ daycare_id: string }>`
      select daycare_id from bookings where id = ${data.bookingId} limit 1
    `;
    const role = found[0] ? await loadCentreRole(sql, context.userId, found[0].daycare_id) : null;
    return commitCorrection(sql, {
      actorId: context.userId,
      role,
      bookingId: data.bookingId,
      action: data.action,
      reason: data.reason,
      now: new Date(),
    });
  });

export const listMyChildAttendance = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const enabled = doorOn();
    const sql = await getSql();
    const children = await readParentDay(sql, context.userId, new Date(), enabled);
    return { enabled, children };
  });

export const listCentreAbsences = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: { centre?: string; day?: string }) => ({
    centre: typeof input?.centre === "string" ? input.centre.slice(0, 100) : "",
    day: typeof input?.day === "string" ? input.day : "",
  }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const ids = await listOwnerOrManagerDaycareIds(sql, context.userId);
    const centres = ids.length ? await sql<{ id: string; name: string; timezone: string | null }>`
      select id, name, timezone from daycares where id = any(${ids}::text[]) order by name, id
    ` : [];
    const selected = data.centre ? centres.find((centre) => centre.id === data.centre) : centres[0];
    const options = centres.map(({ id, name }) => ({ id, name }));
    if (!selected) return { centres: options, selected: null, day: "", rows: [] };
    const requestedDay = /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? new Date(data.day) : null;
    const day = requestedDay && Number.isFinite(requestedDay.getTime()) && requestedDay.toISOString().slice(0, 10) === data.day
      ? data.day
      : centreLocalDay(new Date(), selected.timezone || "America/Winnipeg");
    const rows = await readCentreAbsences(sql, selected.id, day);
    return { centres: options, selected: selected.id, day, rows };
  });

export const reportMyChildAbsence = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId?: string; status?: string; localDay?: string; locale?: string }) => ({
    bookingId: String(input?.bookingId || "").trim().slice(0, 100),
    status: String(input?.status || ""),
    localDay: typeof input?.localDay === "string" ? input.localDay.slice(0, 11) : undefined,
    locale: input?.locale === "fr" ? "fr" : "en",
  }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const report = await saveParentAbsenceReport(sql, {
      userId: context.userId, bookingId: data.bookingId, status: data.status, localDay: data.localDay, now: new Date(),
    });
    if (!report.ok) return report;
    const { insertCareStatusMessage } = await import("./daily-care");
    await insertCareStatusMessage({
      conversationId: report.conversationId, daycareId: report.daycareId, daycareName: report.daycareName,
      parentUserId: context.userId, actorUserId: context.userId,
      body: parentAbsenceBody({ ...report, locale: data.locale }),
    }).catch(() => undefined);
    // A repeat tap stays one bell row, but a report made again after a cancel is new.
    // Count the cancels for this booking and day and put that round in the key.
    const cancelPrefix = absenceNoticeKey({ bookingId: data.bookingId, localDay: report.localDay, status: "cancelled:" });
    const rounds = await sql<{ n: number }>`
      select count(distinct source_key)::int as n from user_notifications
      where source_key like ${`${cancelPrefix.replace(/[\\%_]/g, "\\$&")}%`}
    `.catch(() => [] as { n: number }[]);
    const round = Number(rounds[0]?.n) || 0;
    await alertCentreStaff(sql, {
      daycareId: report.daycareId,
      bookingId: data.bookingId,
      localDay: report.localDay,
      sourceStatus: round ? `${report.status}:r${round}` : report.status,
      text: (locale) =>
        centreAbsenceNotice({ status: report.status as ParentAbsenceStatus, childName: report.childName, localDay: report.localDay, locale }),
    });
    return { ok: true as const, localDay: report.localDay };
  });

/** Undo the parent's own report for today, tell the thread and the centre desk. */
export const cancelMyChildAbsence = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId?: string; locale?: string }) => ({
    bookingId: String(input?.bookingId || "").trim().slice(0, 100),
    locale: input?.locale === "fr" ? "fr" : "en",
  }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const done = await cancelParentAbsenceReport(sql, { userId: context.userId, bookingId: data.bookingId, now: new Date() });
    if (!done.ok) return done;
    const { insertCareStatusMessage } = await import("./daily-care");
    await insertCareStatusMessage({
      conversationId: done.conversationId, daycareId: done.daycareId, daycareName: done.daycareName,
      parentUserId: context.userId, actorUserId: context.userId,
      body: parentAbsenceCancelledBody({ ...done, locale: data.locale }),
    }).catch(() => undefined);
    await alertCentreStaff(sql, {
      daycareId: done.daycareId,
      bookingId: data.bookingId,
      localDay: done.localDay,
      sourceStatus: `cancelled:${Date.now()}`,
      text: (locale) => centreAbsenceCancelledNotice({ childName: done.childName, localDay: done.localDay, locale }),
    });
    return { ok: true as const, localDay: done.localDay };
  });

export const seedDemoAttendance = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!attendancePreviewEnabled()) return { ok: false as const, error: "The attendance preview is closed." };
    const sql = await getSql();
    const seeded = await seedDemoChildren(sql, context.userId);
    return { ok: true as const, ...seeded };
  });

export const attendancePreviewOpen = createServerFn({ method: "GET" }).handler(async () => ({
  open: attendancePreviewEnabled(),
}));

export const listMyCheckHistory = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const enabled = doorOn();
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      child_name: string;
      action: string;
      at: string | Date;
      pickup_name: string;
      daycare_name: string;
      timezone: string | null;
    }>`
      select e.id, e.child_name, e.action, e.at, e.pickup_name, d.name as daycare_name, d.timezone
      from child_check_events e
      join daycares d on d.id = e.daycare_id
      where e.parent_user_id = ${context.userId}
      order by e.at desc
      limit 40
    `.catch(() => []);
    return {
      enabled,
      events: rows.map((row) => ({
        id: row.id,
        childName: row.child_name,
        daycareName: row.daycare_name,
        action: row.action === "check_out" ? ("check_out" as const) : ("check_in" as const),
        at: iso(row.at),
        timeZone: row.timezone,
        pickupName: row.pickup_name || "",
      })),
    };
  });
