/**
 * BEFORE/AFTER side-by-sides from two `desk-screens.mjs --compare` outputs.
 *
 *   node scripts/desk-screens-compare.mjs --before=<dir> --after=<dir> --out=<dir> \
 *     --before-label="main ee4e49d" --after-label="claude/ui-menu-polish 2865dfc" --title="PR #1215"
 *
 * Writes one JPEG per screen × width × theme (BEFORE left, AFTER right, labelled)
 * and index.md listing them with status and any step errors.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  await sharp({ create: { width: width * 2 + gap, height: height + head, channels: 3, background: "#e5e7eb" } })
    .composite(composites)
    .jpeg({ quality: 75, mozjpeg: true })
    .toFile(file);
}

export function indexMarkdown({ title, beforeLabel, afterLabel, pairs }) {
  const lines = [`# ${title}`, "", `BEFORE (left): ${beforeLabel}  `, `AFTER (right): ${afterLabel}`, "", "Loopback preview builds with the e2e role fixture. No production host.", ""];
  lines.push("| Desk | Screen | Width | Theme | Side-by-side | BEFORE | AFTER | Notes |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const p of pairs) {
    const r = p.after ?? p.before;
    const st = (x) => (x ? `${x.status ?? "?"}${x.finalUrl && x.finalUrl !== x.path ? ` → ${x.finalUrl}` : ""}${x.error ? " error" : ""}` : "missing");
    const notes = [...(p.before?.stepErrors ?? []).map((e) => `before: ${e}`), ...(p.after?.stepErrors ?? []).map((e) => `after: ${e}`), p.before?.error && `before: ${p.before.error}`, p.after?.error && `after: ${p.after.error}`]
      .filter(Boolean)
      .join("; ")
      .replace(/\|/g, "/");
    lines.push(`| ${r.role} | \`${r.path}\`${r.id !== r.path ? ` (${r.id})` : ""} | ${r.width} | ${r.theme} | [view](${p.file}) | ${st(p.before)} | ${st(p.after)} | ${notes} |`);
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
  console.log(`[desk-screens-compare] ${pairs.length} side-by-sides in ${out}`);
}

if (process.argv[1] && process.argv[1].endsWith("desk-screens-compare.mjs")) {
  await main();
}
