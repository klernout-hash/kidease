#!/usr/bin/env node
/**
 * Lighthouse-style mobile check on the loopback CI build (no new dependency:
 * Playwright + Chrome DevTools Protocol + the browser's own PerformanceObserver).
 *
 * Profile (Lighthouse "mobile" defaults): 390×844 phone, 4× CPU slowdown,
 * slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up). Pages: home,
 * /search?q=Winnipeg, a listing, parent home, daycare Today, /menu, /login.
 *
 * Reports LCP, INP (one tap on the page), CLS and TBT (long tasks after FCP,
 * the part over 50 ms, until the page goes quiet). Budgets: LCP 2.5 s,
 * CLS 0.1, TBT 300 ms (INP 200 ms reported). Non-blocking: exits 0 unless
 * PERF_BUDGET_ENFORCE=1. Writes artifacts/flows/perf-budget.json and a table
 * to the GitHub step summary.
 *
 *   node scripts/perf-budget.mjs [--runs 2]
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import playwright from "playwright";
import { assertLoopback, root, seed, startLoopbackPreview } from "./flows-harness.mjs";

const { chromium } = playwright;
const argv = process.argv.slice(2);
const runs = Math.max(1, Number(argv[argv.indexOf("--runs") + 1]) || 2);
export const BUDGET = { lcp: 2500, cls: 0.1, tbt: 300, inp: 200 };
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const OBSERVERS = `
(() => {
  const m = { lcp: 0, lcpTag: '', cls: 0, fcp: 0, long: [], inp: 0, lastLong: 0 };
  window.__kePerf = m;
  const on = (type, fn, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe(Object.assign({ type, buffered: true }, extra || {})); } catch (e) {} };
  on('largest-contentful-paint', (e) => { m.lcp = e.startTime; m.lcpTag = e.element ? (e.element.tagName + (e.element.getAttribute('data-ke') ? '[' + e.element.getAttribute('data-ke') + ']' : '') + (e.url ? ' ' + e.url.split('?')[0].slice(-60) : '')) : ''; });
  let win = 0, first = 0, prev = 0;
  on('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    if (prev && e.startTime - prev < 1000 && e.startTime - first < 5000) win += e.value; else { win = e.value; first = e.startTime; }
    prev = e.startTime;
    m.cls = Math.max(m.cls, win);
  });
  on('paint', (e) => { if (e.name === 'first-contentful-paint') m.fcp = e.startTime; });
  on('longtask', (e) => { m.long.push([e.startTime, e.duration]); m.lastLong = e.startTime + e.duration; });
  on('event', (e) => { if (e.interactionId) m.inp = Math.max(m.inp, e.duration); }, { durationThreshold: 16 });
  // Where the long frames go (Chrome's Long Animation Frames API): script time by source
  // and function, and the frame's own style and layout time. Diagnostics only.
  m.scripts = {}; m.style = 0; m.forced = 0;
  on('long-animation-frame', (e) => {
    const render = e.renderStart ? Math.max(0, e.startTime + e.duration - e.renderStart) : 0;
    m.style += render;
    for (const sc of e.scripts || []) {
      const file = String(sc.sourceURL || '').split('/').pop().split('?')[0] || sc.invokerType || 'inline';
      const key = file + ' ' + (sc.sourceFunctionName || sc.invoker || '');
      m.scripts[key] = (m.scripts[key] || 0) + sc.duration;
      m.forced += sc.forcedStyleAndLayoutDuration || 0;
      // Which code forces layout: file, function and character offset in the bundle.
      if ((sc.forcedStyleAndLayoutDuration || 0) > 4) {
        const fk = file + ' ' + (sc.sourceFunctionName || '?') + '@' + (sc.sourceCharPosition ?? '?');
        m.forcedBy = m.forcedBy || {};
        m.forcedBy[fk] = (m.forcedBy[fk] || 0) + sc.forcedStyleAndLayoutDuration;
      }
    }
  });
})();`;

async function measure(browser, base, page, storage) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: "en-CA",
    storageState: storage || undefined,
    userAgent:
      "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  });
  // A first visit, like Lighthouse: no saved consent, cold cache.
  await context.addInitScript(OBSERVERS);
  const tab = await context.newPage();
  const cdp = await context.newCDPSession(tab);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const started = Date.now();
  const res = await tab.goto(`${base}${page.path}`, { waitUntil: "load", timeout: 120000 });
  // Quiet window: no long task for 2 s (cap 20 s), like Lighthouse's TTI wait.
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const idleFor = await tab.evaluate(() => performance.now() - (window.__kePerf?.lastLong || 0));
    if (idleFor > 2000) break;
    await tab.waitForTimeout(500);
  }
  // One tap for INP on a safe target (the page heading, else the body).
  const target = tab.locator("main h1, h1").first();
  const box = (await target.count()) ? await target.boundingBox().catch(() => null) : null;
  await tab.touchscreen.tap(box ? box.x + Math.min(20, box.width / 2) : 30, box ? box.y + Math.min(10, box.height / 2) : 30).catch(() => undefined);
  await tab.waitForTimeout(1200);
  const raw = await tab.evaluate(() => {
    const m = window.__kePerf || { long: [] };
    const tbt = (m.long || []).filter(([start]) => start >= (m.fcp || 0)).reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0);
    const forcedBy = Object.entries(m.forcedBy || {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => [k.slice(0, 90), Math.round(v)]);
    const top = Object.entries(m.scripts || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k.slice(0, 90), Math.round(v)]);
    return { lcp: m.lcp, lcpTag: m.lcpTag, cls: m.cls, fcp: m.fcp, tbt, inp: m.inp, longTasks: (m.long || []).length, top, forcedBy, style: Math.round(m.style || 0), forced: Math.round(m.forced || 0) };
  });
  await context.close();
  return { status: res?.status() || 0, wallMs: Date.now() - started, ...raw };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

const preview = await startLoopbackPreview();
const base = preview.base;
assertLoopback(base);
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const results = [];
try {
  const parentCtx = await browser.newContext();
  await seed(parentCtx, base, { role: "parent", showcase: true, unlockHome: true });
  const parentState = await parentCtx.storageState();
  const providerCtx = await browser.newContext();
  await seed(providerCtx, base, { role: "provider", showcase: true });
  const providerState = await providerCtx.storageState();
  // A real catalogue listing from the Winnipeg results, else the seeded one.
  const probe = await parentCtx.newPage();
  await probe.goto(`${base}/search?q=Winnipeg`, { waitUntil: "domcontentloaded" });
  await probe.locator('a[href^="/daycare/"]').first().waitFor({ timeout: 30000 }).catch(() => undefined);
  const listing =
    (await probe
      .locator('a[href^="/daycare/"]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href") || "").find((h) => /^\/daycare\/[^/?#]+$/.test(h)))
      .catch(() => null)) || "/daycare/e2e-qa-centre";
  await parentCtx.close();
  await providerCtx.close();
  const pages = [
    { id: "home", path: "/", storage: null },
    { id: "search", path: "/search?q=Winnipeg", storage: null },
    { id: "listing", path: listing, storage: null },
    { id: "parent-home", path: "/parent", storage: parentState },
    { id: "daycare-today", path: "/provider?desk=today", storage: providerState },
    { id: "menu", path: "/menu", storage: null },
    { id: "login", path: "/login", storage: null },
  ];
  for (const page of pages) {
    const samples = [];
    for (let i = 0; i < runs; i += 1) {
      try {
        samples.push(await measure(browser, base, page, page.storage));
      } catch (err) {
        console.log(`[perf] ${page.id} run ${i + 1} failed: ${err instanceof Error ? err.message : err}`);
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
      cls: Math.round(median(samples.map((s) => s.cls)) * 1000) / 1000,
      tbt: Math.round(median(samples.map((s) => s.tbt))),
      inp: Math.round(median(samples.map((s) => s.inp))),
      fcp: Math.round(median(samples.map((s) => s.fcp))),
      lcpElement: samples.at(-1).lcpTag,
      top: samples.at(-1).top,
      forcedBy: samples.at(-1).forcedBy,
      style: samples.at(-1).style,
      forced: samples.at(-1).forced,
      runs: samples.length,
    };
    row.over = Object.entries({ lcp: row.lcp > BUDGET.lcp, cls: row.cls > BUDGET.cls, tbt: row.tbt > BUDGET.tbt })
      .filter(([, over]) => over)
      .map(([key]) => key);
    results.push(row);
    for (const [key] of [...(row.forcedBy || []), ...(row.top || []).slice(0, 2)]) {
      const hit = /^(\S+\.js) .*@(\d+)$/.exec(key) || /^(\S+\.js) (\S+)$/.exec(key);
      if (!hit || !/^\d+$/.test(hit[2] || "")) continue;
      const code = await fetch(`${base}/assets/${hit[1]}`).then((r) => r.text()).catch(() => "");
      const at = Number(hit[2]);
      if (code) console.log(`[perf] ${row.id} code at ${hit[1]}@${at}: ${code.slice(Math.max(0, at - 60), at + 160).replace(/\s+/g, " ")}`);
    }
    console.log(`[perf] ${row.id} long-frame style+layout ${row.style} ms (forced ${row.forced} ms); top scripts: ${(row.top || []).map(([k, v]) => `${k} ${v}ms`).join(" | ")}; forced layout by: ${(row.forcedBy || []).map(([k, v]) => `${k} ${v}ms`).join(" | ") || "none"}`);
    console.log(`[perf] ${row.id} LCP ${row.lcp} ms · INP ${row.inp} ms · CLS ${row.cls} · TBT ${row.tbt} ms · FCP ${row.fcp} ms${row.over.length ? ` · OVER ${row.over.join(",")}` : ""} (LCP: ${row.lcpElement})`);
  }
} finally {
  await browser.close().catch(() => undefined);
  await preview.stop();
}

const outDir = join(root, "artifacts/flows");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "perf-budget.json"), `${JSON.stringify({ budget: BUDGET, profile: { cpu: 4, network: "slow-4g", viewport: "390x844" }, results }, null, 2)}\n`);
const table = [
  "### Mobile performance (4× CPU, slow 4G, CI build on loopback)",
  "",
  "| Page | LCP (ms) | INP (ms) | CLS | TBT (ms) | Over budget |",
  "| --- | ---: | ---: | ---: | ---: | --- |",
  ...results.map((r) => (r.error ? `| ${r.id} | – | – | – | – | ${r.error} |` : `| ${r.id} | ${r.lcp} | ${r.inp} | ${r.cls} | ${r.tbt} | ${r.over.join(", ") || "none"} |`)),
  "",
  `Budgets: LCP ${BUDGET.lcp} ms, CLS ${BUDGET.cls}, TBT ${BUDGET.tbt} ms (INP ${BUDGET.inp} ms reported). Non-blocking for now.`,
].join("\n");
console.log(`\n${table}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`);
const over = results.filter((r) => r.error || r.over.length);
if (over.length) {
  console.log(`::warning title=Performance budget::${over.map((r) => `${r.id}: ${r.error || r.over.join(",")}`).join("; ")}`);
  if (process.env.PERF_BUDGET_ENFORCE === "1") process.exitCode = 1;
}
