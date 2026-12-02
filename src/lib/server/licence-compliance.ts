/**
 * Admin's licence compliance list. The query lives in licence-compliance.server.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { LicenceComplianceReport } from "@/lib/licence-compliance";
import { requireAdmin } from "@/lib/server/roles";

/** Admin: every province, including claimed centres with no expiry date on file. */
export const listLicenceCompliance = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<LicenceComplianceReport> => {
    await requireAdmin(context.userId);
    const { loadLicenceCompliance } = await import("@/lib/server/licence-compliance.server");
    return loadLicenceCompliance({ province: "ALL", includeNoDate: true });
  });
