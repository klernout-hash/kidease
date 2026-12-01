/**
 * BEFORE/AFTER side-by-sides from two `desk-screens.mjs --compare` outputs.
 *
 *   node scripts/desk-screens-compare.mjs --before=<dir> --after=<dir> --out=<dir> \
 *     --before-label="main ee4e49d" --after-label="claude/ui-menu-polish 2865dfc" --title="PR #1215"
 *
 * Writes one JPEG per screen × width × theme (BEFORE left, AFTER right, labelled)
 * and index.md listing them with status and any step errors.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

function arg(name, fallback = "") {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

export function pairKey(rec) {
  return `${rec.role}/${rec.id}/${rec.width}-${rec.theme}`;
}

/** Records from both sides, matched by role, screen, width and theme, in spec order. */
export function pairRecords(before, after) {
  const b = new Map(before.map((r) => [pairKey(r), r]));
  const a = new Map(after.map((r) => [pairKey(r), r]));
  const keys = [...new Set([...after.map(pairKey), ...before.map(pairKey)])];
  return keys.map((key) => ({ key, before: b.get(key) ?? null, after: a.get(key) ?? null }));
}

function label(text, width, height, fill) {
  const safe = String(text).replace(/[<>&"]/g, "");
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${fill}"/><text x="12" y="${Math.round(height * 0.68)}" font-family="sans-serif" font-size="${Math.min(Math.round(height * 0.42), Math.max(10, Math.floor((width - 24) / (safe.length * 0.62))))}" font-weight="bold" fill="#fff">${safe}</text></svg>`,
  );
}

async function sideBySide(sharp, pair, file, { beforeLabel, afterLabel }) {
  const gap = 16;
  const head = 44;
  const imgs = [];
  for (const side of [pair.before, pair.after]) {
    const path = side?.capture && side.dir ? join(side.dir, side.file) : null;
    if (path && existsSync(path)) {
      const meta = await sharp(path).metadata();
      imgs.push({ path, width: meta.width, height: meta.height });
    } else imgs.push(null);
  }
  const width = Math.max(...imgs.map((i) => i?.width ?? 0), pair.after?.width ?? pair.before?.width ?? 390);
  const height = Math.max(...imgs.map((i) => i?.height ?? 0), 200);
  const composites = [
    { input: label(`BEFORE  ${beforeLabel}`, width, head, "#6b7280"), left: 0, top: 0 },
    { input: label(`AFTER  ${afterLabel}`, width, head, "#15803d"), left: width + gap, top: 0 },
  ];
  for (const [i, img] of imgs.entries()) {
    const left = i === 0 ? 0 : width + gap;
    if (img) composites.push({ input: img.path, left, top: head });
    else composites.push({ input: label("missing", width, 60, "#b91c1c"), left, top: head });
  }
  mkdirSync(dirname(file), { recursive: true });
  // One JPEG per pair, kept under about 400 KB so the set is quick to review on a phone.
  const flat = await sharp({ create: { width: width * 2 + gap, height: height + head, channels: 3, background: "#e5e7eb" } })
    .composite(composites)
    .png()
    .toBuffer();
  for (const quality of [75, 62, 50, 38]) {
    await sharp(flat).jpeg({ quality, mozjpeg: true }).toFile(file);
    if (statSync(file).size <= MAX_PAIR_BYTES) break;
  }
}

export const MAX_PAIR_BYTES = 400 * 1024;

const median = (xs) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((m, n) => m - n);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};

/** Settle-time and render summary for the top of index.md. */
export function compareSummary(pairs) {
  const roles = [...new Set(pairs.map((p) => (p.after ?? p.before).role))];
  const perRole = roles.map((role) => {
    const rows = pairs.filter((p) => (p.after ?? p.before).role === role);
    return { role, before: median(rows.map((p) => p.before?.ttcMs)), after: median(rows.map((p) => p.after?.ttcMs)), n: rows.length };
  });
  const slower = pairs.filter((p) => p.before?.ttcMs != null && p.after?.ttcMs != null && p.after.ttcMs - p.before.ttcMs > 1000);
  const stuck = (side) => pairs.filter((p) => p[side] && (p[side].skeletonAtCapture > 0 || p[side].skeletonCleared === false));
  return {
    overall: { before: median(pairs.map((p) => p.before?.ttcMs)), after: median(pairs.map((p) => p.after?.ttcMs)) },
    perRole,
    slower,
    stuckBefore: stuck("before"),
    stuckAfter: stuck("after"),
  };
}

export function indexMarkdown({ title, beforeLabel, afterLabel, pairs }) {
  const lines = [`# ${title}`, "", `BEFORE (left): ${beforeLabel}  `, `AFTER (right): ${afterLabel}`, "", "Loopback preview builds with the e2e role fixture. No production host.", ""];
  const sum = compareSummary(pairs);
  const ms = (x) => (x == null ? "–" : `${(x / 1000).toFixed(1)} s`);
  const label = (p) => {
    const r = p.after ?? p.before;
    return `${r.role} \`${r.path}\`${r.id && r.id !== r.path ? ` (${r.id})` : ""} ${r.width} ${r.theme}`;
  };
  lines.push("## Time to content", "", "Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.", "");
  lines.push("| Desk | Screens | BEFORE | AFTER |", "| --- | --- | --- | --- |");
  lines.push(`| all | ${pairs.length} | ${ms(sum.overall.before)} | ${ms(sum.overall.after)} |`);
  for (const r of sum.perRole) lines.push(`| ${r.role} | ${r.n} | ${ms(r.before)} | ${ms(r.after)} |`);
  lines.push("", `AFTER more than 1 s slower than BEFORE: ${sum.slower.length}`, "");
  for (const p of sum.slower) lines.push(`- ${label(p)}: ${ms(p.before.ttcMs)} → ${ms(p.after.ttcMs)}`);
  lines.push("", `Skeleton still on screen at capture: BEFORE ${sum.stuckBefore.length}, AFTER ${sum.stuckAfter.length}`, "");
  for (const p of sum.stuckBefore) lines.push(`- BEFORE ${label(p)} (${p.before.skeletonAtCapture} skeletons)`);
  for (const p of sum.stuckAfter) lines.push(`- AFTER ${label(p)} (${p.after.skeletonAtCapture} skeletons)`);
  lines.push("");
  lines.push("## Screens", "");
  lines.push("| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const p of pairs) {
    const r = p.after ?? p.before;
    const st = (x) => (x ? `${x.status ?? "?"}${x.finalUrl && x.finalUrl !== x.path ? ` → ${x.finalUrl}` : ""}${x.error ? " error" : ""}` : "missing");
    const ov = (x) => {
      if (!x?.overflow) return "–";
      const h = x.overflow.horizontal;
      const parts = [h ? `page ${h.scrollWidth}px > ${h.viewport}px` : "none"];
      if (x.overflow.outsideViewport?.length) parts.push(`${x.overflow.outsideViewport.length} off-screen`);
      if (x.overflow.clippedText?.length) parts.push(`${x.overflow.clippedText.length} clipped`);
      return parts.join(", ");
    };
    const n = (x, k) => (x ? (Array.isArray(x[k]) ? x[k].length : (x[k] ?? "–")) : "–");
    const notes = [...(p.before?.stepErrors ?? []).map((e) => `before: ${e}`), ...(p.after?.stepErrors ?? []).map((e) => `after: ${e}`), p.before?.error && `before: ${p.before.error}`, p.after?.error && `after: ${p.after.error}`]
      .filter(Boolean)
      .join("; ")
      .replace(/\|/g, "/");
    lines.push(
      `| ${r.role} | \`${r.path}\`${r.id !== r.path ? ` (${r.id})` : ""} | ${r.width} | ${r.theme} | [view](${p.file}) | ${st(p.before)} / ${st(p.after)} | ${ms(p.before?.ttcMs)} / ${ms(p.after?.ttcMs)} | ${n(p.before, "skeletonAtCapture")} / ${n(p.after, "skeletonAtCapture")} | ${n(p.before, "consoleErrors")} / ${n(p.after, "consoleErrors")} | ${n(p.before, "failedRequests")} / ${n(p.after, "failedRequests")} | ${ov(p.before)} / ${ov(p.after)} | ${p.before?.themeSeen ?? "–"} / ${p.after?.themeSeen ?? "–"} | ${(p.after?.tabs ?? []).join(" · ")} | ${notes} |`,
    );
  }
  lines.push("", "## Overflow detail", "");
  for (const p of pairs) {
    const items = [];
    for (const side of ["before", "after"]) {
      const o = p[side]?.overflow;
      if (!o) continue;
      if (o.horizontal) items.push(`${side.toUpperCase()} page scrollWidth ${o.horizontal.scrollWidth}px > ${o.horizontal.viewport}px`);
      for (const e of o.outsideViewport ?? []) items.push(`${side.toUpperCase()} off-screen: ${e}`);
      for (const e of o.clippedText ?? []) items.push(`${side.toUpperCase()} clipped: ${e}`);
    }
    if (!items.length) continue;
    lines.push(`- **${label(p)}**`);
    for (const i of items) lines.push(`  - ${i.replace(/\|/g, "/")}`);
  }
  lines.push("", "## Console errors and failed requests", "");
  for (const p of pairs) {
    const items = [];
    for (const side of ["before", "after"]) {
      for (const e of p[side]?.consoleErrors ?? []) items.push(`${side.toUpperCase()} console: ${e}`);
      for (const e of p[side]?.failedRequests ?? []) items.push(`${side.toUpperCase()} request: ${e}`);
    }
    if (!items.length) continue;
    lines.push(`- **${label(p)}**`);
    for (const i of [...new Set(items)]) lines.push(`  - ${i.replace(/\|/g, "/")}`);
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const beforeDir = arg("before");
  const afterDir = arg("after");
  const out = arg("out", "artifacts/desk-screens-compare/out");
  const beforeLabel = arg("before-label", "BEFORE");
  const afterLabel = arg("after-label", "AFTER");
  const title = arg("title", "Before / after");
  const read = (dir) => JSON.parse(readFileSync(join(dir, "compare.json"), "utf8")).records.map((r) => ({ ...r, dir }));
  const pairs = pairRecords(read(beforeDir), read(afterDir));
  const sharp = (await import("sharp")).default;
  for (const p of pairs) {
    p.file = `${p.key.replace(/\//g, "__")}.jpg`;
    await sideBySide(sharp, p, join(out, p.file), { beforeLabel, afterLabel });
  }
  writeFileSync(join(out, "index.md"), indexMarkdown({ title, beforeLabel, afterLabel, pairs }));
  // Raw per-side records (timings, console errors, failed requests) next to the images.
  copyFileSync(join(beforeDir, "compare.json"), join(out, "before.json"));
  copyFileSync(join(afterDir, "compare.json"), join(out, "after.json"));
  console.log(`[desk-screens-compare] ${pairs.length} side-by-sides in ${out}`);
}

if (process.argv[1] && process.argv[1].endsWith("desk-screens-compare.mjs")) {
  await main();
}
