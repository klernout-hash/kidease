#!/usr/bin/env node
/**
 * Merge Android emulator results and push them to the `desk-screens` branch.
 *
 *   node scripts/android-emulator-publish.mjs report --dir=artifacts/android --run=<run id> --sha=<sha>
 *   node scripts/android-emulator-publish.mjs push   --dir=artifacts/android --run=<run id> --keep=5
 *
 * report: writes <dir>/index.json and <dir>/summary.md (device x desk table, issues per desk).
 * push:   adds <dir> under android/<run id>/ on top of the branch tip as a normal commit (no force
 *         push, nothing outside android/ is touched), keeps the newest --keep android runs, and
 *         retries on a race. Blob-less fetch, so old screenshots are never downloaded.
 * Auth: GITHUB_TOKEN as an http extraheader, never in the remote URL or the log.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DESKS, DEVICES, FLAVORS, STORES, deskCell, keyboardIssues } from "./android-emulator-lib.mjs";

export const BRANCH = "desk-screens";
export const PREFIX = "android";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

export function validRun(run) {
  if (!/^[0-9]{1,20}(-[0-9]{1,3})?$/.test(String(run))) throw new Error(`android-emulator-publish: bad run id ${run}`);
  return String(run);
}

/** Newest-first android run folders to keep, given what the tip holds. */
export function keptRuns({ current, existing, keep }) {
  const others = existing.filter((r) => r !== current && /^[0-9]+(-[0-9]+)?$/.test(r)).sort((a, b) => Number(b.split("-")[0]) - Number(a.split("-")[0]));
  return [current, ...others].slice(0, Math.max(1, keep));
}

export function loadResults(dir) {
  const out = [];
  for (const d of DEVICES) {
    const rel = `${d.flavor}/${d.id}`;
    const file = join(dir, rel, "result.json");
    if (existsSync(file)) out.push({ ...JSON.parse(readFileSync(file, "utf8")), id: d.id, flavor: d.flavor, dir: rel });
    else out.push({ id: d.id, flavor: d.flavor, dir: rel, missing: true, desks: {} });
  }
  return out;
}

export function buildReport(results, { run, sha, repo, prefix = `${PREFIX}/${run}` } = {}) {
  const lines = [];
  const linkBase = repo ? `https://github.com/${repo}/blob/${BRANCH}/${prefix}` : ".";
  lines.push(`# Android emulator desks: run ${run}${sha ? ` (${sha})` : ""}`);
  lines.push("");
  lines.push("Real KidEase Android app (each store's debug APK) on emulators. WebView on the CI job's loopback preview with the E2E role fixture; no real accounts. Report only. No-GMS rows run an AOSP image without Google Play services.");
  lines.push("");
  const byDesk = Object.fromEntries(DESKS.map((d) => [d, []]));
  const ordered = FLAVORS.flatMap((f) => results.filter((r) => (r.flavor || "play") === f));
  let current = "";
  for (const r of ordered) {
    if (r.flavor !== current) {
      current = r.flavor;
      lines.push("", `### ${STORES[current]?.label || current} (\`${current}\` flavour)`, "");
      lines.push(`| Device | Android / WebView | ${DESKS.join(" | ")} |`);
      lines.push(`|---|---|${DESKS.map(() => "---").join("|")}|`);
    }
    const meta = DEVICES.find((d) => d.id === r.id);
    const dev = r.device;
    const sys = dev ? `${dev.release} (API ${dev.api}) / ${dev.webview?.version || "?"}${dev.dpWidth ? ` / ${dev.dpWidth}x${dev.dpHeight}dp` : ""}` : r.missing ? "no result" : (r.notes || []).join("; ").slice(0, 80);
    const cells = DESKS.map((desk) => {
      if (r.missing) return "not run";
      const c = deskCell(r.desks?.[desk]);
      return c.text.replace(/\|/g, "/");
    });
    lines.push(`| ${meta?.label || r.id} | ${sys} | ${cells.join(" | ")} |`);
    for (const desk of DESKS) {
      const dr = r.desks?.[desk];
      if (!dr) continue;
      for (const i of dr.issues || []) byDesk[desk].push({ device: r.dir, path: "(desk)", ...i });
      for (const s of dr.screens || []) {
        for (const i of s.issues || []) byDesk[desk].push({ device: r.dir, path: s.path, shot: s.screenshot, ...i });
        for (const e of s.consoleErrors || []) byDesk[desk].push({ device: r.dir, path: s.path, shot: s.screenshot, kind: "js-error", detail: e });
      }
      for (const i of keyboardIssues(dr.keyboard)) byDesk[desk].push({ device: r.dir, path: dr.keyboard.path, shot: dr.keyboard.screenshot, ...i });
    }
  }
  lines.push("");
  const notes = results.flatMap((r) => (r.notes || []).map((n) => `- ${r.dir}: ${n}`));
  if (notes.length) lines.push("## Run notes", "", ...notes, "");
  lines.push("## Device facts", "");
  lines.push("| Device | Screen | dpr | status bar / nav bar (px) | WebView bounds | root font px | dark | lang | status icons | store UA tokens |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const r of ordered) {
    const dev = r.device;
    if (!dev) continue;
    const firstShot = Object.values(r.desks || {}).flatMap((d) => d.screens || []).find((s) => s.audit);
    const first = firstShot?.audit;
    lines.push(
      `| ${r.dir} | ${dev.size ? `${dev.size.width}x${dev.size.height}@${dev.density}` : "?"} | ${dev.dpr ?? "?"} | ${dev.bars?.statusBottom ?? "?"} / ${dev.bars?.navTop ?? "-"} (${dev.bars?.source || "?"}) | ${dev.webViewBounds ? `${dev.webViewBounds.top}..${dev.webViewBounds.bottom} (${dev.webViewBounds.source})` : "?"} | ${first?.rootFontPx ?? "?"} | ${first ? `${first.prefersDark}/${first.theme || "-"}` : "?"} | ${first?.lang || "?"} ${first?.dir || ""} | ${firstShot?.statusBar ? `${firstShot.statusBar.fg} on ${firstShot.statusBar.bg} ${firstShot.statusBar.ratio}:1` : "?"} | ${first ? (String(first.ua).match(/KidEase\w+/g) || []).join(" ") : "?"} |`,
    );
  }
  lines.push("");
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
      const key = `${i.kind}|${i.path}|${i.kind === "js-error" ? i.detail.slice(0, 90) : ""}`;
      if (!groups.has(key)) groups.set(key, { ...i, devices: [] });
      groups.get(key).devices.push(i.device);
    }
    const sorted = [...groups.values()].sort((a, b) => b.devices.length - a.devices.length).slice(0, 40);
    for (const g of sorted) {
      const shot = g.shot ? ` [screenshot](${linkBase}/${g.devices[0]}/${g.shot})` : "";
      lines.push(`- **${g.kind}** \`${g.path}\` on ${g.devices.length} device${g.devices.length === 1 ? "" : "s"} (${[...new Set(g.devices)].join(", ")}): ${String(g.detail).replace(/\n/g, " ").slice(0, 260)}${shot}`);
    }
    lines.push("");
  }
  const index = {
    run,
    sha,
    generatedAt: new Date().toISOString(),
    devices: results.map((r) => ({
      id: r.id,
      flavor: r.flavor,
      dir: r.dir,
      label: DEVICES.find((d) => d.id === r.id)?.label,
      missing: Boolean(r.missing),
      device: r.device || null,
      notes: r.notes || [],
      desks: Object.fromEntries(
        DESKS.map((desk) => {
          const dr = r.desks?.[desk];
          const c = deskCell(dr);
          return [
            desk,
            dr
              ? {
                  cell: c.text,
                  session: dr.session || "",
                  issues: dr.issues || [],
                  keyboard: dr.keyboard || null,
                  logcatErrors: dr.logcatErrors || 0,
                  logcat: `${r.dir}/logcat-${desk}.txt`,
                  storeSdkLog: dr.storeSdkLog || [],
                  screens: (dr.screens || []).map((s) => ({ path: s.path, screenshot: `${r.dir}/${s.screenshot}`, url: s.audit?.url, lang: s.audit?.lang, issues: s.issues, consoleErrors: s.consoleErrors, error: s.error, statusBar: s.statusBar || null, systemDialog: s.systemDialog || null })),
                }
              : null,
          ];
        }),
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
  if (!repo || !token) throw new Error("android-emulator-publish: GITHUB_REPOSITORY and GITHUB_TOKEN are required");
  const repoDir = mkdtempSync(join(tmpdir(), "android-desks-"));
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
        const latest = `# Android emulator desks\n\nLatest run: [${run}/summary.md](${run}/summary.md). Runs kept (newest first): ${kept.join(", ")}.\nGenerated by .github/workflows/android-emulator.yml.\n`;
        const lblob = git(["hash-object", "-w", "--stdin"], { input: latest });
        git(["update-index", "--add", "--cacheinfo", `100644,${lblob},${PREFIX}/README.md`], { env });
        const root = git(["write-tree", "--missing-ok"], { env });
        const commit = git(["commit-tree", root, ...(tip ? ["-p", tip] : []), "-m", `android emulator desks: run ${run}`]);
        git(["push", "--quiet", "--no-verify", "origin", `${commit}:refs/heads/${BRANCH}`]);
        console.log(`[android-emulator-publish] pushed ${PREFIX}/${run}/ to ${BRANCH} (attempt ${attempt})`);
        return;
      } catch (err) {
        const msg = String(err?.stderr || err?.message || err).replace(/x-access-token:[^@\s]+/g, "***").replace(/basic [A-Za-z0-9+/=]+/g, "basic ***");
        console.log(`[android-emulator-publish] attempt ${attempt} failed: ${msg.split("\n").slice(0, 3).join(" | ")}`);
        if (attempt === 8) throw new Error("android-emulator-publish: gave up after 8 attempts");
        await new Promise((r) => setTimeout(r, 2000 * attempt + Math.floor(Math.random() * 3000)));
      }
    }
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && process.argv[1].endsWith("android-emulator-publish.mjs")) {
  const mode = process.argv[2];
  const dir = resolve(arg("dir", "artifacts/android"));
  const run = validRun(arg("run", ""));
  if (mode === "report") {
    const results = loadResults(dir);
    const { markdown, index } = buildReport(results, { run, sha: arg("sha", ""), repo: process.env.GITHUB_REPOSITORY });
    writeFileSync(join(dir, "summary.md"), markdown);
    writeFileSync(join(dir, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
    console.log(`[android-emulator-publish] report for ${results.length} devices (${readdirSync(dir).length} entries)`);
  } else if (mode === "push") {
    await push({ dir, run, keep: Number(arg("keep", 5)) });
  } else {
    throw new Error(`unknown mode ${mode}`);
  }
}
