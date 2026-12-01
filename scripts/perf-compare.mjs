#!/usr/bin/env node
/** Before/after table from two perf-measure.mjs JSON files. Writes to the step summary. */
import { appendFileSync, readFileSync } from "node:fs";

const [beforePath, afterPath] = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const before = read(beforePath);
const after = read(afterPath);
const BUDGET = { lcp: 2500, cls: 0.1, tbt: 300, inp: 200 };
const row = (r, key) => (r && !r.error ? r[key] : "–");
const lines = [
  `### Mobile performance, before (base) and after (this PR): 390×844, 4× CPU, slow 4G, median of ${after.runs}`,
  "",
  "| Page | LCP ms (before → after) | INP ms | CLS | TBT ms |",
  "| --- | --- | --- | --- | --- |",
];
for (const a of after.results) {
  const b = before.results.find((x) => x.id === a.id);
  lines.push(
    `| ${a.id} | ${row(b, "lcp")} → ${row(a, "lcp")} | ${row(b, "inp")} → ${row(a, "inp")} | ${row(b, "cls")} → ${row(a, "cls")} | ${row(b, "tbt")} → ${row(a, "tbt")} |`,
  );
}
lines.push("", `Budgets: LCP ${BUDGET.lcp} ms, CLS ${BUDGET.cls}, TBT ${BUDGET.tbt} ms, INP ${BUDGET.inp} ms.`);
const table = lines.join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`);
