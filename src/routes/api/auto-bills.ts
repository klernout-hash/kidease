import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth";
import { pingCronHeartbeat } from "@/lib/server/cron-heartbeat";
import { logSecurityEvent, requestIp } from "@/lib/server/security-events";
import { autoMonthlyBillsEnabled } from "@/lib/features";

/**
 * Monthly bills job (daily cron). Off by default: with FEATURE_AUTO_MONTHLY_BILLS
 * off this answers 204 before it touches the database. See docs/auto-monthly-bills.md.
 */
async function run(request: Request) {
  const ip = requestIp(request);
  if (!cronAuthorized(request)) {
    await logSecurityEvent({
      kind: "auto_bills_denied",
      ip,
      detail: "missing or invalid cron secret",
    });
    return new Response("Unauthorized", { status: 401 });
  }
  if (!autoMonthlyBillsEnabled()) return new Response(null, { status: 204 });
  try {
    const { runAutoMonthlyBillsNow } = await import("@/lib/server/auto-bills");
    const result = await runAutoMonthlyBillsNow();
    await logSecurityEvent({ kind: "auto_bills_run", ip, detail: result.mode });
    if (result.ok && result.mode === "live") await pingCronHeartbeat("auto-bills");
    return Response.json(
      {
        ok: result.ok,
        mode: result.mode,
        reason: result.reason ?? null,
        scanned: result.scanned,
        wouldBill: result.wouldBill,
        created: result.created,
        sent: result.sent,
        skipped: result.skipped,
        failed: result.failed.length,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    // Driver errors can carry connection details. Return only a fixed result.
    await logSecurityEvent({ kind: "auto_bills_run", ip, detail: "failed" });
    return Response.json(
      { ok: false, error: "auto-bills-failed" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}

export const Route = createFileRoute("/api/auto-bills")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
