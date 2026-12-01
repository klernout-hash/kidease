#!/usr/bin/env node
/**
 * iOS simulator desks: merge results, count the macOS minutes, push to `desk-screens`.
 *
 *   node scripts/ios-sim-publish.mjs report --dir=artifacts/ios --run=<run id> --sha=<sha>
 *   node scripts/ios-sim-publish.mjs push   --dir=artifacts/ios --run=<run id> --keep=5
 *
 * report: index.json + summary.md (App Store x device x desk, one table per pass) and the run's
 *         billed macOS minutes and cost from the Actions API (GITHUB_TOKEN with actions: read).
 * push:   adds <dir> under ios/<run id>/ as a normal commit on top of the branch tip (no force
 *         push, nothing outside ios/ touched), keeps the newest --keep ios runs, retries races.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DESKS, MACOS_USD_PER_MINUTE, PROFILES, deskCell, keyboardIssues } from "./ios-sim-lib.mjs";

export const BRANCH = "desk-screens";
export const PREFIX = "ios";
const PASS_LABEL = { en: "English", fr: "French", "en-dark": "Dark Mode (English)", "en-xxxl": "Largest Dynamic Type (English)" };

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

export function validRun(run) {
  if (!/^[0-9]{1,20}(-[0-9]{1,3})?$/.test(String(run))) throw new Error(`ios-sim-publish: bad run id ${run}`);
  return String(run);
}

export function keptRuns({ current, existing, keep }) {
  const others = existing.filter((r) => r !== current && /^[0-9]+(-[0-9]+)?$/.test(r)).sort((a, b) => Number(b.split("-")[0]) - Number(a.split("-")[0]));
  return [current, ...others].slice(0, Math.max(1, keep));
}

export function loadResults(dir) {
  return PROFILES.map((p) => {
    const file = join(dir, p.id, "result.json");
    return existsSync(file) ? { ...JSON.parse(readFileSync(file, "utf8")), id: p.id } : { id: p.id, label: p.label, missing: true, passes: {} };
  });
}

/** Billed minutes per job: GitHub rounds each job up to a whole minute. */
export function billedMinutes(jobs) {
  let macos = 0;
  let linux = 0;
  const rows = [];
  for (const j of jobs) {
    if (!j.started_at || !j.completed_at) continue;
    const ms = Date.parse(j.completed_at) - Date.parse(j.started_at);
    if (!(ms > 0)) continue;
    const min = Math.ceil(ms / 60000);
    const mac = (j.labels || []).some((l) => /macos/i.test(l));
    if (mac) macos += min;
    else linux += min;
    rows.push({ name: j.name, minutes: min, macos: mac });
  }
  return { macos, linux, usd: Math.round(macos * MACOS_USD_PER_MINUTE * 100) / 100, rows };
}

export async function fetchCost({ repo, runId, token }) {
  if (!repo || !runId || !token) return null;
  const h = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" };
  const jobs = [];
  for (let page = 1; page <= 5; page += 1) {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${runId}/jobs?per_page=100&page=${page}`, { headers: h });
    if (!r.ok) break;
    const j = await r.json();
    jobs.push(...(j.jobs || []));
    if ((j.jobs || []).length < 100) break;
  }
  const cost = billedMinutes(jobs);
  try {
    const t = await fetch(`https://api.github.com/repos/${repo}/actions/runs/${runId}/timing`, { headers: h });
    if (t.ok) cost.timing = await t.json();
  } catch {
    /* optional */
  }
  return cost;
}

export function buildReport(results, { run, sha, repo, cost, prefix = `${PREFIX}/${run}` } = {}) {
  const linkBase = repo ? `https://github.com/${repo}/blob/${BRANCH}/${prefix}` : ".";
  const lines = [`# iOS simulator desks: run ${run}${sha ? ` (${sha})` : ""}`, ""];
  lines.push("Real KidEase iOS app (Debug, simulator) on the closest simulator models the runner has. WKWebView on the CI job's loopback preview with the E2E role fixture; no real accounts. Report only, manual runs only.", "");
  if (cost) {
    lines.push(`**Cost:** ${cost.macos} billed macOS minutes x $${MACOS_USD_PER_MINUTE} = **$${cost.usd.toFixed(2)}** (plus ${cost.linux} Linux minutes; this report job still running is not counted).`, "");
  }
  lines.push("## Devices used", "", "| Profile | Simulator used | iOS | Exact model? | Points | Tap tool |", "|---|---|---|---|---|---|");
  for (const r of results) {
    const d = r.device;
    const first = Object.values(r.passes || {}).flatMap((p) => Object.values(p.desks || {})).flatMap((x) => x.screens || []).find((s) => s.audit);
    lines.push(`| ${r.label || r.id} | ${d ? d.type : "-"} | ${d ? d.runtime : "-"} | ${d ? (d.exact ? "yes" : "closest") : (r.notes || []).join("; ").slice(0, 80) || "not run"} | ${first ? `${first.audit.vw}x${first.audit.vh}@${first.audit.dpr}x` : "?"} | ${d ? d.tapTool : "-"} |`);
  }
  lines.push("");
  const passIds = ["en", "fr", "en-dark", "en-xxxl"];
  const byDesk = Object.fromEntries(DESKS.map((d) => [d, []]));
  lines.push("## App Store x device x desk", "");
  for (const pid of passIds) {
    const rows = results.filter((r) => r.passes && r.passes[pid]);
    if (!rows.length) continue;
    lines.push(`### ${PASS_LABEL[pid] || pid}`, "", `| Device | ${DESKS.join(" | ")} |`, `|---|${DESKS.map(() => "---").join("|")}|`);
    for (const r of rows) {
      const p = r.passes[pid];
      const cells = DESKS.map((desk) => (p.error ? "launch failed" : deskCell(p.desks && p.desks[desk]).text.replace(/\|/g, "/")));
      lines.push(`| ${r.label || r.id} | ${cells.join(" | ")} |`);
      for (const desk of DESKS) {
        const dr = p.desks && p.desks[desk];
        if (!dr) continue;
        const dev = `${r.id} ${pid}`;
        for (const i of dr.issues || []) byDesk[desk].push({ device: dev, path: "(desk)", ...i });
        for (const s of dr.screens || []) {
          for (const i of s.issues || []) byDesk[desk].push({ device: dev, path: s.path, shot: s.screenshot, ...i });
          for (const e of s.consoleErrors || []) byDesk[desk].push({ device: dev, path: s.path, shot: s.screenshot, kind: "js-error", detail: e });
        }
        for (const i of keyboardIssues(dr.keyboard)) byDesk[desk].push({ device: dev, path: dr.keyboard.path, shot: dr.keyboard.screenshot, ...i });
      }
    }
    lines.push("");
  }
  const notes = results.flatMap((r) => [...(r.notes || []), ...Object.values(r.passes || {}).map((p) => p.error).filter(Boolean)].map((n) => `- ${r.id}: ${n}`));
  if (notes.length) lines.push("## Run notes", "", ...notes, "");
  lines.push("## Issues by desk", "");
  for (const desk of DESKS) {
    const list = byDesk[desk];
    lines.push(`### ${desk} (${list.length})`, "");
    if (!list.length) {
      lines.push("No issues.", "");
      continue;
    }
    const groups = new Map();
    for (const i of list) {
      const k = `${i.kind}|${i.path}|${String(i.detail).slice(0, 80)}`;
      if (!groups.has(k)) groups.set(k, { ...i, devices: [] });
      groups.get(k).devices.push(i.device);
    }
    for (const g of [...groups.values()].sort((a, b) => b.devices.length - a.devices.length).slice(0, 40)) {
      const shot = g.shot ? ` [screenshot](${linkBase}/${g.shot})` : "";
      lines.push(`- **${g.kind}** \`${g.path}\` on ${g.devices.length} (${[...new Set(g.devices)].slice(0, 8).join(", ")}${g.devices.length > 8 ? ", ..." : ""}): ${String(g.detail).replace(/\n/g, " ").slice(0, 260)}${shot}`);
    }
    lines.push("");
  }
  const index = {
    run,
    sha,
    cost,
    generatedAt: new Date().toISOString(),
    devices: results.map((r) => ({
      id: r.id,
      label: r.label,
      device: r.device || null,
      notes: r.notes || [],
      passes: Object.fromEntries(
        Object.entries(r.passes || {}).map(([pid, p]) => [
          pid,
          {
            error: p.error || null,
            desks: Object.fromEntries(
              DESKS.map((desk) => {
                const dr = p.desks && p.desks[desk];
                return [desk, dr ? { cell: deskCell(dr).text, session: dr.session, issues: dr.issues, keyboard: dr.keyboard, screens: (dr.screens || []).map((s) => ({ path: s.path, screenshot: s.screenshot, url: s.audit && s.audit.url, issues: s.issues, consoleErrors: s.consoleErrors, spinnerMs: s.spinnerMs, statusBar: s.statusBar, error: s.error })) } : null];
              }),
            ),
          },
        ]),
      ),
    })),
  };
  return { markdown: `${lines.join("\n")}\n`, index };
}

// ---------- git ----------

function makeGit(repoDir, token) {
  const auth = token ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`] : [];
  return (argv, opts = {}) => execFileSync("git", [...auth, ...argv], { cwd: repoDir, encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"], ...opts }).trim();
}

async function push({ dir, run, keep }) {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) throw new Error("ios-sim-publish: GITHUB_REPOSITORY and GITHUB_TOKEN are required");
  const repoDir = mkdtempSync(join(tmpdir(), "ios-desks-"));
  const git = makeGit(repoDir, token);
  git(["init", "--quiet"]);
  git(["config", "user.name", "github-actions[bot]"]);
  git(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  git(["remote", "add", "origin", `https://github.com/${repo}.git`]);
  git(["config", "remote.origin.promisor", "true"]);
  git(["config", "remote.origin.partialclonefilter", "blob:none"]);
  try {
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      let tip = null;
      try {
        git(["fetch", "--quiet", "--filter=blob:none", "--depth=1", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`]);
        tip = git(["rev-parse", `refs/remotes/origin/${BRANCH}`]);
      } catch {
        tip = null;
      }
      try {
        const idx = join(repoDir, ".git", `idx-${process.pid}`);
        const dirIdx = join(repoDir, ".git", `dir-${process.pid}`);
        const env = { ...process.env, GIT_INDEX_FILE: idx };
        const denv = { ...process.env, GIT_INDEX_FILE: dirIdx };
        rmSync(idx, { force: true });
        rmSync(dirIdx, { force: true });
        git(["--work-tree", dir, "add", "--all", "--force", "."], { env: denv });
        const tree = git(["write-tree"], { env: denv });
        if (tip) git(["read-tree", tip], { env });
        else git(["read-tree", "--empty"], { env });
        let existing = [];
        try {
          existing = tip ? git(["ls-tree", "--name-only", `${tip}:${PREFIX}`]).split("\n").filter(Boolean) : [];
        } catch {
          existing = [];
        }
        const kept = keptRuns({ current: run, existing, keep });
        const drop = existing.filter((r) => !kept.includes(r) || r === run);
        for (const r of drop) {
          const paths = git(["ls-files", "--", `${PREFIX}/${r}/`], { env });
          if (paths) git(["update-index", "--force-remove", "--stdin"], { env, input: `${paths}\n` });
        }
        git(["read-tree", `--prefix=${PREFIX}/${run}/`, tree], { env });
        const runsTxt = `${kept.join("\n")}\n`;
        const blob = git(["hash-object", "-w", "--stdin"], { input: runsTxt });
        git(["update-index", "--add", "--cacheinfo", `100644,${blob},${PREFIX}/runs.txt`], { env });
        const latest = `# iOS simulator desks\n\nLatest run: [${run}/summary.md](${run}/summary.md). Runs kept (newest first): ${kept.join(", ")}.\nGenerated by .github/workflows/ios-simulator.yml.\n`;
        const lblob = git(["hash-object", "-w", "--stdin"], { input: latest });
        git(["update-index", "--add", "--cacheinfo", `100644,${lblob},${PREFIX}/README.md`], { env });
        const root = git(["write-tree", "--missing-ok"], { env });
        const commit = git(["commit-tree", root, ...(tip ? ["-p", tip] : []), "-m", `ios simulator desks: run ${run}`]);
        git(["push", "--quiet", "--no-verify", "origin", `${commit}:refs/heads/${BRANCH}`]);
        console.log(`[ios-sim-publish] pushed ${PREFIX}/${run}/ to ${BRANCH} (attempt ${attempt})`);
        return;
      } catch (err) {
        const msg = String(err?.stderr || err?.message || err).replace(/x-access-token:[^@\s]+/g, "***").replace(/basic [A-Za-z0-9+/=]+/g, "basic ***");
        console.log(`[ios-sim-publish] attempt ${attempt} failed: ${msg.split("\n").slice(0, 3).join(" | ")}`);
        if (attempt === 8) throw new Error("ios-sim-publish: gave up after 8 attempts");
        await new Promise((r) => setTimeout(r, 2000 * attempt + Math.floor(Math.random() * 3000)));
      }
    }
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
  }
}


if (process.argv[1] && process.argv[1].endsWith("ios-sim-publish.mjs")) {
  const mode = process.argv[2];
  const dir = resolve(arg("dir", "artifacts/ios"));
  const run = validRun(arg("run", ""));
  if (mode === "report") {
    const results = loadResults(dir);
    const cost = await fetchCost({ repo: process.env.GITHUB_REPOSITORY, runId: process.env.GITHUB_RUN_ID, token: process.env.GITHUB_TOKEN }).catch(() => null);
    const { markdown, index } = buildReport(results, { run, sha: arg("sha", ""), repo: process.env.GITHUB_REPOSITORY, cost });
    writeFileSync(join(dir, "summary.md"), markdown);
    writeFileSync(join(dir, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
    if (cost) writeFileSync(join(dir, "cost.json"), `${JSON.stringify(cost, null, 2)}\n`);
    console.log(`[ios-sim-publish] report for ${results.length} profiles; macOS minutes ${cost ? cost.macos : "?"}, $${cost ? cost.usd : "?"}`);
  } else if (mode === "push") {
    await push({ dir, run, keep: Number(arg("keep", 5)) });
  } else {
    throw new Error(`unknown mode ${mode}`);
  }
}
