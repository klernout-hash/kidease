#!/usr/bin/env node
import { pathToFileURL } from "node:url";

/**
 * Public production smoke. No sign-in and no paid vendor.
 *
 *   node scripts/live-smoke.mjs
 *
 * Cloudflare bot challenges (Super Bot Fight Mode managed challenge) are
 * reported as "challenged", not as a site failure: the runner was blocked,
 * which says nothing about whether the site is up. A run where every failure
 * is a challenge passes with a warning. A challenge never triggers rollback.
 *
 * Rollback is off by default. It runs only when a real (non-challenge)
 * failure happens, no probe was challenged, LIVE_SMOKE_AUTO_ROLLBACK=1, and
 * both VERCEL_TOKEN and VERCEL_PROJECT_ID are set. VERCEL_ORG_ID is the team
 * id when the project is on a team. See docs/guardrails.md.
 */
const CHECKS = [
  { name: "home", path: "/", statuses: [200], must: /KidEase/i, forbid: /Something went wrong/i },
  { name: "login", path: "/login", statuses: [200], forbid: /Something went wrong/i },
  { name: "fr-login", path: "/fr/login", statuses: [200], forbid: /Something went wrong/i },
  { name: "robots", path: "/robots.txt", statuses: [200], must: /User-agent:/i },
  { name: "sign-in-redirect", path: "/sign-in", statuses: [301, 302, 307, 308], location: /\/login(?:\?|$)/ },
  { name: "sign-up-redirect", path: "/sign-up", statuses: [301, 302, 307, 308], location: /\/signup(?:\?|$)/ },
];

export function smokeConfig(env = process.env) {
  const token = String(env.VERCEL_TOKEN || "").trim();
  const projectId = String(env.VERCEL_PROJECT_ID || "").trim();
  return {
    base: String(env.SMOKE_BASE_URL || "https://www.kidease.ca").replace(/\/$/, ""),
    token,
    projectId,
    teamId: String(env.VERCEL_ORG_ID || "").trim(),
    autoRollback: String(env.LIVE_SMOKE_AUTO_ROLLBACK || "").trim() === "1",
    canRollback: Boolean(token && projectId) && String(env.LIVE_SMOKE_AUTO_ROLLBACK || "").trim() === "1",
  };
}

/**
 * True when the response is a Cloudflare challenge or bot block page rather
 * than the app. Cloudflare sets `cf-mitigated: challenge` on challenge
 * responses; the body check covers older interstitials.
 */
export function isCloudflareChallenge(response) {
  const status = Number(response.status);
  if (status !== 403 && status !== 503 && status !== 429) return false;
  const header = (name) => String(response.headers?.[name] ?? "").toLowerCase();
  if (header("cf-mitigated").includes("challenge")) return true;
  const fromCloudflare = header("server").includes("cloudflare") || Boolean(header("cf-ray"));
  const body = String(response.body || "");
  return fromCloudflare && /challenge-platform|Just a moment|cf-chl-|Attention Required/i.test(body);
}

export function judgeProbe({ statuses, must, forbid, location }, response) {
  const status = response.status;
  const body = String(response.body || "");
  const loc = String(response.location || "");
  if (!statuses.includes(status)) return `status ${status}`;
  if (forbid && forbid.test(body)) return "error screen in the body";
  if (must && !must.test(body)) return "body missed the expected text";
  if (location && !location.test(loc)) return `location ${loc || "(none)"}`;
  return "";
}

export function previousReadyDeployment(deployments, now = Date.now()) {
  const ready = (deployments || [])
    .filter((row) => {
      const state = String(row.readyState || row.state || "").toUpperCase();
      return state === "READY" && (row.target === "production" || !row.target);
    })
    .sort((a, b) => Number(b.created || b.createdAt || 0) - Number(a.created || a.createdAt || 0));
  const current = ready[0];
  const previous = ready[1];
  if (!previous?.uid) return null;
  const ageMs = now - Number(current?.created || now);
  return { currentId: current?.uid || "", previousId: previous.uid, ageMs };
}

export function rollbackRequest(config, deploymentId) {
  const params = new URLSearchParams({ description: "KidEase live smoke failed" });
  if (config.teamId) params.set("teamId", config.teamId);
  return {
    url: `https://api.vercel.com/v1/projects/${encodeURIComponent(config.projectId)}/rollback/${encodeURIComponent(deploymentId)}?${params}`,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
    },
  };
}

/**
 * The checker's request headers. When LIVE_SMOKE_PASS is set (a GitHub secret),
 * it is sent as `x-kidease-smoke`; a Cloudflare custom rule lets only requests
 * with that exact value skip the bot check. Without it, nothing changes and a
 * challenge is still reported as "not checked". The value is never logged.
 */
export function smokeHeaders(env = process.env) {
  const headers = { "User-Agent": "KidEase-LiveSmoke/1.0 (+https://github.com/klernout-hash/kidease)" };
  const pass = String(env.LIVE_SMOKE_PASS || "").trim();
  if (pass) headers["x-kidease-smoke"] = pass;
  return headers;
}

async function probe(base, check, fetchImpl, env = process.env) {
  const response = await fetchImpl(`${base}${check.path}`, {
    redirect: "manual",
    headers: smokeHeaders(env),
  });
  const status = response.status;
  const needBody = check.must || check.forbid || status === 403 || status === 503 || status === 429;
  const body = needBody ? await response.text() : "";
  const headers = {
    "cf-mitigated": response.headers.get("cf-mitigated") || "",
    server: response.headers.get("server") || "",
    "cf-ray": response.headers.get("cf-ray") || "",
  };
  if (isCloudflareChallenge({ status, body, headers })) {
    return { name: check.name, ok: false, challenged: true, note: `HTTP ${status} Cloudflare challenge (runner blocked, not a site failure)` };
  }
  const reason = judgeProbe(check, {
    status,
    body,
    location: response.headers.get("location") || "",
  });
  return { name: check.name, ok: !reason, challenged: false, note: reason || `HTTP ${status}` };
}

async function listProductionDeployments(config, fetchImpl) {
  const params = new URLSearchParams({
    projectId: config.projectId,
    target: "production",
    limit: "8",
  });
  if (config.teamId) params.set("teamId", config.teamId);
  const response = await fetchImpl(`https://api.vercel.com/v6/deployments?${params}`, {
    headers: { Authorization: `Bearer ${config.token}` },
  });
  if (!response.ok) throw new Error(`deployment list HTTP ${response.status}`);
  const json = await response.json();
  return json.deployments || [];
}

/**
 * A challenged probe was not checked at all, so a run with challenges is never
 * reported as green (scorecard 2a, 3 Dec 2026). It still does not fail the run
 * or roll production back: the challenge is the bot protection, not the site.
 */
export function challengedHeadline(challenged, results) {
  const names = challenged.map((row) => (row.name === "home" ? "home page" : row.name)).join(", ");
  return `CHALLENGED: ${challenged.length} of ${results.length} probes not checked (${names}). Not green.`;
}

/** Markdown for the GitHub step summary. Probe names and notes only. */
export function smokeSummary(verdict) {
  const rows = verdict.results || [];
  const challenged = rows.filter((row) => row.challenged);
  const failed = rows.filter((row) => !row.ok && !row.challenged);
  const head = failed.length
    ? `## Live smoke: FAILED (${failed.length} of ${rows.length})`
    : challenged.length
      ? `## Live smoke: NOT CHECKED, ${challengedHeadline(challenged, rows)}`
      : `## Live smoke: all ${rows.length} probes ok`;
  const lines = rows.map((row) => `| ${row.name} | ${row.ok ? "ok" : row.challenged ? "not checked (Cloudflare challenge)" : "FAIL"} | ${String(row.note || "").replace(/\|/g, "/")} |`);
  return [head, "", "| Probe | Result | Note |", "| --- | --- | --- |", ...lines, ""].join("\n");
}

export async function runLiveSmoke({ env = process.env, fetchImpl = fetch, log = console.log } = {}) {
  const config = smokeConfig(env);
  const results = [];
  for (const check of CHECKS) {
    try {
      results.push(await probe(config.base, check, fetchImpl, env));
    } catch (err) {
      results.push({ name: check.name, ok: false, note: err instanceof Error ? err.message : String(err) });
    }
  }
  const challenged = results.filter((row) => row.challenged);
  const failed = results.filter((row) => !row.ok && !row.challenged);
  for (const row of results) {
    log(`[live-smoke] ${row.ok ? "ok" : row.challenged ? "CHALLENGED" : "FAIL"}  ${row.name} — ${row.note}`);
  }
  if (failed.length === 0) {
    if (challenged.length > 0) {
      log(
        `::warning title=Live smoke challenged::Cloudflare challenged ${challenged.length} of ${results.length} probes from the GitHub runner. This is the bot-protection posture, not a site failure. No rollback.`,
      );
      log(`[live-smoke] RESULT: ${challengedHeadline(challenged, results)}`);
      return { ok: true, challenged: true, rolledBack: false, results };
    }
    log(`[live-smoke] RESULT: all ${results.length} probes checked and ok.`);
    return { ok: true, challenged: false, rolledBack: false, results };
  }

  if (challenged.length > 0) {
    log("[live-smoke] rollback skipped: some probes were challenged by Cloudflare, so the signal is not trustworthy enough to revert production.");
    return { ok: false, challenged: true, rolledBack: false, results };
  }

  if (!config.canRollback) {
    log(
      "[live-smoke] rollback skipped. Automatic rollback is off unless LIVE_SMOKE_AUTO_ROLLBACK=1 and the VERCEL_TOKEN / VERCEL_PROJECT_ID secrets are set. This script does not change Vercel or GitHub settings.",
    );
    return { ok: false, challenged: false, rolledBack: false, results };
  }

  try {
    const deployments = await listProductionDeployments(config, fetchImpl);
    const target = previousReadyDeployment(deployments);
    if (!target) {
      log("[live-smoke] no previous READY production deployment to roll back to");
      return { ok: false, rolledBack: false, results };
    }
    const request = rollbackRequest(config, target.previousId);
    const response = await fetchImpl(request.url, request.init);
    if (!response.ok) {
      log(`[live-smoke] rollback HTTP ${response.status}`);
      return { ok: false, rolledBack: false, results };
    }
    log(`[live-smoke] rolled production back to ${target.previousId}`);
    return { ok: false, challenged: false, rolledBack: true, results };
  } catch (err) {
    log(`[live-smoke] rollback failed: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, rolledBack: false, results };
  }
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invoked) {
  const verdict = await runLiveSmoke();
  const { appendFileSync } = await import("node:fs");
  const challengedCount = (verdict.results || []).filter((row) => row.challenged).length;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${smokeSummary(verdict)}\n`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `challenged=${challengedCount}\ntotal=${(verdict.results || []).length}\n`);
  }
  process.exitCode = verdict.ok ? 0 : 1;
}
