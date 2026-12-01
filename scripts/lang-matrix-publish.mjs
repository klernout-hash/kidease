/**
 * Push a language-matrix run to the orphan `desk-screens` branch under
 * langs/<sha>/ and point langs/latest/ at it.
 *
 *   node scripts/lang-matrix-publish.mjs --dir=artifacts/lang-matrix --sha=<short sha> [--keep=5]
 *
 * Everything outside langs/ is kept as it is (desk-screens runs, compare/,
 * android/). Inside langs/, the newest --keep runs survive (runs.txt, newest
 * first). The desk-screens final squash keeps langs/ because KEEP_ALWAYS in
 * scripts/desk-screens-publish.mjs lists it.
 *
 * Blob-less partial fetch: old screenshots are never downloaded.
 * Auth: GITHUB_TOKEN as an http extraheader, never in the remote URL or the log.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const BRANCH = "desk-screens";
export const PREFIX = "langs";

export function validSha(sha) {
  if (!/^[0-9a-f]{7,40}$/.test(String(sha))) throw new Error(`lang-matrix-publish: bad sha ${sha}`);
  return sha;
}

/** Runs kept under langs/: the current one, then the newest others still on the branch. */
export function keptRuns({ current, runs, folders, keep }) {
  const list = [current, ...runs.filter((r) => r !== current && folders.includes(r))];
  return list.slice(0, Math.max(1, keep));
}

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

function makeGit(repoDir, token) {
  const auth = token ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`] : [];
  return (argv, opts = {}) =>
    execFileSync("git", [...auth, ...argv], { cwd: repoDir, encoding: "utf8", maxBuffer: 1024 * 1024 * 512, stdio: ["pipe", "pipe", "pipe"], ...opts }).trim();
}

async function main() {
  const dir = resolve(arg("dir", "artifacts/lang-matrix"));
  const sha = validSha(arg("sha", ""));
  const keep = Number(arg("keep", process.env.LANG_MATRIX_KEEP || 5));
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  // LANG_MATRIX_REMOTE_URL: a local bare repo, for the publisher's own test run only.
  const remote = process.env.LANG_MATRIX_REMOTE_URL || (repo ? `https://github.com/${repo}.git` : "");
  if (!remote || (!process.env.LANG_MATRIX_REMOTE_URL && !token)) throw new Error("lang-matrix-publish: GITHUB_REPOSITORY and GITHUB_TOKEN are required");
  const repoDir = mkdtempSync(join(tmpdir(), "lang-matrix-"));
  const git = makeGit(repoDir, token);
  git(["init", "--quiet"]);
  git(["config", "user.name", "github-actions[bot]"]);
  git(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  git(["remote", "add", "origin", remote]);
  git(["config", "remote.origin.promisor", "true"]);
  git(["config", "remote.origin.partialclonefilter", "blob:none"]);
  try {
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      let tip = null;
      try {
        git(["fetch", "--quiet", "--filter=blob:none", "--depth=1", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`]);
        tip = git(["rev-parse", `refs/remotes/origin/${BRANCH}`]);
      } catch {
        tip = null; // branch does not exist yet
      }
      try {
        const idx = join(repoDir, ".git", `lm-index-${process.pid}`);
        const env = { ...process.env, GIT_INDEX_FILE: idx };
        const g = (argv, opts = {}) => git(argv, { env, ...opts });
        rmSync(idx, { force: true });
        // Tree of the run directory.
        g(["--work-tree", dir, "add", "--all", "--force", "."]);
        const runTree = g(["write-tree"]);
        rmSync(idx, { force: true });

        let folders = [];
        let runs = [];
        if (tip) {
          try {
            folders = git(["ls-tree", "--name-only", `${tip}:${PREFIX}`]).split("\n").filter(Boolean);
          } catch {
            folders = [];
          }
          if (folders.includes("runs.txt")) runs = git(["cat-file", "-p", `${tip}:${PREFIX}/runs.txt`]).split("\n").map((l) => l.split(" ")[0]).filter(Boolean);
        }
        const kept = keptRuns({ current: sha, runs, folders, keep });

        if (tip) g(["read-tree", tip]);
        else g(["read-tree", "--empty"]);
        const old = g(["ls-files", "--", `${PREFIX}/`]);
        if (old) g(["update-index", "--force-remove", "--stdin"], { input: `${old}\n` });
        for (const run of kept) {
          if (run === sha) continue;
          g(["read-tree", `--prefix=${PREFIX}/${run}/`, `${tip}:${PREFIX}/${run}`]);
        }
        g(["read-tree", `--prefix=${PREFIX}/${sha}/`, runTree]);
        g(["read-tree", `--prefix=${PREFIX}/latest/`, runTree]);
        const runsText = `${kept.map((r) => `${r}${r === sha ? ` ${new Date().toISOString()}` : ""}`).join("\n")}\n`;
        const runsBlob = git(["hash-object", "-w", "--stdin"], { input: runsText });
        g(["update-index", "--add", "--cacheinfo", `100644,${runsBlob},${PREFIX}/runs.txt`]);
        const readme = `# Language matrix\n\nGenerated by .github/workflows/lang-matrix.yml. Do not edit.\n\nLatest: [latest/index.md](latest/index.md). Runs kept (newest first): ${kept.join(", ")}.\nSee docs/qa/feature-language-matrix.md on main.\n`;
        const readmeBlob = git(["hash-object", "-w", "--stdin"], { input: readme });
        g(["update-index", "--add", "--cacheinfo", `100644,${readmeBlob},${PREFIX}/README.md`]);
        const root = g(["write-tree", "--missing-ok"]);
        rmSync(idx, { force: true });
        const commit = git(["commit-tree", root, ...(tip ? ["-p", tip] : []), "-m", `desk-screens: ${PREFIX}/${sha}`]);
        git(["push", "--quiet", "--no-verify", "origin", `${commit}:refs/heads/${BRANCH}`]);
        console.log(`[lang-matrix-publish] ${PREFIX}/${sha} pushed to ${BRANCH} (attempt ${attempt}); kept ${kept.join(", ")}`);
        return;
      } catch (err) {
        const msg = String(err?.stderr || err?.message || err).replace(/x-access-token:[^@\s]+/g, "***");
        console.log(`[lang-matrix-publish] attempt ${attempt} failed: ${msg.split("\n").slice(0, 3).join(" | ")}`);
        if (attempt === 8) throw new Error("lang-matrix-publish: gave up after 8 attempts");
        await new Promise((r) => setTimeout(r, 2000 * attempt + Math.floor(Math.random() * 3000)));
      }
    }
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && process.argv[1].endsWith("lang-matrix-publish.mjs")) {
  await main();
}
