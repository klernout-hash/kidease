/**
 * Language matrix runner: every shipped locale × every route in
 * e2e/lang-matrix.routes.json, at 390 and 1280 px, on a local `vite preview`
 * signed in through the loopback role fixture (/api/e2e-seed, E2E_ROLE_FIXTURE=1).
 *
 *   node --experimental-strip-types scripts/lang-matrix.mjs --start-preview --locales=zh,ar
 *   node --experimental-strip-types scripts/lang-matrix.mjs --plan          # CI shard matrix (JSON)
 *
 * Writes <out>/<locale>/<route>-<width>.jpg and <out>/shards/<shard>.json.
 * Refuses any non-loopback base before it seeds, launches a browser or starts a
 * server, and aborts every browser request that leaves 127.0.0.1.
 * Exit code is 0 when it ran, whatever it found: the verdict is lang-matrix-report.mjs.
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import {
  ERROR_TEXT,
  ROOT,
  SEED_BODY,
  SEED_ROLE,
  SKELETON_SELECTOR,
  VIEWPORTS,
  assertLoopbackBase,
  auditInPage,
  buildPlan,
  englishIndex,
  globalAllow,
  isLoopbackUrl,
  loadPack,
  localeExpectation,
  readRoutes,
  recordProblems,
  sampleGlyphs,
  shippedLocales,
  withLang,
} from "./lang-matrix-lib.mjs";

function parseArgs(argv, env = process.env) {
  const get = (name) => {
    const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
    if (!hit) return undefined;
    return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "1";
  };
  return {
    plan: Boolean(get("plan")),
    startPreview: Boolean(get("start-preview")) || env.LANG_MATRIX_START_PREVIEW === "1",
    base: get("base") || env.LANG_MATRIX_BASE || "http://127.0.0.1:8081",
    locales: get("locales") || env.LANG_MATRIX_LOCALES || "",
    routes: get("routes") || env.LANG_MATRIX_ROUTES || "",
    shard: get("shard") || env.LANG_MATRIX_SHARD || "",
    out: get("out") || env.LANG_MATRIX_OUT || join(ROOT, "artifacts", "lang-matrix"),
    maxShards: Number(get("max-shards") || env.LANG_MATRIX_MAX_SHARDS || 12),
    concurrency: Number(get("concurrency") || env.LANG_MATRIX_CONCURRENCY || 3),
    quality: Number(env.LANG_MATRIX_JPEG_QUALITY || 65),
    maxHeight: Number(env.LANG_MATRIX_MAX_HEIGHT || 2400),
  };
}

const args = parseArgs(process.argv.slice(2));
const all = shippedLocales();
const locales = args.locales ? args.locales.split(",").map((s) => s.trim()).filter((c) => all.includes(c)) : all;

if (args.plan) {
  process.stdout.write(`${JSON.stringify({ include: buildPlan({ locales, maxShards: args.maxShards }) })}\n`);
  process.exit(0);
}

const unknown = args.locales ? args.locales.split(",").map((s) => s.trim()).filter((c) => c && !all.includes(c)) : [];
if (unknown.length) console.warn(`[lang-matrix] not shipped, skipped: ${unknown.join(", ")}`);

// Refuse before anything else: no seed, no browser, no preview for a remote host.
const base = assertLoopbackBase(args.base).origin;
const routes = readRoutes().filter((r) => !args.routes || args.routes.split(",").some((want) => r.id === want || r.desk === want));

let previewChild = null;
function startPreview() {
  const env = { ...process.env };
  if (!String(env.DATABASE_URL || "").trim()) {
    delete env.VERCEL;
    // Same staging as scripts/e2e-smoke.mjs: Nitro inlines PGLite into the server function.
    const dest = join(ROOT, ".vercel/output/functions/__server.func");
    const srcDir = join(ROOT, "node_modules/@electric-sql/pglite/dist");
    if (existsSync(dest)) for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) if (existsSync(join(srcDir, name))) copyFileSync(join(srcDir, name), join(dest, name));
  }
  // Never a real database from this script: PGLite in memory only.
  delete env.DATABASE_URL;
  env.E2E_ROLE_FIXTURE = "1";
  env.FEATURE_GOV_PORTAL = "1";
  env.FEATURE_TOUR_BOOKING = "1";
  env.SHOW_PAY_CTAS = "1";
  env.SUBSCRIPTIONS_ENABLED = "1";
  env.BETTER_AUTH_SECRET = "loopback-e2e-not-a-production-secret";
  for (const key of ["RESEND_API_KEY", "SENDGRID_API_KEY", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "FEATURE_SMS", "FEATURE_PUSH", "VAPID_PRIVATE_KEY", "FCM_SERVER_KEY"]) delete env[key];
  previewChild = spawn("npm", ["run", "preview"], { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"], env, detached: true });
  previewChild.stderr.on("data", (buf) => {
    const line = String(buf);
    if (/error/i.test(line) && !/\[kidease-/.test(line)) process.stderr.write(`[preview] ${line.slice(0, 300)}`);
  });
}

function stopPreview() {
  if (!previewChild?.pid) return;
  try {
    process.kill(-previewChild.pid, "SIGTERM");
  } catch {
    /* gone */
  }
}

async function waitForBase(ms = 150000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(base, { redirect: "manual" });
      if (res.status > 0 && res.status < 500) return;
    } catch {
      /* booting */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`preview did not answer ${base}`);
}

async function seed(request, body) {
  const url = new URL("/api/e2e-seed", base);
  assertLoopbackBase(url.href);
  let last = "";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const res = await request.post(url.href, { headers: { origin: base, "content-type": "application/json" }, data: body, timeout: 60000 }).catch((e) => ({ ok: () => false, status: () => 0, text: async () => String(e) }));
    if (res.ok()) return;
    last = `HTTP ${res.status()} ${(await res.text()).slice(0, 160)}`;
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  throw new Error(`seed ${body.role} ${last}`);
}

/** Storage state per desk. The provider showcase goes first: it creates the listing and centre the others read. */
async function signInAll(browser, desks) {
  const states = { guest: null };
  const order = ["provider", "parent", "staff", "admin", "government"];
  const need = new Set(desks.map((d) => SEED_ROLE[d]).filter(Boolean));
  need.add("provider");
  const byRole = {};
  for (const role of order) {
    if (!need.has(role)) continue;
    const ctx = await browser.newContext();
    await seed(ctx.request, SEED_BODY[role]);
    byRole[role] = await ctx.storageState();
    await ctx.close();
  }
  for (const desk of desks) if (SEED_ROLE[desk]) states[desk] = byRole[SEED_ROLE[desk]];
  return states;
}

async function newContext(browser, { viewport, state, tag }) {
  const ctx = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.dpr,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    // Browser language stays English: only ?lang= may pick the locale.
    locale: "en-CA",
    reducedMotion: "reduce",
    storageState: state ?? undefined,
  });
  void tag;
  await ctx.addInitScript(() => {
    try {
      // Answer the cookie banner (analytics off) so it does not cover the screen.
      localStorage.setItem("kidease-analytics-consent", "denied");
    } catch {
      /* storage blocked */
    }
  });
  await ctx.route("**/*", (route) => (isLoopbackUrl(route.request().url()) ? route.continue() : route.abort("blockedbyclient")));
  return ctx;
}

function collect(page) {
  const box = { consoleErrors: [] };
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Requests this script refused (non-loopback) are not app errors.
    if (/ERR_BLOCKED_BY_CLIENT|blockedbyclient/i.test(text)) return;
    if (box.consoleErrors.length < 10) box.consoleErrors.push(text.slice(0, 200));
  });
  page.on("pageerror", (err) => {
    if (box.consoleErrors.length < 10) box.consoleErrors.push(`pageerror: ${String(err?.message || err).slice(0, 200)}`);
  });
  return box;
}

/** Load, then wait for real content: the locale applied, skeletons gone, text on screen, fonts ready. */
async function settle(page, url, { tag, ready, desk }) {
  const t0 = Date.now();
  let res = null;
  try {
    res = await page.goto(url, { waitUntil: "load", timeout: 30000 });
  } catch (err) {
    if (!page.url().startsWith(base)) throw err;
  }
  const budget = desk === "guest" ? 8000 : 15000;
  await page.waitForFunction((want) => (document.documentElement.lang || "").toLowerCase() === want.toLowerCase(), tag, { timeout: budget, polling: 100 }).catch(() => undefined);
  if (ready) await page.waitForSelector(ready, { state: "visible", timeout: budget }).catch(() => undefined);
  const noSkeleton = (ms) =>
    page
      .waitForFunction(
        (sel) => ![...document.querySelectorAll(sel)].some((el) => el.getBoundingClientRect().height > 0) && String(document.body?.innerText || "").trim().length > 20,
        SKELETON_SELECTOR,
        { timeout: Math.max(200, ms), polling: 100 },
      )
      .then(() => true)
      .catch(() => false);
  let cleared = await noSkeleton(budget - (Date.now() - t0));
  await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => undefined);
  // A lazy panel can put a second skeleton up after the first data arrives.
  const again = await page.evaluate((sel) => [...document.querySelectorAll(sel)].some((el) => el.getBoundingClientRect().height > 0), SKELETON_SELECTOR).catch(() => false);
  if (again) cleared = await noSkeleton(Math.max(1500, budget - (Date.now() - t0)));
  await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true)).catch(() => undefined);
  await page.waitForTimeout(250);
  return { status: res?.status() ?? 0, ttcMs: Date.now() - t0, skeletonStuck: !cleared };
}

async function runOne(browser, { code, route, viewport, state, auditOpts, outDir }) {
  const exp = localeExpectation(code);
  const rec = { locale: code, route: route.id, desk: route.desk, viewport: viewport.id, path: withLang(route.path, code) };
  const ctx = await newContext(browser, { viewport, state, tag: exp.tag });
  const page = await ctx.newPage();
  const box = collect(page);
  try {
    Object.assign(rec, await settle(page, `${base}${rec.path}`, { tag: exp.tag, ready: route.ready, desk: route.desk }));
    rec.finalUrl = page.url().replace(base, "");
    rec.audit = await page.evaluate(auditInPage, { ...auditOpts, allowEnglish: route.allowEnglish || [] });
    const file = join(outDir, code, `${route.id}-${viewport.id}.jpg`);
    mkdirSync(dirname(file), { recursive: true });
    const height = Math.min(Math.max(rec.audit.docHeight || viewport.height, viewport.height), args.maxHeight);
    await page.screenshot({ path: file, type: "jpeg", quality: args.quality, scale: "css", animations: "disabled", fullPage: height > viewport.height, clip: { x: 0, y: 0, width: viewport.width, height }, timeout: 30000 });
    rec.shot = relative(outDir, file);
  } catch (err) {
    rec.error = String(err?.message || err).split("\n")[0].slice(0, 200);
  } finally {
    rec.consoleErrors = box.consoleErrors;
    await ctx.close().catch(() => undefined);
  }
  return rec;
}

async function pool(items, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, n) }, async () => {
      while (i < items.length) {
        const item = items[i++];
        out.push(await fn(item));
      }
    }),
  );
  return out;
}

async function main() {
  if (!locales.length) throw new Error("lang-matrix: no shipped locale selected");
  const { chromium } = await import("playwright");
  if (args.startPreview) startPreview();
  const started = Date.now();
  try {
    await waitForBase();
    const browser = await chromium.launch();
    const desks = [...new Set(routes.map((r) => r.desk))];
    const states = await signInAll(browser, desks);
    const allow = globalAllow();
    const records = [];
    for (const code of locales) {
      const exp = localeExpectation(code);
      const pack = await loadPack(code);
      const idx = englishIndex(code, pack, undefined, allow);
      const auditOpts = { tag: exp.tag, dir: exp.dir, latin: exp.latin, keys: idx.keys, exact: idx.exact, templates: idx.templates, untranslated: idx.untranslated, untranslatedTemplates: idx.untranslatedTemplates, samples: sampleGlyphs(code), errorText: ERROR_TEXT };
      const jobs = routes.flatMap((route) => VIEWPORTS.map((viewport) => ({ code, route, viewport, state: states[route.desk], auditOpts, outDir: args.out })));
      const t0 = Date.now();
      const recs = await pool(jobs, args.concurrency, (job) => runOne(browser, job));
      records.push(...recs);
      const bad = recs.filter((r) => recordProblems(r).issues.length).length;
      console.log(`[lang-matrix] ${code}: ${recs.length} screens in ${Math.round((Date.now() - t0) / 1000)} s, ${bad} with issues`);
    }
    await browser.close();
    const shard = args.shard || locales.join("-");
    mkdirSync(join(args.out, "shards"), { recursive: true });
    writeFileSync(join(args.out, "shards", `${shard}.json`), `${JSON.stringify({ shard, locales, routes: routes.map((r) => r.id), ms: Date.now() - started, records }, null, 1)}\n`);
    console.log(`[lang-matrix] shard ${shard}: ${records.length} screens in ${Math.round((Date.now() - started) / 1000)} s -> ${relative(ROOT, args.out)}`);
  } finally {
    stopPreview();
  }
}

main().catch((err) => {
  console.error(`[lang-matrix] ${err?.stack || err}`);
  stopPreview();
  process.exit(1);
});
