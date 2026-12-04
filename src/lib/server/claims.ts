import { createServerFn } from "@tanstack/react-start";
import { getSql, getSqlWithin } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { getCatalog, catalogByIdGet } from "@/lib/catalog";
import {
  DESK_LISTING_NOT_VISIBLE,
  isAdminOnlyListing,
  listingVisibilityForOwners,
  providerDeskListingVisible,
} from "@/lib/listing-visibility";
import { nid } from "@/lib/utils";
import { secureRandomString } from "@/lib/secure-random";
import { assertListingOperator } from "@/lib/server/listing-owner-access";
import { recordVacancyEvent } from "./vacancy-history";
import { upsertDaycare } from "./seed";
import { callerIsAdmin } from "./public-listing";
import { mapDaycare, type DaycareRow } from "./map-row";
import { lookupUser, notifyPlatform, notifyProviderJoined } from "./notify";
import { writeProfileRole } from "./roles";
import {
  applyInteriorPhotos,
  applyManagedListingPhotos,
  applyStorefrontPhoto,
  listingPhotosChanged,
  managedListingPhotos,
  screenManagedPhotos,
} from "@/lib/listing-photo";
import { claimListingScore } from "@/lib/claim-search";
import { isHomeDaycare, postalFsa, publicHomeCity } from "@/lib/home-address-privacy";
import { applyMasterCareType } from "@/lib/server/master-care-type";
import { officialLicenceNumber } from "@/lib/licensing";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { cultureFieldsToSql } from "@/lib/listing-culture";
import {
  mergeListingAmenities,
  normalizeOpeningWindow,
  normalizeFacilityTypeColumn,
  parentListingToSql,
  type ListingFinancial,
  type ParentSchedule,
  type OpeningWindow,
} from "@/lib/parent-listing";
import type { FacilityType } from "@/lib/facility-type";
import { writeTrustEvent } from "@/lib/server/trust";
import { LISTING_NOT_FOUND, decideStartClaim } from "@/lib/access-control";
import { isClaimProduction, maskClaimEmail } from "@/lib/claim-contact";
import { claimFeesAllowed, judgeClaimCode, planClaimDelivery } from "@/lib/claim-wizard";
import { envFlagOn } from "@/lib/flags";
import { nonNegativeInt } from "@/lib/spot-counts";
import {
  assertCentreCanMutateListing,
  assertCentreCanMutateVacancies,
} from "@/lib/server/centre-access";

export type ClaimHit = {
  id: string;
  slug: string;
  name: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  phone: string;
  photo: string;
  claimed: boolean;
  licenseNumber: string;
};

function makeCode() {
  return secureRandomString("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);
}

type LicenseUpload = { body: Buffer; mime: string };

/**
 * A licence file the caller sent just now, as a data URL. A stored private key
 * is refused so a caller cannot point a centre at an object it did not upload.
 * Nothing is written here; call persistLicenseUpload once the caller is cleared.
 */
async function parseLicenseInput(raw?: string | null): Promise<LicenseUpload | null> {
  const v = (raw || "").trim();
  if (!v.startsWith("data:")) return null;
  const { parsePrivateUpload } = await import("@/lib/server/private-docs");
  const parsed = parsePrivateUpload({ dataUrl: v, filename: "licence" });
  return parsed.ok ? { body: parsed.body, mime: parsed.mime } : null;
}

async function persistLicenseUpload(upload: LicenseUpload, keyScope: string) {
  const { persistPrivateDoc, licenseObjectTail } = await import("@/lib/server/private-docs");
  const { R2_LICENSE_PREFIX } = await import("@/lib/server/r2");
  const stored = await persistPrivateDoc({
    prefix: R2_LICENSE_PREFIX,
    keyTail: licenseObjectTail(keyScope),
    body: upload.body,
    mime: upload.mime,
  });
  return stored.storageRef;
}

async function storeLicensePhoto(
  sql: Awaited<ReturnType<typeof getSql>>,
  daycareId: string | null,
  photo: string,
) {
  if (!daycareId) return;
  const rows = await sql<{ id: string }>`
    update daycares set license_photo = ${photo} where id = ${daycareId} returning id
  `;
  if (!rows[0]) throw new Error(LISTING_NOT_FOUND);
}

/**
 * Daycare Sign Up only, after a licence is submitted or a person explicitly
 * chooses the daycare role. Never Parent Onboard. A missed slot still posts,
 * so a licence submit is not dropped when signup already stamped crm_provider_at.
 * Starting a claim does not call this and does not change profiles.role.
 */
async function syncDaycareCrm(input: {
  userId: string;
  trigger: "provider_signup" | "claim_verify";
  company?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  testListing?: boolean;
  eventId?: string | null;
}) {
  let providerIntake = false;
  try {
    const { ensureCrmIntake } = await import("@/lib/server/family");
    providerIntake = await ensureCrmIntake(input.userId, "provider", {
      company: input.company,
      name: input.name,
      email: input.email,
      phone: input.phone,
      trigger: input.trigger,
      testListing: input.testListing,
    });
  } catch (err) {
    console.error("[kidease-ghl] claim intake failed", err);
  }
  if (!providerIntake) {
    try {
      const { captureSignupIntakeFromUser } = await import("@/lib/server/ghl-intake");
      await captureSignupIntakeFromUser({
        userId: input.userId,
        role: "provider",
        trigger: input.trigger,
        eventId: input.eventId,
        company: input.company,
        name: input.name,
        email: input.email,
        phone: input.phone,
        testListing: input.testListing,
      });
    } catch (err) {
      console.error("[kidease-ghl] claim intake failed", err);
    }
  }
}

export const searchClaimable = createServerFn({ method: "POST" })
  .validator((query: string) => query)
  .handler(async ({ data: query }) => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [] as ClaimHit[];
    const sql = await getSql();
    const claimed = await sql<{ id: string }>`
      select id from daycares where claimed_at is not null
    `.catch(() => [] as { id: string }[]);
    const taken = new Set(claimed.map((r) => r.id));
    const scored: Array<ClaimHit & { score: number }> = [];
    const admin = await callerIsAdmin();
    for (const d of await getCatalog()) {
      if ((d.mergedInto || "").trim() || (d.importFault || "").trim()) continue;
      if (isAdminOnlyListing(d) && !admin) continue;
      const score = claimListingScore(q, d);
      if (!score) continue;
      const typed = applyMasterCareType({
        name: d.name,
        province: d.province,
        postalCode: d.postalCode,
        amenities: d.amenities,
        facilityType: null,
      });
      const hideStreet = !admin && isHomeDaycare(typed);
      scored.push({
        id: d.id,
        slug: d.slug,
        name: d.name,
        address: hideStreet ? "" : d.address,
        city: hideStreet ? publicHomeCity(d.city) : d.city,
        province: d.province,
        postalCode: hideStreet ? postalFsa(d.postalCode) : d.postalCode,
        phone: d.phone,
        photo: isRealListingPhoto(d.photos?.[0]) ? d.photos[0]! : "",
        claimed: taken.has(d.id),
        licenseNumber: officialLicenceNumber(d.licenseNumber, d.id) || "",
        score,
      });
    }
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return scored.slice(0, 10).map(({ score: _s, ...hit }) => hit);
  });

/** Public name and city for a claim link. Does not start a claim. */
export const previewClaimTarget = createServerFn({ method: "GET" })
  .validator((id: string) =>
    String(id || "")
      .trim()
      .slice(0, 80),
  )
  .handler(async ({ data: id }) => {
    if (!id) return null;
    const listed = await catalogByIdGet(id);
    if (!listed) return null;
    if ((listed.mergedInto || "").trim() || (listed.importFault || "").trim()) return null;
    if (isAdminOnlyListing(listed)) return null;
    return {
      id: listed.id,
      name: listed.name,
      city: listed.city || "",
      province: listed.province || "",
    };
  });

export const startClaim = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((daycareId: string) => daycareId)
  .handler(async ({ context, data: daycareId }) => {
    const { assertRuntimeSwitch } = await import("@/lib/runtime-switches");
    assertRuntimeSwitch("FEATURE_CLAIM_LISTING");
    const sql = await getSql();
    await assertListingOperator(sql, context.userId, "Only the centre owner can claim a listing.");
    const listed = await catalogByIdGet(daycareId);
    if (listed && ((listed.mergedInto || "").trim() || (listed.importFault || "").trim())) {
      throw new Error("Listing not found");
    }
    const adminOnly = Boolean(listed && isAdminOnlyListing(listed));
    const isAdmin = adminOnly ? await callerIsAdmin() : false;
    let existingOwner: string | null = null;
    let ownerEmail: string | null = null;
    if (listed && (!adminOnly || isAdmin || listed.slug === "qa-reviewer-demo-centre")) {
      const existing = await sql<{ user_id: string; owner_email: string | null }>`
        select p.user_id, u.email as owner_email
        from provider_daycares p
        left join "user" u on u.id = p.user_id
        where p.daycare_id = ${daycareId}
        limit 1
      `;
      existingOwner = existing[0]?.user_id ?? null;
      ownerEmail = existing[0]?.owner_email ?? null;
    }
    const claim = decideStartClaim({
      actorUserId: context.userId,
      existingOwnerUserId: existingOwner,
      listingFound: Boolean(listed),
      adminOnly,
      isAdmin,
      slug: listed?.slug,
      claimStatus: listed?.claimStatus,
      verified: listed?.claimed === true,
      ownerEmail,
    });
    if (!claim.ok) throw new Error(claim.error);
    if (!listed) throw new Error("Listing not found");
    if (claim.alreadyOwned) {
      return { alreadyOwned: true as const, daycareId, slug: listed.slug };
    }
    await upsertDaycare(sql, listed);
    const pending = await sql<{
      id: string;
      code_sends: number | null;
      code_sent_at: string | null;
    }>`
      select id, code_sends, code_sent_at from listing_claims
      where user_id = ${context.userId} and daycare_id = ${daycareId} and status = 'pending'
      order by created_at desc limit 1
    `;
    const code = makeCode();
    if (!pending[0]) {
      await sql`
        insert into listing_claims (id, daycare_id, user_id, code, status)
        values (${nid("cl")}, ${daycareId}, ${context.userId}, ${code}, ${"pending"})
      `;
    }
    await sql`
      update daycares set claim_status = 'pending' where id = ${daycareId} and claimed_at is null
    `;
    await writeTrustEvent(sql, {
      daycareId,
      actorUserId: context.userId,
      kind: "claim_pending",
      note: pending[0] ? "Existing pending claim reused" : "Someone started a claim",
    });
    // Do not set profiles.role to provider and do not call syncDaycareCrm.
    // A parent can open this step by mistake. Daycare Sign Up waits for the
    // licence submit below, or for an explicit daycare role choice.
    // Catalogue contact_email is not a confirmed contact, so it is not used here.
    // KidEase's own CRM gets a contact tagged form:claim-start (no Daycare Sign
    // Up card, no role change). The person's own account email is used.
    {
      const { captureFormLead } = await import("@/lib/server/ghl-form-lead");
      await captureFormLead({ form: "claim-start", userId: context.userId, company: listed.name });
    }
    const sentAt = pending[0]?.code_sent_at ? Date.parse(pending[0].code_sent_at) : null;
    const plan = planClaimDelivery({
      verifiedEmail: null,
      verifiedPhone: null,
      emailChannelOn: envFlagOn(process.env.FEATURE_CLAIM_CODE_EMAIL),
      smsChannelOn: envFlagOn(process.env.FEATURE_CLAIM_CODE_SMS),
      production: isClaimProduction(),
      sends: Number(pending[0]?.code_sends ?? 0),
      sentAt: Number.isFinite(sentAt) ? sentAt : null,
      now: Date.now(),
    });
    let delivery: "sent" | "manual" = "manual";
    let channel: "email" | "sms" | null = null;
    let mask = "";
    let reason: string = plan.action === "manual" ? plan.reason : "not_sent";
    if (plan.action === "send" && plan.channel === "email") {
      const { sendClaimCodeEmail } = await import("@/lib/server/claim-mail");
      const mailed = await sendClaimCodeEmail({
        to: plan.destination,
        code,
        centreName: listed.name,
      }).catch(() => ({ status: "logged" as const, emailed: "" }));
      if (mailed.status === "sent") {
        delivery = "sent";
        channel = "email";
        mask = maskClaimEmail(plan.destination);
        reason = "";
        await sql`
          update listing_claims
          set code = ${code},
              contact_verified = 1,
              contact_channel = 'email',
              code_sends = coalesce(code_sends, 0) + 1,
              code_sent_at = now(),
              code_attempts = 0
          where user_id = ${context.userId} and daycare_id = ${daycareId} and status = 'pending'
        `;
      }
    }
    return {
      alreadyOwned: false as const,
      daycareId,
      slug: listed.slug,
      centreName: listed.name,
      delivery,
      channel,
      mask,
      reason,
    };
  });

export const verifyClaim = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      code: string;
      licensePhoto?: string;
      turnstileToken?: string;
      infantMonthly?: unknown;
      toddlerMonthly?: unknown;
      preschoolMonthly?: unknown;
      acceptTermsVersion?: string;
      locale?: string;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertListingOperator(sql, context.userId, "Only the centre owner can claim a listing.");
    const { PROVIDER_TERMS_VERSION } = await import("@/lib/legal-copy-v2");
    if (data.acceptTermsVersion !== PROVIDER_TERMS_VERSION) {
      throw new Error("Accept the Provider Terms to finish your claim");
    }
    const { assertTurnstileToken } = await import("@/lib/server/turnstile");
    await assertTurnstileToken(data.turnstileToken);
    const upload = await parseLicenseInput(data.licensePhoto);
    if (!upload) throw new Error("Upload a photo or PDF of your provincial licence");
    const waiting = await sql<{ id: string }>`
      select id from listing_claims
      where user_id = ${context.userId} and daycare_id = ${data.daycareId} and status = 'waiting'
      order by created_at desc limit 1
    `;
    if (waiting[0])
      return { ok: true as const, status: "waiting" as const, alreadyPending: true as const };
    const rows = await sql<{
      id: string;
      code: string;
      contact_verified: number | null;
      code_attempts: number | null;
      code_sent_at: string | null;
    }>`
      select id, code, contact_verified, code_attempts, code_sent_at from listing_claims
      where user_id = ${context.userId} and daycare_id = ${data.daycareId} and status = 'pending'
      order by created_at desc limit 1
    `;
    const claim = rows[0];
    if (!claim) throw new Error("No pending claim");
    const sentAt = claim.code_sent_at ? Date.parse(claim.code_sent_at) : null;
    const judged = judgeClaimCode({
      required: Number(claim.contact_verified) === 1,
      stored: claim.code,
      entered: data.code || "",
      sentAt: Number.isFinite(sentAt) ? sentAt : null,
      now: Date.now(),
      attempts: Number(claim.code_attempts ?? 0),
    });
    if (!judged.ok) {
      await sql`
        update listing_claims
        set code_attempts = coalesce(code_attempts, 0) + 1
        where id = ${claim.id}
      `;
      throw new Error(
        judged.reason === "expired"
          ? "That code has expired"
          : judged.reason === "locked"
            ? "Too many tries. Ask for a new code."
            : "That code does not match",
      );
    }
    const photo = await persistLicenseUpload(upload, data.daycareId);
    // The file stays on this claim for KidEase review. runApproval copies it to
    // the centre only when an admin approves this claim.
    const moved = await sql<{ id: string }>`
      update listing_claims
      set status = 'waiting',
          license_photo = ${photo},
          verified_at = case when ${judged.matched} then now() else verified_at end
      where id = ${claim.id} and user_id = ${context.userId} and daycare_id = ${data.daycareId} and status = 'pending'
      returning id
    `;
    if (!moved[0]) throw new Error("No pending claim");
    // A claim cannot be approved without an expiry date a reviewer approved from this document,
    // so the file goes into the same review list as a Licence desk upload. A failure here
    // never fails the claim: the reviewer can still open the file from the claim.
    // Only for a centre nobody has claimed yet: a claim on a claimed centre must never
    // replace the upload its real owner has waiting for review.
    try {
      const unclaimed = await sql<{ id: string }>`
        select id from daycares where id = ${data.daycareId} and claimed_at is null limit 1
      `;
      if (unclaimed[0]) {
        const { recordLicenceUpload } = await import("@/lib/server/licence-document.server");
        await recordLicenceUpload({
          sql,
          userId: context.userId,
          daycareId: data.daycareId,
          storageRef: photo,
          body: upload.body,
          mime: upload.mime,
        });
      }
    } catch (error) {
      console.error("[kidease-claims] claim licence review row not recorded", error instanceof Error ? error.message : "unknown");
    }
    {
      const { getRequest } = await import("@tanstack/react-start/server");
      const { clientIpFromHeaders } = await import("@/lib/server/turnstile-verify");
      const headers = getRequest().headers;
      await sql`
        insert into provider_terms_acceptances (id, user_id, daycare_id, terms_version, locale, ip, user_agent)
        values (${nid()}, ${context.userId}, ${data.daycareId}, ${PROVIDER_TERMS_VERSION},
          ${data.locale === "fr" ? "fr" : "en"}, ${clientIpFromHeaders(headers) ?? null}, ${(headers.get("user-agent") || "").slice(0, 300)})
      `;
    }
    await sql`
      update daycares
      set claim_status = 'waiting'
      where id = ${data.daycareId} and claimed_at is null
    `;
    await writeTrustEvent(sql, {
      daycareId: data.daycareId,
      actorUserId: context.userId,
      kind: "claim_waiting",
      note: "Provider submitted licence photo. Claim waiting on KidEase review.",
    });
    await writeProfileRole(context.userId, "provider");
    const actor = await lookupUser(context.userId);
    const licenceContact = await sql<{ contact_email: string | null; phone: string | null }>`
      select contact_email, phone from daycares where id = ${data.daycareId} limit 1
    `.catch(() => [] as Array<{ contact_email: string | null; phone: string | null }>);
    const profilePhone = await sql<{ phone: string | null }>`
      select phone from profiles where user_id = ${context.userId} limit 1
    `.catch(() => [] as Array<{ phone: string | null }>);
    const { queueClaimReview } = await import("@/lib/server/fraud-queue");
    await queueClaimReview({
      claimId: claim.id,
      daycareId: data.daycareId,
      claimantEmail: actor.email,
      claimantPhone: profilePhone[0]?.phone,
      licenceEmail: licenceContact[0]?.contact_email,
      licencePhone: licenceContact[0]?.phone,
    });
    const listedAfter = await catalogByIdGet(data.daycareId);
    const flags = listingVisibilityForOwners(
      {
        id: listedAfter?.id || data.daycareId,
        slug: listedAfter?.slug,
        name: listedAfter?.name,
        licenseNumber: listedAfter?.licenseNumber,
        address: listedAfter?.address,
        visibility: listedAfter?.visibility,
        isTest: listedAfter?.isTest,
      },
      [actor.email],
    );
    await sql`
      update daycares
      set visibility = ${flags.visibility}, is_test = ${flags.isTest}
      where id = ${data.daycareId}
    `;
    let eventId: string | null = null;
    try {
      const result = await notifyProviderJoined({
        kind: "claim",
        daycareName: listedAfter?.name,
        address: listedAfter?.address,
        city: listedAfter?.city,
        province: listedAfter?.province,
        slug: listedAfter?.slug,
        providerName: actor.name,
        providerEmail: actor.email,
      });
      eventId = result?.id ?? null;
    } catch (err) {
      console.error("[kidease-mail] claim notify failed", err);
    }
    await syncDaycareCrm({
      userId: context.userId,
      trigger: "claim_verify",
      company: listedAfter?.name,
      name: actor.name,
      email: actor.email,
      phone: actor.phone,
      testListing: flags.isTest === 1,
      eventId,
    });
    return { ok: true as const, status: "waiting" as const };
  });

export const saveClaimFees = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      infantMonthly?: unknown;
      toddlerMonthly?: unknown;
      preschoolMonthly?: unknown;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertListingOperator(sql, context.userId, "Only the centre owner can claim a listing.");
    const { parseOptionalMonthlyFee } = await import("@/lib/fee-confidence");
    const infant = parseOptionalMonthlyFee(data.infantMonthly);
    const toddler = parseOptionalMonthlyFee(data.toddlerMonthly);
    const preschool = parseOptionalMonthlyFee(data.preschoolMonthly);
    if (infant == null && toddler == null && preschool == null) {
      throw new Error("Enter a monthly fee or leave this for later");
    }
    const rows = await sql<{ id: string; status: string }>`
      select id, status from listing_claims
      where user_id = ${context.userId} and daycare_id = ${data.daycareId} and status = 'waiting'
      order by created_at desc limit 1
    `;
    const claim = rows[0];
    if (!claim || !claimFeesAllowed(claim.status)) throw new Error("No claim is pending review");
    await sql`
      update listing_claims
      set fee_infant = ${infant},
          fee_toddler = ${toddler},
          fee_preschool = ${preschool}
      where id = ${claim.id} and user_id = ${context.userId}
    `;
    return { ok: true as const, status: "waiting" as const };
  });

export const submitEnrollLicense = createServerFn({ method: "POST" })
  .validator(
    (input: {
      name: string;
      email: string;
      centre: string;
      city: string;
      phone?: string;
      body: string;
      licensePhoto: string;
      daycareId?: string;
      turnstileToken?: string;
    }) => input,
  )
  .handler(async ({ data }) => {
    const { assertTurnstileToken } = await import("@/lib/server/turnstile");
    await assertTurnstileToken(data.turnstileToken);
    const name = data.name.trim();
    const email = data.email.trim();
    const centre = data.centre.trim();
    const city = data.city.trim();
    const body = data.body.trim();
    if (!name || !email || !centre || !city || !body) throw new Error("Missing fields");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Invalid email");
    const upload = await parseLicenseInput(data.licensePhoto);
    if (!upload) throw new Error("Upload a photo or PDF of your provincial licence");
    if (data.daycareId) {
      const listed = await catalogByIdGet(data.daycareId);
      if (isAdminOnlyListing(listed ?? { id: data.daycareId }) && !(await callerIsAdmin())) {
        throw new Error("Listing not found");
      }
    }
    // Anyone can send this form, so the file is kept only on license_uploads
    // for KidEase to review. It never becomes the centre's licence on file.
    const photo = await persistLicenseUpload(upload, "enroll");
    const sql = await getSql();
    const id = nid("lic");
    await sql`
      insert into license_uploads (
        id, daycare_id, centre_name, contact_name, contact_email, city, phone, note, license_photo
      ) values (
        ${id}, ${data.daycareId || null}, ${centre.slice(0, 160)}, ${name.slice(0, 120)},
        ${email.slice(0, 200)}, ${city.slice(0, 80)}, ${(data.phone || "").trim().slice(0, 40) || null},
        ${body.slice(0, 4000)}, ${photo}
      )
    `.catch(async () => {
      await sql`
        insert into license_uploads (id, centre_name, contact_email, license_photo)
        values (${id}, ${centre.slice(0, 160)}, ${email.slice(0, 200)}, ${photo})
      `;
    });
    void import("@/lib/server/admin-tools")
      .then((mod) =>
        mod.maybeReadLicence({
          uploadId: id,
          daycareId: data.daycareId,
          centreName: centre,
          text: body,
        }),
      )
      .catch(() => undefined);
    let eventId: string | null = null;
    let notifyError: unknown = null;
    try {
      const result = await notifyPlatform({
        kind: "enroll",
        title: `Enrol now: ${centre}`,
        actorName: name,
        actorEmail: email,
        daycareName: centre,
        city,
        slug: undefined,
        detail: [`Licence photo attached`, data.phone && `Phone: ${data.phone}`, body]
          .filter(Boolean)
          .join("\n"),
      });
      eventId = result?.id ?? null;
    } catch (err) {
      console.error("[kidease-mail] enroll notify failed", err);
      notifyError = err;
    }
    try {
      const { captureEnrollIntake } = await import("@/lib/server/ghl-intake");
      await captureEnrollIntake({
        email,
        name,
        phone: data.phone,
        company: centre,
        eventId,
      });
    } catch (err) {
      console.error("[kidease-ghl] enroll intake failed", err);
    }
    if (notifyError) throw notifyError;
    return { ok: true as const };
  });

export const updateListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: {
      daycareId: string;
      name: string;
      address: string;
      city: string;
      province: string;
      postalCode: string;
      phone: string;
      email: string;
      storefront?: string;
      interiors?: string[];
      /** Full cover + interior list. Omit on fee/hours saves so photos stay put. */
      managedPhotos?: string[];
      licensePhoto?: string;
      spotsInfant: number;
      spotsToddler: number;
      spotsPreschool: number;
      infantMonthly: number;
      toddlerMonthly: number;
      preschoolMonthly: number;
      ageMinMonths: number;
      ageMaxMonths: number;
      hours?: string;
      licenseNumber?: string;
      licenseExpiry?: string;
      licensedCapacity?: number;
      touchVacancy?: boolean;
      staffLanguages?: string[];
      culturalPrograms?: string[];
      culturalTeamNote?: string | null;
      tagline?: string;
      description?: string;
      descriptionFr?: string;
      partTimeMonthly?: number;
      amenities?: string;
      facilityType?: FacilityType | null;
      scheduleOptions?: ParentSchedule[];
      openingWindow?: OpeningWindow | null;
      programs?: Array<{
        band: "infant" | "toddler" | "preschool" | "school-age";
        ageMinMonths: number;
        ageMaxMonths: number;
        schedules: ParentSchedule[];
        monthlyFee: number | null;
      }>;
      financial?: ListingFinancial;
      curriculumTags?: string[];
      valuesNote?: string | null;
      safetyFeatures?: string[];
      promoText?: string | null;
      mealOfferings?: import("@/lib/meal-offerings").MealOfferings;
    }) => input,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await assertCentreCanMutateListing(sql, context.userId, data.daycareId);
    const current = await sql<{
      photos: string;
      amenities: string;
      id?: string;
      slug?: string | null;
      name?: string | null;
      license_number?: string | null;
      address?: string | null;
      visibility?: string | null;
      is_test?: number | boolean | null;
      is_demo?: number | boolean | null;
      claim_status?: string | null;
    }>`
      select photos, amenities, id, slug, name, license_number, address, visibility, is_test, is_demo, claim_status
      from daycares where id = ${data.daycareId}
    `.catch(
      () =>
        sql<{
          photos: string;
          amenities: string;
          id?: string;
          slug?: string | null;
          name?: string | null;
          license_number?: string | null;
          address?: string | null;
          visibility?: string | null;
          is_test?: number | boolean | null;
          is_demo?: number | boolean | null;
          claim_status?: string | null;
        }>`
          select photos, amenities from daycares where id = ${data.daycareId}
        `,
    );
    const row = current[0];
    if (!row) throw new Error(LISTING_NOT_FOUND);
    const beforeWatch = await import("@/lib/server/alert-fanout")
      .then((mod) => mod.readListingWatch(sql, data.daycareId))
      .catch(() => null);
    // Open spots before this save, so parents who follow the centre hear when spots open.
    const spotsBefore = await sql<{ spots_infant: number | null; spots_toddler: number | null; spots_preschool: number | null }>`
      select spots_infant, spots_toddler, spots_preschool from daycares where id = ${data.daycareId} limit 1
    `.catch(() => [] as { spots_infant: number | null; spots_toddler: number | null; spots_preschool: number | null }[]);
    if (
      row.name !== undefined ||
      row.visibility !== undefined ||
      row.is_test !== undefined ||
      row.claim_status !== undefined
    ) {
      const actor = await lookupUser(context.userId);
      const onDesk = providerDeskListingVisible(
        {
          id: row.id || data.daycareId,
          slug: row.slug,
          name: row.name,
          licenseNumber: row.license_number,
          address: row.address,
          visibility: row.visibility,
          isTest: row.is_test,
          isDemo: row.is_demo,
          claimStatus: row.claim_status,
        },
        { ownedByViewer: true, viewerEmail: actor.email },
      );
      if (!onDesk) throw new Error(DESK_LISTING_NOT_VISIBLE);
    }
    const previousPhotos = row.photos ?? "";
    const { prepareListingUploadPhoto } = await import("@/lib/server/polish-listing-photo");
    let photos = current[0]?.photos ?? "";
    if (Array.isArray(data.managedPhotos)) {
      const polished: string[] = [];
      for (const src of screenManagedPhotos(data.daycareId, data.managedPhotos)) {
        const next = await prepareListingUploadPhoto(src);
        if (next) polished.push(next);
      }
      photos = applyManagedListingPhotos(photos, polished);
    } else {
      const storefront = await prepareListingUploadPhoto(data.storefront);
      const interiors: string[] = [];
      for (const src of data.interiors ?? []) {
        const next = await prepareListingUploadPhoto(src);
        if (next) interiors.push(next);
      }
      photos = applyStorefrontPhoto(current[0]?.photos ?? "", storefront);
      photos = applyInteriorPhotos(photos, interiors);
    }
    const photosChanged = listingPhotosChanged(previousPhotos, photos);
    const minAge = Math.min(216, nonNegativeInt(data.ageMinMonths));
    const maxAge = Math.max(minAge, Math.min(216, nonNegativeInt(data.ageMaxMonths)));
    const spotsInfant = nonNegativeInt(data.spotsInfant);
    const spotsToddler = nonNegativeInt(data.spotsToddler);
    const spotsPreschool = nonNegativeInt(data.spotsPreschool);
    const infantMonthly = nonNegativeInt(data.infantMonthly);
    const toddlerMonthly = nonNegativeInt(data.toddlerMonthly);
    const preschoolMonthly = nonNegativeInt(data.preschoolMonthly);
    const centreFees = infantMonthly > 0 || toddlerMonthly > 0 || preschoolMonthly > 0;
    const { ensureFeeConfidenceColumn } = await import("@/lib/server/fee-confidence");
    if (centreFees) await ensureFeeConfidenceColumn();
    const licenseUpload = await parseLicenseInput(data.licensePhoto);
    const license = licenseUpload
      ? await persistLicenseUpload(licenseUpload, data.daycareId)
      : null;
    const hours = (data.hours ?? "").trim();
    const licenseNumber = (data.licenseNumber ?? "").trim().slice(0, 80);
    // The expiry date comes from the uploaded licence document, after a KidEase review.
    // While uploads are available a date sent here is dropped, so a centre cannot move its own date.
    const { licenceUploadAvailable } = await import("@/lib/server/licence-document.server");
    const licenseExpiry = licenceUploadAvailable() ? null : (data.licenseExpiry ?? "").trim().slice(0, 10) || null;
    const licensedCapacity =
      typeof data.licensedCapacity === "number" && data.licensedCapacity > 0
        ? Math.min(400, Math.round(data.licensedCapacity))
        : null;
    const wrote = await sql<{ id: string }>`
      update daycares set
        name = ${data.name.trim()},
        name_fr = ${data.name.trim()},
        address = ${data.address.trim()},
        city = ${data.city.trim()},
        province = ${data.province.trim() || "MB"},
        postal_code = ${data.postalCode.trim()},
        phone = ${data.phone.trim() || null},
        contact_email = ${data.email.trim() || null},
        photos = ${photos},
        spots_infant = ${spotsInfant},
        spots_toddler = ${spotsToddler},
        spots_preschool = ${spotsPreschool},
        infant_monthly = ${infantMonthly},
        toddler_monthly = ${toddlerMonthly},
        preschool_monthly = ${preschoolMonthly},
        fee_confidence = case when ${centreFees} then 'centre' else fee_confidence end,
        age_min_months = ${minAge},
        age_max_months = ${maxAge},
        ages_confirmed = 1,
        hours = case when ${hours} = '' then hours else ${hours} end,
        hours_fr = case when ${hours} = '' then hours_fr else ${hours} end,
        license_number = coalesce(${licenseNumber || null}, license_number),
        license_expiry = coalesce(${licenseExpiry}, license_expiry),
        licensed_capacity = coalesce(${licensedCapacity}, licensed_capacity),
        last_vacancy_updated_at = case
          when ${Boolean(data.touchVacancy)} then now()
          else last_vacancy_updated_at
        end,
        open_spots_hidden_at = case
          when ${Boolean(data.touchVacancy)} then null
          else open_spots_hidden_at
        end,
        last_photo_updated_at = case
          when ${photosChanged} then now()
          else last_photo_updated_at
        end
      where id = ${data.daycareId}
      returning id
    `.catch(async () => {
      return sql<{ id: string }>`
        update daycares set
          name = ${data.name.trim()},
          name_fr = ${data.name.trim()},
          address = ${data.address.trim()},
          city = ${data.city.trim()},
          province = ${data.province.trim() || "MB"},
          postal_code = ${data.postalCode.trim()},
          phone = ${data.phone.trim() || null},
          contact_email = ${data.email.trim() || null},
          photos = ${photos},
          spots_infant = ${spotsInfant},
          spots_toddler = ${spotsToddler},
          spots_preschool = ${spotsPreschool},
          infant_monthly = ${infantMonthly},
          toddler_monthly = ${toddlerMonthly},
          preschool_monthly = ${preschoolMonthly},
          age_min_months = ${minAge},
          age_max_months = ${maxAge},
          ages_confirmed = 1
        where id = ${data.daycareId}
        returning id
      `;
    });
    if (!wrote[0]) throw new Error(LISTING_NOT_FOUND);
    if (photosChanged) {
      const { deleteUnusedCentrePhotos } = await import("@/lib/server/listing-photo-store");
      await deleteUnusedCentrePhotos(
        sql,
        data.daycareId,
        previousPhotos.split(","),
        photos.split(","),
      ).catch(() => 0);
      const { pruneListingSpacePhotos } = await import("@/lib/listing-spaces-store");
      await pruneListingSpacePhotos(sql, data.daycareId, managedListingPhotos(photos)).catch(
        () => undefined,
      );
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
      where id = ${data.daycareId}
    `;
    const facilityType = normalizeFacilityTypeColumn(data.facilityType);
    const openingWindow = normalizeOpeningWindow(data.openingWindow);
    const pack = parentListingToSql({
      facilityType,
      scheduleOptions: data.scheduleOptions,
      openingWindow,
      programs: data.programs,
      financial: data.financial,
      curriculumTags: data.curriculumTags,
      valuesNote: data.valuesNote,
      safetyFeatures: data.safetyFeatures,
      promoText: data.promoText,
      mealOfferings: data.mealOfferings,
    });
    const amenities = mergeListingAmenities(current[0]?.amenities ?? "", {
      facilityType,
      financial: data.financial,
      curriculumTags: data.curriculumTags,
      safetyFeatures: data.safetyFeatures,
      amenityKeys:
        data.amenities != null
          ? data.amenities
              .split(",")
              .map((part) => part.trim())
              .filter(Boolean)
          : undefined,
    });
    const tagline = (data.tagline ?? "").trim().slice(0, 180);
    const description = (data.description ?? "").trim().slice(0, 2000);
    const descriptionFr = (data.descriptionFr ?? "").trim().slice(0, 2000);
    const partTime =
      typeof data.partTimeMonthly === "number" && data.partTimeMonthly > 0
        ? Math.round(data.partTimeMonthly)
        : null;
    await sql`
      update daycares set
        facility_type = ${pack.facilityType},
        schedule_options = ${pack.scheduleOptionsJson}::jsonb,
        opening_window = ${pack.openingWindow},
        programs = ${pack.programsJson}::jsonb,
        financial_flags = ${pack.financialJson}::jsonb,
        curriculum_tags = ${pack.curriculumJson}::jsonb,
        values_note = ${pack.valuesNote},
        safety_features = ${pack.safetyJson}::jsonb,
        promo_text = ${pack.promoText},
        meal_offerings = ${pack.mealJson}::jsonb,
        amenities = ${amenities},
        tagline = case when ${tagline} = '' then tagline else ${tagline} end,
        tagline_fr = case when ${tagline} = '' then tagline_fr else ${tagline} end,
        description = case when ${description} = '' then description else ${description} end,
        description_fr = case when ${descriptionFr} <> '' then ${descriptionFr} when ${description} = '' then description_fr else ${description} end,
        part_time_monthly = coalesce(${partTime}, part_time_monthly)
      where id = ${data.daycareId}
    `;
    if (license) {
      await storeLicensePhoto(sql, data.daycareId, license);
      await sql`
        update listing_claims set license_photo = ${license}
        where daycare_id = ${data.daycareId} and user_id = ${context.userId}
      `.catch(() => undefined);
    }
    if (license && licenseUpload) {
      // Same as the Licence desk upload: KidEase reads the date and queues the file for review.
      try {
        const { recordLicenceUpload } = await import("@/lib/server/licence-document.server");
        await recordLicenceUpload({
          sql,
          userId: context.userId,
          daycareId: data.daycareId,
          storageRef: license,
          body: licenseUpload.body,
          mime: licenseUpload.mime,
        });
      } catch (error) {
        console.error("[kidease-claims] licence review row not recorded", error instanceof Error ? error.message : "unknown");
      }
    }
    const { notifySavedListingChange, readListingWatch } =
      await import("@/lib/server/alert-fanout");
    const { scheduleWatchKey } = await import("@/lib/alert-rules");
    const written = (await readListingWatch(sql, data.daycareId).catch(() => null)) ?? {
      infantMonthly,
      toddlerMonthly,
      preschoolMonthly,
      partTimeMonthly: partTime ?? beforeWatch?.partTimeMonthly ?? 0,
      ageMinMonths: minAge,
      ageMaxMonths: maxAge,
      hours: hours || beforeWatch?.hours || "",
      scheduleKey: data.scheduleOptions
        ? scheduleWatchKey(data.scheduleOptions)
        : beforeWatch?.scheduleKey || "",
    };
    void notifySavedListingChange({
      daycareId: data.daycareId,
      before: beforeWatch,
      after: written,
    }).catch(() => undefined);
    const openBefore = {
      infant: Number(spotsBefore[0]?.spots_infant) || 0,
      toddler: Number(spotsBefore[0]?.spots_toddler) || 0,
      preschool: Number(spotsBefore[0]?.spots_preschool) || 0,
    };
    const openAfter = { infant: spotsInfant, toddler: spotsToddler, preschool: spotsPreschool };
    if (spotsBefore[0] && openAfter.infant + openAfter.toddler + openAfter.preschool > openBefore.infant + openBefore.toddler + openBefore.preschool) {
      // Same alert the capacity editor sends: followers' bell, push when armed, prefs and quiet hours in dispatch.
      const { notifySavedSpotOpened } = await import("@/lib/server/alert-fanout");
      void notifySavedSpotOpened({ daycareId: data.daycareId, before: openBefore, after: openAfter }).catch(() => undefined);
    }
    const { noteMonthlyUnchecked } = await import("@/lib/server/compliance-fees");
    const provinceRows = await sql<{
      province: string;
    }>`select province from daycares where id = ${data.daycareId} limit 1`.catch(() => []);
    const monthly = Math.round((Number(data.infantMonthly) || 0) * 100);
    await noteMonthlyUnchecked({
      daycareId: data.daycareId,
      province: provinceRows[0]?.province || "",
      monthlyCents: monthly,
      userId: context.userId,
      source: "listing",
    }).catch(() => undefined);
    return { ok: true as const };
  });

export const getMyClaims = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      daycare_id: string;
      code: string;
      status: string;
      name: string;
    }>`
      select c.id, c.daycare_id, c.code, c.status, d.name
      from listing_claims c
      join daycares d on d.id = c.daycare_id
      where c.user_id = ${context.userId}
      order by c.created_at desc
    `.catch(() => []);
    return rows;
  });

export const refreshVacancy = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId: string }) => input)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const { assertCanWrite } = await import("@/lib/server/centre-access");
    await assertCanWrite(sql, context.userId, data.daycareId, "vacancy");
    const logged = await recordVacancyEvent({ daycareId: data.daycareId, source: "confirm" });
    if (logged.recorded) {
      return { ok: true as const, lastVacancyUpdatedAt: new Date().toISOString() };
    }
    const wrote = await sql<{ id: string }>`
      update daycares
      set last_vacancy_updated_at = now(),
          open_spots_hidden_at = null
      where id = ${data.daycareId}
      returning id
    `;
    if (!wrote[0]) throw new Error(LISTING_NOT_FOUND);
    return { ok: true as const, lastVacancyUpdatedAt: new Date().toISOString() };
  });

export async function overlayClaimed<T extends { id: string }>(
  items: T[],
  merge: (item: T, row: ReturnType<typeof mapDaycare>) => T,
) {
  if (!items.length) return items;
  try {
    const sql = await getSqlWithin();
    const ids = items.map((item) => item.id).filter(Boolean);
    if (!ids.length) return items;
    const rows = await sql
      .query<DaycareRow>(
        `select * from daycares where claimed_at is not null and id = any($1::text[])`,
        [ids],
      )
      .catch(() => [] as DaycareRow[]);
    if (!rows.length) return items;
    const byId = new Map(rows.map((r) => [r.id, mapDaycare(r)]));
    return items.map((item) => {
      const claimed = byId.get(item.id);
      return claimed ? merge(item, claimed) : item;
    });
  } catch {
    return items;
  }
}
