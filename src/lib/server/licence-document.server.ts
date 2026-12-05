/**
 * Licence document: storage, the automatic date read, and the review writes.
 * Server only. The server fns in licence-document.ts do the access checks first.
 */
import { callAi } from "@/lib/ai/client";
import type { getSql } from "@/lib/db";
import {
  LICENCE_DOC_FEATURE,
  LICENCE_DOC_KIND,
  LICENCE_READ_SYSTEM,
  LICENCE_READ_USER,
  acceptLicenceRead,
  isImageMime,
  licenceReadSchema,
  reviewerLicenceDate,
  type AdminLicenceDocument,
  type LicenceDocReview,
  type LicenceDocumentState,
  type LicenceDocumentView,
  type LicenceRead,
} from "@/lib/licence-document";
import { licenceApprovalGrantsBadge } from "@/lib/licence-compliance";
import { resolvePrivateR2Config } from "@/lib/server/r2";
import { UPLOAD_IMAGE_MAX_PIXELS } from "@/lib/upload-limits";
import { writeTrustEvent } from "@/lib/server/trust";
import { nid } from "@/lib/utils";

type Sql = Awaited<ReturnType<typeof getSql>>;

/** The model takes a data URL up to this many characters (see safeImageDataUrl in the AI client). */
const AI_IMAGE_MAX_CHARS = 470_000;

/**
 * Uploads need the private bucket in production. Outside production the small
 * inline fallback in private-docs.ts is enough for tests and previews.
 * When this is false the centre keeps the typed date field, so nobody is locked out.
 */
export function licenceUploadAvailable(env: Record<string, string | undefined> = process.env): boolean {
  if (resolvePrivateR2Config(env).ok) return true;
  return (env.VERCEL_ENV || "").trim() !== "production";
}

type DocRow = {
  id: string;
  daycare_id: string;
  filename: string | null;
  expires_on: string | null;
  review_status: string | null;
  review_reason: string | null;
  created_at: string | null;
};

function asReview(value: string | null): LicenceDocReview {
  return value === "approved" || value === "rejected" ? value : "pending";
}

function toView(row: DocRow): LicenceDocumentView {
  return {
    id: row.id,
    filename: row.filename,
    expiresOn: row.expires_on ? String(row.expires_on).slice(0, 10) : null,
    reviewStatus: asReview(row.review_status),
    reviewReason: row.review_reason,
    uploadedAt: row.created_at ? String(row.created_at) : null,
  };
}

export async function loadLicenceDocumentState(sql: Sql, daycareId: string): Promise<LicenceDocumentState> {
  const centre = await sql<{ license_expiry: string | null }>`
    select license_expiry::text as license_expiry from daycares where id = ${daycareId} limit 1
  `;
  const rows = await sql<DocRow>`
    select id, daycare_id, filename, expires_on::text as expires_on, review_status, review_reason, created_at::text as created_at
    from centre_documents
    where daycare_id = ${daycareId} and kind = ${LICENCE_DOC_KIND}
    order by created_at desc
    limit 1
  `.catch(() => [] as DocRow[]);
  return {
    uploadAvailable: licenceUploadAvailable(),
    expiryOnFile: centre[0]?.license_expiry ? String(centre[0].license_expiry).slice(0, 10) : null,
    latest: rows[0] ? toView(rows[0]) : null,
  };
}

/** A JPEG small enough for the model, made here from the stored bytes. The browser is not trusted to supply it. */
async function modelImage(body: Buffer): Promise<string | null> {
  try {
    const sharp = (await import("sharp")).default;
    for (const [edge, quality] of [
      [1600, 78],
      [1200, 70],
      [900, 62],
    ] as const) {
      const out = await sharp(body, { limitInputPixels: UPLOAD_IMAGE_MAX_PIXELS })
        .rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality })
        .toBuffer();
      const url = `data:image/jpeg;base64,${out.toString("base64")}`;
      if (url.length <= AI_IMAGE_MAX_CHARS) return url;
    }
  } catch (error) {
    console.error("[licence-document] could not prepare the image", error instanceof Error ? error.message : "unknown");
  }
  return null;
}

/** Ask the model for the date. Any failure means "none": a reviewer enters it from the file. */
export async function readLicenceDate(input: { body: Buffer; mime: string; userId: string }): Promise<LicenceRead> {
  const none: LicenceRead = { expiresOn: null, licenceNumber: null, source: "none" };
  if (!isImageMime(input.mime)) return none;
  const image = await modelImage(input.body);
  if (!image) return none;
  try {
    const { logAiCall, readAiCache, writeAiCache } = await import("@/lib/server/ai-usage");
    const result = await callAi({
      feature: LICENCE_DOC_FEATURE,
      system: LICENCE_READ_SYSTEM,
      user: LICENCE_READ_USER,
      schema: licenceReadSchema,
      imageDataUrl: image,
      maxTokens: 120,
      userId: input.userId,
      deps: {
        log: logAiCall,
        readCache: readAiCache,
        writeCache: (key, text) => writeAiCache(LICENCE_DOC_FEATURE, key, text),
      },
    });
    return acceptLicenceRead(result.ok ? result.data : null);
  } catch (error) {
    console.error("[licence-document] read failed", error instanceof Error ? error.message : "unknown");
    return none;
  }
}

/**
 * Called by the licence upload route after the file is stored. Reads the date and leaves a
 * pending review row that points at the same stored file. Nothing on the listing changes here.
 * A failure is logged and swallowed: the upload itself must not fail because the read did.
 */
export async function recordLicenceUpload(input: {
  sql: Sql;
  userId: string;
  daycareId: string;
  storageRef: string;
  body: Buffer;
  mime: string;
  filename?: string | null;
}): Promise<{ id: string; read: LicenceRead } | null> {
  try {
    const read = await readLicenceDate({ body: input.body, mime: input.mime, userId: input.userId });
    const id = nid("cdc");
    // An older upload that was never approved is replaced. Approved ones stay as the record.
    await input.sql`
      delete from centre_documents
      where daycare_id = ${input.daycareId} and kind = ${LICENCE_DOC_KIND} and review_status <> 'approved'
    `;
    const inserted = await input.sql<{ id: string }>`
      insert into centre_documents (
        id, daycare_id, kind, policy_key, filename, mime, storage_ref, expires_on, review_status, updated_at
      ) values (
        ${id}, ${input.daycareId}, ${LICENCE_DOC_KIND}, ${null}, ${String(input.filename || "licence").slice(0, 160)},
        ${input.mime}, ${input.storageRef}, ${read.expiresOn}, 'pending', now()
      )
      returning id
    `;
    if (!inserted[0]?.id) return null;
    await writeTrustEvent(input.sql, {
      daycareId: input.daycareId,
      actorUserId: input.userId,
      kind: "license_document",
      note: "Licence document is waiting for a KidEase review. The expiry date on the listing is unchanged until it is approved.",
      payload: JSON.stringify({ documentId: id, readDate: read.expiresOn, read: read.source }),
    }).catch(() => undefined);
    return { id, read };
  } catch (error) {
    console.error("[licence-document] could not record the upload for review", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

/** How many older claim files one load of the review list picks up. Each can cost one model call. */
export const CLAIM_LICENCE_BACKFILL_LIMIT = 3;

/**
 * Claims that were waiting before the licence review list existed have a licence file but no
 * review row, so a reviewer could never approve their expiry date and the claim could never be
 * approved. This gives each such claim a row that points at the file the centre already sent.
 * Only waiting claims: a centre that is already claimed is left alone (Kyle, Dec 2 2026).
 */
export async function queueWaitingClaimLicences(sql: Sql, adminUserId: string): Promise<number> {
  const claims = await sql<{ daycare_id: string; user_id: string | null; license_photo: string }>`
    select distinct on (lc.daycare_id) lc.daycare_id, lc.user_id, lc.license_photo
    from listing_claims lc
    join daycares d on d.id = lc.daycare_id
    where lc.status = 'waiting'
      and nullif(btrim(coalesce(lc.license_photo, '')), '') is not null
      and d.license_expiry is null
      and d.claimed_at is null
      and not exists (
        select 1 from centre_documents cd where cd.daycare_id = lc.daycare_id and cd.kind = ${LICENCE_DOC_KIND}
      )
    order by lc.daycare_id, lc.created_at desc
    limit ${CLAIM_LICENCE_BACKFILL_LIMIT}
  `.catch(() => []);
  let queued = 0;
  for (const claim of claims) {
    const storageRef = String(claim.license_photo).trim();
    let recorded: { id: string } | null = null;
    try {
      const { loadPrivateDoc } = await import("@/lib/server/private-docs");
      const file = await loadPrivateDoc(storageRef, null, "licence");
      recorded = await recordLicenceUpload({
        sql,
        userId: claim.user_id || adminUserId,
        daycareId: claim.daycare_id,
        storageRef,
        body: file.body,
        mime: file.mime,
      });
    } catch (error) {
      console.error("[licence-document] claim file not loaded", error instanceof Error ? error.message : "unknown");
    }
    if (!recorded) {
      // The file could not be opened or read. The reviewer still gets the row, and can reject it
      // so the centre uploads again. The row also stops this claim from being picked up twice.
      const bare = await sql<{ id: string }>`
        insert into centre_documents (id, daycare_id, kind, policy_key, filename, mime, storage_ref, expires_on, review_status, updated_at)
        values (${nid("cdc")}, ${claim.daycare_id}, ${LICENCE_DOC_KIND}, ${null}, ${"licence"}, ${null}, ${storageRef}, ${null}, 'pending', now())
        returning id
      `.catch(() => []);
      if (!bare[0]?.id) continue;
    }
    queued += 1;
  }
  return queued;
}

export async function listLicenceDocumentsForReview(sql: Sql, adminUserId?: string): Promise<AdminLicenceDocument[]> {
  if (adminUserId) await queueWaitingClaimLicences(sql, adminUserId).catch(() => 0);
  const rows = await sql<
    DocRow & { name: string | null; city: string | null; province: string | null; license_expiry: string | null; license_status: string | null }
  >`
    select cd.id, cd.daycare_id, cd.filename, cd.expires_on::text as expires_on, cd.review_status, cd.review_reason,
      cd.created_at::text as created_at, d.name, d.city, d.province,
      d.license_expiry::text as license_expiry, d.license_status
    from centre_documents cd
    join daycares d on d.id = cd.daycare_id
    where cd.kind = ${LICENCE_DOC_KIND} and cd.review_status = 'pending'
    order by cd.created_at asc
    limit 200
  `.catch(() => []);
  return rows.map((row) => ({
    ...toView(row),
    daycareId: row.daycare_id,
    centreName: String(row.name || "").trim() || row.daycare_id,
    city: String(row.city || "").trim(),
    province: String(row.province || "").trim().toUpperCase(),
    expiryOnFile: row.license_expiry ? String(row.license_expiry).slice(0, 10) : null,
    licenseStatus: String(row.license_status || "").trim().toLowerCase(),
  }));
}

/**
 * A reviewer's decision. Approve needs a date (the one read, or the one the reviewer
 * typed from the document) and writes it to the listing in the same transaction-sized step.
 * A reviewer's "expired" mark is cleared by the approval; suspended and revoked are not.
 */
export async function decideLicenceDocument(input: {
  sql: Sql;
  adminUserId: string;
  documentId: string;
  decision: "approved" | "rejected";
  expiresOn?: string | null;
  reason?: string | null;
}): Promise<{ ok: true; status: "approved" | "rejected"; expiresOn: string | null; badge: boolean }> {
  const reason = String(input.reason || "").trim().slice(0, 500);
  if (input.decision === "rejected") {
    if (reason.length < 3) throw new Error("Add a short reason.");
    const rejected = await input.sql<{ daycare_id: string }>`
      update centre_documents
      set review_status = 'rejected', review_reason = ${reason}, reviewed_by = ${input.adminUserId}, reviewed_at = now(), updated_at = now()
      where id = ${input.documentId} and kind = ${LICENCE_DOC_KIND} and review_status = 'pending'
      returning daycare_id
    `;
    if (!rejected[0]) throw new Error("File not found, or already reviewed.");
    await writeTrustEvent(input.sql, {
      daycareId: rejected[0].daycare_id,
      actorUserId: input.adminUserId,
      kind: "license_document_rejected",
      note: reason,
      payload: JSON.stringify({ documentId: input.documentId }),
    }).catch(() => undefined);
    return { ok: true, status: "rejected", expiresOn: null, badge: false };
  }
  const date = reviewerLicenceDate(input.expiresOn);
  if (!date) throw new Error("Enter the expiry date printed on the licence.");
  const approved = await input.sql<{ daycare_id: string }>`
    update centre_documents
    set review_status = 'approved', review_reason = ${reason || null}, expires_on = ${date},
        reviewed_by = ${input.adminUserId}, reviewed_at = now(), updated_at = now()
    where id = ${input.documentId} and kind = ${LICENCE_DOC_KIND} and review_status = 'pending'
    returning daycare_id
  `;
  if (!approved[0]) throw new Error("File not found, or already reviewed.");
  const daycareId = approved[0].daycare_id;
  const listing = await input.sql<{ license_status: string | null; claimed: boolean }>`
    select license_status, (claimed_at is not null) as claimed from daycares where id = ${daycareId} limit 1
  `;
  // Kyle, Dec 2 2026: a reviewed licence document also gives a claimed centre "Licence verified".
  const badge = licenceApprovalGrantsBadge({
    licenseStatus: listing[0]?.license_status,
    claimed: listing[0]?.claimed === true,
    expiresOn: date,
  });
  if (badge) {
    await input.sql`
      update daycares
      set license_expiry = ${date},
          license_status = 'matched',
          license_verification_source = 'admin',
          license_verified_at = now()
      where id = ${daycareId}
        and lower(btrim(coalesce(license_status, ''))) not in ('suspended', 'revoked')
    `;
  } else {
    await input.sql`
      update daycares
      set license_expiry = ${date},
          license_status = case when lower(btrim(coalesce(license_status, ''))) = 'expired' then 'unverified' else license_status end,
          license_verification_source = coalesce(license_verification_source, ${"provider"})
      where id = ${daycareId}
    `;
  }
  await writeTrustEvent(input.sql, {
    daycareId,
    actorUserId: input.adminUserId,
    kind: "license_document_approved",
    note: badge
      ? "KidEase reviewer approved the licence document, set the expiry date from it, and marked the licence verified."
      : "KidEase reviewer approved the licence document and set the expiry date from it.",
    payload: JSON.stringify({ documentId: input.documentId, licenseExpiry: date, licenceVerified: badge }),
  }).catch(() => undefined);
  return { ok: true, status: "approved", expiresOn: date, badge };
}
