/**
 * Push desk-screens output to the orphan `desk-screens` branch.
 *
 *   node scripts/desk-screens-publish.mjs shard --dir=<shard out> --sha=<short sha>
 *   node scripts/desk-screens-publish.mjs final --dir=<merged out> --sha=<short sha> --keep=2
 *   node scripts/desk-screens-publish.mjs path  --dir=<dir> --prefix=compare/<name>/<sha>
 *
 * shard: adds the shard's files under <sha>/ on top of the branch tip (retries on a race).
 * final: adds index.json, summary.md and contact sheets, points latest/ at <sha>/, keeps the
 *        newest --keep (default 2) finished runs (plus any run still pushing shards), and replaces the
 *        branch with one parentless commit so old screenshots do not pile up in history.
 *
 * Uses a blob-less partial fetch, so old screenshots are never downloaded.
 * Auth: GITHUB_TOKEN as an http extraheader, never in the remote URL or the log.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const BRANCH = "desk-screens";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

/**
 * Which run folders survive. `runs` is newest-first from runs.txt; `folders` is what
 * the tip holds. Folders not in runs.txt are runs still pushing shards: always kept.
 */
export const ABANDONED_MS = 6 * 3600 * 1000;
export function keptFolders({ current, runs, folders, keep, startedAt = {}, now = Date.now() }) {
  const finished = new Set(runs);
  // A run that has not finished within 6 hours was cancelled or failed: drop it.
  const inFlight = folders.filter((f) => f !== current && f !== "latest" && /^[0-9a-f]{7,40}$/.test(f) && !finished.has(f) && now - Date.parse(startedAt[f] || 0) < ABANDONED_MS);
  const recent = [current, ...runs.filter((r) => r !== current && folders.includes(r))].slice(0, Math.max(1, keep));
  return { keep: [...new Set([...recent, ...inFlight])], runs: [current, ...runs.filter((r) => r !== current)].slice(0, Math.max(1, keep)) };
}

/** Top folders that are not runs and survive every final squash. langs/ is the language matrix (scripts/lang-matrix-publish.mjs). */
export const KEEP_ALWAYS = ["compare", "android", "ios", "langs"];

export function validPrefix(prefix) {
  if (!/^compare(\/[A-Za-z0-9._-]+)+$/.test(String(prefix)) || String(prefix).includes("..")) throw new Error(`desk-screens-publish: bad prefix ${prefix}`);
  return prefix;
}

export function validSha(sha) {
  if (!/^[0-9a-f]{7,40}$/.test(String(sha))) throw new Error(`desk-screens-publish: bad sha ${sha}`);
  return sha;
}

function makeGit(repoDir, token) {
  const auth = token ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`] : [];
  return (argv, opts = {}) =>
    execFileSync("git", [...auth, ...argv], {
      cwd: repoDir,
      encoding: "utf8",
      maxBuffer: 1024 * 1024 * 512,
      stdio: ["pipe", "pipe", "pipe"],
      ...opts,
    }).trim();
}

function fetchTip(git) {
  try {
    git(["fetch", "--quiet", "--filter=blob:none", "--depth=1", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`]);
    return git(["rev-parse", `refs/remotes/origin/${BRANCH}`]);
  } catch {
    return null; // branch does not exist yet
  }
}

/** Tree of a directory on disk, written with a scratch index. */
function treeOfDir(git, repoDir, dir) {
  const idx = join(repoDir, ".git", `dir-index-${process.pid}`);
  const env = { ...process.env, GIT_INDEX_FILE: idx };
  rmSync(idx, { force: true });
  git(["--work-tree", dir, "add", "--all", "--force", "."], { env });
  const tree = git(["write-tree"], { env });
  rmSync(idx, { force: true });
  return tree;
}

/** Index ops on the main scratch index. */
function withIndex(git, repoDir, fn) {
  const idx = join(repoDir, ".git", `main-index-${process.pid}`);
  const env = { ...process.env, GIT_INDEX_FILE: idx };
  rmSync(idx, { force: true });
  const g = (argv, opts = {}) => git(argv, { env, ...opts });
  try {
    return fn(g);
  } finally {
    rmSync(idx, { force: true });
  }
}

/** Put `tree` at `prefix/`, replacing any files it overlaps. */
function overlay(g, prefix, tree) {
  const paths = g(["ls-tree", "-r", "--name-only", tree]);
  if (paths) g(["update-index", "--force-remove", "--stdin"], { input: paths.split("\n").map((p) => `${prefix}/${p}`).join("\n") + "\n" });
  g(["read-tree", `--prefix=${prefix}/`, tree]);
}

function blob(git, text) {
  return git(["hash-object", "-w", "--stdin"], { input: text });
}

function setup(token, repo) {
  const repoDir = mkdtempSync(join(tmpdir(), "desk-screens-"));
  const git = makeGit(repoDir, token);
  git(["init", "--quiet"]);
  git(["config", "user.name", "github-actions[bot]"]);
  git(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  git(["remote", "add", "origin", `https://github.com/${repo}.git`]);
  git(["config", "remote.origin.promisor", "true"]);
  git(["config", "remote.origin.partialclonefilter", "blob:none"]);
  return { repoDir, git };
}

function push(git, commit, lease) {
  const args = ["push", "--quiet", "--no-verify", "origin", `${commit}:refs/heads/${BRANCH}`];
  if (lease !== undefined) args.splice(2, 0, `--force-with-lease=refs/heads/${BRANCH}:${lease ?? ""}`);
  git(args);
}

async function main() {
  const mode = process.argv[2];
  const dir = resolve(arg("dir", "artifacts/desk-screens"));
  const sha = mode === "path" ? "" : validSha(arg("sha", ""));
  const keep = Number(arg("keep", process.env.DESK_SCREENS_KEEP || 2));
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) throw new Error("desk-screens-publish: GITHUB_REPOSITORY and GITHUB_TOKEN are required");
  const { repoDir, git } = setup(token, repo);
  try {
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const tip = fetchTip(git);
      try {
        if (mode === "path") {
          // A folder outside the run layout, e.g. compare/ui-1215/<sha>. Kept by final.
          const prefix = validPrefix(arg("prefix", ""));
          const tree = treeOfDir(git, repoDir, dir);
          const root = withIndex(git, repoDir, (g) => {
            if (tip) g(["read-tree", tip]);
            else g(["read-tree", "--empty"]);
            overlay(g, prefix, tree);
            return g(["write-tree", "--missing-ok"]);
          });
          const commit = git(["commit-tree", root, ...(tip ? ["-p", tip] : []), "-m", `desk-screens: ${prefix}`]);
          push(git, commit);
        } else if (mode === "shard") {
          const tree = treeOfDir(git, repoDir, dir);
          const root = withIndex(git, repoDir, (g) => {
            if (tip) g(["read-tree", tip]);
            else g(["read-tree", "--empty"]);
            overlay(g, sha, tree);
            const started = g(["ls-files", "--", `${sha}/started.txt`]);
            if (!started) g(["update-index", "--add", "--cacheinfo", `100644,${blob(git, `${new Date().toISOString()}\n`)},${sha}/started.txt`]);
            return g(["write-tree", "--missing-ok"]);
          });
          const parents = tip ? ["-p", tip] : [];
          const commit = git(["commit-tree", root, ...parents, "-m", `desk-screens ${sha}: shard ${arg("name", "")}`]);
          push(git, commit);
        } else if (mode === "final") {
          const folders = tip ? git(["ls-tree", "--name-only", tip]).split("\n").filter(Boolean) : [];
          let runs = [];
          if (tip && folders.includes("runs.txt")) {
            runs = git(["cat-file", "-p", `${tip}:runs.txt`]).split("\n").map((l) => l.split(" ")[0]).filter(Boolean);
          }
          const startedAt = {};
          for (const f of folders) {
            if (!/^[0-9a-f]{7,40}$/.test(f) || runs.includes(f) || f === sha) continue;
            try {
              startedAt[f] = git(["cat-file", "-p", `${tip}:${f}/started.txt`]);
            } catch {
              startedAt[f] = "";
            }
          }
          const plan = keptFolders({ current: sha, runs, folders, keep, startedAt });
          const extra = treeOfDir(git, repoDir, dir);
          const root = withIndex(git, repoDir, (g) => {
            g(["read-tree", "--empty"]);
            for (const folder of [...plan.keep, ...KEEP_ALWAYS]) {
              if (folders.includes(folder)) g(["read-tree", `--prefix=${folder}/`, `${tip}:${folder}`]);
            }
            overlay(g, sha, extra);
            const mid = g(["write-tree", "--missing-ok"]);
            g(["read-tree", "--prefix=latest/", `${mid}:${sha}`]);
            const runsText = `${plan.runs.map((r) => `${r} ${r === sha ? new Date().toISOString() : ""}`.trim()).join("\n")}\n`;
            g(["update-index", "--add", "--cacheinfo", `100644,${blob(git, runsText)},runs.txt`]);
            const readme = `# desk-screens\n\nGenerated by .github/workflows/desk-screens.yml. Do not edit.\n\nLatest run: [latest/summary.md](latest/summary.md), [latest/index.json](latest/index.json).\nRuns kept (newest first): ${plan.runs.join(", ")}.\nSee docs/desk-screens.md on main.\n`;
            g(["update-index", "--add", "--cacheinfo", `100644,${blob(git, readme)},README.md`]);
            return g(["write-tree", "--missing-ok"]);
          });
          // One parentless commit: pruned runs leave history too.
          const commit = git(["commit-tree", root, "-m", `desk-screens ${sha}: ${plan.runs.length} runs kept`]);
          push(git, commit, tip ?? "");
        } else {
          throw new Error(`unknown mode ${mode}`);
        }
        console.log(`[desk-screens-publish] ${mode} ${sha || arg("prefix", "")} pushed to ${BRANCH} (attempt ${attempt})`);
        return;
      } catch (err) {
        const msg = String(err?.stderr || err?.message || err).replace(/x-access-token:[^@\s]+/g, "***");
        console.log(`[desk-screens-publish] attempt ${attempt} failed: ${msg.split("\n").slice(0, 3).join(" | ")}`);
        if (attempt === 8) throw new Error("desk-screens-publish: gave up after 8 attempts");
        await new Promise((r) => setTimeout(r, 2000 * attempt + Math.floor(Math.random() * 3000)));
      }
    }
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && process.argv[1].endsWith("desk-screens-publish.mjs")) {
  await main();
}
