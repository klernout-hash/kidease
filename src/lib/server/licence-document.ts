/**
 * Licence document server functions. The work is in licence-document.server.ts.
 *   - The centre uploads its licence and sees what KidEase read from it.
 *   - Only a KidEase admin can approve it. Approval is what changes the listing.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import type { AdminLicenceDocument, LicenceDocumentState } from "@/lib/licence-document";
import { assertCentreCanMutateListing } from "@/lib/server/centre-access";
import { requireAdmin } from "@/lib/server/roles";

export const getLicenceDocument = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: { daycareId: string }) => input)
  .handler(async ({ context, data }): Promise<LicenceDocumentState> => {
    const daycareId = String(data.daycareId || "").trim();
    const sql = await getSql();
    await assertCentreCanMutateListing(sql, context.userId, daycareId);
    const { loadLicenceDocumentState } = await import("@/lib/server/licence-document.server");
    return loadLicenceDocumentState(sql, daycareId);
  });

export const uploadLicenceDocument = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId: string; dataUrl: string; mime: string; filename?: string }) => input)
  .handler(async ({ context, data }) => {
    const daycareId = String(data.daycareId || "").trim();
    const sql = await getSql();
    await assertCentreCanMutateListing(sql, context.userId, daycareId);
    const { storeLicenceDocument, loadLicenceDocumentState } = await import("@/lib/server/licence-document.server");
    const stored = await storeLicenceDocument({
      sql,
      userId: context.userId,
      daycareId,
      dataUrl: String(data.dataUrl || ""),
      mime: String(data.mime || ""),
      filename: data.filename,
    });
    if (!stored.ok) throw new Error(stored.error);
    return { ok: true as const, read: stored.read, state: await loadLicenceDocumentState(sql, daycareId) };
  });

export const listLicenceDocumentsToReview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<AdminLicenceDocument[]> => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const { listLicenceDocumentsForReview } = await import("@/lib/server/licence-document.server");
    return listLicenceDocumentsForReview(sql);
  });

export const reviewLicenceDocument = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { documentId: string; decision: "approved" | "rejected"; expiresOn?: string | null; reason?: string | null }) => input)
  .handler(async ({ context, data }) => {
    await requireAdmin(context.userId);
    if (data.decision !== "approved" && data.decision !== "rejected") throw new Error("Choose approve or reject.");
    const sql = await getSql();
    const { decideLicenceDocument } = await import("@/lib/server/licence-document.server");
    return decideLicenceDocument({
      sql,
      adminUserId: context.userId,
      documentId: String(data.documentId || "").trim(),
      decision: data.decision,
      expiresOn: data.expiresOn,
      reason: data.reason,
    });
  });
