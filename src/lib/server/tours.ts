import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { frCaEnabled } from "@/lib/features";
import { tourRequestMail } from "@/lib/mail-copy";
import { parentRequestSms } from "@/lib/sms-copy";
import { nid } from "@/lib/utils";
import { catalogByIdGet } from "@/lib/catalog";
import { isAdminOnlyListing } from "@/lib/listing-visibility";
import { isQaTourCentre, qaTourEmailAllowed } from "@/lib/qa-tour-access";
import { callerMayUseAdminOnlyListing } from "@/lib/server/public-listing";
import { upsertDaycare } from "@/lib/server/seed";
import { centreCanAcceptInquiry } from "@/lib/server/provider-entitlements";
import { customerAlertSummary } from "@/lib/customer-alert-policy";
import { lookupUser, notifyPlatform, notifyThreadParty } from "@/lib/server/notify";
import { notifyTourParties, syncLeadFromTour } from "@/lib/server/tour-hold-notify";
import { tourUpdateCalendarText } from "@/lib/tour-ics";
import {
  listCentreRecipients,
  markConversationRead,
  requireConversationRead,
} from "@/lib/server/thread-access";
import {
  formatPreferredTimes,
  nextTourStatus,
  parsePreferredTimes,
  preferredTimesValid,
  serializePreferredTimes,
  tourRescheduleBody,
  tourStatusBody,
  tourSystemBody,
  type PreferredTime,
} from "@/lib/threads";
import { canProposeTourTime, declineReasonValid, effectiveTourStatus, holdExpiresAtIso } from "@/lib/tour-hold";
import { linkedParentName } from "@/lib/parent-display-name";
import { leadStatusForTour } from "@/lib/lead-requests";
import { nextTourPipeline, tourStatusStampedByBooking } from "@/lib/tour-pipeline";
import { isTourWindowBookable, remainingTourSeats, toPublicTourSlot } from "@/lib/tour-calendar";
import type { BookingStatus, TourRequest, TourStatus } from "@/lib/types";
import { sealMessageBody } from "@/lib/message-crypto";

type TourRow = {
  id: string;
  conversation_id: string;
  daycare_id: string;
  daycare_name: string;
  slug: string;
  child_id: string | null;
  child_name: string | null;
  parent_name: string | null;
  user_id: string | null;
  preferred_times: string;
  parent_note: string | null;
  status: TourStatus;
  centre_note: string | null;
  created_at: string | Date;
  responded_at: string | null;
  window_id?: string | null;
  hold_expires_at?: string | Date | null;
  parent_first_name?: string | null;
  parent_last_name?: string | null;
  parent_phone?: string | null;
  contact_email?: string | null;
};

function guestParentName(row: TourRow): string | null {
  const assembled = `${row.parent_first_name || ""} ${row.parent_last_name || ""}`.trim();
  return linkedParentName({ accountName: row.parent_name, givenName: assembled });
}

function mapTour(row: TourRow): TourRequest {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    daycareId: row.daycare_id,
    daycareName: row.daycare_name,
    daycareSlug: row.slug,
    childId: row.child_id,
    childName: row.child_name,
    parentName: guestParentName(row),
    parentUserId: row.user_id,
    preferredTimes: parsePreferredTimes(row.preferred_times),
    parentNote: row.parent_note,
    status: (String(row.status) === "confirmed" ? "accepted" : effectiveTourStatus({
      status: row.status,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      holdExpiresAt: row.hold_expires_at instanceof Date ? row.hold_expires_at.toISOString() : row.hold_expires_at ?? null,
    })),
    centreNote: row.centre_note,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    respondedAt: row.responded_at ? String(row.responded_at) : null,
    windowId: row.window_id ?? null,
    holdExpiresAt: row.hold_expires_at instanceof Date ? row.hold_expires_at.toISOString() : row.hold_expires_at ?? null,
    parentPhone: row.parent_phone ?? null,
    parentEmail: row.contact_email ?? null,
  };
}

async function ensureConversation(
  sql: Awaited<ReturnType<typeof getSql>>,
  userId: string,
  daycareId: string,
) {
  const existing = await sql<{ id: string }>`
    select id from conversations where user_id = ${userId} and daycare_id = ${daycareId} limit 1
  `;
  if (existing[0]) return existing[0].id;
  const id = nid("cv");
  await sql`insert into conversations (id, user_id, daycare_id) values (${id}, ${userId}, ${daycareId})`;
  return id;
}

export async function listToursForConversation(
  sql: Awaited<ReturnType<typeof getSql>>,
  conversationId: string,
): Promise<TourRequest[]> {
  const rows = await sql<TourRow>`
    select t.id, t.conversation_id, t.daycare_id, d.name as daycare_name, d.slug,
           t.child_id, t.child_name, u.name as parent_name, t.preferred_times,
           t.parent_note, t.status, t.centre_note, t.created_at, t.responded_at,
           t.window_id, t.hold_expires_at, t.parent_first_name, t.parent_last_name, t.parent_phone, t.contact_email
    from tour_requests t
    join daycares d on d.id = t.daycare_id
    left join "user" u on u.id = t.user_id
    where t.conversation_id = ${conversationId}
    order by t.created_at desc
  `.catch(() => []);
  return rows.map(mapTour);
}

export const createTourRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      preferredTimes: PreferredTime[];
      childId?: string;
      childName?: string;
      note?: string;
      locale?: "en" | "fr";
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const { assertRuntimeSwitch } = await import("@/lib/runtime-switches");
    assertRuntimeSwitch("FEATURE_TOUR_BOOKING");
    const { assertFacebookContactEmail } = await import("@/lib/server/facebook-contact");
    await assertFacebookContactEmail(context.userId);
    const { assertActionAllowed } = await import("@/lib/server/abuse-limit");
    await assertActionAllowed("tour_request", { userId: context.userId });
    const { assertFamilyWrite } = await import("@/lib/server/coparent");
    const homeId = (await assertFamilyWrite(context.userId)).dataUserId;
    const sql = await getSql();
    const { assertChatNotBlocked } = await import("@/lib/server/safety");
    await assertChatNotBlocked(sql, { senderId: homeId, parentUserId: homeId, daycareId: data.daycareId });
    const times = parsePreferredTimes(data.preferredTimes);
    if (!preferredTimesValid(times)) throw new Error("Pick at least one preferred time");

    const listed = await catalogByIdGet(data.daycareId);
    if (isAdminOnlyListing(listed ?? { id: data.daycareId }) && !(await callerMayUseAdminOnlyListing())) {
      throw new Error("Listing not found");
    }
    if (listed) await upsertDaycare(sql, listed);

    const daycares = await sql<{
      id: string;
      name: string;
      slug: string;
      address: string | null;
      city: string | null;
      province: string | null;
      contact_email: string | null;
    }>`
      select id, name, slug, address, city, province, contact_email
      from daycares where id = ${data.daycareId} limit 1
    `;
    const d = daycares[0];
    if (!d) throw new Error("Centre not found");

    let childId = (data.childId || "").trim();
    let childName = (data.childName || "").trim();
    if (childId) {
      const owned = await sql<{ id: string; name: string }>`
        select id, name from children where id = ${childId} and user_id = ${homeId} limit 1
      `;
      if (!owned[0]) {
        childId = "";
      } else {
        childName = childName || owned[0].name;
      }
    }

    const gate = await centreCanAcceptInquiry(sql, data.daycareId);
    if (!gate.ok) throw new Error(gate.error);
    const cid = await ensureConversation(sql, homeId, data.daycareId);
    const tourId = nid("tr");
    const note = (data.note || "").trim() || null;
    const locale = data.locale === "fr" ? "fr" : "en";
    const actor = await lookupUser(context.userId);
    if (isQaTourCentre({ id: d.id, slug: d.slug }) && !qaTourEmailAllowed(actor.email)) {
      throw new Error("Listing not found");
    }
    const parentName = (actor.name || "A parent").trim() || "A parent";

    await sql`
      insert into tour_requests (
        id, conversation_id, user_id, daycare_id, child_id, child_name,
        preferred_times, parent_note, status, hold_expires_at
      ) values (
        ${tourId}, ${cid}, ${homeId}, ${data.daycareId},
        ${childId || null}, ${childName || null},
        ${serializePreferredTimes(times)}, ${note}, ${"pending"}, ${holdExpiresAtIso()}
      )
    `;
    try {
      const { recordLeadRequest } = await import("@/lib/server/lead-requests");
      await recordLeadRequest(sql, {
        userId: homeId,
        daycareId: data.daycareId,
        kind: "tour",
        message: note,
        sourceKind: "tour_request",
        sourceId: tourId,
        conversationId: cid,
        notify: false,
        entry: "tour_request",
        childId: childId || null,
        childLabel: childName || null,
      });
    } catch (err) {
      console.error("[kidease-lead] tour lead skipped", err);
    }
    {
      // KidEase's own CRM (form:tour). Also files a default-role parent.
      const { captureFormLead } = await import("@/lib/server/ghl-form-lead");
      await captureFormLead({ form: "tour", userId: context.userId, parentAction: true });
    }

    const systemBody = tourSystemBody({
      parentName,
      childName,
      daycareName: d.name,
      times,
      note,
      locale,
    });
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${cid}, ${"system"}, ${sealMessageBody(systemBody)}, ${"system"})
    `;
    await sql`update conversations set last_at = now() where id = ${cid}`;

    if (isQaTourCentre({ id: d.id, slug: d.slug })) {
      return { id: tourId, conversationId: cid, status: "pending" as const };
    }

    const slots = formatPreferredTimes(times, locale);
    const detail = [
      childName ? `Child: ${childName}` : "",
      `Preferred times: ${slots}`,
      note ? `Note: ${note}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await notifyPlatform({
        kind: "tour_request",
        title: `Tour request: ${d.name}`,
        daycareName: d.name,
        address: d.address ?? undefined,
        city: d.city ?? undefined,
        province: d.province ?? undefined,
        slug: d.slug,
        actorName: parentName,
        actorEmail: actor.email,
        detail,
      });
    } catch (err) {
      console.error("[kidease-mail] tour request notify failed", err);
    }

    // Owner AND staff/managers who manage tours (requests grant), each in their own language.
    const owners = await listCentreRecipients(sql, data.daycareId, {
      area: "requests",
      actorUserId: context.userId,
      actorEmail: actor.email,
    });
    const extras = (d.contact_email || "").trim();
    const recipients: Array<{ email: string; name: string | null; userId?: string | null; locale: "en" | "fr" }> = [
      ...owners,
    ];
    if (extras && !recipients.some((r) => r.email.toLowerCase() === extras.toLowerCase())) {
      recipients.push({ email: extras, name: d.name, locale: (d.province || "").toUpperCase() === "QC" ? "fr" : "en" });
    }
    const origin = process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://kidease.ca";
    const threadUrl = `${origin}/inbox/${cid}`;
    const centreHref = `/inbox/${cid}?view=centre&detail=1`;
    const { dispatchCustomerAlert } = await import("@/lib/server/alert-dispatch");
    // Each centre recipient reads the mail in their own saved language, not the parent's.
    const { emailAllowed, packLine, savedLocale } = await import("@/lib/server/recipient-mail");
    await Promise.all(
      recipients.map(async (r) => {
        if (await emailAllowed(r.userId, "enquiry")) {
          // English/French from the recipient's own choice (r.locale); a language pack adds its own subject line.
          const readerLocale = r.userId ? await savedLocale(sql, r.userId) : r.locale;
          const frenchMail = r.locale === "fr" && frCaEnabled();
          const theirSlots = formatPreferredTimes(times, r.locale);
          const letter = frenchMail ? tourRequestMail(parentName, d.name, "fr") : null;
          const line = await packLine(readerLocale, "notifTourNew", { name: d.name });
          const preview = letter
            ? `${letter.preview} ${theirSlots}`.trim()
            : `${parentName} asked to tour ${d.name}. ${theirSlots}`;
          await notifyThreadParty({
            to: r.email,
            name: r.name,
            subject: line ?? letter?.daycareSubject ?? `Tour request for ${d.name}`,
            preview: line ? `${line}\n\n${preview}` : preview,
            threadUrl,
            daycareName: d.name,
            locale: frenchMail ? "fr" : "en",
          }).catch(() => undefined);
        }
        if (r.userId) {
          await dispatchCustomerAlert({
            userId: r.userId,
            category: "enquiry",
            tier: 2,
            actorUserId: context.userId,
            vars: { name: d.name },
            href: centreHref,
            dedupeKey: `enquiry:tour:${tourId}:${r.userId}`,
            emailFallback: false,
            locale: r.locale,
          }).catch(() => undefined);
        }
      }),
    );
    void import("@/lib/server/sms-notify")
      .then((mod) =>
        mod.notifyCentreSms({
          daycareId: data.daycareId,
          area: "requests",
          actorUserId: context.userId,
          body: (theirs) => parentRequestSms(d.name, theirs),
        }),
      )
      .catch(() => undefined);

    return { id: tourId, conversationId: cid, status: "pending" as const };
  });

export const listTourRequests = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input?: { desk?: "parent" | "centre"; centreId?: string }) => input ?? {})
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const asParent = data.desk !== "centre";
    const asCentre = data.desk !== "parent";
    let lockedCentreId = "";
    const { daycareIdsForArea, explainStaffArea, staffAreaError } = await import("@/lib/server/centre-access");
    const requestCentres = new Set(await daycareIdsForArea(sql, context.userId, "requests", "view"));
    if (data.centreId && data.desk === "centre") {
      const decision = await explainStaffArea(sql, context.userId, data.centreId, "requests", "view");
      if (!decision.ok && decision.reason !== "absent") throw staffAreaError(decision);
    }
    if (data.desk === "centre") {
      const { tourCalendarEnabled } = await import("@/lib/features");
      if (tourCalendarEnabled()) {
        const { resolveTourCentre } = await import("@/lib/tour-phase0");
        const memberships = [...requestCentres];
        const decision = resolveTourCentre({ selectedId: data.centreId, memberships });
        if (!decision.ok) throw new Error("Not authorized");
        lockedCentreId = decision.centreId;
      }
    }
    const { familyScopeFor } = await import("@/lib/server/coparent");
    const homeId = (await familyScopeFor(context.userId)).dataUserId;
    const rows = await sql<TourRow>`
      select t.id, t.conversation_id, t.daycare_id, d.name as daycare_name, d.slug,
             t.user_id, t.child_id, t.child_name, u.name as parent_name, t.preferred_times,
             t.parent_note, t.status, t.centre_note, t.created_at, t.responded_at,
             t.window_id, t.hold_expires_at, t.parent_first_name, t.parent_last_name, t.parent_phone, t.contact_email
      from tour_requests t
      join daycares d on d.id = t.daycare_id
      left join "user" u on u.id = t.user_id
      where (
          t.user_id = ${homeId}
          and ${asParent}
        )
         or (
          ${asCentre}
          and (
            exists (
              select 1 from provider_daycares p
              where p.user_id = ${context.userId} and p.daycare_id = t.daycare_id
            )
            or exists (
              select 1 from centre_members m
              where m.user_id = ${context.userId} and m.daycare_id = t.daycare_id and m.status = 'active'
            )
         )
      )
      order by t.created_at desc
    `.catch(() => []);
    const { omitHiddenParents } = await import("@/lib/server/safety");
    const centreRows = rows
      .filter((row) => row.user_id && row.user_id !== homeId)
      .map((row) => ({ id: row.id, userId: row.user_id, daycareId: row.daycare_id }));
    const visibleCentre = await omitHiddenParents(sql, centreRows);
    const visibleIds = new Set(visibleCentre.map((row) => row.id));
    return rows
      .filter((row) => row.user_id === homeId || requestCentres.has(row.daycare_id))
      .filter((row) => !lockedCentreId || row.daycare_id === lockedCentreId)
      .filter((row) => !row.user_id || row.user_id === homeId || visibleIds.has(row.id))
      .map(mapTour);
  });

export const respondTourRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tourId: string; status: "accepted" | "declined"; note?: string }) => input)
  .handler(async ({ context, data }) => {
    const { assertRuntimeSwitch } = await import("@/lib/runtime-switches");
    assertRuntimeSwitch("FEATURE_TOUR_BOOKING");
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      status: string;
      created_at: string | Date;
      hold_expires_at: string | Date | null;
      conversation_id: string;
      user_id: string;
      daycare_id: string;
      daycare_name: string;
      slug: string;
      contact_email: string | null;
      parent_first_name: string | null;
      parent_last_name: string | null;
    }>`
      select t.id, t.status, t.created_at, t.hold_expires_at, t.conversation_id, t.user_id, t.daycare_id, d.name as daycare_name, d.slug,
             t.contact_email, t.parent_first_name, t.parent_last_name
      from tour_requests t
      join daycares d on d.id = t.daycare_id
      where t.id = ${data.tourId}
      limit 1
    `.catch(() => []);
    const tour = rows[0];
    if (!tour) throw new Error("Tour request not found");

    const { canCentreWriteLeadsFor } = await import("@/lib/server/centre-access");
    const owned = await canCentreWriteLeadsFor(sql, context.userId, tour.daycare_id);
    if (!owned) throw new Error("Not authorized");

    const status = effectiveTourStatus({
      status: tour.status,
      createdAt: tour.created_at,
      holdExpiresAt: tour.hold_expires_at,
    });
    const next = nextTourStatus(status, data.status);
    if (!next || (next !== "accepted" && next !== "declined")) throw new Error("This tour request was already answered");

    const note = (data.note || "").trim() || null;
    if (next === "declined" && !declineReasonValid(note)) {
      throw new Error("Add a reason so the parent knows why this tour was declined");
    }
    const updated = await sql<{ id: string }>`
      update tour_requests
      set status = ${next},
          centre_note = ${note},
          responded_by = ${context.userId},
          responded_at = now(),
          hold_expires_at = null
      where id = ${tour.id} and status = ${tour.status}
        and (status <> 'pending' or coalesce(hold_expires_at, created_at + interval '48 hours') > now())
      returning id
    `;
    if (!updated[0]) throw new Error("This tour request was already answered or expired");
    const leadStatus = leadStatusForTour(next);
    if (leadStatus) {
      await sql`
        update lead_requests
        set status = ${leadStatus}, updated_at = now()
        where source_kind = 'tour_request' and source_id = ${tour.id}
      `;
    }

    void import("@/lib/server/engagement")
      .then(async (mod) => {
        const qa = await mod.centreIsQa(tour.daycare_id);
        const role = await mod.centreReplyRole(context.userId, tour.daycare_id);
        if (!role) return;
        await mod.recordEngagement({
          event: "tour_outcome",
          actorId: context.userId,
          centreId: tour.daycare_id,
          threadId: tour.conversation_id || tour.id,
          role,
          qa,
          tourOutcome: next,
        });
      })
      .catch(() => undefined);

    const body = tourStatusBody({
      status: next,
      daycareName: tour.daycare_name,
      note,
    });
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${tour.conversation_id}, ${"system"}, ${sealMessageBody(body)}, ${"status"})
    `;
    await sql`update conversations set last_at = now() where id = ${tour.conversation_id}`;
    await markConversationRead(sql, tour.conversation_id, context.userId);
    await syncLeadFromTour(sql, tour.id, next);

    const guestName = `${tour.parent_first_name || ""} ${tour.parent_last_name || ""}`.trim();
    await notifyTourParties(sql, {
      conversationId: tour.conversation_id,
      daycareId: tour.daycare_id,
      daycareName: tour.daycare_name,
      parentUserId: tour.user_id,
      parentEmail: tour.contact_email,
      parentName: guestName || null,
      subject: next === "accepted" ? `Tour confirmed: ${tour.daycare_name}` : `Tour declined: ${tour.daycare_name}`,
      subjectKind: next === "accepted" ? "confirmed" : "declined",
      actorUserId: context.userId,
      preview: customerAlertSummary({
        kind: "tour",
        centreName: tour.daycare_name,
        tour: next === "declined" ? "declined" : "confirmed",
      }).preview,
    }).catch(() => undefined);

    try {
      const actor = await lookupUser(context.userId);
      await notifyPlatform({
        kind: "tour_request",
        title: next === "accepted" ? `Tour accepted: ${tour.daycare_name}` : `Tour declined: ${tour.daycare_name}`,
        daycareName: tour.daycare_name,
        slug: tour.slug,
        actorName: actor.name,
        actorEmail: actor.email,
        detail: note || next,
      });
    } catch {
      /* admin mail is best-effort */
    }

    if (next === "accepted") {
      await import("@/lib/server/tour-reminders")
        .then((mod) => mod.moveTourReminder(tour.id))
        .catch(() => undefined);
    }

    return { ok: true as const, status: next, conversationId: tour.conversation_id };
  });

export const proposeTourTime = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tourId: string; windowId: string; note?: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await getSql();

    const rows = await sql<{
      id: string;
      status: string;
      created_at: string | Date;
      hold_expires_at: string | Date | null;
      hold_expires_at_snapshot: string | null;
      conversation_id: string;
      user_id: string;
      daycare_id: string;
      daycare_name: string;
      slug: string;
      window_id: string | null;
      contact_email: string | null;
      parent_first_name: string | null;
      parent_last_name: string | null;
    }>`
      select t.id, t.status, t.created_at, t.hold_expires_at,
             t.hold_expires_at::text as hold_expires_at_snapshot, t.conversation_id, t.user_id, t.daycare_id, d.name as daycare_name, d.slug,
             t.window_id, t.contact_email, t.parent_first_name, t.parent_last_name
      from tour_requests t
      join daycares d on d.id = t.daycare_id
      where t.id = ${data.tourId}
      limit 1
    `.catch(() => []);
    const tour = rows[0];
    if (!tour) throw new Error("Tour request not found");
    if (!canProposeTourTime(effectiveTourStatus({
      status: tour.status,
      createdAt: tour.created_at,
      holdExpiresAt: tour.hold_expires_at,
    }))) throw new Error("This tour cannot be rescheduled");

    const { canCentreWriteLeadsFor } = await import("@/lib/server/centre-access");
    const owned = await canCentreWriteLeadsFor(sql, context.userId, tour.daycare_id);
    if (!owned) throw new Error("Not authorized");

    const windowId = (data.windowId || "").trim();
    if (!windowId || windowId === tour.window_id) throw new Error("Pick a different posted tour time");

    const windows = await sql<{
      id: string;
      daycare_id: string;
      window_date: string | Date;
      start_time: string;
      end_time: string;
      capacity: number;
      timezone: string;
      start_at: string | Date;
      booked: number;
    }>`
      select w.id, w.daycare_id, w.window_date, w.start_time, w.end_time, w.capacity, w.timezone, w.start_at,
             coalesce((
               select count(*)::int from tour_requests t
               where t.window_id = w.id and (t.status = 'accepted' or (
                 t.status = 'pending' and coalesce(t.hold_expires_at, t.created_at + interval '48 hours') > now()
               )) and t.id <> ${tour.id}
             ), 0) as booked
      from tour_windows w
      where w.id = ${windowId} and w.daycare_id = ${tour.daycare_id}
      limit 1
    `.catch(() => []);
    const window = windows[0];
    const slot = window
      ? toPublicTourSlot({
          id: window.id,
          date: window.window_date,
          startTime: window.start_time,
          endTime: window.end_time,
          capacity: window.capacity,
          booked: window.booked,
          timezone: window.timezone,
          startAt: window.start_at,
        })
      : null;
    if (!slot) throw new Error("That tour time is no longer available.");
    if (!isTourWindowBookable(slot, slot.timezone)) throw new Error("That tour time is no longer available.");
    if (remainingTourSeats(slot.capacity, slot.booked) < 1) throw new Error("That tour time is full. Pick another.");

    const times: PreferredTime[] = [{ date: slot.date, time: slot.startTime }];
    const note = (data.note || "").trim() || null;
    const staysPending = tour.status === "pending";
    const updated = await sql<{ id: string }>`
      update tour_requests
      set window_id = ${slot.id},
          preferred_times = ${serializePreferredTimes(times)},
          centre_note = coalesce(${note}, centre_note),
          hold_expires_at = ${staysPending ? holdExpiresAtIso() : null},
          responded_by = ${context.userId},
          responded_at = coalesce(responded_at, now())
      where id = ${tour.id} and status = ${tour.status}
        and window_id is not distinct from ${tour.window_id}
        and hold_expires_at is not distinct from ${tour.hold_expires_at_snapshot}::timestamptz
        and (status = 'accepted' or (
          status = 'pending' and coalesce(hold_expires_at, created_at + interval '48 hours') > now()
        ))
      returning id
    `;
    if (!updated[0]) throw new Error("This tour request changed or expired. Refresh and try again.");

    const body = tourRescheduleBody({ daycareName: tour.daycare_name, times, note });
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${tour.conversation_id}, ${"system"}, ${sealMessageBody(body)}, ${"status"})
    `;
    await sql`update conversations set last_at = now() where id = ${tour.conversation_id}`;
    await markConversationRead(sql, tour.conversation_id, context.userId);
    await syncLeadFromTour(sql, tour.id, tour.status);

    const guestName = `${tour.parent_first_name || ""} ${tour.parent_last_name || ""}`.trim();
    await notifyTourParties(sql, {
      conversationId: tour.conversation_id,
      daycareId: tour.daycare_id,
      daycareName: tour.daycare_name,
      parentUserId: tour.user_id,
      parentEmail: tour.contact_email,
      parentName: guestName || null,
      subject: `Tour time updated: ${tour.daycare_name}`,
      subjectKind: "moved",
      actorUserId: context.userId,
      preview: `${body}\n\n${tourUpdateCalendarText({
        uid: tour.id,
        centre: tour.daycare_name,
        startAt: String(slot.startAt),
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: "",
        sequence: 1,
      })}`,
    }).catch(() => undefined);

    await import("@/lib/server/tour-reminders")
      .then((mod) => mod.moveTourReminder(tour.id))
      .catch(() => undefined);

    return { ok: true as const, conversationId: tour.conversation_id, windowId: slot.id, times };
  });

export const cancelTourRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tourId: string; note?: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      status: string;
      conversation_id: string;
      user_id: string;
      daycare_id: string;
      daycare_name: string;
      slug: string;
      contact_email: string | null;
      parent_first_name: string | null;
      parent_last_name: string | null;
    }>`
      select t.id, t.status, t.conversation_id, t.user_id, t.daycare_id, d.name as daycare_name, d.slug,
             t.contact_email, t.parent_first_name, t.parent_last_name
      from tour_requests t
      join daycares d on d.id = t.daycare_id
      where t.id = ${data.tourId}
      limit 1
    `.catch(() => []);
    const tour = rows[0];
    if (!tour) throw new Error("Tour request not found");

    const { canCentreWriteLeadsFor } = await import("@/lib/server/centre-access");
    const owned = await canCentreWriteLeadsFor(sql, context.userId, tour.daycare_id);
    const isParent = tour.user_id === context.userId;
    if (!owned && !isParent) throw new Error("Not authorized");

    const next = nextTourStatus(tour.status, "lost");
    if (!next) throw new Error("This tour cannot be cancelled");

    const note = (data.note || "").trim() || null;
    await sql`
      update tour_requests
      set status = ${next},
          centre_note = coalesce(${note}, centre_note),
          responded_by = ${context.userId},
          responded_at = coalesce(responded_at, now())
      where id = ${tour.id}
    `;

    const body = tourStatusBody({ status: next, daycareName: tour.daycare_name, note });
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${tour.conversation_id}, ${"system"}, ${sealMessageBody(body)}, ${"status"})
    `;
    await sql`update conversations set last_at = now() where id = ${tour.conversation_id}`;
    await markConversationRead(sql, tour.conversation_id, context.userId);
    await syncLeadFromTour(sql, tour.id, next);

    const guestName = `${tour.parent_first_name || ""} ${tour.parent_last_name || ""}`.trim();
    await notifyTourParties(sql, {
      conversationId: tour.conversation_id,
      daycareId: tour.daycare_id,
      daycareName: tour.daycare_name,
      parentUserId: tour.user_id,
      parentEmail: tour.contact_email,
      parentName: guestName || null,
      subject: `Tour cancelled: ${tour.daycare_name}`,
      subjectKind: "cancelled",
      actorUserId: context.userId,
      preview: `${body}\n\nThis visit is cancelled. Remove it from your calendar if you added it.`,
    }).catch(() => undefined);

    return { ok: true as const, status: next, conversationId: tour.conversation_id };
  });

export const getThreadTours = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((conversationId: string) => conversationId)
  .handler(async ({ context, data: conversationId }) => {
    const sql = await getSql();
    await requireConversationRead(sql, conversationId, context.userId);
    return listToursForConversation(sql, conversationId);
  });

export async function syncToursFromBooking(
  sql: Awaited<ReturnType<typeof getSql>>,
  conversationId: string | null,
  bookingStatus: BookingStatus,
) {
  if (!conversationId) return;
  const rows = await sql<{ id: string; status: string }>`
    select id, status from tour_requests
    where conversation_id = ${conversationId}
    order by created_at desc
  `.catch(() => []);
  for (const row of rows) {
    const next = tourStatusStampedByBooking(row.status, bookingStatus);
    if (!next) continue;
    await sql`
      update tour_requests
      set status = ${next}, responded_at = coalesce(responded_at, now())
      where id = ${row.id} and status <> ${next}
    `.catch(() => undefined);
  }
}

export const tourPipelineFlag = createServerFn({ method: "GET" }).handler(async () => {
  const { tourPipelineEnabled } = await import("@/lib/features");
  return tourPipelineEnabled();
});

export const advanceTourRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tourId: string; status: "completed" | "enrolled" | "lost" | "no_show"; note?: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      status: string;
      conversation_id: string;
      user_id: string;
      daycare_id: string;
      daycare_name: string;
      slug: string;
      preferred_times: unknown;
    }>`
      select t.id, t.status, t.conversation_id, t.user_id, t.daycare_id, d.name as daycare_name, d.slug,
             t.preferred_times
      from tour_requests t
      join daycares d on d.id = t.daycare_id
      where t.id = ${data.tourId}
      limit 1
    `.catch(() => []);
    const tour = rows[0];
    if (!tour) throw new Error("Tour request not found");

    const { canCentreWriteLeadsFor } = await import("@/lib/server/centre-access");
    const owned = await canCentreWriteLeadsFor(sql, context.userId, tour.daycare_id);
    const isParent = tour.user_id === context.userId;
    if (!owned && !(isParent && data.status === "completed")) throw new Error("Not authorized");

    if (data.status === "no_show") {
      // Owners can always record a no-show once the visit day has passed.
      const { tourPipelineEnabled } = await import("@/lib/features");
      const { tourVisitPast } = await import("@/lib/pipeline-features");
      if (!tourPipelineEnabled() && !tourVisitPast(tour.preferred_times, Date.now())) {
        throw new Error("No-show is not open yet");
      }
    }
    const next = nextTourPipeline(tour.status, data.status);
    if (!next || next === "pending") throw new Error("This tour cannot move to that status");

    const note = (data.note || "").trim() || null;
    await sql`
      update tour_requests
      set status = ${next},
          centre_note = coalesce(${note}, centre_note),
          responded_by = ${context.userId},
          responded_at = coalesce(responded_at, now())
      where id = ${tour.id}
    `;
    const synced = leadStatusForTour(next);
    if (synced) {
      await sql`
        update lead_requests
        set status = ${synced}, updated_at = now()
        where source_kind = 'tour_request' and source_id = ${tour.id}
      `;
    }

    const body = tourStatusBody({
      status: next,
      daycareName: tour.daycare_name,
      note,
    });
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${tour.conversation_id}, ${"system"}, ${sealMessageBody(body)}, ${"status"})
    `;
    await sql`update conversations set last_at = now() where id = ${tour.conversation_id}`;
    await markConversationRead(sql, tour.conversation_id, context.userId);
    if (next === "no_show") {
      const { applyWorkflowMoment } = await import("@/lib/server/lead-intake-write");
      await applyWorkflowMoment(sql, {
        daycareId: tour.daycare_id,
        parentUserId: tour.user_id,
        moment: { type: "tour_no_show", at: new Date().toISOString() },
      }).catch(() => undefined);
    }

    return { ok: true as const, status: next, conversationId: tour.conversation_id };
  });
