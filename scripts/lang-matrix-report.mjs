/**
 * Merge language-matrix shards into index.json and index.md (locale × desk:
 * pass / issues). Report-only by default: exits 0 whatever it finds. With
 * --blocking (or LANG_MATRIX_BLOCKING=1) it exits 1 when a cell has an issue
 * or did not run.
 *
 *   node --experimental-strip-types scripts/lang-matrix-report.mjs --dir=artifacts/lang-matrix --sha=local
 */
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildIndex, indexMarkdown, readRoutes, shippedLocales, verdict } from "./lang-matrix-lib.mjs";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "1";
}

const dir = resolve(arg("dir", "artifacts/lang-matrix"));
const sha = arg("sha", "local");
const blocking = ["1", "true"].includes(String(arg("blocking", process.env.LANG_MATRIX_BLOCKING || "0")).toLowerCase());
const onlyLocales = arg("locales", "");

const shardDir = join(dir, "shards");
const records = [];
if (existsSync(shardDir)) {
  for (const f of readdirSync(shardDir).filter((f) => f.endsWith(".json"))) records.push(...JSON.parse(readFileSync(join(shardDir, f), "utf8")).records);
}
const locales = onlyLocales ? shippedLocales().filter((c) => onlyLocales.split(",").includes(c)) : shippedLocales();
const index = buildIndex(records, { routes: readRoutes(), locales });
const md = indexMarkdown(index, { sha, blocking });
writeFileSync(join(dir, "index.json"), `${JSON.stringify({ sha, blocking, generatedAt: new Date().toISOString(), ...index }, null, 1)}\n`);
writeFileSync(join(dir, "index.md"), md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.length > 900000 ? `${md.slice(0, 900000)}\n…\n` : md);
const v = verdict(index, { blocking });
console.log(`[lang-matrix-report] ${index.totals.pass} pass, ${index.totals.fail} with issues, ${index.totals.missing} not run (${blocking ? "blocking" : "report-only"})`);
process.exit(v.exitCode);
