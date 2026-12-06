import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { uniqueCentres } from "@/lib/same-centre";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { parseTrackStatus } from "@/lib/parent-tracker";
import { shortlistUserId } from "@/lib/server/parent-tracker";
import { parentRequestSms } from "@/lib/sms-copy";
import { nid } from "@/lib/utils";
import { ensureSeed, upsertDaycare } from "./seed";
import { loadProviderStatRows } from "./provider-desk-stats";
import { lookupUser, notifyNewAccountFromUser, notifyPlatform, notifyProviderJoined } from "./notify";
import { resolveSessionDesks, writeProfileRole } from "./roles";
import { catalogByIdGet } from "@/lib/catalog";
import { ClientInputError } from "@/lib/observe";
import { splitPhotoList } from "@/lib/listing-photo";
import { cultureFieldsToSql } from "@/lib/listing-culture";
import { isCanadianProvinceCode, provinceFromPostalCode, provincePin } from "@/lib/geo";
import { isAdminOnlyListing, listingVisibilityForOwners, providerDeskListingVisible } from "@/lib/listing-visibility";
import { callerMayUseAdminOnlyListing } from "@/lib/server/public-listing";
import { fromPrice, mapDaycare, spotsTotal, type DaycareRow } from "./map-row";
import { emptyChild, mapChild, type ChildRow } from "@/lib/child-profile";
import { revealChildHealth, sealHealth } from "@/lib/child-health-crypto";
import { hideChildCare, hideHealthText } from "@/lib/second-factor-policy";
import { REQUEST_HEALTH_STATUSES, childHealthCentreIds, requestHealthSql, sqlFlag } from "@/lib/server/request-health";
import { logChildProfileAccess } from "@/lib/server/child-access-log";
import { childBirthdateMessage, childBirthdateProblem } from "@/lib/child-birthdate";
import type { AgeGroup, Booking, BookingStatus, Child, Conversation, Locale, Message, PayMethod, Schedule } from "@/lib/types";

async function familyHome(userId: string) {
  const { familyScopeFor } = await import("@/lib/server/coparent");
  return familyScopeFor(userId);
}

async function familyWrite(userId: string) {
  const { assertFamilyWrite } = await import("@/lib/server/coparent");
  return assertFamilyWrite(userId);
}
import {
  centreAckMessage,
  emailBodyNewRequest,
  emailSubjectNewRequest,
  formatAgeLabel,
  formatStart,
  pushNewRequest,
  scheduleLabel,
  statusUpdateMessage,
  systemRequestMessage,
} from "@/lib/templates";
import { ageGroupFromMonths, monthsBetween } from "@/lib/utils";
import {
  BOOKING_CARD_PAY_DISABLED,
  INTERAC_SELF_CONFIRM_DISABLED,
  bookingPayInsertStatus,
  canParentMarkBookingPaid,
} from "@/lib/booking-pay";
import { applyStorefrontPhoto, isStockListingPhoto } from "@/lib/listing-photo";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { overlayQuality } from "./quality";
import { overlayDemandSnapshots, overlayParentRank } from "./rank";
import {
  analyticsSinceDate,
  centreCanAcceptInquiry,
  countCentreInquiriesThisMonth,
  loadProfileEntitlements,
  overlayFeaturedCity,
} from "@/lib/server/provider-entitlements";
import { accessDeniedMessage, assertCanMutateListing, canUpdateBookingStatus } from "@/lib/access-control";
import { providerMaySetBookingStatus } from "@/lib/marketplace-loop";
import { claimRequestStatusTransition } from "@/lib/server/request-status-transition";
import { resolveAdminAccess } from "@/lib/server/roles";
import {
  canCentreWriteLeadsFor,
  ensureOwnerMembership,
  listAccessibleDaycareIds,
  loadCentreRole,
} from "@/lib/server/centre-access";
import { centreCanMutateVacancies } from "@/lib/centre-roles";
import { assertListingOperator } from "@/lib/server/listing-owner-access";
import { enqueueProviderCreatedListing } from "@/lib/server/listing-queue";
import { assertNewListingAllowed } from "@/lib/server/listing-guard";
import {
  DUPLICATE_LISTING_MESSAGE,
  resolveCreateListingDuplicate,
} from "@/lib/listing-identity";
import { messageRowsToSeal, openMessageBody, sealMessageBody } from "@/lib/message-crypto";
import { viewAsActive } from "@/lib/view-as-active";

async function ensureProfile(sql: Awaited<ReturnType<typeof getSql>>, userId: string) {
  const inserted = await sql<{ user_id: string }>`
    insert into profiles (user_id, role) values (${userId}, 'parent')
    on conflict (user_id) do nothing
    returning user_id
  `;
  return Boolean(inserted[0]);
}

type CrmIntakeExtra = {
  company?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  trigger?: "parent_signup" | "provider_signup" | "claim_verify" | "enroll";
  testListing?: boolean;
  /**
   * Caller just wrote profiles.role to parent. Still opens Parent Onboard
   * when this account also owns a centre. Automatic readers (family, contact,
   * search) leave this unset so a daycare is not filed as a parent.
   */
  explicitParent?: boolean;
  /**
   * A parent on the default role did something only a parent does (waitlist,
   * tour, spot or info request). Files Parent Onboard unless the account
   * owns a centre.
   */
  parentAction?: boolean;
};

function logCrmSkip(role: "parent" | "provider", reason: string) {
  console.info(JSON.stringify({ event: "crm_intake_skipped", role, reason }));
}

/**
 * Signup user mail (verify-email backup, daycare next-steps). Server-only:
 * family.ts is also in the client graph, so a plain import of a *.server file
 * is denied by import-protection. The old workaround joined the path at
 * runtime, which Vercel could not resolve (ERR_MODULE_NOT_FOUND), so this mail
 * never sent. createServerOnlyFn keeps a literal, bundled import on the server.
 */
const afterNewAccountUserMailServerOnly = createServerOnlyFn(async (userId: string, role: "parent" | "provider") => {
  const { afterNewAccountUserMail } = await import("@/lib/server/signup-user-mail.server");
  await afterNewAccountUserMail(userId, role);
});

/**
 * Admin notice, GoHighLevel filing, then user mail. The admin notice and user
 * mail go out once per account and role (actor_mail_sends), and only while the
 * account is fresh. GoHighLevel filing runs every time the slot is still open.
 * Returns true only when GoHighLevel confirmed the contact.
 */
async function pingNewAccount(
  userId: string,
  role: "parent" | "provider",
  extra: CrmIntakeExtra | undefined,
  options: { notices: boolean; email: string },
): Promise<boolean> {
  let eventId: string | null = null;
  let noticeClaimed = false;
  if (options.notices && options.email) {
    try {
      const { claimActorMailOnce } = await import("@/lib/server/actor-mail-dedupe");
      noticeClaimed = await claimActorMailOnce({
        purpose: role === "provider" ? "crm_notice_provider" : "crm_notice_parent",
        email: options.email,
        userId,
      });
    } catch (err) {
      console.error("[kidease-mail] account notify claim failed", err);
    }
  }
  if (noticeClaimed) {
    try {
      const result = await notifyNewAccountFromUser(userId, role);
      eventId = result?.id ?? null;
    } catch (err) {
      console.error("[kidease-mail] account notify failed", err);
    }
  }
  let confirmed = false;
  try {
    const { captureSignupIntakeFromUser, ghlIntakeConfirmed } = await import("@/lib/server/ghl-intake");
    const result = await captureSignupIntakeFromUser({
      userId,
      role,
      trigger: extra?.trigger ?? (role === "provider" ? "provider_signup" : "parent_signup"),
      eventId,
      company: extra?.company,
      name: extra?.name,
      email: extra?.email || options.email,
      phone: extra?.phone,
      testListing: extra?.testListing,
      // Repeat calls (role boot, later sign-ins) follow the retry backoff.
      force: false,
    });
    confirmed = ghlIntakeConfirmed(result);
  } catch (err) {
    console.error("[kidease-ghl] signup intake failed", err);
  }
  if (noticeClaimed) {
    try {
      await afterNewAccountUserMailServerOnly(userId, role);
    } catch (err) {
      console.error("[kidease-mail] signup user mail failed", err);
    }
    void import("@/lib/server/admin-tools")
      .then((mod) => mod.maybeQueueSignup(userId, extra))
      .catch(() => undefined);
  }
  return confirmed;
}

/**
 * File a sign-up in GoHighLevel once. crm_signup_at / crm_provider_at are set
 * only after GoHighLevel confirms the contact, so a failed or skipped push is
 * tried again on the next sign-in or action (and by the daily reconcile).
 * Never throws into the user flow. Returns true when this call ran the push,
 * so callers do not push the same sign-up twice.
 *
 * Parents: an explicit parent choice (setRole parent) or a parent action
 * (waitlist, tour, spot or info request). A bare read of the default profile
 * role does not file anyone. Daycare signup, claim, and enroll stay on
 * Daycare Sign Up.
 */
export async function ensureCrmIntake(
  userId: string,
  role: "parent" | "provider",
  extra?: CrmIntakeExtra,
): Promise<boolean> {
  // Default profile role is parent before anyone chooses. Do not file that.
  if (role === "parent" && extra?.explicitParent !== true && extra?.parentAction !== true) {
    logCrmSkip(role, "parent-not-chosen");
    return false;
  }
  let due: { email: string | null; fresh: boolean } | null = null;
  try {
    const sql = await getSql();
    const explicitParent = extra?.explicitParent === true;
    const rows =
      role === "provider"
        ? await sql<{ email: string | null; fresh: boolean }>`
            select u.email, true as fresh
            from profiles p
            join "user" u on u.id = p.user_id
            where p.user_id = ${userId}
              and p.crm_provider_at is null
              and u."createdAt" >= timestamptz '2026-09-24 17:34:00+00'
            limit 1
          `
        : await sql<{ email: string | null; fresh: boolean }>`
            select u.email, (u."createdAt" >= now() - interval '24 hours') as fresh
            from profiles p
            join "user" u on u.id = p.user_id
            where p.user_id = ${userId}
              and p.crm_signup_at is null
              and p.role is distinct from 'provider'
              and (
                ${explicitParent}::boolean = true
                or not exists (
                  select 1 from provider_daycares pd where pd.user_id = ${userId}
                )
              )
              and u."createdAt" >= timestamptz '2026-09-24 17:34:00+00'
            limit 1
          `;
    if (rows[0]) due = { email: rows[0].email, fresh: rows[0].fresh === true };
  } catch (err) {
    console.error("[kidease-ghl] ensure intake failed", err);
    return false;
  }
  // Users created before 2026-09-24 17:34 UTC were stamped by migration 0059.
  if (!due) return false;
  try {
    const email = (extra?.email || due.email || "").trim();
    const confirmed = await pingNewAccount(userId, role, extra, { notices: due.fresh, email });
    if (confirmed) {
      const sql = await getSql();
      const { stampCrmFiled } = await import("@/lib/server/ghl-lead-push");
      await stampCrmFiled(sql, userId, role);
    } else {
      logCrmSkip(role, "ghl-not-confirmed");
    }
  } catch (err) {
    console.error("[kidease-ghl] ensure intake failed", err);
  }
  return true;
}

export const getFamily = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensureSeed(sql);
    await ensureProfile(sql, context.userId);
    const home = await familyHome(context.userId);
    const homeId = home.dataUserId;
    const children = await sql<ChildRow>`
      select id, name, preferred_name, birthdate, allergies, epi_pen, medical_notes, medications,
             doctor_name, doctor_phone, foods_like, foods_avoid, diet, likes, comfort_item, nap_routine,
             toilet, home_language, soothes, fears, emergency_name, emergency_phone, pickup_people,
             photo_ok, sunscreen_ok, notes, immunization_status, immunization_note, home_address
      from children where user_id = ${homeId} order by created_at
    `;
    for (const row of children) {
      void logChildProfileAccess(sql, { childId: row.id, actorId: context.userId, action: "read" });
    }
    const shortlistOwner = await shortlistUserId(context.userId);
    const saved = await sql<DaycareRow & { track_status: string | null; call_note: string | null; tour_note: string | null }>`
      select d.*, s.track_status, s.call_note, s.tour_note
      from daycares d
      join saved_daycares s on s.daycare_id = d.id
      where s.user_id = ${shortlistOwner}
      order by s.created_at desc
    `;
    const bookings = await sql<{
      id: string;
      daycare_id: string;
      name: string;
      slug: string;
      child_id: string | null;
      child_name: string | null;
      start_month: string;
      start_date: string | null;
      schedule: Schedule;
      days: string | null;
      parent_note: string | null;
      parent_name: string | null;
      conversation_id: string | null;
      age_group: AgeGroup;
      status: Booking["status"];
      monthly_amount: number;
      created_at: string;
      payment_status: string | null;
    }>`
      select b.id, b.daycare_id, d.name, d.slug, b.child_id, ch.name as child_name,
             b.start_month, b.start_date, b.schedule, b.days, b.parent_note, b.parent_name,
             b.conversation_id, b.age_group, b.status, b.monthly_amount, b.created_at,
             (select p.status from payments p where p.booking_id = b.id order by p.created_at desc limit 1) as payment_status
      from bookings b
      join daycares d on d.id = b.daycare_id
      left join children ch on ch.id = b.child_id
      where b.user_id = ${homeId}
      order by b.created_at desc
    `;
    const payments = await sql<{
      id: string;
      daycare_id: string;
      name: string;
      amount: number;
      method: PayMethod;
      status: string;
      reference: string | null;
      created_at: string;
      invoice_id: string | null;
    }>`
      select p.id, p.daycare_id, d.name, p.amount, p.method, p.status, p.reference, p.created_at, p.invoice_id
      from payments p join daycares d on d.id = p.daycare_id
      where p.user_id = ${homeId}
      order by p.created_at desc
    `.catch(async () =>
      sql<{
        id: string;
        daycare_id: string;
        name: string;
        amount: number;
        method: PayMethod;
        status: string;
        reference: string | null;
        created_at: string;
        invoice_id: string | null;
      }>`
        select p.id, p.daycare_id, d.name, p.amount, p.method, p.status, p.reference, p.created_at,
               null as invoice_id
        from payments p join daycares d on d.id = p.daycare_id
        where p.user_id = ${homeId}
        order by p.created_at desc
      `,
    );
    const profile = await sql<{ role: string; dismissed: boolean | null }>`
      select role, upgrade_card_dismissed_at is not null as dismissed
      from profiles where user_id = ${context.userId}
    `;
    const sent = await sql<{ n: number }>`
      select count(*)::int as n
      from messages m
      join conversations c on c.id = m.conversation_id
      where c.user_id = ${homeId} and m.sender = 'parent'
    `;
    const { healthAccessDecision } = await import("@/lib/server/second-factor");
    const parentGate = await healthAccessDecision(context.userId, "parent");
    const revealed = children.map((row) => mapChild(revealChildHealth(row)));
    const shown = parentGate.redact ? revealed.map((child) => hideChildCare(child)) : revealed;
    const { childrenForViewer } = await import("@/lib/server/child-portfolio");
    const viewedChildren = await childrenForViewer(sql, context.userId, home, shown);
    return {
      viewerId: context.userId,
      role: (profile[0]?.role === "admin" ? "admin" : profile[0]?.role === "provider" ? "provider" : "parent") as
        | "parent"
        | "provider"
        | "admin",
      children: viewedChildren.children,
      portfolioLocked: viewedChildren.fileLocked,
      // One card per centre: a parent who saved two records of one centre sees it once.
      saved: uniqueCentres(
        await overlayParentRank(
          await overlayQuality(
            saved
              .flatMap((r) => {
                try {
                  const d = mapDaycare(r);
                  return [
                    {
                      ...d,
                      spotsTotal: spotsTotal(d),
                      fromPrice: fromPrice(d),
                      distanceKm: 0,
                      trackStatus: parseTrackStatus(r.track_status),
                      callNote: String(r.call_note ?? ""),
                      tourNote: String(r.tour_note ?? ""),
                    },
                  ];
                } catch {
                  return [];
                }
              }),
          ),
          { distanceKnown: false, ageGroup: "any" },
        ),
      ),
      bookings: bookings.map((b) => ({
        id: b.id,
        daycareId: b.daycare_id,
        daycareName: b.name,
        daycareSlug: b.slug,
        childId: b.child_id,
        childName: b.child_name,
        startMonth: b.start_month,
        startDate: b.start_date,
        schedule: b.schedule,
        days: b.days,
        parentNote: parentGate.redact ? "" : b.parent_note,
        parentName: b.parent_name,
        conversationId: b.conversation_id,
        ageGroup: b.age_group,
        status: b.status,
        monthlyAmount: b.monthly_amount,
        createdAt: String(b.created_at),
        paymentStatus: b.payment_status,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        daycareId: p.daycare_id,
        daycareName: p.name,
        amount: p.amount,
        method: p.method,
        status: p.status,
        reference: p.reference,
        createdAt: String(p.created_at),
        invoiceId: p.invoice_id,
      })),
      centreMessages: sent[0]?.n ?? 0,
      upgradeCardDismissed: Boolean(profile[0]?.dismissed),
      shortlistShared: shortlistOwner !== context.userId,
      familyAccess: home.access,
      familyCanWrite: home.canWrite,
    };
  });

type ChildWrite = Omit<Child, "id">;

function childFields(data: ChildWrite) {
  return {
    name: data.name.trim(),
    preferredName: data.preferredName?.trim() || null,
    birthdate: data.birthdate,
    allergies: sealHealth(data.allergies?.trim() || null),
    epiPen: Boolean(data.epiPen),
    medicalNotes: sealHealth(data.medicalNotes?.trim() || null),
    medications: sealHealth(data.medications?.trim() || null),
    doctorName: sealHealth(data.doctorName?.trim() || null),
    doctorPhone: sealHealth(data.doctorPhone?.trim() || null),
    foodsLike: data.foodsLike?.trim() || null,
    foodsAvoid: data.foodsAvoid?.trim() || null,
    diet: data.diet?.trim() || null,
    likes: data.likes?.trim() || null,
    comfortItem: data.comfortItem?.trim() || null,
    napRoutine: data.napRoutine?.trim() || null,
    toilet: data.toilet || null,
    homeLanguage: data.homeLanguage?.trim() || null,
    soothes: data.soothes?.trim() || null,
    fears: data.fears?.trim() || null,
    emergencyName: sealHealth(data.emergencyName?.trim() || null),
    emergencyPhone: sealHealth(data.emergencyPhone?.trim() || null),
    pickupPeople: data.pickupPeople?.trim() || null,
    photoOk: Boolean(data.photoOk),
    sunscreenOk: data.sunscreenOk !== false,
    notes: sealHealth(data.notes?.trim() || null),
    immunizationStatus: data.immunizationStatus?.trim() || null,
    immunizationNote: sealHealth(data.immunizationNote?.trim() || null),
    homeAddress: data.homeAddress?.trim() || null,
  };
}

export const addChild = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: ChildWrite) => input)
  .handler(async ({ context, data }) => {
    const home = await familyWrite(context.userId);
    const sql = await getSql();
    const { assertChildFileWrite } = await import("@/lib/server/child-portfolio");
    await assertChildFileWrite(sql, context.userId, home);
    const id = nid("ch");
    const f = childFields({ ...emptyChild(), ...data });
    if (!f.name || !f.birthdate) throw new Error("Name and birthdate are required");
    const birthProblem = childBirthdateProblem(f.birthdate);
    if (birthProblem) throw new Error(childBirthdateMessage(birthProblem));
    await sql`
      insert into children (
        id, user_id, name, preferred_name, birthdate, allergies, epi_pen, medical_notes, medications,
        doctor_name, doctor_phone, foods_like, foods_avoid, diet, likes, comfort_item, nap_routine,
        toilet, home_language, soothes, fears, emergency_name, emergency_phone, pickup_people,
        photo_ok, sunscreen_ok, notes, immunization_status, immunization_note, home_address
      ) values (
        ${id}, ${home.dataUserId}, ${f.name}, ${f.preferredName}, ${f.birthdate}, ${f.allergies},
        ${f.epiPen}, ${f.medicalNotes}, ${f.medications}, ${f.doctorName}, ${f.doctorPhone},
        ${f.foodsLike}, ${f.foodsAvoid}, ${f.diet}, ${f.likes}, ${f.comfortItem}, ${f.napRoutine},
        ${f.toilet}, ${f.homeLanguage}, ${f.soothes}, ${f.fears}, ${f.emergencyName}, ${f.emergencyPhone},
        ${f.pickupPeople}, ${f.photoOk}, ${f.sunscreenOk}, ${f.notes},
        ${f.immunizationStatus}, ${f.immunizationNote}, ${f.homeAddress}
      )
    `;
    await logChildProfileAccess(sql, { childId: id, actorId: context.userId, action: "write" });
    return { id };
  });

export const updateChild = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: Child) => input)
  .handler(async ({ context, data }) => {
    const home = await familyWrite(context.userId);
    const sql = await getSql();
    const { assertChildFileWrite } = await import("@/lib/server/child-portfolio");
    await assertChildFileWrite(sql, context.userId, home);
    // A locked file was sent with care fields cleared; saving it would wipe the real ones.
    const { assertSensitiveFileAccess } = await import("@/lib/server/second-factor");
    await assertSensitiveFileAccess(context.userId, "parent");
    const previous = await sql<{ pickup_people: string | null }>`
      select pickup_people from children where id = ${data.id} and user_id = ${home.dataUserId} limit 1
    `;
    const f = childFields(data);
    if (!f.name || !f.birthdate) throw new Error("Name and birthdate are required");
    const birthProblem = childBirthdateProblem(f.birthdate);
    if (birthProblem) throw new Error(childBirthdateMessage(birthProblem));
    const beforePickup = (previous[0]?.pickup_people || "").trim();
    const afterPickup = (f.pickupPeople || "").trim();
    if (beforePickup !== afterPickup) {
      const { assertPersistentStepUp } = await import("./persistent-session.server");
      await assertPersistentStepUp(context.userId, "pickup_people");
    }
    const rows = await sql<{ id: string }>`
      update children set
        name = ${f.name},
        preferred_name = ${f.preferredName},
        birthdate = ${f.birthdate},
        allergies = ${f.allergies},
        epi_pen = ${f.epiPen},
        medical_notes = ${f.medicalNotes},
        medications = ${f.medications},
        doctor_name = ${f.doctorName},
        doctor_phone = ${f.doctorPhone},
        foods_like = ${f.foodsLike},
        foods_avoid = ${f.foodsAvoid},
        diet = ${f.diet},
        likes = ${f.likes},
        comfort_item = ${f.comfortItem},
        nap_routine = ${f.napRoutine},
        toilet = ${f.toilet},
        home_language = ${f.homeLanguage},
        soothes = ${f.soothes},
        fears = ${f.fears},
        emergency_name = ${f.emergencyName},
        emergency_phone = ${f.emergencyPhone},
        pickup_people = ${f.pickupPeople},
        photo_ok = ${f.photoOk},
        sunscreen_ok = ${f.sunscreenOk},
        notes = ${f.notes},
        immunization_status = ${f.immunizationStatus},
        immunization_note = ${f.immunizationNote},
        home_address = ${f.homeAddress}
      where id = ${data.id} and user_id = ${home.dataUserId}
      returning id
    `;
    if (!rows[0]) throw new Error("Child not found");
    await logChildProfileAccess(sql, { childId: rows[0].id, actorId: context.userId, action: "write" });
    if (beforePickup !== afterPickup) {
      const { notifyPickupChange } = await import("@/lib/server/coparent-email");
      await notifyPickupChange(sql, home.dataUserId, context.userId, rows[0].id).catch(() => undefined);
    }
    return { id: rows[0].id };
  });

export const deleteChild = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => input)
  .handler(async ({ context, data }) => {
    const id = String(data.id || "").trim();
    if (!id) throw new Error("Child not found");
    const { assertPersistentStepUp } = await import("./persistent-session.server");
    await assertPersistentStepUp(context.userId, "child_delete");
    const home = await familyWrite(context.userId);
    const sql = await getSql();
    await sql`
      update bookings set child_id = null
      where child_id = ${id} and user_id = ${home.dataUserId}
    `;
    const rows = await sql<{ id: string }>`
      delete from children
      where id = ${id} and user_id = ${home.dataUserId}
      returning id
    `;
    if (!rows[0]) throw new Error("Child not found");
    await logChildProfileAccess(sql, { childId: rows[0].id, actorId: context.userId, action: "delete" });
    return { id: rows[0].id };
  });

export const toggleSave = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => daycareId)
  .handler(async ({ context, data: daycareId }) => {
    const sql = await getSql();
    const listed = await catalogByIdGet(daycareId);
    if (isAdminOnlyListing(listed ?? { id: daycareId }) && !(await callerMayUseAdminOnlyListing())) {
      throw new Error("Listing not found");
    }
    if (listed) await upsertDaycare(sql, listed);
    const owner = await shortlistUserId(context.userId);
    const existing = await sql<{ user_id: string }>`
      select user_id from saved_daycares where user_id = ${owner} and daycare_id = ${daycareId}
    `;
    if (existing.length) {
      await sql`delete from saved_daycares where user_id = ${owner} and daycare_id = ${daycareId}`;
      return { saved: false };
    }
    await sql`insert into saved_daycares (user_id, daycare_id) values (${owner}, ${daycareId})`;
    return { saved: true };
  });

export const isSaved = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => daycareId)
  .handler(async ({ context, data: daycareId }) => {
    const sql = await getSql();
    const owner = await shortlistUserId(context.userId);
    const rows = await sql<{ n: number }>`
      select count(*)::int as n from saved_daycares
      where user_id = ${owner} and daycare_id = ${daycareId}
    `;
    return { saved: (rows[0]?.n ?? 0) > 0 };
  });

export const listSavedIds = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const owner = await shortlistUserId(context.userId);
    const rows = await sql<{ daycare_id: string }>`
      select daycare_id from saved_daycares where user_id = ${owner}
    `;
    return rows.map((r) => r.daycare_id);
  });

/** Insert-only save so a guest's pending intent never unsaves an existing row. */
export const saveDaycare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => daycareId)
  .handler(async ({ context, data: daycareId }) => {
    const sql = await getSql();
    const listed = await catalogByIdGet(daycareId);
    if (isAdminOnlyListing(listed ?? { id: daycareId }) && !(await callerMayUseAdminOnlyListing())) {
      throw new Error("Listing not found");
    }
    if (listed) await upsertDaycare(sql, listed);
    const owner = await shortlistUserId(context.userId);
    await sql`
      insert into saved_daycares (user_id, daycare_id)
      values (${owner}, ${daycareId})
      on conflict (user_id, daycare_id) do nothing
    `;
    return { saved: true as const };
  });

export const unsaveDaycare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => daycareId)
  .handler(async ({ context, data: daycareId }) => {
    const sql = await getSql();
    const owner = await shortlistUserId(context.userId);
    await sql`delete from saved_daycares where user_id = ${owner} and daycare_id = ${daycareId}`;
    return { saved: false as const };
  });

export const createBooking = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      childId: string | null;
      startMonth: string;
      schedule: Schedule;
      ageGroup: AgeGroup;
    } | undefined) => {
      if (!input?.daycareId) throw new ClientInputError();
      return input;
    },
  )
  .handler(async ({ context, data }) => {
    const { assertFacebookContactEmail } = await import("@/lib/server/facebook-contact");
    await assertFacebookContactEmail(context.userId);
    const { assertActionAllowed } = await import("@/lib/server/abuse-limit");
    await assertActionAllowed("spot_request", { userId: context.userId });
    const home = await familyWrite(context.userId);
    const homeId = home.dataUserId;
    const sql = await getSql();
    let childId: string | null = null;
    const requestedChildId = typeof data.childId === "string" ? data.childId.trim() : "";
    if (requestedChildId) {
      const owned = await sql<{ id: string }>`
        select id from children where id = ${requestedChildId} and user_id = ${homeId} limit 1
      `;
      if (!owned[0]) throw new Error("Child not found");
      childId = owned[0].id;
    }
    const { assertChatNotBlocked } = await import("@/lib/server/safety");
    await assertChatNotBlocked(sql, { senderId: homeId, parentUserId: homeId, daycareId: data.daycareId });
    const listed = await catalogByIdGet(data.daycareId);
    if (isAdminOnlyListing(listed ?? { id: data.daycareId }) && !(await callerMayUseAdminOnlyListing())) {
      throw new Error("Listing not found");
    }
    if (listed) await upsertDaycare(sql, listed);
    const rows = await sql<DaycareRow>`select * from daycares where id = ${data.daycareId} limit 1`;
    const row = rows[0];
    if (!row) throw new Error("Centre not found");
    const d = mapDaycare(row);
    const priceMap = {
      infant: d.infantMonthly,
      toddler: d.toddlerMonthly,
      preschool: d.preschoolMonthly,
    };
    let amount = priceMap[data.ageGroup] ?? fromPrice(d);
    if (data.schedule === "part") amount = d.partTimeMonthly ?? Math.round(amount * 0.6);
    const spots =
      data.ageGroup === "infant"
        ? d.spotsInfant
        : data.ageGroup === "toddler"
          ? d.spotsToddler
          : d.spotsPreschool;
    let status: BookingStatus = spots > 0 ? "accepted" : "waitlist";
    if (status === "accepted") {
      const { holdIncompleteBooking } = await import("@/lib/server/child-portfolio");
      if (await holdIncompleteBooking(sql, childId, d.province)) status = "requested";
    }
    const existingConvo = await sql<{ id: string }>`
      select id from conversations where user_id = ${homeId} and daycare_id = ${data.daycareId}
    `;
    if (!existingConvo[0]) {
      const gate = await centreCanAcceptInquiry(sql, data.daycareId);
      if (!gate.ok) throw new Error(gate.error);
    }
    const id = nid("bk");
    await sql`
      insert into bookings (
        id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount
      ) values (
        ${id}, ${homeId}, ${data.daycareId}, ${childId},
        ${data.startMonth}, ${data.schedule}, ${data.ageGroup}, ${status}, ${amount}
      )
    `;
    if (status === "accepted") {
      if (data.ageGroup === "infant") {
        await sql`update daycares set spots_infant = spots_infant - 1 where id = ${data.daycareId} and spots_infant > 0`;
      } else if (data.ageGroup === "toddler") {
        await sql`update daycares set spots_toddler = spots_toddler - 1 where id = ${data.daycareId} and spots_toddler > 0`;
      } else {
        await sql`update daycares set spots_preschool = spots_preschool - 1 where id = ${data.daycareId} and spots_preschool > 0`;
      }
    } else if (status === "waitlist") {
      await sql`update daycares set waitlist = waitlist + 1 where id = ${data.daycareId}`;
    }
    const convoId = nid("cv");
    await sql`
      insert into conversations (id, user_id, daycare_id)
      values (${convoId}, ${homeId}, ${data.daycareId})
      on conflict (user_id, daycare_id) do nothing
    `;
    const convos = await sql<{ id: string }>`
      select id from conversations where user_id = ${homeId} and daycare_id = ${data.daycareId}
    `;
    const cid = convos[0]?.id ?? convoId;
    const body =
      status === "accepted"
        ? `Enrolment request received for ${data.startMonth}. A spot is held: please pay the first-month deposit to confirm.`
        : status === "requested"
          ? `Enrolment request received for ${data.startMonth}. The daycare reviews it once the child file is complete.`
          : `We've added you to the waitlist for ${data.startMonth}. We'll message you when a spot opens.`;
    await sql`
      insert into messages (id, conversation_id, sender, body)
      values (${nid("msg")}, ${cid}, 'provider', ${sealMessageBody(body)})
    `;
    const { rememberCentreLead } = await import("@/lib/server/lead-intake-write");
    await rememberCentreLead(sql, {
      entry: status === "accepted" ? "booking_accepted" : status === "waitlist" ? "waitlist_join" : "enrol_now",
      daycareId: data.daycareId,
      parentUserId: homeId,
      childId,
      ageGroup: data.ageGroup,
      desiredStart: data.startMonth,
      schedule: data.schedule,
    });
    const actor = await lookupUser(context.userId);
    try {
      await notifyPlatform({
        kind: "enroll",
        title: "New enrolment",
        daycareName: d.name,
        address: d.address,
        city: d.city,
        province: d.province,
        slug: d.slug,
        actorName: actor.name,
        actorEmail: actor.email,
        detail: [`Start: ${data.startMonth}`, `Schedule: ${data.schedule}`].join("\n"),
      });
    } catch (err) {
      console.error("[kidease-mail] enrol notify failed", err);
    }
    const { captureServerProductEvent } = await import("@/lib/server/product-events");
    const { provinceCode } = await import("@/lib/product-events");
    void captureServerProductEvent(
      "enrolment_requested",
      { province: provinceCode(d.province), result: status === "accepted" ? "accepted" : "waitlist", source: "booking" },
      context.userId,
    );
    void captureServerProductEvent(
      "booking_created",
      { province: provinceCode(d.province), result: status, source: "booking" },
      context.userId,
    );
    return { id, status, amount, conversationId: cid };
  });

export const createSpotRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      childId?: string;
      childName: string;
      birthdate: string;
      startDate: string;
      schedule: Schedule;
      days?: string[];
      message?: string;
      parentName?: string;
      locale?: Locale;
      intakeEntry?: "enrol_now" | "assisted_enrol" | "application";
    } | undefined) => {
      if (!input?.daycareId) throw new ClientInputError();
      return input;
    },
  )
  .handler(async ({ context, data }) => {
    const { assertActionAllowed } = await import("@/lib/server/abuse-limit");
    await assertActionAllowed("spot_request", { userId: context.userId });
    const home = await familyWrite(context.userId);
    const homeId = home.dataUserId;
    const sql = await getSql();
    await ensureProfile(sql, context.userId);
    const { assertChatNotBlocked } = await import("@/lib/server/safety");
    await assertChatNotBlocked(sql, { senderId: homeId, parentUserId: homeId, daycareId: data.daycareId });
    const listed = await catalogByIdGet(data.daycareId);
    if (isAdminOnlyListing(listed ?? { id: data.daycareId }) && !(await callerMayUseAdminOnlyListing())) {
      throw new Error("Listing not found");
    }
    if (listed) await upsertDaycare(sql, listed);
    const rows = await sql<DaycareRow>`select * from daycares where id = ${data.daycareId} limit 1`;
    const row = rows[0];
    if (!row) throw new Error("Centre not found");
    const d = mapDaycare(row);

    const childName = data.childName.trim();
    if (!childName || !data.birthdate || !data.startDate) throw new Error("Missing details");
    const days = (data.days ?? []).filter(Boolean).join(",");
    const ageGroup = ageGroupFromMonths(monthsBetween(data.birthdate));
    const priceMap = {
      infant: d.infantMonthly,
      toddler: d.toddlerMonthly,
      preschool: d.preschoolMonthly,
    };
    let amount = priceMap[ageGroup] ?? fromPrice(d);
    if (data.schedule === "part") amount = d.partTimeMonthly ?? Math.round(amount * 0.6);

    let childId = data.childId?.trim() || "";
    if (childId) {
      const owned = await sql<{ id: string }>`
        select id from children where id = ${childId} and user_id = ${homeId} limit 1
      `;
      if (!owned[0]) childId = "";
    }
    if (!childId) {
      childId = nid("ch");
      await sql`
        insert into children (id, user_id, name, birthdate, notes)
        values (${childId}, ${homeId}, ${childName}, ${data.birthdate}, ${data.message?.trim() || null})
      `;
    } else {
      await sql`
        update children set name = ${childName}, birthdate = ${data.birthdate}
        where id = ${childId} and user_id = ${homeId}
      `;
    }

    const users = await sql<{ name: string }>`
      select name from "user" where id = ${context.userId} limit 1
    `;
    const parentName = (data.parentName ?? users[0]?.name ?? "A parent").trim() || "A parent";
    const locale = data.locale === "fr" ? "fr" : "en";
    const copy = {
      parentName,
      childName,
      age: formatAgeLabel(data.birthdate, locale),
      dob: data.birthdate,
      daycareName: d.name,
      start: formatStart(data.startDate, locale),
      schedule: scheduleLabel(data.schedule, days || null, locale),
      note: data.message?.trim() || null,
    };

    const existingConvo = await sql<{ id: string }>`
      select id from conversations where user_id = ${homeId} and daycare_id = ${data.daycareId}
    `;
    if (!existingConvo[0]) {
      const gate = await centreCanAcceptInquiry(sql, data.daycareId);
      if (!gate.ok) throw new Error(gate.error);
    }
    const convoId = nid("cv");
    await sql`
      insert into conversations (id, user_id, daycare_id)
      values (${convoId}, ${homeId}, ${data.daycareId})
      on conflict (user_id, daycare_id) do nothing
    `;
    const convos = await sql<{ id: string }>`
      select id from conversations where user_id = ${homeId} and daycare_id = ${data.daycareId}
    `;
    const cid = convos[0]?.id ?? convoId;

    const bookingId = nid("bk");
    const startMonth = data.startDate.slice(0, 7);
    await sql`
      insert into bookings (
        id, user_id, daycare_id, child_id, start_month, schedule, age_group, status, monthly_amount,
        parent_note, days, conversation_id, start_date, parent_name, share_consent_at
      ) values (
        ${bookingId}, ${homeId}, ${data.daycareId}, ${childId},
        ${startMonth}, ${data.schedule}, ${ageGroup}, ${"requested"}, ${amount},
        ${copy.note}, ${days || null}, ${cid}, ${data.startDate}, ${parentName}, now()
      )
    `;
    try {
      const { recordLeadRequest } = await import("@/lib/server/lead-requests");
      await recordLeadRequest(sql, {
        userId: homeId,
        daycareId: data.daycareId,
        kind: "spot_inquiry",
        message: copy.note,
        sourceKind: "booking",
        sourceId: bookingId,
        conversationId: cid,
        notify: false,
        entry: data.intakeEntry || "application",
        childId: childId || null,
        childLabel: childName,
        ageGroup,
        desiredStart: data.startDate,
        schedule: data.schedule,
      });
    } catch (err) {
      console.error("[kidease-lead] spot lead skipped", err);
    }
    {
      // KidEase's own CRM (form:spot). Also files a default-role parent.
      const { captureFormLead } = await import("@/lib/server/ghl-form-lead");
      await captureFormLead({ form: "spot", userId: context.userId, parentAction: true });
    }

    const notify = pushNewRequest(copy, locale);
    const systemBody = systemRequestMessage(copy, locale);
    const emailBody = `${emailSubjectNewRequest(copy, locale)}\n\n${emailBodyNewRequest(copy, locale)}`;
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${cid}, ${"system"}, ${sealMessageBody(systemBody)}, ${"system"})
    `;
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${cid}, ${"system"}, ${sealMessageBody(`${notify.title}\n${notify.body}`)}, ${"notify"})
    `;
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${nid("msg")}, ${cid}, ${"provider"}, ${sealMessageBody(centreAckMessage(copy, locale))}, ${"chat"})
    `;
    await sql`update conversations set last_at = now() where id = ${cid}`;

    const actor = await lookupUser(context.userId);
    try {
      await notifyPlatform({
        kind: "spot_request",
        daycareName: d.name,
        address: d.address,
        city: d.city,
        province: d.province,
        slug: d.slug,
        actorName: parentName || actor.name,
        actorEmail: actor.email,
        detail: [
          `Child: ${childName}`,
          `Start: ${data.startDate}`,
          `Schedule: ${data.schedule}`,
          data.message?.trim() ? `Message: ${data.message.trim()}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      });
    } catch (err) {
      console.error("[kidease-mail] spot request notify failed", err);
    }

    // Tier 2 (action needed): owner AND staff with the requests grant get the
    // bell (lead projection), an email and a push, each in their OWN language.
    try {
      const { listCentreRecipients } = await import("@/lib/server/thread-access");
      const { notifyThreadParty } = await import("@/lib/server/notify");
      const { dispatchCustomerAlert } = await import("@/lib/server/alert-dispatch");
      const people = await listCentreRecipients(sql, data.daycareId, {
        area: "requests",
        actorUserId: context.userId,
        actorEmail: actor.email,
      });
      const origin = process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://kidease.ca";
      await Promise.all(
        people.map(async (person) => {
          await notifyThreadParty({
            to: person.email,
            name: person.name,
            subject: emailSubjectNewRequest(copy, person.locale),
            preview: emailBodyNewRequest(copy, person.locale),
            threadUrl: `${origin}/inbox/${cid}?view=centre&detail=1`,
            daycareName: d.name,
          }).catch(() => undefined);
          if (person.userId) {
            await dispatchCustomerAlert({
              userId: person.userId,
              category: "enquiry",
              tier: 2,
              actorUserId: context.userId,
              locale: person.locale,
              vars: { name: d.name },
              href: `/inbox/${cid}?view=centre&detail=1`,
              dedupeKey: `enquiry:booking:${bookingId}:${person.userId}`,
              emailFallback: false,
            }).catch(() => undefined);
          }
        }),
      );
    } catch (err) {
      console.error("[kidease-lead] spot request centre notice skipped", err instanceof Error ? err.message : "failed");
    }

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

    void import("@/lib/server/product-events")
      .then(async (mod) => {
        const { provinceCode } = await import("@/lib/product-events");
        await mod.captureServerProductEvent(
          "booking_created",
          { province: provinceCode(d.province), result: "requested", source: "spot_request" },
          context.userId,
        );
      })
      .catch(() => undefined);

    return {
      id: bookingId,
      status: "requested" as const,
      amount,
      conversationId: cid,
      notify,
      emailPreview: emailBody,
    };
  });


export const listInbox = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { assertRuntimeSwitch } = await import("@/lib/runtime-switches");
    assertRuntimeSwitch("FEATURE_INBOX");
    const home = await familyHome(context.userId);
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      daycare_id: string;
      name: string;
      slug: string;
      photos: string;
      last_at: string;
      phone: string | null;
      status: BookingStatus | null;
    }>`
      select c.id, c.daycare_id, d.name, d.slug, d.photos, c.last_at, d.phone,
             (
               select b.status from bookings b
               where b.conversation_id = c.id or (b.user_id = c.user_id and b.daycare_id = c.daycare_id)
               order by b.created_at desc limit 1
             ) as status
      from conversations c join daycares d on d.id = c.daycare_id
      where c.user_id = ${home.dataUserId}
      order by c.last_at desc
    `;
    const viewAsHidden = viewAsActive();
    const out: Conversation[] = [];
    for (const r of rows) {
      const last = await sql<{ body: string }>`
        select body from messages where conversation_id = ${r.id} order by created_at desc limit 1
      `;
      out.push({
        id: r.id,
        daycareId: r.daycare_id,
        daycareName: r.name,
        daycareSlug: r.slug,
        photo: splitPhotoList(r.photos)[0] ?? "/photos/cottage.jpg",
        lastAt: String(r.last_at),
        lastBody: viewAsHidden ? "" : openMessageBody(last[0]?.body ?? ""),
        status: r.status,
        phone: r.phone,
      });
    }
    return out;
  });

export const getThread = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: string | { conversationId: string; markRead?: boolean }) => {
    if (typeof input === "string") return { conversationId: input, markRead: true };
    return {
      conversationId: String(input?.conversationId || "").trim(),
      markRead: input?.markRead !== false,
    };
  })
  .handler(async ({ context, data }) => {
    const conversationId = data.conversationId;
    const sql = await getSql();
    const { requireConversationRead, markConversationRead } = await import("@/lib/server/thread-access");
    const { listToursForConversation } = await import("@/lib/server/tours");
    let access;
    try {
      access = await requireConversationRead(sql, conversationId, context.userId);
    } catch {
      return null;
    }
    const conv = [access.conversation];
    if (data.markRead === false) {
      /* List and preview stay unread. */
    } else {
      await markConversationRead(sql, conversationId, context.userId);
    }
    if (!conv[0]) return null;
    const messages = await sql<{
      id: string;
      sender: "parent" | "provider" | "system";
      body: string;
      created_at: string;
      kind: "chat" | "system" | "notify" | "status" | "video_call" | "call_note";
    }>`
      select id, sender, body, created_at, kind from messages
      where conversation_id = ${conversationId} order by created_at
    `;
    // Admin "view as" is read-only and never shows message text. Admin reads a thread only
    // through the reported-thread path below, which is audit-logged.
    const viewAsHidden = viewAsActive();
    if (viewAsHidden) {
      /* No lazy seal and no bodies while viewing as someone. */
    } else if (access.role === "admin") {
      // Reported-thread path only (thread-access). Every opening leaves an audit row.
      const { recordAdminThreadOpen } = await import("@/lib/server/admin-thread-audit");
      try {
        await recordAdminThreadOpen(sql, {
          adminUserId: context.userId,
          conversationId,
          reportId: access.reportId ?? null,
          messageCount: messages.length,
        });
      } catch {
        return null;
      }
    } else if (access.role === "parent" || access.role === "centre") {
      // Lazy migration: rows written before MESSAGE_BODY_KEY was set are sealed on a participant read.
      for (const row of messageRowsToSeal(messages)) {
        await sql`
          update messages set body = ${row.sealed}
          where id = ${row.id} and conversation_id = ${conversationId} and body = ${row.plain}
        `.catch(() => undefined);
      }
    }
    // #1207: health on the booking (birth date, child file) only for a shared, enrolled child at a
    // centre where this login has the children view grant. The thread's own booking is preferred.
    const familyView = access.role === "parent";
    const healthCentres = familyView ? [] : await childHealthCentreIds(sql, context.userId);
    const booking = await sql.query<{
      id: string;
      daycare_id: string;
      status: BookingStatus;
      child_id: string | null;
      child_name: string | null;
      birthdate: string | null;
      start_date: string | null;
      start_month: string;
      schedule: Schedule;
      days: string | null;
      parent_note: string | null;
      parent_name: string | null;
      monthly_amount: number;
      payment_status: string | null;
      health_ok: boolean | number | string | null;
    }>(
      `select b.id, b.daycare_id, b.status, b.child_id, ch.name as child_name, ch.birthdate, b.start_date, b.start_month,
             b.schedule, b.days, b.parent_note, b.parent_name, b.monthly_amount,
             (select p.status from payments p where p.booking_id = b.id order by p.created_at desc limit 1) as payment_status,
             ${requestHealthSql("b", "$4", "$5")} as health_ok
      from bookings b
      left join children ch on ch.id = b.child_id
      where b.conversation_id = $1
         or (b.user_id = $2 and b.daycare_id = $3)
      order by case when b.conversation_id = $1 then 0 else 1 end, b.created_at desc
      limit 1`,
      [conversationId, conv[0].user_id, conv[0].daycare_id, healthCentres, REQUEST_HEALTH_STATUSES],
    );
    const b = booking[0];
    const childHealth = familyView || sqlFlag(b?.health_ok);
    // #1210: one email-code decision for this viewer; a locked view keeps name and birthday only.
    const { healthAccessDecision } = await import("@/lib/server/second-factor");
    const healthGate = await healthAccessDecision(context.userId, familyView ? "parent" : "provider");
    let child: Child | null = null;
    if (b?.child_id && familyView) {
      // #1208: the parent's own view is bound to the conversation's family and the co-parent lock.
      const kids = await sql<ChildRow>`
        select id, name, preferred_name, birthdate, allergies, epi_pen, medical_notes, medications,
               doctor_name, doctor_phone, foods_like, foods_avoid, diet, likes, comfort_item, nap_routine,
               toilet, home_language, soothes, fears, emergency_name, emergency_phone, pickup_people,
               photo_ok, sunscreen_ok, notes, immunization_status, immunization_note, home_address
        from children where id = ${b.child_id} and user_id = ${conv[0].user_id} limit 1
      `;
      if (kids[0]) {
        const { childrenForViewer } = await import("@/lib/server/child-portfolio");
        const revealed = mapChild(revealChildHealth(kids[0]));
        const shown = healthGate.redact ? hideChildCare(revealed) : revealed;
        const viewed = await childrenForViewer(sql, context.userId, await familyHome(context.userId), [shown]);
        child = viewed.children[0] ?? null;
      }
    } else if (b?.child_id && access.role === "centre" && childHealth) {
      // #1208/#1209: children view grant at this centre, enrolled, shared, the child belongs to this
      // family, and the provider second factor. Admin and every other role get no child file.
      const { loadCentreChildFiles, centreChildFileKey } = await import("@/lib/server/centre-child-file");
      const files = await loadCentreChildFiles(sql, context.userId, [
        { childId: b.child_id, daycareId: conv[0].daycare_id, parentUserId: conv[0].user_id, status: b.status },
      ]);
      child = files.get(centreChildFileKey(b.child_id, conv[0].daycare_id)) ?? null;
    }
    const actions = process.env.FEATURE_MESSAGE_ACTIONS === "1" && !viewAsHidden
      ? await import("@/lib/server/message-actions") : null;
    const actionRows = actions ? await actions.readMessageActions(sql, conversationId) : null;
    const locked = actions ? await actions.isMessageLocked(sql, conversationId) : false;
    const mapped: Message[] = messages.map((m) => {
      const action = actionRows?.get(m.id);
      const deleted = Boolean(action?.deleted_at);
      const own = action?.sender_user_id ? action.sender_user_id === context.userId
        : access.role === "parent" && m.sender === "parent" && conv[0].user_id === context.userId;
      return {
        id: m.id,
        sender: m.sender,
        body: viewAsHidden || deleted ? "" : openMessageBody(m.body),
        createdAt: new Date(m.created_at).toISOString(),
        kind: m.kind ?? "chat",
        ...(action && {
          deleted, edited: Boolean(action.edited_at), editCount: action.edit_count, own, locked,
          reactions: deleted ? [] : action.reactions.map(({ userId, emoji }) => ({ mine: userId === context.userId, emoji })),
        }),
      };
    });
    if (b && !mapped.some((m) => m.kind === "system" || m.sender === "system")) {
      const locale = "en" as const;
      const copy = {
        parentName: b.parent_name ?? "A parent",
        childName: b.child_name ?? "child",
        age: childHealth && b.birthdate ? formatAgeLabel(b.birthdate, locale) : "",
        daycareName: conv[0].name,
        start: formatStart(b.start_date ?? b.start_month, locale),
        schedule: scheduleLabel(b.schedule, b.days, locale),
        note: healthGate.redact ? null : b.parent_note,
      };
      const notify = pushNewRequest(copy, locale);
      mapped.unshift(
        {
          id: `${b.id}-sys`,
          sender: "system",
          body: systemRequestMessage(copy, locale),
          createdAt: String(messages[0]?.created_at ?? Date.now()),
          kind: "system",
        },
        {
          id: `${b.id}-push`,
          sender: "system",
          body: `${notify.title}\n${notify.body}`,
          createdAt: String(messages[0]?.created_at ?? Date.now()),
          kind: "notify",
        },
      );
    }
    const { homeThreadPlace } = await import("@/lib/server/home-address-privacy");
    const homePlace = await homeThreadPlace(sql, conv[0].daycare_id, context.userId, access.role);
    const { videoSurfaceEnabled } = await import("@/lib/channel-readiness");
    const { voiceCredentialsPresent } = await import("@/lib/voice");
    const { voiceCallsEnabled } = await import("@/lib/features");
    const { pairCallMatched } = await import("@/lib/server/call-match");
    // Matched pairs only (accepted tour / request / enrolment). Admin QA skips the match.
    const callsMatched =
      access.role === "admin" ||
      (await pairCallMatched(sql, {
        parentUserId: conv[0].user_id,
        daycareId: conv[0].daycare_id,
        conversationId,
      }));
    const zoneRows = await sql<{ timezone: string | null; province: string | null; city: string | null }>`
      select timezone, province, city from daycares where id = ${conv[0].daycare_id} limit 1
    `.catch(() => []);
    const { resolveListingTourTimezone } = await import("@/lib/tour-calendar");
    const timeZone = resolveListingTourTimezone(zoneRows[0]?.timezone, zoneRows[0]?.province);
    return {
      id: conv[0].id,
      videoSurfaceEnabled: videoSurfaceEnabled(),
      voiceReady: voiceCallsEnabled() && voiceCredentialsPresent(),
      callsMatched,
      viewerRole: access.role,
      daycareId: conv[0].daycare_id,
      daycareName: conv[0].name,
      daycareSlug: conv[0].slug,
      daycareCity: zoneRows[0]?.city ?? "",
      photo: splitPhotoList(conv[0].photos)[0] ?? "/photos/cottage.jpg",
      phone: conv[0].phone,
      homePlace,
      isParent: conv[0].user_id === context.userId,
      booking: b
        ? {
            id: b.id,
            status: b.status,
            childName: b.child_name,
            birthdate: childHealth ? b.birthdate : null,
            startDate: b.start_date,
            startMonth: b.start_month,
            schedule: b.schedule,
            days: b.days,
            parentNote: healthGate.redact ? "" : b.parent_note,
            parentName: b.parent_name,
            monthlyAmount: b.monthly_amount,
            paymentStatus: b.payment_status,
            daycareId: conv[0].daycare_id,
          }
        : null,
      child,
      messages: mapped,
      tours: await listToursForConversation(sql, conversationId),
      canWrite: access.canWrite,
      timeZone,
    };
  });

export const openConversation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => daycareId)
  .handler(async ({ context, data: daycareId }) => {
    const { assertFacebookContactEmail } = await import("@/lib/server/facebook-contact");
    await assertFacebookContactEmail(context.userId);
    const home = await familyWrite(context.userId);
    const sql = await getSql();
    const listed = await catalogByIdGet(daycareId);
    if (isAdminOnlyListing(listed ?? { id: daycareId }) && !(await callerMayUseAdminOnlyListing())) {
      throw new Error("Listing not found");
    }
    if (listed) await upsertDaycare(sql, listed);
    const existing = await sql<{ id: string }>`
      select id from conversations where user_id = ${home.dataUserId} and daycare_id = ${daycareId}
    `;
    if (existing[0]) return { id: existing[0].id };
    const gate = await centreCanAcceptInquiry(sql, daycareId);
    if (!gate.ok) throw new Error(gate.error);
    const id = nid("cv");
    await sql`insert into conversations (id, user_id, daycare_id) values (${id}, ${home.dataUserId}, ${daycareId})`;
    const { rememberCentreLead } = await import("@/lib/server/lead-intake-write");
    await rememberCentreLead(sql, {
      entry: "listing_message",
      daycareId,
      parentUserId: home.dataUserId,
    });
    return { id };
  });

export const updateRequestStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { bookingId: string; status: BookingStatus }) => input)
  .handler(async ({ context, data }) => {
    if (!providerMaySetBookingStatus(data.status)) throw new Error("Invalid status");
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      user_id: string;
      daycare_id: string;
      status: BookingStatus;
      age_group: AgeGroup;
      conversation_id: string | null;
      start_date: string | null;
      start_month: string;
      schedule: Schedule;
      days: string | null;
      parent_name: string | null;
      child_name: string | null;
      birthdate: string | null;
      daycare_name: string;
      child_id: string | null;
      province: string | null;
    }>`
      select b.id, b.user_id, b.daycare_id, b.child_id, b.status, b.age_group, b.conversation_id,
             b.start_date, b.start_month, b.schedule, b.days, b.parent_name,
             ch.name as child_name, ch.birthdate, d.name as daycare_name, d.province as province
      from bookings b
      join daycares d on d.id = b.daycare_id
      left join children ch on ch.id = b.child_id
      where b.id = ${data.bookingId}
      limit 1
    `;
    const b = rows[0];
    if (!b) throw new Error(accessDeniedMessage("request"));
    const owned = await canCentreWriteLeadsFor(sql, context.userId, b.daycare_id);
    const admin = await resolveAdminAccess(context.userId)
      .then((a) => a.ok)
      .catch(() => false);
    if (
      !canUpdateBookingStatus({
        daycareId: b.daycare_id,
        ownedDaycareIds: owned ? [b.daycare_id] : [],
        role: admin ? "admin" : "parent",
      })
    ) {
      throw new Error(accessDeniedMessage("request"));
    }
    if (data.status === "accepted") {
      const { assertEnrolmentApproval } = await import("@/lib/server/child-portfolio");
      await assertEnrolmentApproval(sql, {
        child_id: b.child_id,
        daycare_id: b.daycare_id,
        user_id: b.user_id,
        province: b.province || "",
      });
    }
    let cid = b.conversation_id;
    if (!cid) {
      const existing = await sql<{ id: string }>`
        select id from conversations where user_id = ${b.user_id} and daycare_id = ${b.daycare_id}
      `;
      cid = existing[0]?.id ?? null;
    }
    const transition = await claimRequestStatusTransition(sql, b.id, data.status);
    if (!transition) return { ok: true as const, status: data.status, conversationId: cid };
    const prev = transition.previousStatus;
    if (data.status === "accepted" || data.status === "waitlist") {
      const { rememberCentreLead } = await import("@/lib/server/lead-intake-write");
      await rememberCentreLead(sql, {
        entry: data.status === "accepted" ? "booking_accepted" : "waitlist_join",
        daycareId: b.daycare_id,
        parentUserId: b.user_id,
        childId: b.child_id,
        childLabel: b.child_name,
        ageGroup: b.age_group,
        desiredStart: b.start_date || b.start_month,
        schedule: b.schedule,
      });
    }

    if (data.status === "waitlist" && prev !== "waitlist") {
      await sql`update daycares set waitlist = waitlist + 1 where id = ${b.daycare_id}`;
    }
    if (data.status === "accepted" && prev !== "accepted" && prev !== "active") {
      if (b.age_group === "infant") {
        await sql`update daycares set spots_infant = spots_infant - 1 where id = ${b.daycare_id} and spots_infant > 0`;
      } else if (b.age_group === "toddler") {
        await sql`update daycares set spots_toddler = spots_toddler - 1 where id = ${b.daycare_id} and spots_toddler > 0`;
      } else {
        await sql`update daycares set spots_preschool = spots_preschool - 1 where id = ${b.daycare_id} and spots_preschool > 0`;
      }
    }

    if (cid) {
      const { syncToursFromBooking } = await import("@/lib/server/tours");
      await syncToursFromBooking(sql, cid, data.status).catch(() => undefined);
    }
    if (cid) {
      const locale = "en" as const;
      const copy = {
        parentName: b.parent_name ?? "Parent",
        childName: b.child_name ?? "your child",
        age: b.birthdate ? formatAgeLabel(b.birthdate, locale) : "",
        daycareName: b.daycare_name,
        start: formatStart(b.start_date ?? b.start_month, locale),
        schedule: scheduleLabel(b.schedule, b.days, locale),
      };
      const body = statusUpdateMessage(
        data.status as "under_review" | "accepted" | "waitlist" | "declined",
        copy,
        locale,
      );
      await sql`
        insert into messages (id, conversation_id, sender, body, kind)
        values (${nid("msg")}, ${cid}, ${"system"}, ${sealMessageBody(body)}, ${"status"})
      `;
      await sql`update conversations set last_at = now() where id = ${cid}`;
    }
    if (prev !== data.status) {
      // Keep the parent's request card and bell in step with the owner's one-tap answer.
      const { syncBookingLeadStatus } = await import("@/lib/server/pipeline-sync");
      await syncBookingLeadStatus(sql, b.id, data.status, context.userId).catch(() => undefined);
    }
    if (prev !== data.status) {
      const { notifyWaitlistStatusChange } = await import("@/lib/server/waitlist-tracker");
      await notifyWaitlistStatusChange({
        userId: b.user_id,
        bookingId: b.id,
        daycareName: b.daycare_name,
        status: data.status,
      }).catch(() => undefined);
    }
    return { ok: true as const, status: data.status, conversationId: cid };
  });

export const createPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: { bookingId: string; method: PayMethod; locale?: Locale }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      daycare_id: string;
      monthly_amount: number;
      status: string;
    }>`
      select id, daycare_id, monthly_amount, status from bookings
      where id = ${data.bookingId} and user_id = ${context.userId}
    `;
    const b = rows[0];
    if (!b) throw new Error("Booking not found");
    if (canParentMarkBookingPaid()) {
      throw new Error(BOOKING_CARD_PAY_DISABLED);
    }
    const status = bookingPayInsertStatus(data.method);
    if (b.status !== "accepted") {
      throw new Error("Payment is available after the daycare approves your request.");
    }
    const existing = await sql<{ id: string; status: string; reference: string | null; amount: number }>`
      select id, status, reference, amount from payments
      where booking_id = ${b.id} and user_id = ${context.userId} and status in ('paid','pending','pending_review')
      order by created_at desc limit 1
    `;
    if (existing[0]?.status === "paid") {
      return { id: existing[0].id, status: existing[0].status, reference: existing[0].reference, amount: existing[0].amount };
    }
    if (existing[0] && existing[0].status !== "paid") {
      return { id: existing[0].id, status: existing[0].status, reference: existing[0].reference, amount: existing[0].amount };
    }
    const id = nid("pay");
    const reference = `KE-${id.slice(-8).toUpperCase()}`;
    await sql`
      insert into payments (id, user_id, booking_id, daycare_id, amount, method, status, reference)
      values (${id}, ${context.userId}, ${b.id}, ${b.daycare_id}, ${b.monthly_amount}, ${data.method}, ${status}, ${reference})
    `;
    const actor = await lookupUser(context.userId);
    void notifyPlatform({
      kind: "payment",
      daycareName: b.daycare_id,
      actorName: actor.name,
      actorEmail: actor.email,
      detail: `Interac pending review · $${b.monthly_amount} · ${reference}`,
    });
    return { id, status, reference, amount: b.monthly_amount };
  });

export const confirmInterac = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { paymentId: string; locale?: Locale } | string) =>
    typeof input === "string" ? { paymentId: input } : input,
  )
  .handler(async ({ context, data }) => {
    const paymentId = data.paymentId;
    const sql = await getSql();
    const rows = await sql<{ booking_id: string | null }>`
      select booking_id from payments where id = ${paymentId} and user_id = ${context.userId}
    `;
    if (!rows[0]) throw new Error("Payment not found");
    if (canParentMarkBookingPaid()) {
      throw new Error(INTERAC_SELF_CONFIRM_DISABLED);
    }
    await sql`
      update payments set status = 'pending_review'
      where id = ${paymentId} and user_id = ${context.userId} and status <> 'paid'
    `;
    const actor = await lookupUser(context.userId);
    void notifyPlatform({
      kind: "payment",
      actorName: actor.name,
      actorEmail: actor.email,
      detail: `Interac awaiting staff · payment ${paymentId}`,
    });
    return { ok: true as const, status: "pending_review" as const };
  });

export const getMyRole = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const session = await resolveSessionDesks(context.userId);
    return {
      role: session.role,
      desks: session.desks,
      email: session.email,
      home: session.home,
      unread: session.unreadFamily ?? session.unread,
      unreadFamily: session.unreadFamily ?? session.unread,
      unreadCentre: session.unreadCentre ?? 0,
      notificationUnread: session.notificationUnread,
      stripeLive: session.stripeLive,
      ledgerLabel: session.ledgerLabel,
      providerSubscriptions: session.providerSubscriptions,
      showPayCtas: session.showPayCtas,
    };
  });

export const setRole = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((role: "parent" | "provider") => role)
  .handler(async ({ context, data: role }) => {
    const { isViewAsReadOnly } = await import("@/lib/view-as-public");
    const written = await writeProfileRole(context.userId, role);
    // Remembered-role boot must not file daycare intake on the person being viewed.
    if (isViewAsReadOnly()) return { role: written.role };
    if (written.role === "provider") {
      await ensureCrmIntake(context.userId, "provider");
    } else if (written.role === "parent") {
      // A new profile already defaults to parent, so previous is often "parent"
      // here. File it anyway: crm_signup_at stops a second filing, and the admin
      // notice and user mail are once-only, so a later sign-in sends nothing again.
      // Only a real switch to parent skips the "owns a centre" check.
      await ensureCrmIntake(context.userId, "parent", {
        explicitParent: written.previous !== "parent",
        parentAction: true,
      });
    }
    return { role: written.role };
  });

async function overlayClaimLicensePhotos(sql: Awaited<ReturnType<typeof getSql>>, rows: DaycareRow[]) {
  const missing = rows.filter((row) => !(row.license_photo || "").trim()).map((row) => row.id);
  if (!missing.length) return rows;
  const claims = await sql
    .query<{ daycare_id: string; license_photo: string }>(
      `select distinct on (daycare_id) daycare_id, license_photo
       from listing_claims
       where daycare_id = any($1::text[])
         and license_photo is not null
         and btrim(license_photo) <> ''
       order by daycare_id, created_at desc nulls last`,
      [missing],
    )
    .catch(() => [] as Array<{ daycare_id: string; license_photo: string }>);
  if (!claims.length) return rows;
  const byId = new Map(claims.map((claim) => [claim.daycare_id, claim.license_photo]));
  return rows.map((row) => {
    if ((row.license_photo || "").trim()) return row;
    const photo = byId.get(row.id);
    return photo ? { ...row, license_photo: photo } : row;
  });
}

/** Newest threads returned with the desk read. No screen lists more; it was unbounded. */
const PROVIDER_INBOX_LIMIT = 80;

export const getProvider = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await ensureSeed(sql);
    // Dec 4: this read ran about 25 queries one after another (five per centre
    // for the stat tiles), and the /provider server render waits on it. The
    // reads below that do not need each other now run side by side, and the
    // stat tiles are three grouped queries for all centres together.
    const { healthAccessDecision } = await import("@/lib/server/second-factor");
    const [accessIds, entitlements, viewer, healthCentres, upgradeRows, healthGate] = await Promise.all([
      listAccessibleDaycareIds(sql, context.userId),
      loadProfileEntitlements(sql, context.userId),
      lookupUser(context.userId),
      // #1207: birth date only for a shared, enrolled child at a centre with the children grant.
      childHealthCentreIds(sql, context.userId),
      sql<{ dismissed: boolean | null }>`
        select upgrade_card_dismissed_at is not null as dismissed
        from profiles where user_id = ${context.userId} limit 1
      `,
      // #1210: past the email-code grace, every care field on the row (and the request note) is cleared.
      healthAccessDecision(context.userId, "provider"),
    ]);
    const since = analyticsSinceDate(entitlements.analyticsDays);
    const weekSince = analyticsSinceDate(7);
    // Centres this login may open: owner rows plus active memberships (the same
    // rule as the old per-row exists checks), so each query can use its daycare_id index.
    const loadListings = async () => {
      if (!accessIds.length) return [];
      const ownedRows = await sql.query<DaycareRow>(`select d.* from daycares d where d.id = any($1::text[])`, [accessIds]);
      const owned = await overlayClaimLicensePhotos(sql, ownedRows);
      const demoIds = new Set(
        owned.filter((row) => Number((row as DaycareRow & { is_demo?: number | null }).is_demo) === 1).map((row) => row.id),
      );
      return (await overlayDemandSnapshots(await overlayFeaturedCity(await overlayQuality(owned.map(mapDaycare))))).filter((d) =>
        providerDeskListingVisible({ ...d, isDemo: demoIds.has(d.id) }, {
          ownedByViewer: true,
          viewerEmail: viewer.email,
        }),
      );
    };
    const loadInbox = async () => {
      if (!accessIds.length) return [];
      return sql.query<{
        id: string;
        user_id: string;
        daycare_id: string;
        name: string;
        last_at: string;
      }>(
        `select c.id, c.user_id, c.daycare_id, d.name, c.last_at
         from conversations c
         join daycares d on d.id = c.daycare_id
         where c.daycare_id = any($1::text[])
         order by c.last_at desc
         limit ${PROVIDER_INBOX_LIMIT}`,
        [accessIds],
      );
    };
    const loadRequests = async () => {
      if (!accessIds.length) return [];
      return sql.query<{
        id: string;
        daycare_id: string;
        daycare_name: string;
        slug: string;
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
        child_id: string | null;
        user_id: string | null;
        payment_status: string | null;
        health_ok: boolean | number | string | null;
      }>(
        `select b.id, b.daycare_id, d.name as daycare_name, d.slug, ch.name as child_name, ch.birthdate,
               b.child_id, b.user_id,
               b.start_month, b.start_date, b.schedule, b.days, b.parent_note, b.parent_name,
               b.conversation_id, b.age_group, b.status, b.monthly_amount, b.created_at,
               (select p.status from payments p where p.booking_id = b.id order by p.created_at desc limit 1) as payment_status,
               ${requestHealthSql("b", "$2", "$3")} as health_ok
        from bookings b
        join daycares d on d.id = b.daycare_id
        left join children ch on ch.id = b.child_id
        where b.daycare_id = any($1::text[])
        order by b.created_at desc
        limit 40`,
        [accessIds, healthCentres, REQUEST_HEALTH_STATUSES],
      );
    };
    const [listings, inbox, requests] = await Promise.all([loadListings(), loadInbox(), loadRequests()]);
    const listingIds = listings.map((d) => d.id);
    // #1208/#1209: allergies and EpiPen come only from a child file this login may open.
    const { loadCentreChildFiles, centreChildFileKey } = await import("@/lib/server/centre-child-file");
    const [statRows, inquiryCounts, files] = await Promise.all([
      loadProviderStatRows(sql, listingIds, since, weekSince),
      Promise.all(listingIds.map((id) => countCentreInquiriesThisMonth(sql, id))),
      loadCentreChildFiles(
        sql,
        context.userId,
        requests
          .filter((b) => sqlFlag(b.health_ok))
          .map((b) => ({ childId: b.child_id, daycareId: b.daycare_id, parentUserId: b.user_id, status: b.status })),
      ),
    ]);
    const stats = listings.map((d) => {
      const row = statRows.get(d.id);
      return {
        daycareId: d.id,
        views: row?.views ?? 0,
        inquiries: row?.inquiries ?? 0,
        requests: row?.requests ?? 0,
        weekViews: row?.weekViews ?? 0,
        weekRequests: row?.weekRequests ?? 0,
        demand: d.demand,
      };
    });
    const inquiryUsed = inquiryCounts.reduce((sum, n) => sum + n, 0);
    const fileFor = (b: { child_id: string | null; daycare_id: string }) =>
      b.child_id ? files.get(centreChildFileKey(b.child_id, b.daycare_id)) : undefined;
    return {
      /** The account this read is for (the desk checks it before using a server-render copy). */
      viewerId: context.userId,
      listings,
      stats,
      subscription: {
        selectedPlan: entitlements.selectedPlan,
        entitledPlan: entitlements.entitledPlan,
        stripeLive: entitlements.stripeLive,
        paid: entitlements.paid,
        analyticsDays: entitlements.analyticsDays,
        orgDashboard: entitlements.orgDashboard,
        unlimitedInquiries: entitlements.unlimitedInquiries,
        featuredCity: entitlements.featuredCity,
        inquiryCap: entitlements.inquiryCap,
        inquiryUsed,
        siteCount: listings.length,
      },
      upgradeCardDismissed: Boolean(upgradeRows[0]?.dismissed),
      inbox,
      requests: requests.map((b) => {
        const row = {
          id: b.id,
          daycareId: b.daycare_id,
          daycareName: b.daycare_name,
          daycareSlug: b.slug,
          childId: null,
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
          birthdate: sqlFlag(b.health_ok) ? b.birthdate : null,
          allergies: fileFor(b)?.allergies ?? "",
          epiPen: fileFor(b)?.epiPen === true,
        };
        return healthGate.redact ? hideHealthText(row) : row;
      }),
    };
  });

function resolveListingProvince(chosen: string | null | undefined, postal: string | null | undefined): string {
  const explicit = String(chosen || "").trim().toUpperCase();
  if (isCanadianProvinceCode(explicit)) return explicit;
  const fromPostal = provinceFromPostalCode(postal);
  if (fromPostal) return fromPostal;
  throw new Error("Choose a Canadian province.");
}

export const createListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      name: string;
      address: string;
      city: string;
      province?: string;
      postalCode: string;
      licenseNumber: string;
      infantMonthly: number;
      toddlerMonthly: number;
      preschoolMonthly: number;
      storefront?: string;
      staffLanguages?: string[];
      culturalPrograms?: string[];
      culturalTeamNote?: string | null;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertListingOperator(sql, context.userId, "Only the centre owner can add a listing.");
    try {
      await assertNewListingAllowed({
        userId: context.userId,
        name: data.name,
        address: data.address,
        city: data.city,
        province: resolveListingProvince(data.province, data.postalCode),
        postalCode: data.postalCode,
        licenseNumber: data.licenseNumber,
      });
    } catch (err) {
      const duplicate = resolveCreateListingDuplicate(err);
      if (duplicate) {
        return { ok: false as const, message: DUPLICATE_LISTING_MESSAGE };
      }
      throw err;
    }
    const province = resolveListingProvince(data.province, data.postalCode);
    const pin = provincePin(province);
    const id = nid("d");
    const slug = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) + "-" + id.slice(-4);
    const actor = await lookupUser(context.userId);
    const visibilityWrite = listingVisibilityForOwners(
      {
        id,
        slug,
        name: data.name,
        licenseNumber: data.licenseNumber,
        address: data.address,
      },
      [actor.email],
    );
    const { prepareListingUploadPhoto } = await import("@/lib/server/polish-listing-photo");
    const storefront = await prepareListingUploadPhoto(data.storefront);
    // No starter photos: a new centre has none of its own until it uploads them. The listing
    // and the desk show a KidEase picture meanwhile, without saving it (Kyle, 5 Dec 2026).
    const photos = applyStorefrontPhoto("", storefront);
    const photoAt =
      storefront && isRealListingPhoto(storefront) && !isStockListingPhoto(storefront)
        ? new Date().toISOString()
        : null;
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, phone, hours, hours_fr,
        age_min_months, age_max_months, infant_monthly, toddler_monthly, preschool_monthly,
        part_time_monthly, spots_infant, spots_toddler, spots_preschool, waitlist,
        rating_x10, review_count, license_number, languages, amenities, photos, verified, claim_status,
        last_photo_updated_at, visibility, is_test
      ) values (
        ${id}, ${slug}, ${data.name}, ${data.name},
        ${"Newly listed licensed centre."}, ${"Nouveau centre permis."},
        ${"This centre was listed by a provider on KidEase. Update the description from the provider dashboard."},
        ${"Ce centre a été inscrit par un fournisseur. Mettez à jour la description."},
        ${data.address}, ${data.city}, ${province}, ${data.postalCode},
        ${pin.lat}, ${pin.lng}, ${null},
        ${"7:30 a.m. – 5:30 p.m., Monday to Friday"},
        ${"7 h 30 – 17 h 30, du lundi au vendredi"},
        ${6}, ${72}, ${data.infantMonthly}, ${data.toddlerMonthly}, ${data.preschoolMonthly},
        ${Math.round(data.toddlerMonthly * 0.6)}, 2, 2, 2, 0, 40, 0,
          ${data.licenseNumber}, ${"en"}, ${"meals,inclusive"},
          ${photos}, 0, ${"waiting"}, ${photoAt}, ${visibilityWrite.visibility}, ${visibilityWrite.isTest}
      )
    `.catch(async () => {
      await sql`
        insert into daycares (
          id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
          address, city, province, postal_code, lat, lng, phone, hours, hours_fr,
          age_min_months, age_max_months, infant_monthly, toddler_monthly, preschool_monthly,
          part_time_monthly, spots_infant, spots_toddler, spots_preschool, waitlist,
          rating_x10, review_count, license_number, languages, amenities, photos, verified, claim_status,
          visibility, is_test
        ) values (
          ${id}, ${slug}, ${data.name}, ${data.name},
          ${"Newly listed licensed centre."}, ${"Nouveau centre permis."},
          ${"This centre was listed by a provider on KidEase. Update the description from the provider dashboard."},
          ${"Ce centre a été inscrit par un fournisseur. Mettez à jour la description."},
          ${data.address}, ${data.city}, ${province}, ${data.postalCode},
          ${pin.lat}, ${pin.lng}, ${null},
          ${"7:30 a.m. – 5:30 p.m., Monday to Friday"},
          ${"7 h 30 – 17 h 30, du lundi au vendredi"},
          ${6}, ${72}, ${data.infantMonthly}, ${data.toddlerMonthly}, ${data.preschoolMonthly},
          ${Math.round(data.toddlerMonthly * 0.6)}, 2, 2, 2, 0, 40, 0,
          ${data.licenseNumber}, ${"en"}, ${"meals,inclusive"},
          ${photos}, 0, ${"waiting"}, ${visibilityWrite.visibility}, ${visibilityWrite.isTest}
        )
      `;
    });
    if (visibilityWrite.isTest) {
      await sql`
        update daycares
        set visibility = ${visibilityWrite.visibility}, is_test = ${visibilityWrite.isTest}
        where id = ${id}
      `.catch(() => undefined);
    }
    const culture = cultureFieldsToSql({
      staffLanguages: data.staffLanguages,
      culturalPrograms: data.culturalPrograms,
      culturalTeamNote: data.culturalTeamNote,
    });
    await sql`
      update daycares set
        staff_languages = ${culture.staffLanguagesJson}::jsonb,
        cultural_programs = ${culture.culturalProgramsJson}::jsonb,
        cultural_team_note = ${culture.culturalTeamNote}
      where id = ${id}
    `.catch(() => undefined);
    await sql`insert into provider_daycares (user_id, daycare_id) values (${context.userId}, ${id})`;
    await ensureOwnerMembership(sql, context.userId, id);
    await enqueueProviderCreatedListing(sql, {
      daycareId: id,
      userId: context.userId,
      daycareName: data.name,
    });
    if (data.storefront && isRealListingPhoto(data.storefront) && !isStockListingPhoto(data.storefront)) {
      await sql`update daycares set last_photo_updated_at = now() where id = ${id}`.catch(() => undefined);
    }
    await writeProfileRole(context.userId, "provider");
    const providerIntake = await ensureCrmIntake(context.userId, "provider", {
      company: data.name,
      testListing: visibilityWrite.isTest === 1,
      name: actor.name,
      email: actor.email,
      phone: actor.phone,
    });
    if (!providerIntake) {
      try {
        const { captureSignupIntakeFromUser } = await import("@/lib/server/ghl-intake");
        await captureSignupIntakeFromUser({
          userId: context.userId,
          role: "provider",
          trigger: "provider_signup",
          company: data.name,
          name: actor.name,
          email: actor.email,
          phone: actor.phone,
          testListing: visibilityWrite.isTest === 1,
        });
      } catch (err) {
        console.error("[kidease-ghl] listing intake failed", err);
      }
    }
    try {
      await notifyProviderJoined({
        kind: "listing",
        daycareName: data.name,
        address: data.address,
        city: data.city,
        province,
        slug,
        providerName: actor.name,
        providerEmail: actor.email,
      });
    } catch (err) {
      console.error("[kidease-mail] listing notify failed", err);
    }
    return { ok: true as const, id, slug };
  });

export const updateCapacity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      spotsInfant: number;
      spotsToddler: number;
      spotsPreschool: number;
      infantMonthly: number;
      toddlerMonthly: number;
      preschoolMonthly: number;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const role = await loadCentreRole(sql, context.userId, data.daycareId);
    if (!centreCanMutateVacancies(role)) {
      assertCanMutateListing([], data.daycareId);
    }
    const before = await sql<{
      spots_infant: number;
      spots_toddler: number;
      spots_preschool: number;
      infant_monthly: number | null;
      toddler_monthly: number | null;
      preschool_monthly: number | null;
      last_vacancy_updated_at: string | Date | null;
    }>`
      select spots_infant, spots_toddler, spots_preschool, infant_monthly, toddler_monthly, preschool_monthly,
        last_vacancy_updated_at
      from daycares
      where id = ${data.daycareId}
      limit 1
    `;
    const prevTotal =
      (Number(before[0]?.spots_infant) || 0) +
      (Number(before[0]?.spots_toddler) || 0) +
      (Number(before[0]?.spots_preschool) || 0);
    const nextTotal = data.spotsInfant + data.spotsToddler + data.spotsPreschool;
    const spotsOpened = nextTotal > prevTotal;
    await sql`
      update daycares set
        spots_infant = ${data.spotsInfant},
        spots_toddler = ${data.spotsToddler},
        spots_preschool = ${data.spotsPreschool},
        infant_monthly = ${data.infantMonthly},
        toddler_monthly = ${data.toddlerMonthly},
        preschool_monthly = ${data.preschoolMonthly},
        last_vacancy_updated_at = case
          when ${spotsOpened} then now()
          else last_vacancy_updated_at
        end,
        open_spots_hidden_at = null
      where id = ${data.daycareId}
    `;
    const previousAt = before[0]?.last_vacancy_updated_at;
    void import("@/lib/server/vacancy-history")
      .then((mod) =>
        mod.recordVacancyEvent({
          daycareId: data.daycareId,
          source: "edit",
          before: {
            infant: before[0]?.spots_infant ?? null,
            toddler: before[0]?.spots_toddler ?? null,
            preschool: before[0]?.spots_preschool ?? null,
          },
          previousUpdatedAt: previousAt instanceof Date ? previousAt.toISOString() : previousAt ?? null,
        }),
      )
      .catch(() => undefined);
    void import("@/lib/server/alert-fanout")
      .then((mod) =>
        mod.notifySavedListingChange({
          daycareId: data.daycareId,
          before: {
            infantMonthly: Number(before[0]?.infant_monthly) || 0,
            toddlerMonthly: Number(before[0]?.toddler_monthly) || 0,
            preschoolMonthly: Number(before[0]?.preschool_monthly) || 0,
            partTimeMonthly: 0,
            ageMinMonths: 0,
            ageMaxMonths: 0,
            hours: "",
            scheduleKey: "",
          },
          after: {
            infantMonthly: data.infantMonthly,
            toddlerMonthly: data.toddlerMonthly,
            preschoolMonthly: data.preschoolMonthly,
            partTimeMonthly: 0,
            ageMinMonths: 0,
            ageMaxMonths: 0,
            hours: "",
            scheduleKey: "",
          },
        }),
      )
      .catch(() => undefined);
    if (nextTotal > prevTotal) {
      void import("@/lib/server/alert-fanout")
        .then((mod) =>
          mod.notifySavedSpotOpened({
            daycareId: data.daycareId,
            before: {
              infant: Number(before[0]?.spots_infant) || 0,
              toddler: Number(before[0]?.spots_toddler) || 0,
              preschool: Number(before[0]?.spots_preschool) || 0,
            },
            after: {
              infant: data.spotsInfant,
              toddler: data.spotsToddler,
              preschool: data.spotsPreschool,
            },
          }),
        )
        .catch(() => undefined);
      try {
        const { pulseRateLimited } = await import("@/lib/waitlist-pulse");
        const last = await sql<{ created_at: string | Date }>`
          select created_at from waitlist_pulses
          where daycare_id = ${data.daycareId}
          order by created_at desc
          limit 1
        `.catch(() => []);
        const lastIso =
          last[0]?.created_at instanceof Date
            ? last[0].created_at.toISOString()
            : last[0]?.created_at
              ? String(last[0].created_at)
              : null;
        if (!pulseRateLimited(lastIso)) {
          const { insertWaitlistPulse, enqueueWaitlistPulse } = await import("@/lib/server/waitlist-pulse");
          const { pulseId } = await insertWaitlistPulse({
            daycareId: data.daycareId,
            actorUserId: context.userId,
            spots: {
              infant: data.spotsInfant,
              toddler: data.spotsToddler,
              preschool: data.spotsPreschool,
            },
            source: "capacity",
          });
          await enqueueWaitlistPulse({ pulseId, daycareId: data.daycareId });
        }
      } catch (err) {
        console.error("[kidease-waitlist-pulse] capacity pulse skipped", err);
      }
    }
    return { ok: true };
  });

/**
 * Hard wipe 30 days after the deletion request. Keeps invoices, payments, and
 * fraud logs, with the account link removed. Returns false when already gone.
 */
export async function purgeAccountData(uid: string): Promise<boolean> {
  const sql = await getSql();
  const identity = await sql<{ stripe_customer_id: string | null; email: string | null }>`
    select p.stripe_customer_id, u.email
    from profiles p
    left join "user" u on u.id = p.user_id
    where p.user_id = ${uid}
    limit 1
  `.catch(() => []);
  if (!identity[0]) return false;
  const { revokeStoredAppleSignIn } = await import("@/lib/server/apple-account-revoke");
  await revokeStoredAppleSignIn(uid);
  const { unlinkStoredFacebook } = await import("@/lib/server/facebook-account-unlink");
  await unlinkStoredFacebook(uid);
  const { forgetExternalAccounts } = await import("@/lib/account-external");
  await forgetExternalAccounts({
    userId: uid,
    email: identity[0].email,
    stripeCustomerId: identity[0].stripe_customer_id,
  }).catch(() => undefined);
  const { anonymizeRetainedRecords, purgeAccountExtras } = await import("@/lib/server/account-close");
  await anonymizeRetainedRecords(uid);
  await purgeAccountExtras(uid);
  const { purgeReferralRows } = await import("@/lib/server/referrals");
  await purgeReferralRows(sql, uid);
  await sql`delete from messages where conversation_id in (select id from conversations where user_id = ${uid})`;
  await sql`delete from conversations where user_id = ${uid}`;
  await sql`delete from bookings where user_id = ${uid}`;
  await sql`delete from children where user_id = ${uid}`;
  await sql`delete from saved_daycares where user_id = ${uid}`;
  await sql`delete from shortlist_shares where owner_user_id = ${uid} or accepted_user_id = ${uid}`.catch(() => undefined);
  await sql`delete from provider_daycares where user_id = ${uid}`;
  await sql`delete from centre_members where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from centre_invites where invited_by = ${uid} or accepted_user_id = ${uid}`.catch(
    () => undefined,
  );
  await sql`delete from lead_requests where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from waitlist_interests where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from waitlist_pulse_deliveries where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from casl_consent_events where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from casl_consents where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from user_notifications where user_id = ${uid}`.catch(() => undefined);
  const { purgeFamilyDocuments } = await import("@/lib/server/family-vault");
  await purgeFamilyDocuments(uid);
  await sql`delete from profiles where user_id = ${uid}`;
  await sql`delete from "session" where "userId" = ${uid}`;
  await sql`update device_sessions set revoked_at = now(), revoke_reason = 'account_delete' where user_id = ${uid}`.catch(() => undefined);
  await sql`delete from "account" where "userId" = ${uid}`;
  await sql`delete from "user" where "id" = ${uid}`;
  return true;
}

export async function readDeletedAt(userId: string): Promise<string | null> {
  const sql = await getSql();
  const rows = await sql<{ deleted_at: string | Date | null }>`
    select deleted_at from profiles where user_id = ${userId} limit 1
  `.catch(() => []);
  const value = rows[0]?.deleted_at;
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

/** Purge only after the restore window. Returns pending while restore is still open. */
export async function purgeAccountIfExpired(userId: string): Promise<"active" | "pending" | "purged"> {
  const deletedAt = await readDeletedAt(userId);
  if (!deletedAt) return "active";
  const { withinRestoreWindow } = await import("@/lib/account-delete");
  if (withinRestoreWindow(deletedAt)) return "pending";
  await purgeAccountData(userId);
  return "purged";
}

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { blockViewAsSideEffect } = await import("@/lib/view-as-public");
    blockViewAsSideEffect("delete");
    // N-43: a staff-only login on a centre account cannot close it here.
    const { assertStaffAccountAction } = await import("@/lib/server/staff-account-guard");
    await assertStaffAccountAction(context.userId, "delete");
    const sql = await getSql();
    const uid = context.userId;
    const { revokeStoredAppleSignIn } = await import("@/lib/server/apple-account-revoke");
    await revokeStoredAppleSignIn(uid);
    const { unlinkStoredFacebook } = await import("@/lib/server/facebook-account-unlink");
    await unlinkStoredFacebook(uid);
    const { cancelPendingAccountWork } = await import("@/lib/server/account-close");
    await cancelPendingAccountWork(uid);
    await sql`
      insert into profiles (user_id, role, deleted_at)
      values (${uid}, 'parent', now())
      on conflict (user_id) do update set deleted_at = now()
    `;
    await sql`delete from "session" where "userId" = ${uid}`;
    await sql`update device_sessions set revoked_at = now(), revoke_reason = 'account_delete' where user_id = ${uid}`.catch(() => undefined);
    const { ACCOUNT_RESTORE_DAYS } = await import("@/lib/account-delete");
    return { ok: true as const, restoreDays: ACCOUNT_RESTORE_DAYS };
  });

export const restoreMyAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { blockViewAsSideEffect } = await import("@/lib/view-as-public");
    blockViewAsSideEffect("write");
    const deletedAt = await readDeletedAt(context.userId);
    if (!deletedAt) return { ok: true as const, restored: false as const };
    const { withinRestoreWindow } = await import("@/lib/account-delete");
    if (!withinRestoreWindow(deletedAt)) {
      await purgeAccountData(context.userId);
      throw new Error("This account can no longer be restored.");
    }
    const sql = await getSql();
    await sql`update profiles set deleted_at = null where user_id = ${context.userId}`;
    return { ok: true as const, restored: true as const };
  });
