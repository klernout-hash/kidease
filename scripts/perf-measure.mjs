#!/usr/bin/env node
/**
 * Mobile performance on a loopback preview of a build (no new dependency:
 * Playwright + Chrome DevTools Protocol + the browser's PerformanceObserver).
 * Same method as the PR #1223 budget check: 390×844 phone, 4× CPU slowdown,
 * slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up), cold first visit.
 *
 * Pages: home, /search?q=Winnipeg, a listing, parent home, daycare Today.
 * Reports the median of --runs for LCP, INP (one tap), CLS and TBT. Also
 * records, per page, what shifted (layout-shift sources) and where the main
 * thread went (CPU profile self time by script and function), so a fix can
 * aim at the real cost.
 *
 *   node scripts/perf-measure.mjs --root ../base --label before --runs 3
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import playwright from "playwright";
import { assertLoopback, seed, startPreview } from "./loopback-preview.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.indexOf(`--${name}`) >= 0 ? argv[argv.indexOf(`--${name}`) + 1] : fallback);
const rootDir = resolve(arg("root", join(here, "..")));
const label = arg("label", "run");
const runs = Math.max(1, Number(arg("runs", "3")) || 3);
const outDir = resolve(arg("out", join(here, "../artifacts/perf")));
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const OBSERVERS = `
(() => {
  const m = { lcp: 0, lcpTag: '', cls: 0, fcp: 0, long: [], inp: 0, lastLong: 0, shifts: [] };
  window.__kePerf = m;
  const describe = (node) => {
    if (!node || !node.tagName) return '';
    const ke = node.closest && node.closest('[data-ke]');
    return node.tagName.toLowerCase() + (node.id ? '#' + node.id : '') + (ke ? ' in [data-ke=' + ke.getAttribute('data-ke') + ']' : '');
  };
  const on = (type, fn, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe(Object.assign({ type, buffered: true }, extra || {})); } catch (e) {} };
  on('largest-contentful-paint', (e) => { m.lcp = e.startTime; m.lcpTag = e.element ? describe(e.element) + (e.url ? ' ' + e.url.split('?')[0].slice(-50) : '') : ''; });
  let win = 0, first = 0, prev = 0;
  on('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    if (prev && e.startTime - prev < 1000 && e.startTime - first < 5000) win += e.value; else { win = e.value; first = e.startTime; }
    prev = e.startTime;
    m.cls = Math.max(m.cls, win);
    m.shifts.push({ at: Math.round(e.startTime), value: Math.round(e.value * 1000) / 1000, sources: (e.sources || []).map((s) => describe(s.node) + (s.previousRect && s.currentRect ? ' y ' + Math.round(s.previousRect.y) + '->' + Math.round(s.currentRect.y) + ' h ' + Math.round(s.previousRect.height) + '->' + Math.round(s.currentRect.height) : '')).filter(Boolean).slice(0, 3) });
  });
  on('paint', (e) => { if (e.name === 'first-contentful-paint') m.fcp = e.startTime; });
  on('longtask', (e) => { m.long.push([e.startTime, e.duration]); m.lastLong = e.startTime + e.duration; });
  on('event', (e) => { if (e.interactionId) m.inp = Math.max(m.inp, e.duration); }, { durationThreshold: 16 });
})();`;

/** Self time per script + function from a CDP CPU profile. */
// Optional: with a sourcemapped build (PERF_SOURCEMAP=1), name the hot code by
// its original file and function. Uses source-map-js from the build's own tree.
const consumers = new Map();
let SourceMapConsumer = null;
try {
  SourceMapConsumer = createRequire(join(rootDir, "package.json"))("source-map-js").SourceMapConsumer;
} catch {
  SourceMapConsumer = null;
}
function consumerFor(url) {
  if (!SourceMapConsumer || !url) return null;
  if (consumers.has(url)) return consumers.get(url);
  let found = null;
  try {
    const path = new URL(url).pathname;
    for (const dir of [".vercel/output/static", ".output/public", "dist/client"]) {
      const file = join(rootDir, dir, path);
      if (existsSync(`${file}.map`)) {
        found = new SourceMapConsumer(JSON.parse(readFileSync(`${file}.map`, "utf8")));
        break;
      }
    }
  } catch {
    found = null;
  }
  consumers.set(url, found);
  return found;
}
function originalFrame(frame) {
  const map = consumerFor(frame.url);
  if (!map) return null;
  const pos = map.originalPositionFor({ line: frame.lineNumber + 1, column: frame.columnNumber });
  if (!pos?.source) return null;
  const source = pos.source.replace(/^.*?node_modules\//, "nm:").replace(/^.*?\/src\//, "src/");
  return { source, name: pos.name || frame.functionName || "(anonymous)", line: pos.line };
}
/** Self time by original file, and inclusive time by original function. */
function originalCost(profile, limit = 25) {
  if (!SourceMapConsumer) return null;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const frameCache = new Map();
  const frameOf = (node) => {
    if (!frameCache.has(node.id)) frameCache.set(node.id, originalFrame(node.callFrame));
    return frameCache.get(node.id);
  };
  const selfFile = new Map();
  const inclusive = new Map();
  const deltas = profile.timeDeltas || [];
  let mapped = false;
  (profile.samples || []).forEach((id, i) => {
    const ms = (deltas[i] || 0) / 1000;
    const leaf = byId.get(id);
    if (!leaf) return;
    const own = frameOf(leaf);
    if (own) {
      mapped = true;
      selfFile.set(own.source, (selfFile.get(own.source) || 0) + ms);
    }
    const seen = new Set();
    for (let cur = id; cur != null; cur = parent.get(cur)) {
      const node = byId.get(cur);
      const f = node && frameOf(node);
      if (!f || !f.source.startsWith("src/")) continue;
      const key = `${f.name} @ ${f.source}`;
      if (seen.has(key)) continue;
      seen.add(key);
      inclusive.set(key, (inclusive.get(key) || 0) + ms);
    }
  });
  if (!mapped) return null;
  const sort = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([k, v]) => [k, Math.round(v)]);
  return { files: sort(selfFile), appInclusive: sort(inclusive) };
}

function topSelfTime(profile, limit = 12) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const deltas = profile.timeDeltas || [];
  (profile.samples || []).forEach((id, i) => {
    self.set(id, (self.get(id) || 0) + (deltas[i] || 0) / 1000);
  });
  const agg = new Map();
  for (const [id, ms] of self) {
    const node = byId.get(id);
    if (!node) continue;
    const { functionName, url, lineNumber } = node.callFrame;
    if (!url && /^\((idle|program|garbage collector|root)\)$/.test(functionName)) {
      const key = functionName;
      agg.set(key, (agg.get(key) || 0) + ms);
      continue;
    }
    const file = (url || "").split("?")[0].split("/").slice(-1)[0] || "(native)";
    const key = `${functionName || "(anonymous)"} @ ${file}:${lineNumber + 1}`;
    agg.set(key, (agg.get(key) || 0) + ms);
  }
  const byFile = new Map();
  for (const [id, ms] of self) {
    const node = byId.get(id);
    const file = node ? (node.callFrame.url || "").split("?")[0].split("/").slice(-1)[0] || node.callFrame.functionName : "?";
    byFile.set(file, (byFile.get(file) || 0) + ms);
  }
  const sort = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([k, v]) => [k, Math.round(v)]);
  return { functions: sort(agg), files: sort(byFile) };
}

async function measure(browser, base, page, storage, profile) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: "en-CA",
    storageState: storage || undefined,
    userAgent: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  });
  await context.addInitScript(OBSERVERS);
  const tab = await context.newPage();
  const hydration = [];
  const noteError = (text) => {
    if (/hydrat|#418|#423|#425|did not match|server rendered/i.test(text) && hydration.length < 5) hydration.push(text.slice(0, 300));
  };
  tab.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") noteError(msg.text());
  });
  tab.on("pageerror", (err) => noteError(String(err?.message || err)));
  const cdp = await context.newCDPSession(tab);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  if (profile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  const res = await tab.goto(`${base}${page.path}`, { waitUntil: "load", timeout: 120000 });
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const idleFor = await tab.evaluate(() => performance.now() - (window.__kePerf?.lastLong || 0));
    if (idleFor > 2000) break;
    await tab.waitForTimeout(500);
  }
  let cpu = null;
  if (profile) {
    const { profile: data } = await cdp.send("Profiler.stop");
    cpu = topSelfTime(data);
    cpu.original = originalCost(data);
  }
  const target = tab.locator("main h1, h1").first();
  const box = (await target.count()) ? await target.boundingBox().catch(() => null) : null;
  await tab.touchscreen.tap(box ? box.x + Math.min(20, box.width / 2) : 30, box ? box.y + Math.min(10, box.height / 2) : 30).catch(() => undefined);
  await tab.waitForTimeout(1200);
  const raw = await tab.evaluate(() => {
    const m = window.__kePerf || { long: [], shifts: [] };
    const tbt = (m.long || []).filter(([start]) => start >= (m.fcp || 0)).reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0);
    const matches = document.querySelector('[data-ke=parent-home-matches]');
    const probe = matches ? `matches h=${Math.round(matches.getBoundingClientRect().height)} ${(matches.textContent || '').trim().slice(0, 80)}` : '';
    return { probe, lcp: m.lcp, lcpTag: m.lcpTag, cls: m.cls, fcp: m.fcp, tbt, inp: m.inp, longTasks: (m.long || []).length, longest: (m.long || []).slice().sort((x, y) => y[1] - x[1]).slice(0, 5).map(([at, d]) => `${Math.round(d)}ms@${Math.round(at)}`), shifts: m.shifts || [] };
  });
  await context.close();
  return { status: res?.status() || 0, ...raw, cpu, hydration };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

const preview = await startPreview(rootDir);
const base = preview.base;
assertLoopback(base);
const browser = await playwright.chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const results = [];
try {
  const parentCtx = await browser.newContext();
  await seed(parentCtx, base, { role: "parent", showcase: true, unlockHome: true });
  const parentState = await parentCtx.storageState();
  const providerCtx = await browser.newContext();
  await seed(providerCtx, base, { role: "provider", showcase: true });
  const providerState = await providerCtx.storageState();
  const probe = await parentCtx.newPage();
  await probe.goto(`${base}/search?q=Winnipeg`, { waitUntil: "domcontentloaded" });
  await probe.locator('a[href^="/daycare/"]').first().waitFor({ timeout: 30000 }).catch(() => undefined);
  const listing =
    (await probe
      .locator('a[href^="/daycare/"]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href") || "").find((h) => /^\/daycare\/[^/?#]+$/.test(h) && !h.startsWith("/daycare/city")))
      .catch(() => null)) || "/daycare/e2e-qa-centre";
  await parentCtx.close();
  await providerCtx.close();
  const pages = [
    { id: "home", path: "/", storage: null },
    { id: "search", path: "/search?q=Winnipeg", storage: null },
    { id: "listing", path: listing, storage: null },
    { id: "parent-home", path: "/parent", storage: parentState },
    { id: "daycare-today", path: "/provider?desk=today", storage: providerState },
  ];
  for (const page of pages) {
    const samples = [];
    for (let i = 0; i < runs; i += 1) {
      try {
        samples.push(await measure(browser, base, page, page.storage, i === 0));
      } catch (err) {
        console.log(`[perf:${label}] ${page.id} run ${i + 1} failed: ${err instanceof Error ? err.message : err}`);
      }
    }
    if (!samples.length) {
      results.push({ id: page.id, path: page.path, error: "no sample" });
      continue;
    }
    const row = {
      id: page.id,
      path: page.path,
      lcp: Math.round(median(samples.map((s) => s.lcp))),
      inp: Math.round(median(samples.map((s) => s.inp))),
      cls: Math.round(median(samples.map((s) => s.cls)) * 1000) / 1000,
      tbt: Math.round(median(samples.map((s) => s.tbt))),
      fcp: Math.round(median(samples.map((s) => s.fcp))),
      samples: samples.map((s) => ({ lcp: Math.round(s.lcp), cls: Math.round(s.cls * 1000) / 1000, tbt: Math.round(s.tbt), inp: Math.round(s.inp) })),
      lcpElement: samples.at(-1).lcpTag,
      shifts: samples.flatMap((s, i) => s.shifts.map((shift) => ({ run: i + 1, ...shift }))).filter((s) => s.value >= 0.005).slice(0, 20),
      cpu: samples[0].cpu,
      longest: samples[0].longest,
      hydration: samples.flatMap((x) => x.hydration || []).slice(0, 5),
      probes: samples.map((x) => x.probe).filter(Boolean),
      runs: samples.length,
    };
    results.push(row);
    console.log(`[perf:${label}] ${row.id} LCP ${row.lcp} · INP ${row.inp} · CLS ${row.cls} · TBT ${row.tbt} · FCP ${row.fcp} (LCP: ${row.lcpElement}) runs=${JSON.stringify(row.samples)}`);
    for (const p of row.probes || []) console.log(`[perf:${label}]   probe: ${p}`);
    for (const h of row.hydration || []) console.log(`[perf:${label}]   hydration error: ${h}`);
    if (row.cpu?.original) {
      console.log(`[perf:${label}]   by original file (ms): ${row.cpu.original.files.map(([k, v]) => `${k}=${v}`).join(", ")}`);
      console.log(`[perf:${label}]   app code inclusive (ms): ${row.cpu.original.appInclusive.map(([k, v]) => `${k}=${v}`).join(" ; ")}`);
    }
    if (row.longest?.length) console.log(`[perf:${label}]   longest tasks run1: ${row.longest.join(", ")}`);
    for (const shift of row.shifts) console.log(`[perf:${label}]   shift run${shift.run} @${shift.at}ms ${shift.value} ← ${shift.sources.join(" | ")}`);
    if (row.cpu) {
      console.log(`[perf:${label}]   main thread by file (ms): ${row.cpu.files.map(([k, v]) => `${k}=${v}`).join(", ")}`);
      console.log(`[perf:${label}]   top functions (ms): ${row.cpu.functions.slice(0, 8).map(([k, v]) => `${k}=${v}`).join(" ; ")}`);
    }
  }
} finally {
  await browser.close().catch(() => undefined);
  await preview.stop();
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, `${label}.json`), `${JSON.stringify({ label, runs, profile: { cpu: 4, network: "slow-4g", viewport: "390x844" }, results }, null, 2)}\n`);
