import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { mapChild, type ChildRow } from "@/lib/child-profile";
import { openHealth, revealChildHealth } from "@/lib/child-health-crypto";
import { hideHealthText } from "@/lib/second-factor-policy";
import { logChildProfileAccess } from "@/lib/server/child-access-log";
import type { AgeGroup, BookingStatus, Child, Schedule, SpotRequest } from "@/lib/types";
import { createSpotRequest, updateRequestStatus } from "@/lib/server/family";
import { childPortfolioGateEnabled } from "@/lib/features";
import {
  REQUEST_HEALTH_STATUSES,
  childHealthCentreIds,
  requestHealthSql,
  sqlFlag,
  withoutRequestHealth,
} from "@/lib/server/request-health";

const OPEN: BookingStatus[] = ["requested", "under_review", "waitlist"];

type IncomingRow = {
  id: string;
  daycare_id: string;
  daycare_name: string;
  slug: string;
  child_id: string | null;
  child_name: string | null;
  birthdate: string | null;
  start_month: string;
  start_date: string | null;
  schedule: Schedule;
  days: string | null;
  parent_note: string | null;
  parent_name: string | null;
  conversation_id: string | null;
  age_group: AgeGroup;
  status: BookingStatus;
  monthly_amount: number;
  created_at: string;
  payment_status: string | null;
  allergies: string | null;
  epi_pen: boolean | number | string | null;
  user_id: string | null;
  province: string | null;
  health_ok: boolean | number | string | null;
};

function mapRequest(b: IncomingRow, child: Child | null): SpotRequest {
  return {
    id: b.id,
    daycareId: b.daycare_id,
    daycareName: b.daycare_name,
    daycareSlug: b.slug,
    childId: b.child_id,
    childName: b.child_name,
    startMonth: b.start_month,
    startDate: b.start_date,
    schedule: b.schedule,
    days: b.days,
    parentNote: b.parent_note,
    parentName: b.parent_name,
    conversationId: b.conversation_id,
    ageGroup: b.age_group,
    status: b.status,
    monthlyAmount: b.monthly_amount,
    createdAt: String(b.created_at),
    paymentStatus: b.payment_status,
    birthdate: b.birthdate,
    parentUserId: b.user_id,
    province: b.province,
    allergies: child?.allergies || openHealth(b.allergies) || "",
    epiPen: Boolean(
      b.epi_pen === true || b.epi_pen === 1 || b.epi_pen === "t" || b.epi_pen === "true" || child?.epiPen,
    ),
    child,
  };
}

export const listDaycareIncoming = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const owned = await sql<{ daycare_id: string }>`
      select daycare_id from provider_daycares where user_id = ${context.userId}
      union
      select daycare_id from centre_members where user_id = ${context.userId} and status = 'active'
    `.catch(async () =>
      sql<{ daycare_id: string }>`select daycare_id from provider_daycares where user_id = ${context.userId}`,
    );
    if (!owned.length) return [] as SpotRequest[];

    const healthCentres = await childHealthCentreIds(sql, context.userId);
    const rows = await sql.query<IncomingRow>(
      `select b.id, b.user_id, b.daycare_id, d.name as daycare_name, d.slug, d.province, b.child_id,
             ch.name as child_name, ch.birthdate, ch.allergies, ch.epi_pen,
             b.start_month, b.start_date, b.schedule, b.days, b.parent_note, b.parent_name,
             b.conversation_id, b.age_group, b.status, b.monthly_amount, b.created_at,
             (select p.status from payments p where p.booking_id = b.id order by p.created_at desc limit 1) as payment_status,
             ${requestHealthSql("b", "$2", "$3")} as health_ok
      from bookings b
      join daycares d on d.id = b.daycare_id
      left join children ch on ch.id = b.child_id
      where exists (
          select 1 from provider_daycares pd
          where pd.daycare_id = b.daycare_id and pd.user_id = $1
        )
         or exists (
          select 1 from centre_members m
          where m.daycare_id = b.daycare_id and m.user_id = $1 and m.status = 'active'
        )
      order by
        case when b.status in ('requested','under_review') then 0 else 1 end,
        b.created_at desc
      limit 80`,
      [context.userId, healthCentres, REQUEST_HEALTH_STATUSES],
    );
    const healthRows = new Set(rows.filter((r) => sqlFlag(r.health_ok)).map((r) => r.id));
    const healthChildIds = new Set(
      rows.filter((r) => healthRows.has(r.id)).map((r) => r.child_id).filter(Boolean) as string[],
    );

    // The portfolio gate reads every child file to list missing fields; health is removed below.
    const childIds = [
      ...new Set(
        (childPortfolioGateEnabled() ? rows : rows.filter((r) => healthRows.has(r.id)))
          .map((r) => r.child_id)
          .filter(Boolean),
      ),
    ] as string[];
    const kids = childIds.length
      ? await sql.query<ChildRow>(
          `select id, name, preferred_name, birthdate, allergies, epi_pen, medical_notes, medications,
                  doctor_name, doctor_phone, foods_like, foods_avoid, diet, likes, comfort_item, nap_routine,
                  toilet, home_language, soothes, fears, emergency_name, emergency_phone, pickup_people,
                  photo_ok, sunscreen_ok, notes, immunization_status, immunization_note, home_address
           from children where id = any($1::text[])`,
          [childIds],
        )
      : [];
    const byId = new Map(kids.map((k) => [k.id, mapChild(revealChildHealth(k))]));
    for (const id of healthChildIds) {
      void logChildProfileAccess(sql, { childId: id, actorId: context.userId, action: "read" });
    }
    const { omitHiddenParents } = await import("@/lib/server/safety");
    const visible = await omitHiddenParents(
      sql,
      rows.map((row) => ({ ...row, userId: row.user_id, daycareId: row.daycare_id })),
    );
    const visibleIds = new Set(visible.map((row) => row.id));
    const mapped = rows
      .filter((row) => visibleIds.has(row.id))
      .map((r) => mapRequest(r, r.child_id ? byId.get(r.child_id) ?? null : null));
    const { decorateCentreRequests } = await import("@/lib/server/child-portfolio");
    const decorated = (await decorateCentreRequests(sql, mapped)).map((row) =>
      healthRows.has(row.id) ? row : withoutRequestHealth(row),
    );
    const { healthAccessDecision } = await import("@/lib/server/second-factor");
    const gate = await healthAccessDecision(context.userId, "provider");
    return gate.redact ? decorated.map((row) => hideHealthText(row)) : decorated;
  });

export const decideParentRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId: string; decision: "approve" | "decline" | "waiting" }) => input)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{ id: string; daycare_id: string }>`
      select b.id, b.daycare_id from bookings b
      where b.id = ${data.bookingId}
      limit 1
    `;
    if (!rows[0]) throw new Error("Request not found for this centre");
    const { assertCentreAction } = await import("@/lib/server/centre-access");
    await assertCentreAction(sql, context.userId, rows[0].daycare_id, "write");
    const status: BookingStatus =
      data.decision === "approve" ? "accepted" : data.decision === "decline" ? "declined" : "under_review";
    return updateRequestStatus({ data: { bookingId: data.bookingId, status } });
  });

export const shareChildWithCentres = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { childId: string; daycareIds: string[]; startDate?: string; message?: string; consent?: boolean }) => input)
  .handler(async ({ context, data }) => {
    if (data.consent !== true) {
      throw new Error("Confirm you want this centre to see this child's care details.");
    }
    const sql = await getSql();
    const kids = await sql<ChildRow>`
      select id, name, preferred_name, birthdate, allergies, epi_pen, medical_notes, medications,
             doctor_name, doctor_phone, foods_like, foods_avoid, diet, likes, comfort_item, nap_routine,
             toilet, home_language, soothes, fears, emergency_name, emergency_phone, pickup_people,
             photo_ok, sunscreen_ok, notes, immunization_status, immunization_note, home_address
      from children where id = ${data.childId} and user_id = ${context.userId} limit 1
    `;
    const kid = kids[0];
    if (!kid) throw new Error("Child not found");
    const child = mapChild(revealChildHealth(kid));
    await logChildProfileAccess(sql, { childId: child.id, actorId: context.userId, action: "share" });
    const parent = await sql<{ name: string | null }>`select name from "user" where id = ${context.userId} limit 1`;
    const start =
      data.startDate && /^\d{4}-\d{2}-\d{2}$/.test(data.startDate) ? data.startDate : defaultStart();
    const noteBits = [
      data.message?.trim(),
      child.allergies ? `Allergies: ${child.allergies}` : "",
      child.epiPen ? "Carries an EpiPen" : "",
      child.medicalNotes ? `Medical: ${child.medicalNotes}` : "",
      child.emergencyName ? `Emergency: ${child.emergencyName} ${child.emergencyPhone}` : "",
    ].filter(Boolean);
    const sent: Array<{ daycareId: string; bookingId: string; conversationId: string; reused: boolean }> = [];

    for (const daycareId of [...new Set(data.daycareIds.map((id) => id.trim()).filter(Boolean))]) {
      const existing = await sql<{ id: string; conversation_id: string | null; status: BookingStatus }>`
        select id, conversation_id, status from bookings
        where user_id = ${context.userId} and daycare_id = ${daycareId} and child_id = ${child.id}
          and status in ('requested','under_review','waitlist','accepted')
        order by created_at desc limit 1
      `;
      if (existing[0]) {
        sent.push({
          daycareId,
          bookingId: existing[0].id,
          conversationId: existing[0].conversation_id ?? "",
          reused: true,
        });
        continue;
      }
      const res = await createSpotRequest({
        data: {
          daycareId,
          childId: child.id,
          childName: child.name,
          birthdate: child.birthdate,
          startDate: start,
          schedule: "full",
          days: [],
          message: noteBits.join(" · ") || undefined,
          parentName: parent[0]?.name ?? undefined,
          intakeEntry: "assisted_enrol",
        },
      });
      sent.push({
        daycareId,
        bookingId: res.id,
        conversationId: res.conversationId,
        reused: false,
      });
    }
    return { ok: true as const, sent, childName: child.name };
  });

export function isWaitingOnDaycare(status: BookingStatus) {
  return OPEN.includes(status);
}

function defaultStart() {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}
