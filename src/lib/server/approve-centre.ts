/**
 * Authoritative Approve. Validates licence + screening, picks one claim,
 * writes Approved + Live, suppresses duplicates, syncs trust and the
 * verified map point, then clears the search memo. Returns the health
 * result Admin must show — ok is false when any downstream check failed,
 * and the listing is not marked Live in that case.
 */

import { planApproval, type ApprovalCentre, type ApprovalClaim, type ApprovalHealth } from "@/lib/approve-live";
import { subscriptionsEnabled } from "@/lib/features";
import { PROTECTED_LISTING_ID } from "@/lib/founding-period";
import { normalizeCentreName } from "@/lib/listing-identity";
import { isAdminOnlyListing, listingVisibilityForOwners } from "@/lib/listing-visibility";
import type { Sql } from "@/lib/db";
import { resetNeonCatalogCache } from "@/lib/server/catalog-neon";
import { flushSearchMemo } from "@/lib/server/search-memo";

type CentreRow = {
  id: string;
  slug: string;
  name: string;
  address: string;
  city: string;
  province: string;
  contact_email: string | null;
  lat: number | null;
  lng: number | null;
  license_number: string | null;
  license_photo: string | null;
  license_expiry: string | null;
  license_status: string | null;
  license_verification_source: string | null;
  claim_status: string | null;
  claimed_at: string | null;
  listing_active: number | boolean | null;
  rating_x10: number | null;
  review_count: number | null;
  staff_screening_attested: number | boolean | null;
  screening_on_file: number | boolean | null;
  visibility: string | null;
  is_test: number | boolean | null;
};

function flagged(value: number | boolean | null | undefined) {
  return value === 1 || value === true;
}

function toCentre(row: CentreRow, licensePhoto: string | null): ApprovalCentre {
  return {
    id: row.id,
    daycareId: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    province: row.province,
    lat: row.lat,
    lng: row.lng,
    licenseNumber: row.license_number,
    licensePhoto,
    licenseExpiry: row.license_expiry ? String(row.license_expiry).slice(0, 10) : null,
    licenseStatus: row.license_status,
    licenseVerificationSource: row.license_verification_source,
    screeningOnFile: flagged(row.screening_on_file),
    staffScreeningAttested: flagged(row.staff_screening_attested),
    visibility: row.visibility,
    isTest: row.is_test,
    claimStatus: row.claim_status,
    claimedAt: row.claimed_at,
    listingActive: row.listing_active === 0 || row.listing_active === false ? false : true,
    ratingX10: Number(row.rating_x10) || 0,
    reviewCount: Number(row.review_count) || 0,
  };
}

async function syncVerifiedLocation(sql: Sql, id: string, lat: number, lng: number) {
  await sql`
    update daycares
    set lat = ${lat}, lng = ${lng}
    where id = ${id}
  `;
  await sql
    .query(
      `update daycares
       set location = st_setsrid(st_makepoint(lng, lat), 4326)::geography
       where id = $1
         and exists (select 1 from pg_extension where extname = 'postgis')
         and exists (
           select 1 from information_schema.columns
           where table_name = 'daycares' and column_name = 'location'
         )`,
      [id],
    )
    .catch(() => undefined);
}

export async function runApproval(
  sql: Sql,
  input: { daycareId: string; actorUserId: string; note?: string | null },
): Promise<{ ok: boolean; status: string; health: ApprovalHealth }> {
  const listed = await sql<CentreRow>`
    select id, slug, name, address, city, province, contact_email,
      lat, lng, license_number, license_photo, license_expiry::text as license_expiry, license_status,
      license_verification_source,
      claim_status, claimed_at, listing_active, rating_x10, review_count,
      staff_screening_attested, screening_on_file, visibility, is_test
    from daycares
    where id = ${input.daycareId}
    limit 1
  `;
  const row = listed[0];
  if (!row) {
    const health: ApprovalHealth = {
      ok: false,
      failed: ["approved_live"],
      checks: [{ id: "approved_live", ok: false, detail: "Centre not found" }],
    };
    return { ok: false, status: "missing", health };
  }

  const claims = await sql<{ id: string; status: string | null; created_at: string | null; license_photo: string | null }>`
    select id, status, created_at, license_photo
    from listing_claims
    where daycare_id = ${row.id}
    order by created_at desc
  `.catch(() => [] as { id: string; status: string | null; created_at: string | null; license_photo: string | null }[]);

  const approvalClaims: ApprovalClaim[] = claims.map((claim) => ({
    id: claim.id,
    status: claim.status,
    createdAt: claim.created_at,
    licensePhoto: claim.license_photo,
  }));
  const photo =
    (row.license_photo || "").trim() ||
    approvalClaims.map((claim) => (claim.licensePhoto || "").trim()).find(Boolean) ||
    null;

  const licence = (row.license_number || "").trim();
  const nameToken = normalizeCentreName(row.name || "");
  const others = await sql<{
    id: string;
    name: string;
    city: string;
    province: string;
    license_number: string | null;
    claim_status: string | null;
    claimed_at: string | null;
  }>`
    select id, name, city, province, license_number, claim_status, claimed_at
    from daycares
    where id <> ${row.id}
      and coalesce(claim_status, '') <> 'superseded'
      and (
        (${licence} <> '' and license_number = ${licence})
        or (
          ${nameToken} <> ''
          and lower(btrim(coalesce(city, ''))) = lower(btrim(${row.city || ""}))
          and upper(btrim(coalesce(province, ''))) = upper(btrim(${row.province || ""}))
          and lower(name) like ${`%${nameToken}%`}
        )
      )
    limit 40
  `.catch(
    () =>
      [] as {
        id: string;
        name: string;
        city: string;
        province: string;
        license_number: string | null;
        claim_status: string | null;
        claimed_at: string | null;
      }[],
  );

  const owners = await sql<{ email: string | null }>`
    select u.email as email
    from provider_daycares pd
    join "user" u on u.id = pd.user_id
    where pd.daycare_id = ${row.id}
  `.catch(() => [] as { email: string | null }[]);
  const flags = listingVisibilityForOwners(
    {
      id: row.id,
      slug: row.slug,
      name: row.name,
      licenseNumber: row.license_number,
      address: row.address,
      visibility: row.visibility,
      isTest: row.is_test,
    },
    owners.map((owner) => owner.email),
  );

  const plan = planApproval(
    { ...toCentre(row, photo), visibility: flags.visibility, isTest: flags.isTest },
    approvalClaims,
    others.map((other) => ({
      id: other.id,
      daycareId: other.id,
      name: other.name,
      city: other.city,
      province: other.province,
      licenseNumber: other.license_number,
      claimStatus: other.claim_status,
      claimedAt: other.claimed_at,
    })),
  );

  if (!plan.ok || !plan.next) {
    return { ok: false, status: row.claim_status || "waiting", health: plan.health };
  }

  const next = plan.next;
  const keepHidden = isAdminOnlyListing({
    id: row.id,
    slug: row.slug,
    name: row.name,
    licenseNumber: row.license_number,
    address: row.address,
    visibility: flags.visibility,
    isTest: flags.isTest,
  });
  if (keepHidden) {
    flags.visibility = "admin_only";
    flags.isTest = 1;
  }
  const markFounding = !subscriptionsEnabled() && row.id !== PROTECTED_LISTING_ID;
  try {
    await sql`
      update daycares
      set claimed_at = coalesce(claimed_at, now()),
          founding_member = founding_member or (claimed_at is null and ${markFounding}),
          claim_status = 'approved',
          listing_active = 1,
          verified = 1,
          license_number = ${next.licenseNumber || null},
          license_status = 'matched',
          registry_match_state = 'matched',
          license_verification_source = ${next.licenseVerificationSource || "admin"},
          license_verified_at = coalesce(license_verified_at, now()),
          visibility = ${flags.visibility},
          is_test = ${flags.isTest}
      where id = ${row.id}
    `;
    await syncVerifiedLocation(sql, row.id, Number(next.lat), Number(next.lng));
    if (plan.qaGateBypass) {
      const { writeTrustEvent } = await import("@/lib/server/trust");
      await writeTrustEvent(sql, {
        daycareId: row.id,
        actorUserId: input.actorUserId,
        kind: "qa_approve_bypass",
        note: "QA fixture approved without screening attestation or trust eligibility. A missing storefront photo did not block it. It stays off public search, the map, sitemaps, and parent booking.",
        payload: JSON.stringify({
          screening: false,
          trust: false,
          photos: "not_required",
          visibility: flags.visibility,
          isTest: flags.isTest,
        }),
      });
    }
    if (plan.canonicalClaimId) {
      await sql`
        update listing_claims
        set status = 'approved',
            reviewed_at = now(),
            reviewed_by = ${input.actorUserId},
            review_note = ${input.note?.trim() || null}
        where id = ${plan.canonicalClaimId}
      `;
      // A claimant's licence stays on the claim until this approval.
      await sql`
        update daycares d
        set license_photo = c.license_photo
        from listing_claims c
        where c.id = ${plan.canonicalClaimId}
          and c.daycare_id = d.id
          and d.id = ${row.id}
          and nullif(btrim(c.license_photo), '') is not null
      `;
      const claimant = await sql<{ user_id: string }>`
        select user_id from listing_claims where id = ${plan.canonicalClaimId} limit 1
      `;
      const ownerId = claimant[0]?.user_id;
      if (ownerId) {
        await sql`
          insert into provider_daycares (user_id, daycare_id)
          values (${ownerId}, ${row.id})
          on conflict (user_id, daycare_id) do nothing
        `;
        const { ensureOwnerMembership } = await import("@/lib/server/centre-access");
        await ensureOwnerMembership(sql, ownerId, row.id);
        try {
          const { subscriptionsEnabled } = await import("@/lib/features");
          if (subscriptionsEnabled()) {
            const { applyPendingClaimBoost } = await import("@/lib/server/stripe-lifecycle");
            await applyPendingClaimBoost(sql, ownerId);
          }
        } catch (err) {
          console.error("[kidease-stripe] claim boost apply failed", err);
        }
      }
    }
    for (const claimId of plan.suppressClaimIds) {
      await sql`
        update listing_claims
        set status = 'superseded',
            reviewed_at = now(),
            reviewed_by = ${input.actorUserId},
            review_note = coalesce(review_note, ${"Superseded by the canonical claim"})
        where id = ${claimId}
      `;
    }
    for (const daycareId of plan.suppressDaycareIds) {
      await sql`
        update daycares
        set listing_active = 0,
            claim_status = 'superseded'
        where id = ${daycareId}
      `;
      await sql`
        update listing_claims
        set status = 'superseded',
            reviewed_at = now(),
            reviewed_by = ${input.actorUserId},
            review_note = coalesce(review_note, ${"Superseded by the canonical centre"})
        where daycare_id = ${daycareId}
          and status <> 'superseded'
      `;
    }
  } catch (err) {
    console.error("[kidease-approve] write failed", err);
    const health: ApprovalHealth = {
      ok: false,
      failed: ["approved_live"],
      checks: [{ id: "approved_live", ok: false, detail: "Approved and Live could not be saved" }],
    };
    return { ok: false, status: row.claim_status || "waiting", health };
  }

  try {
    flushSearchMemo();
    resetNeonCatalogCache();
  } catch (err) {
    console.error("[kidease-approve] search memo flush failed", err);
    const health: ApprovalHealth = {
      ok: false,
      failed: ["search_memo"],
      checks: plan.health.checks.map((check) =>
        check.id === "search_memo" ? { ...check, ok: false, detail: "Search memo was not cleared" } : check,
      ),
    };
    health.failed = health.checks.filter((check) => !check.ok).map((check) => check.id);
    return { ok: false, status: "approved", health };
  }

  try {
    const { listCentreOwnerEmails } = await import("@/lib/server/thread-access");
    const { dispatchCustomerAlert } = await import("@/lib/server/alert-dispatch");
    const owners = await listCentreOwnerEmails(sql, row.id);
    await Promise.all(
      owners.map((owner) => {
        if (!owner.userId) return Promise.resolve();
        return dispatchCustomerAlert({
          userId: owner.userId,
          category: "claim",
          vars: { name: row.name, status: "approved" },
          href: "/provider",
          dedupeKey: `claim-approved:${row.id}:${owner.userId}`,
          // decideCentre already mails the claimant the approval in their language.
          // A fallback here sent a second, English-only copy.
          emailFallback: false,
        });
      }),
    );
  } catch (err) {
    console.error("[kidease-alert] claim push failed", err instanceof Error ? err.name : "error");
  }

  return { ok: true, status: "approved", health: plan.health };
}
