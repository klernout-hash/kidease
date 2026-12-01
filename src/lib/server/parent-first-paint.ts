import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { LOADER_SETTLE_MS, withTimeout } from "@/lib/timeout";

/**
 * Parent home's bills, tours and requests for the first server render, so
 * the home paints complete instead of growing as each list arrives. Each
 * read is the same auth-checked server function the desk calls for this
 * signed-in parent; a failed one is left for the desk to load as before.
 */
export const getParentFirstPaint = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [{ listParentBills }, { listTourRequests }, { listLeadRequests }] = await Promise.all([
      import("@/lib/server/billing"),
      import("@/lib/server/tours"),
      import("@/lib/server/lead-requests"),
    ]);
    const [bills, tours, leads] = await Promise.all([
      withTimeout(listParentBills(), LOADER_SETTLE_MS, "parent-first-paint-bills"),
      withTimeout(listTourRequests({ data: { desk: "parent" } }), LOADER_SETTLE_MS, "parent-first-paint-tours"),
      withTimeout(listLeadRequests({ data: { desk: "parent" } }), LOADER_SETTLE_MS, "parent-first-paint-leads"),
    ]);
    return {
      viewerId: context.userId,
      bills: Array.isArray(bills?.bills) ? bills.bills : [],
      tours: Array.isArray(tours) ? tours : [],
      leads: Array.isArray(leads) ? leads : [],
    };
  });
