import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { HEALTH_BANNER_HIDDEN_COOKIE, parseBannerHiddenDay } from "@/lib/second-factor-policy";
import { authMiddleware } from "@/lib/auth/middleware";
import { PROVIDER_FIRST_PAINT_MS, withTimeout } from "@/lib/timeout";

function settled<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

/**
 * The daycare desk's first screen for the server render: the desk read,
 * Today's feeds (requests, tours, pipeline, leads) and the health
 * second-factor banner state. Each is the same auth-checked server function
 * the desk calls in the browser, for this signed-in account only; a failed
 * one is null and the desk loads it in the browser as before.
 */
export const getProviderFirstPaint = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [{ getProvider }, { listDaycareIncoming }, { listTourRequests }, { listCentrePipeline }, { listLeadRequests }, { getEmailCodePreference }] =
      await Promise.all([
        import("@/lib/server/family"),
        import("@/lib/server/enrol-queue"),
        import("@/lib/server/tours"),
        import("@/lib/server/crm-pipeline"),
        import("@/lib/server/lead-requests"),
        import("@/lib/server/second-factor"),
      ]);
    const timed = <T,>(work: Promise<T>, label: string) => withTimeout(work, PROVIDER_FIRST_PAINT_MS, `provider-first-paint-${label}`);
    const [desk, requests, tours, pipeline, leads, emailCode] = await Promise.allSettled([
      timed(getProvider(), "desk"),
      timed(listDaycareIncoming(), "requests"),
      timed(listTourRequests({ data: { desk: "centre" } }), "tours"),
      timed(listCentrePipeline(), "pipeline"),
      timed(listLeadRequests({ data: { desk: "centre" } }), "leads"),
      timed(getEmailCodePreference(), "email-code"),
    ]);
    const code = settled(emailCode);
    return {
      viewerId: context.userId,
      desk: settled(desk),
      requests: settled(requests),
      tours: settled(tours),
      pipeline: settled(pipeline),
      leads: settled(leads),
      healthBanner: code
        ? {
            providerPrompt: code.providerPrompt,
            providerLocked: code.providerLocked,
            graceEndsDay: code.graceEndsDay ?? null,
            // "Hide" on this device, so the first HTML already shows the folded line.
            hiddenFor: parseBannerHiddenDay(getCookie(HEALTH_BANNER_HIDDEN_COOKIE)),
          }
        : null,
    };
  });
