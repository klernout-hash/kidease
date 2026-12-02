/**
 * Merge desk-screens shards into index.json, summary.md and contact sheets.
 *
 *   node --experimental-strip-types scripts/desk-screens-report.mjs --dir=artifacts/desk-screens --sha=abc1234
 *
 * Contact sheets (sharp, already a dependency):
 *   contact/<role>/<slug>.jpg        every device, English, light row block then dark
 *   contact-langs/<role>/<slug>.jpg  all ten languages on the smallest phone, light
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ALL_LANGS, DEVICES, LANG_SHEET_DEVICE, ROLES, SCREENS, problemDetail } from "./desk-screens-lib.mjs";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

/** Group records: desk -> screen -> problem -> [{device, lang, theme, detail}]. */
export function groupProblems(records) {
  const out = {};
  for (const rec of records) {
    for (const problem of rec.problems || []) {
      const desk = (out[rec.role] ??= {});
      const screen = (desk[rec.slug] ??= {});
      (screen[problem] ??= []).push({ device: rec.device, lang: rec.lang, theme: rec.theme, detail: rec.details?.[problem] ?? "" });
    }
  }
  return out;
}

/** "iphone-se (en light, en dark, fr light)" style list, one entry per device. */
export function compactHits(hits) {
  const byDevice = new Map();
  for (const h of hits) {
    const list = byDevice.get(h.device) ?? [];
    list.push(`${h.lang} ${h.theme}`);
    byDevice.set(h.device, list);
  }
  return [...byDevice.entries()].map(([d, l]) => `${d} (${l.join(", ")})`).join("; ");
}

export function compactRecord(rec) {
  const details = {};
  for (const p of rec.problems || []) details[p] = problemDetail(rec, p);
  return {
    role: rec.role,
    lang: rec.lang,
    device: rec.device,
    family: rec.family,
    store: rec.store,
    theme: rec.theme,
    slug: rec.slug,
    path: rec.path,
    finalUrl: rec.finalUrl,
    status: rec.status,
    file: rec.capture ? rec.file : null,
    capture: rec.capture?.mode,
    capped: rec.capture?.capped || undefined,
    problems: rec.problems || [],
    details,
    storeIsolation: rec.storeIsolation,
    ms: rec.ms,
  };
}

function loadShards(dir) {
  const shardDir = join(dir, "shards");
  if (!existsSync(shardDir)) return [];
  return readdirSync(shardDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(shardDir, f), "utf8")));
}

function svgLabel(text, width, height, dark) {
  const safe = String(text).replace(/[<>&"]/g, "");
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${dark ? "#111" : "#fff"}"/><text x="6" y="${height - 6}" font-family="sans-serif" font-size="13" fill="${dark ? "#eee" : "#111"}">${safe}</text></svg>`,
  );
}

async function sheet(sharp, cells, file, { cols = 8, cellW = 180, cellH = 260, title = "" } = {}) {
  const labelH = 20;
  const titleH = title ? 28 : 0;
  const rows = Math.ceil(cells.length / cols);
  const width = cols * cellW;
  const height = titleH + rows * (cellH + labelH);
  const composites = [];
  if (title) composites.push({ input: svgLabel(title, width, titleH, false), left: 0, top: 0 });
  for (let i = 0; i < cells.length; i += 1) {
    const cell = cells[i];
    const left = (i % cols) * cellW;
    const top = titleH + Math.floor(i / cols) * (cellH + labelH);
    let thumb = null;
    if (cell.path && existsSync(cell.path)) {
      try {
        const img = sharp(cell.path);
        const meta = await img.metadata();
        const h = Math.min(meta.height || cell.viewH, cell.viewH);
        thumb = await sharp(cell.path)
          .extract({ left: 0, top: 0, width: meta.width, height: h })
          .resize(cellW - 6, cellH - 6, { fit: "contain", background: "#cfd4da" })
          .toBuffer();
      } catch {
        thumb = null;
      }
    }
    if (!thumb) thumb = await sharp({ create: { width: cellW - 6, height: cellH - 6, channels: 3, background: "#e5e7eb" } }).jpeg().toBuffer();
    composites.push({ input: thumb, left: left + 3, top: top + 3 });
    composites.push({ input: svgLabel(cell.label, cellW, labelH, cell.dark), left, top: top + cellH });
  }
  mkdirSync(dirname(file), { recursive: true });
  await sharp({ create: { width, height, channels: 3, background: "#f3f4f6" } }).composite(composites).jpeg({ quality: 62, mozjpeg: true }).toFile(file);
}

async function contactSheets(dir, records) {
  let sharp;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    console.log("[desk-screens-report] sharp not installed; skipping contact sheets");
    return 0;
  }
  const have = new Set(records.filter((r) => r.capture).map((r) => r.file));
  let made = 0;
  for (const role of ROLES) {
    for (const screen of SCREENS[role]) {
      const cells = [];
      for (const theme of ["light", "dark"]) {
        for (const d of DEVICES) {
          const rel = `${role}/en/${d.id}/${theme}/${screen.slug}.jpg`;
          if (!have.has(rel)) continue;
          cells.push({ path: join(dir, rel), viewH: d.height, label: `${d.id} ${theme}`, dark: theme === "dark" });
        }
      }
      if (cells.length) {
        await sheet(sharp, cells, join(dir, "contact", role, `${screen.slug}.jpg`), { title: `${role} ${screen.path} — every device, English` });
        made += 1;
      }
      const phone = DEVICES.find((d) => d.id === LANG_SHEET_DEVICE);
      const langCells = ALL_LANGS.map((lang) => {
        const rel = `${role}/${lang}/${LANG_SHEET_DEVICE}/light/${screen.slug}.jpg`;
        return have.has(rel) ? { path: join(dir, rel), viewH: phone.height, label: lang, dark: false } : null;
      }).filter(Boolean);
      if (langCells.length > 1) {
        await sheet(sharp, langCells, join(dir, "contact-langs", role, `${screen.slug}.jpg`), { cols: 5, title: `${role} ${screen.path} — ${LANG_SHEET_DEVICE}, all languages` });
        made += 1;
      }
    }
  }
  return made;
}

export function summaryMarkdown({ sha, records, cross, perRole }) {
  const lines = [];
  lines.push(`# Desk screens ${sha}`, "");
  lines.push(`${records.length} screenshots. Loopback preview with the e2e role fixture. No production host.`, "");
  if (cross?.flows) {
    lines.push("## Cross-desk flows (scripts/desk-flows.json)", "", "| Flow | Actor → observer | Check | Result | Detail |", "| --- | --- | --- | --- | --- |");
    for (const f of cross.flows) {
      if (f.error) lines.push(`| ${f.id} | ${f.actor} | action | FAIL | ${f.error.replace(/\|/g, "/")} |`);
      for (const o of f.observers) {
        for (const c of o.checks) lines.push(`| ${f.id} | ${f.actor} → ${o.desk} (${o.locale}) | ${c.name} | ${c.ok ? "PASS" : "FAIL"} | ${String(c.detail).replace(/\|/g, "/")} |`);
      }
    }
    lines.push("");
  }
  lines.push("## Counts", "", "| Desk | Screens | Screenshots | Capture errors | Top problems |", "| --- | --- | --- | --- | --- |");
  for (const [role, info] of Object.entries(perRole)) {
    const top = Object.entries(info.problems).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, n]) => `${p} ${n}`).join(", ");
    lines.push(`| ${role} | ${info.screens} | ${info.shots} | ${info.problems["capture-error"] || 0} | ${top} |`);
  }
  lines.push("");
  const rtl = records.filter((r) => (r.problems || []).some((p) => p.startsWith("rtl-")));
  lines.push("## Right-to-left (Arabic)", "");
  if (!rtl.length) lines.push("No RTL issues found (or Arabic was not captured).", "");
  else {
    const grouped = groupProblems(rtl.map((r) => ({ ...r, problems: r.problems.filter((p) => p.startsWith("rtl-")) })));
    for (const [desk, screens] of Object.entries(grouped)) {
      lines.push(`### ${desk}`, "");
      for (const [slug, problems] of Object.entries(screens)) {
        lines.push(`- **${slug}**`);
        for (const [p, hits] of Object.entries(problems)) lines.push(`  - ${p}: ${hits[0].detail} — ${compactHits(hits)}`);
      }
      lines.push("");
    }
  }
  lines.push("## Every automatic-check failure (desk → screen → problem → devices)", "");
  const grouped = groupProblems(records.map((r) => ({ ...r, problems: (r.problems || []).filter((p) => !p.startsWith("rtl-")) })));
  for (const role of Object.keys(grouped)) {
    lines.push(`### ${role}`, "");
    for (const [slug, problems] of Object.entries(grouped[role])) {
      lines.push(`- **${slug}**`);
      for (const [p, hits] of Object.entries(problems)) {
        const detail = hits.find((h) => h.detail)?.detail ?? "";
        lines.push(`  - ${p} (${hits.length}) ${detail ? `— ${detail.replace(/\|/g, "/")}` : ""}`);
        lines.push(`    - ${compactHits(hits)}`);
      }
    }
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

export function perRoleCounts(records) {
  const out = {};
  for (const rec of records) {
    const r = (out[rec.role] ??= { screens: new Set(), shots: 0, byDevice: {}, byLang: {}, problems: {} });
    r.screens.add(rec.slug);
    if (rec.file) r.shots += 1;
    r.byDevice[rec.device] = (r.byDevice[rec.device] || 0) + 1;
    r.byLang[rec.lang] = (r.byLang[rec.lang] || 0) + 1;
    for (const p of rec.problems || []) r.problems[p] = (r.problems[p] || 0) + 1;
  }
  for (const r of Object.values(out)) r.screens = r.screens.size;
  return out;
}

async function main() {
  const dir = arg("dir", "artifacts/desk-screens");
  const sha = arg("sha", "local");
  const shards = loadShards(dir);
  const records = shards.flatMap((s) => s.records).map(compactRecord);
  const crossFile = join(dir, "cross.json");
  const cross = existsSync(crossFile) ? JSON.parse(readFileSync(crossFile, "utf8")) : null;
  const perRole = perRoleCounts(records);
  const sheets = arg("no-sheets", "") ? 0 : await contactSheets(dir, records);
  const index = {
    sha,
    generatedAt: new Date().toISOString(),
    shards: shards.map((s) => ({ shard: s.shard, role: s.role, langs: s.langs, devices: s.devices, records: s.records.length, startedAt: s.startedAt, finishedAt: s.finishedAt })),
    devices: DEVICES.map(({ id, label, family, store, width, height, dpr, textScale }) => ({ id, label, family, store, width, height, dpr, textScale })),
    perRole,
    cross,
    contactSheets: sheets,
    records,
  };
  writeFileSync(join(dir, "index.json"), JSON.stringify(index));
  writeFileSync(join(dir, "summary.md"), summaryMarkdown({ sha, records, cross, perRole }));
  console.log(`[desk-screens-report] ${records.length} records, ${shards.length} shards, ${sheets} contact sheets`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  await main();
}
