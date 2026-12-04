import { createFileRoute } from "@tanstack/react-router";
import { cronAuthorized } from "@/lib/cron-auth";
import { pingCronHeartbeat } from "@/lib/server/cron-heartbeat";
import { shouldDeferRankingMarketToInngest } from "@/lib/inngest";
import { runRankingMarketJob } from "@/lib/server/ranking-market";
import { runBadgeSweep } from "@/lib/server/badges.server";
import { logSecurityEvent, requestIp } from "@/lib/server/security-events";

async function run(request: Request) {
  const ip = requestIp(request);
  if (!cronAuthorized(request)) {
    await logSecurityEvent({ kind: "ranking_market_denied", ip, detail: "missing or invalid cron secret" });
    return new Response("Unauthorized", { status: 401 });
  }
  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  // Badges ride this daily slot (no new Vercel cron). Daily: move up, warn, drop on a failed
  // trust gate. On the 1st (Winnipeg): step down where the 14-day warning has run.
  // A badge failure never fails the ranking job.
  const badges = dryRun
    ? { skipped: true, reason: "dry-run", checked: 0, changed: 0 }
    : await runBadgeSweep().catch(() => ({ skipped: true, reason: "error", checked: 0, changed: 0 }));
  await logSecurityEvent({ kind: "ranking_market_run", ip, detail: `badges:${badges.reason}:${badges.changed}`.slice(0, 180) });
  if (shouldDeferRankingMarketToInngest(request)) {
    await logSecurityEvent({ kind: "ranking_market_run", ip, detail: "deferred-inngest" });
    return Response.json({ ok: true, skipped: true, via: "inngest", reason: "inngest-owns-schedule", badges });
  }
  const result = await runRankingMarketJob({ dryRun });
  await logSecurityEvent({ kind: "ranking_market_run", ip, detail: dryRun ? "dry-run" : "ok" });
  await pingCronHeartbeat("ranking-market");
  return Response.json({ ...result, badges });
}

export const Route = createFileRoute("/api/ranking-market")({
  server: {
    handlers: {
      GET: ({ request }) => run(request),
      POST: ({ request }) => run(request),
    },
  },
});
