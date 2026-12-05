/**
 * Desk screens: every main screen of the six desks on the store device matrix,
 * in light and dark, in all ten languages (see docs/desk-screens.md).
 *
 * Signs in through the loopback role fixture (/api/e2e-seed, E2E_ROLE_FIXTURE=1)
 * on a local `vite preview`. It refuses any non-loopback base, blocks every
 * request that leaves this machine, and never uses real credentials.
 *
 *   node --experimental-strip-types scripts/desk-screens.mjs --start-preview --role=parent --langs=en --devices=reduced
 *   node --experimental-strip-types scripts/desk-screens.mjs --start-preview --role=cross
 *   node --experimental-strip-types scripts/desk-screens.mjs --plan            # CI shard matrix (JSON)
 *
 * Writes <out>/<role>/<lang>/<device>/<theme>/<slug>.jpg and <out>/shards/<id>.json.
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL_LANGS,
  DEVICES,
  ERROR_TEXT,
  LANG_META,
  LISTING_SLUG,
  LOCALE_COOKIE,
  REDUCED_DEVICES,
  ROLES,
  SCREENS,
  SEED_ROLE,
  THEME_KEY,
  assertLoopbackBase,
  auditInPage,
  baselineInPage,
  buildPlan,
  focusInPage,
  keyboardVerdict,
  localisedPath,
  runsForLang,
  screenProblems,
  screenSlug,
  seedUrl,
} from "./desk-screens-lib.mjs";
import { fixturePassword, runFlows } from "./desk-flows.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function parseArgs(argv, env = process.env) {
  const get = (name) => {
    const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
    if (!hit) return undefined;
    return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "1";
  };
  return {
    plan: Boolean(get("plan")),
    compare: get("compare") || env.DESK_SCREENS_COMPARE || "",
    startPreview: Boolean(get("start-preview")) || env.DESK_SCREENS_START_PREVIEW === "1",
    base: get("base") || env.DESK_SCREENS_BASE || "http://127.0.0.1:8081",
    role: get("role") || env.DESK_SCREENS_ROLE || "all",
    langs: get("langs") || env.DESK_SCREENS_LANGS || "",
    devices: get("devices") || env.DESK_SCREENS_DEVICES || "",
    screens: get("screens") || env.DESK_SCREENS_SCREENS || "",
    shard: get("shard") || env.DESK_SCREENS_SHARD || "",
    out: get("out") || env.DESK_SCREENS_OUT || join(root, "artifacts", "desk-screens"),
    concurrency: Number(get("concurrency") || env.DESK_SCREENS_CONCURRENCY || 6),
    quality: Number(env.DESK_SCREENS_JPEG_QUALITY || 70),
    maxHeight: Number(env.DESK_SCREENS_MAX_HEIGHT || 3000),
  };
}

export function pickDevices(raw) {
  if (!raw || raw === "all") return DEVICES;
  const ids = raw === "reduced" ? REDUCED_DEVICES : raw.split(",").map((s) => s.trim());
  return DEVICES.filter((d) => ids.includes(d.id) || ids.includes(d.family));
}

const args = parseArgs(process.argv.slice(2));

if (args.plan) {
  const roles = args.role === "all" ? ROLES : args.role.split(",");
  const langs = args.langs ? args.langs.split(",") : ALL_LANGS;
  const shards = buildPlan({ roles, langs, devices: pickDevices(args.devices) });
  process.stdout.write(`${JSON.stringify({ include: shards })}\n`);
  process.exit(0);
}

// Refuse before anything else: no seed, no browser, no preview for a remote host.
const baseUrl = assertLoopbackBase(args.base);
const base = baseUrl.origin;

let previewChild = null;
const outboxLines = [];

function stagePgliteArtifacts() {
  // Same staging as scripts/e2e-smoke.mjs: Nitro inlines PGLite into the server function.
  const dest = join(root, ".vercel/output/functions/__server.func");
  const srcDir = join(root, "node_modules/@electric-sql/pglite/dist");
  if (!existsSync(dest)) return;
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    if (existsSync(join(srcDir, name))) copyFileSync(join(srcDir, name), join(dest, name));
  }
}

function startPreview() {
  const env = { ...process.env };
  if (!String(env.DATABASE_URL || "").trim()) {
    delete env.VERCEL;
    stagePgliteArtifacts();
  }
  // Never a real database from this script: PGLite in memory only.
  delete env.DATABASE_URL;
  env.E2E_ROLE_FIXTURE = "1";
  env.FEATURE_GOV_PORTAL = "1";
  env.FEATURE_TOUR_BOOKING = "1";
  env.SHOW_PAY_CTAS = "1";
  env.SUBSCRIPTIONS_ENABLED = "1";
  env.BETTER_AUTH_SECRET = "loopback-e2e-not-a-production-secret";
  // Fixture accounts may receive notice mail about test listings (logged only: no provider keys).
  env.QA_SEND_ALLOWLIST = "e2e-parent@kidease.test,e2e-provider@kidease.test,e2e-staff@kidease.test";
  // Door check-in is behind a flag; the staff check-in flow needs it.
  env.FEATURE_CHILD_CHECKIN = "1";
  // Never send for real. No provider keys reach the preview; SMS and push flags stay off.
  for (const key of ["RESEND_API_KEY", "SENDGRID_API_KEY", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "FEATURE_SMS", "FEATURE_PUSH", "VAPID_PRIVATE_KEY", "FCM_SERVER_KEY"]) delete env[key];
  previewChild = spawn("npm", ["run", "preview"], { cwd: root, stdio: ["ignore", "pipe", "pipe"], env, detached: true });
  const keep = (buf) => {
    for (const line of String(buf).split("\n")) {
      if (!line.trim()) continue;
      // Outbound capture for desk-flows: mail/SMS/push are logged, never sent (no provider keys here).
      if (/\[kidease-(mail|sms|push|outbound|thread)\]/.test(line)) outboxLines.push(line);
      // Server errors too, so a flow that fails can show why (cross.json serverLog).
      else if (/\b(?:Error|error|failed)\b/.test(line) && !/\[kidease-/.test(line)) outboxLines.push(`[server] ${line.slice(0, 400)}`);
      if (outboxLines.length > 20000) outboxLines.splice(0, 5000);
    }
  };
  previewChild.stdout.on("data", keep);
  previewChild.stderr.on("data", (buf) => {
    keep(buf);
    const line = String(buf);
    if (/error/i.test(line) && !/\[kidease-/.test(line)) process.stderr.write(`[preview] ${line.slice(0, 400)}`);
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

async function waitForBase(ms = 120000) {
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

function isLoopbackUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "about:") return true;
    return u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]" || u.hostname === "::1";
  } catch {
    return false;
  }
}

async function seed(request, body) {
  const res = await request.post(seedUrl(base), {
    headers: { origin: base, "content-type": "application/json" },
    data: body,
    timeout: 60000,
  });
  if (!res.ok()) throw new Error(`seed ${body.role} HTTP ${res.status()} ${(await res.text()).slice(0, 160)}`);
}

const SEED_BODY = {
  parent: { role: "parent", showcase: true, unlockHome: true, activity: true },
  provider: { role: "provider", showcase: true, activity: true, unlockHome: true },
  staff: { role: "staff", showcase: true },
  admin: { role: "admin", showcase: true },
  government: { role: "government", showcase: true },
};

/** Seed shared data, then return storage state for the desk (null for guest). */
async function signedInState(browser, role) {
  const prep = await browser.newContext();
  await seed(prep.request, SEED_BODY.provider);
  if (role === "parent" || role === "staff") await seed(prep.request, SEED_BODY.parent);
  await prep.close();
  const seedRole = SEED_ROLE[role];
  if (!seedRole) return null;
  const ctx = await browser.newContext();
  await seed(ctx.request, SEED_BODY[seedRole]);
  const state = await ctx.storageState();
  await ctx.close();
  return state;
}

async function newDeskContext(browser, { device, theme, lang, state, noJs = false }) {
  const meta = LANG_META[lang] || LANG_META.en;
  const ctx = await browser.newContext({
    // noJs: the page as the server sent it, before any script runs (a compare screen's first paint).
    javaScriptEnabled: !noJs,
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.dpr,
    isMobile: device.mobile,
    hasTouch: device.touch,
    userAgent: device.ua,
    colorScheme: theme,
    locale: meta.tag,
    reducedMotion: "reduce",
    storageState: state ?? undefined,
  });
  await ctx.addCookies([{ name: LOCALE_COOKIE, value: lang, url: base, sameSite: "Lax" }]);
  await ctx.addInitScript(
    ({ themeKey, theme: t, localeKey, lang: l, textScale, safe }) => {
      try {
        // "system" + the emulated color scheme: the app then follows prefers-color-scheme and never
        // saves a theme to the shared fixture account (signInThemePlan only saves an explicit light/dark).
        localStorage.setItem(themeKey, t === "light" || t === "dark" ? "system" : t);
        localStorage.setItem(localeKey, l);
        // Answer the cookie banner (analytics off) so it does not cover every screen.
        localStorage.setItem("kidease-analytics-consent", "denied");
      } catch {
        /* storage blocked */
      }
      const apply = () => {
        const r = document.documentElement;
        if (textScale && textScale !== 1) r.style.fontSize = `${textScale * 100}%`;
        if (safe) {
          r.style.setProperty("--ke-safe-top", `${safe.top}px`);
          r.style.setProperty("--ke-safe-right", `${safe.right}px`);
          r.style.setProperty("--ke-safe-bottom", `${safe.bottom}px`);
          r.style.setProperty("--ke-safe-left", `${safe.left}px`);
        }
      };
      if (document.documentElement) apply();
      document.addEventListener("DOMContentLoaded", apply);
    },
    { themeKey: THEME_KEY, theme, localeKey: LOCALE_COOKIE, lang, textScale: device.textScale || 1, safe: device.safe || null },
  );
  const blocked = { count: 0, hosts: new Set() };
  // Nothing leaves this machine: no production, no analytics, no third parties.
  await ctx.route("**/*", (route) => {
    const req = route.request();
    // Light and dark contexts share one fixture account. The app saves the first theme it sees to
    // the account (signInThemePlan) and then every later context renders that theme. Drop that save
    // so each context keeps the theme it asked for.
    if (req.method() === "POST" && req.url().includes("/_serverFn/") && /"theme"\s*:\s*"(?:light|dark|system)"/.test(req.postData() || "")) {
      blocked.themeSaves = (blocked.themeSaves || 0) + 1;
      return route.abort("blockedbyclient");
    }
    if (isLoopbackUrl(route.request().url())) return route.continue();
    blocked.count += 1;
    try {
      blocked.hosts.add(new URL(route.request().url()).hostname);
    } catch {
      /* not a URL */
    }
    return route.abort("blockedbyclient");
  });
  return { ctx, blocked };
}

/** Loading placeholders: the app's DeskSkeleton/PageSkeleton use .ke-skel; Tailwind pulses and aria-busy too. */
export const SKELETON_SELECTOR = ".ke-skel,[class*='animate-pulse'],[data-ke*='skeleton'],[aria-busy='true']";

/** Per page: how long the last settle took to show content, and whether skeletons cleared. */
export const lastSettle = new WeakMap();

/** Desk routes load their data after the shell: give them longer before calling it stuck. */
export function skeletonBudgetMs(url) {
  let path = "/";
  try {
    path = new URL(url).pathname;
  } catch {
    path = String(url);
  }
  return /^\/(?:fr\/)?(?:provider|parent)(?:\/|$)/.test(path) ? 12000 : 6000;
}

async function settle(page, url) {
  const t0 = Date.now();
  let res = null;
  try {
    res = await page.goto(url, { waitUntil: "load", timeout: 25000 });
  } catch (err) {
    if (!page.url().startsWith(base)) throw err;
  }
  const loadMs = Date.now() - t0;
  // Time to content: until loading skeletons give way (12 s on /provider and /parent, 6 s elsewhere).
  const budget = skeletonBudgetMs(url);
  const noSkeleton = (ms) =>
    page
      .waitForFunction((sel) => ![...document.querySelectorAll(sel)].some((el) => el.getBoundingClientRect().height > 0), SKELETON_SELECTOR, { timeout: Math.max(100, ms), polling: 100 })
      .then(() => true)
      .catch(() => false);
  let cleared = await noSkeleton(budget);
  let ttcMs = Date.now() - t0;
  // Desks keep a poll or socket open, so full network idle may never come. Give it a short window.
  await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => undefined);
  // A lazy panel can put a second skeleton up after the first data arrives.
  const again = await page.evaluate((sel) => [...document.querySelectorAll(sel)].some((el) => el.getBoundingClientRect().height > 0), SKELETON_SELECTOR).catch(() => false);
  if (again) {
    cleared = await noSkeleton(budget - (Date.now() - t0 - loadMs));
    ttcMs = Date.now() - t0;
  }
  await page.evaluate(() => (document.fonts ? document.fonts.ready.then(() => true) : true)).catch(() => undefined);
  await page.waitForTimeout(300);
  lastSettle.set(page, { loadMs, ttcMs, skeletonCleared: cleared });
  return res;
}

function attachCollectors(page) {
  const box = { consoleErrors: [], failedRequests: [] };
  page.on("console", (msg) => {
    // ERR_BLOCKED_BY_CLIENT is this script refusing a non-loopback request, not an app error.
    // 429 is the preview's own auth rate limit under this script's parallel pages: counted, not an app error.
    if (msg.type() === "error" && /status of 429/.test(msg.text())) {
      box.rateLimited = (box.rateLimited || 0) + 1;
      return;
    }
    if (msg.type() === "error" && !/ERR_BLOCKED_BY_CLIENT/.test(msg.text()) && box.consoleErrors.length < 10) box.consoleErrors.push(msg.text().slice(0, 200));
  });
  page.on("pageerror", (err) => {
    if (box.consoleErrors.length < 10) box.consoleErrors.push(`pageerror: ${String(err?.message || err).slice(0, 200)}`);
  });
  page.on("requestfailed", (req) => {
    if (!isLoopbackUrl(req.url())) return; // blocked on purpose
    const reason = req.failure()?.errorText || "";
    if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(reason)) return; // navigation cancelled an older fetch, or this script blocked it
    if (box.failedRequests.length < 10) box.failedRequests.push(`${req.method()} ${new URL(req.url()).pathname} ${reason}`);
  });
  page.on("response", (res) => {
    if (res.status() < 400 || !isLoopbackUrl(res.url())) return;
    if (res.status() === 429) return; // counted through the console message above
    if (box.failedRequests.length < 10) box.failedRequests.push(`${res.request().method()} ${new URL(res.url()).pathname} HTTP ${res.status()}`);
  });
  return box;
}

async function capture(page, device, audit, file) {
  mkdirSync(dirname(file), { recursive: true });
  const vh = device.height;
  const opts = { path: file, type: "jpeg", quality: args.quality, scale: "css", animations: "disabled", timeout: 30000 };
  const innerExtra = audit.innerScroll?.extra ?? 0;
  // Prefer the inner scroller when it hides more than the page itself does (desk shells at desktop widths).
  if (audit.docHeight > vh + 4 && innerExtra <= audit.docHeight - vh) {
    const height = Math.min(audit.docHeight, args.maxHeight);
    // A full-page shot draws a fixed bar where the first viewport ends (mid-page).
    // Move the fixed tab bar to the end of the captured page for this one frame.
    const moved = await page
      .evaluate((shift) => {
        let el = document.querySelector("[data-ke='app-tab-bar']");
        while (el && el !== document.body && getComputedStyle(el).position !== "fixed") el = el.parentElement;
        if (!el || el === document.body || shift <= 0) return false;
        el.setAttribute("data-ke-capture-shift", el.style.transform || "none");
        el.style.transform = `translateY(${shift}px)`;
        return true;
      }, height - vh)
      .catch(() => false);
    await page.screenshot({ ...opts, fullPage: true, clip: { x: 0, y: 0, width: device.width, height } });
    if (moved) {
      await page
        .evaluate(() => {
          const el = document.querySelector("[data-ke-capture-shift]");
          if (!el) return;
          const was = el.getAttribute("data-ke-capture-shift");
          el.style.transform = was && was !== "none" ? was : "";
          el.removeAttribute("data-ke-capture-shift");
        })
        .catch(() => undefined);
    }
    return { mode: "full-page", height, capped: audit.docHeight > args.maxHeight };
  }
  if (audit.innerScroll) {
    // Desk shells scroll an inner container. Grow the window to its full height for one frame.
    const height = Math.min(vh + audit.innerScroll.extra, args.maxHeight);
    await page.setViewportSize({ width: device.width, height });
    await page.waitForTimeout(300);
    await page.screenshot(opts);
    await page.setViewportSize({ width: device.width, height: vh });
    return { mode: "inner-scroll", height, container: audit.innerScroll.name, capped: vh + audit.innerScroll.extra > args.maxHeight };
  }
  await page.screenshot(opts);
  return { mode: "viewport", height: vh, capped: false };
}

/** Tab through the page from the top: header, menu, primary actions, focus ring, no trap. */
async function keyboardWalk(page) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });
  const focusables = await page.evaluate(
    () =>
      [...document.querySelectorAll("a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex='-1'])")].filter(
        (el) => el.getBoundingClientRect().width > 0 && !el.closest("[inert]"),
      ).length,
  );
  const steps = [];
  const max = Math.min(40, focusables + 4);
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    steps.push(await page.evaluate(focusInPage).catch(() => ({ none: true })));
  }
  return keyboardVerdict(steps, focusables);
}

async function storeProbe(page, device) {
  const googleVisible = await page
    .evaluate(() => {
      const box = document.querySelector("[data-ke='social-sign-in']");
      if (!box) return false;
      return [...box.querySelectorAll("button,a")].some((el) => /google/i.test(el.textContent || "") && el.getBoundingClientRect().height > 0);
    })
    .catch(() => false);
  const noGms = device.store === "huawei" || device.store === "amazon";
  return {
    store: device.store,
    googleVisible,
    expectedHidden: noGms,
    ok: !(noGms && googleVisible),
    note: noGms ? "Huawei and Amazon have no Google Play services; the native shell hides Google sign-in. In this web emulation the store is set by the user agent token only." : "",
  };
}

/** English text + marker positions for the same screen and device, the baseline for other languages. */
function baselineCache(browser, state) {
  const cache = new Map();
  const pages = new Map();
  const chains = new Map();
  return async function baseline(device, screen) {
    const key = `${device.id}|${screen.slug}`;
    if (cache.has(key)) return cache.get(key);
    const job = (async () => {
      if (!pages.has(device.id)) {
        pages.set(device.id, (async () => {
          const { ctx } = await newDeskContext(browser, { device, theme: "light", lang: "en", state });
          return ctx.newPage();
        })());
      }
      const page = await pages.get(device.id);
      const prev = chains.get(device.id) || Promise.resolve();
      const run = prev.then(async () => {
        await settle(page, base + screen.path);
        return page.evaluate(baselineInPage).catch(() => null);
      });
      chains.set(device.id, run.catch(() => undefined));
      return run;
    })();
    cache.set(key, job);
    return job;
  };
}

async function runShard(browser, role) {
  const langs = args.langs ? args.langs.split(",") : ["en", "fr"];
  const devices = pickDevices(args.devices);
  const screens = SCREENS[role].filter((s) => !args.screens || args.screens.split(",").some((needle) => s.path.includes(needle) || s.slug.includes(needle)));
  const state = await signedInState(browser, role);
  const baseline = baselineCache(browser, state);
  const runs = langs.flatMap((lang) => runsForLang(lang, devices).map((run) => ({ ...run, lang })));
  const records = [];
  let done = 0;
  const total = runs.length * screens.length;
  const started = Date.now();

  async function doRun(run) {
    const { device, theme, lang } = run;
    const meta = LANG_META[lang] || LANG_META.en;
    const { ctx, blocked } = await newDeskContext(browser, { device, theme, lang, state });
    const page = await ctx.newPage();
    page.on("dialog", (d) => d.dismiss().catch(() => undefined));
    const box = attachCollectors(page);
    for (const screen of screens) {
      box.consoleErrors.length = 0;
      box.failedRequests.length = 0;
      const blockedBefore = blocked.count;
      const path = localisedPath(screen.path, lang);
      const file = join(args.out, role, lang, device.id, theme, `${screen.slug}.jpg`);
      const rec = { role, lang, device: device.id, family: device.family, store: device.store, theme, slug: screen.slug, path, source: screen.source, file: relative(args.out, file) };
      const t0 = Date.now();
      try {
        if (page.viewportSize()?.height !== device.height) await page.setViewportSize({ width: device.width, height: device.height });
        const res = await settle(page, base + path);
        rec.ttcMs = lastSettle.get(page)?.ttcMs;
        rec.skeletonCleared = lastSettle.get(page)?.skeletonCleared;
        rec.status = res?.status() ?? 0;
        rec.finalUrl = page.url().replace(base, "");
        let enBase = null;
        if (lang !== "en") enBase = await baseline(device, screen).catch(() => null);
        const audit = await page.evaluate(auditInPage, {
          minTap: 44,
          errorText: ERROR_TEXT.source,
          lang,
          // A /fr route is French whatever the cookie says.
          tag: path === "/fr" || path.startsWith("/fr/") || path.startsWith("/fr?") ? LANG_META.fr.tag : meta.tag,
          rtl: meta.rtl,
          enLines: enBase?.lines ?? null,
          enMarks: meta.rtl ? (enBase?.marks ?? null) : null,
        });
        rec.title = audit.title;
        rec.checks = audit.checks;
        rec.langChecks = audit.lang;
        rec.rtl = audit.rtl;
        rec.themeSeen = audit.theme;
        rec.themeMismatch = Boolean(audit.theme && audit.theme !== theme);
        rec.docHeight = audit.docHeight;
        rec.innerScroll = audit.innerScroll;
        if (screen.path.startsWith("/login") && role === "guest") rec.storeIsolation = await storeProbe(page, device);
        rec.capture = await capture(page, device, audit, file);
        // Keyboard-only pass once per screen: Windows 1366, English, light.
        if (device.keyboard && lang === "en" && theme === "light") rec.keyboard = await keyboardWalk(page);
      } catch (err) {
        rec.error = String(err?.message || err).split("\n")[0].slice(0, 240);
      }
      rec.consoleErrors = [...box.consoleErrors];
      rec.failedRequests = [...box.failedRequests];
      rec.rateLimited = box.rateLimited || 0;
      box.rateLimited = 0;
      rec.blockedExternal = blocked.count - blockedBefore;
      rec.blockedHosts = [...blocked.hosts].slice(0, 10);
      rec.ms = Date.now() - t0;
      rec.problems = screenProblems(rec);
      if (rec.storeIsolation && !rec.storeIsolation.ok) rec.problems.push("store-isolation");
      records.push(rec);
      done += 1;
      if (done % 25 === 0 || done === total) {
        const rate = (Date.now() - started) / done;
        console.log(`[desk-screens] ${role} ${done}/${total} (${Math.round(((total - done) * rate) / 1000)}s left)`);
      }
    }
    await ctx.close();
  }

  const queue = [...runs];
  const workers = Array.from({ length: Math.max(1, Math.min(args.concurrency, queue.length)) }, async () => {
    while (queue.length) {
      const run = queue.shift();
      try {
        await doRun(run);
      } catch (err) {
        console.error(`[desk-screens] run ${run.device.id}/${run.theme}/${run.lang} failed: ${err?.message || err}`);
      }
    }
  });
  await Promise.all(workers);
  return { langs, devices: devices.map((d) => d.id), screens: screens.map((s) => s.slug), records };
}

/** Cross-desk flows from scripts/desk-flows.json, on the same seeded data. */
async function runCross(browser) {
  const desktop = { width: 1280, height: 800 };
  const viewports = { parent: { width: 393, height: 852 }, guest: { width: 393, height: 852 }, staff: { width: 820, height: 1180 } };
  return runFlows(browser, {
    base,
    seed,
    seedBodies: { daycare: SEED_BODY.provider, parent: SEED_BODY.parent, staff: SEED_BODY.staff, admin: SEED_BODY.admin, government: SEED_BODY.government },
    outboxLines,
    outboxActive: Boolean(previewChild),
    settle,
    newContext: async ({ desk, locale }) => {
      const meta = LANG_META[locale] || LANG_META.en;
      const ctx = await browser.newContext({ viewport: viewports[desk] || desktop, locale: meta.tag, timezoneId: "America/Winnipeg" });
      await ctx.addCookies([{ name: LOCALE_COOKIE, value: locale, url: base, sameSite: "Lax" }]);
      await ctx.addInitScript((l) => {
        try {
          localStorage.setItem("kidease-locale", l);
          localStorage.setItem("kidease-analytics-consent", "denied");
        } catch {
          /* storage blocked */
        }
      }, locale);
      await ctx.route("**/*", (route) => (isLoopbackUrl(route.request().url()) ? route.continue() : route.abort("blockedbyclient")));
      return ctx;
    },
  });
}

/** Viewport heights and shells for the fixed widths a compare spec names. */
const COMPARE_HEIGHTS = { 320: 640, 360: 740, 390: 844, 393: 852, 768: 1024, 834: 1194, 960: 1200, 1024: 1366, 1280: 800, 1366: 768, 1440: 900, 1920: 1080 };
export function compareDevice(width, touch = false) {
  // A screen may ask for a touch tablet at a wide width (touch: true), where the default is a laptop with a mouse.
  const base = width <= 480 ? DEVICES.find((d) => d.id === "iphone-15") : width < 960 || touch ? DEVICES.find((d) => d.id === "ipad-air") : DEVICES.find((d) => d.id === "win-1280");
  const height = COMPARE_HEIGHTS[width] || Math.round(width * (width < 960 ? 1.43 : 0.625));
  // Plain web shells: no store token, so BEFORE and AFTER are the website a reviewer opens.
  const ua = base.ua.replace(/\s*KidEase\S*/g, "");
  return { ...base, id: `w${width}`, width, height, dpr: 1, ua };
}

async function runCompareSteps(page, steps) {
  const errors = [];
  for (const step of steps ?? []) {
    try {
      if (step.wait) await page.waitForTimeout(Number(step.wait));
      // Confirm dialogs are dismissed by default. A screen that needs to press OK says so first.
      else if (step.acceptDialogs) {
        page.removeAllListeners("dialog");
        page.on("dialog", (d) => d.accept().catch(() => undefined));
      }
      else if (step.click) await page.locator(step.click).first().click({ timeout: 6000 });
      // Open another page on the same site (keeps cookies), e.g. a listing after a click set one.
      else if (step.goto) {
        await page.goto(new URL(String(step.goto), page.url()).toString(), { waitUntil: "domcontentloaded", timeout: 20000 });
      }
      // {fixturePassword} is the loopback role fixture's password, read from the seed route.
      // It answers the admin "Confirm it's you" prompt on the local preview only.
      else if (step.fill) {
        const value = String(step.value ?? "").replaceAll("{fixturePassword}", fixturePassword());
        await page.locator(step.fill).first().fill(value, { timeout: 6000 });
      }
      // A file from the repo (step.file is relative to the repo root) into a file input.
      else if (step.upload) await page.locator(step.upload).first().setInputFiles(join(root, String(step.file || "")), { timeout: 6000 });
      else if (step.press) await page.locator(step.press).first().press(step.key || "Enter", { timeout: 6000 });
      // Scroll the page: a number of CSS pixels from the top, "end" for the bottom, or
      // "end-900" for 900px above the bottom.
      // Pair it with viewportOnly on the screen to capture what a reader sees there.
      else if (step.scroll !== undefined) {
        await page.evaluate((to) => {
          // Desk pages scroll inside the shell, not the document: move whichever hides the most.
          const scrollers = [document.scrollingElement, ...document.querySelectorAll("[data-ke='shell-content'], [data-ke='page'], main")].filter(
            (el) => el && el.scrollHeight > el.clientHeight + 4 && (el === document.scrollingElement || /auto|scroll/.test(getComputedStyle(el).overflowY)),
          );
          const target = scrollers.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
          if (!target) return;
          // "end" is the bottom; "end-900" is 900px above it.
          const back = /^end-(\d+)$/.exec(String(to));
          const y = to === "end" ? target.scrollHeight : back ? target.scrollHeight - target.clientHeight - Number(back[1]) : Number(to) || 0;
          target.scrollTo({ top: Math.max(0, y), behavior: "instant" });
        }, step.scroll);
      }
    } catch (err) {
      errors.push(`${JSON.stringify(step).slice(0, 80)}: ${String(err?.message || err).split("\n")[0].slice(0, 120)}`);
      if (!step.optional) break;
    }
  }
  return errors;
}

/**
 * Diagnostic: keep the part of each server reply that mentions one of the given
 * strings (fixture ids), so a compare run can show the rows a screen was built from.
 */
function attachProbe(page, needles) {
  const hits = [];
  page.on("response", async (res) => {
    try {
      if (!isLoopbackUrl(res.url()) || !/\/_serverFn\//.test(res.url())) return;
      const text = await res.text();
      for (const needle of needles) {
        // The quoted value only, so "e2e-parent-tour" does not match "e2e-parent-tour-convo".
        const quoted = `"${needle}"`;
        let kept = hits.filter((hit) => hit.needle === needle).length;
        let at = text.indexOf(quoted);
        while (at >= 0 && kept < 4) {
          hits.push({ needle, text: text.slice(Math.max(0, at - 120), at + 700) });
          kept += 1;
          at = text.indexOf(quoted, at + quoted.length);
        }
      }
    } catch {
      /* body gone with a navigation */
    }
  });
  return hits;
}

/** BEFORE/AFTER capture: the screens and widths a spec file lists, on this build. */
async function runCompare(browser, specFile) {
  const spec = JSON.parse(readFileSync(specFile, "utf8"));
  const themes = spec.themes || ["light", "dark"];
  const roles = [...new Set(spec.screens.map((s) => s.role))];
  const states = {};
  for (const role of roles) states[role] = await signedInState(browser, role);
  const tasks = [];
  for (const screen of spec.screens) {
    // A screen may name its own themes (a dark capture of one screen, say); otherwise the spec's list.
    for (const width of screen.widths) for (const theme of screen.themes || themes) tasks.push({ screen, width, theme });
  }
  // Prep: short visits through the real screens before any capture, one at a time,
  // so both builds hold the same data (a two-way message thread, for example).
  const prepErrors = [];
  const prepProbes = [];
  for (const [index, visit] of (spec.prep || []).entries()) {
    if (!states[visit.role]) states[visit.role] = await signedInState(browser, visit.role);
    const { ctx } = await newDeskContext(browser, { device: compareDevice(visit.width || 390), theme: "light", lang: "en", state: states[visit.role] });
    try {
      const page = await ctx.newPage();
      const hits = Array.isArray(visit.probe) ? attachProbe(page, visit.probe) : null;
      await settle(page, base + visit.path);
      const errors = await runCompareSteps(page, visit.steps);
      await page.waitForTimeout(500);
      if (hits) prepProbes.push({ prep: index, role: visit.role, hits });
      if (errors.length) prepErrors.push({ prep: index, role: visit.role, errors });
    } catch (err) {
      prepErrors.push({ prep: index, role: visit.role, errors: [String(err?.message || err).split("\n")[0].slice(0, 200)] });
    }
    await ctx.close();
    console.log(`[desk-screens] compare prep ${index + 1}/${spec.prep.length} ${visit.role} ${visit.path}`);
  }
  const records = [];
  const queue = [...tasks];
  const workers = Array.from({ length: Math.max(1, Math.min(args.concurrency, queue.length)) }, async () => {
    while (queue.length) {
      const { screen, width, theme } = queue.shift();
      // A screen may ask for a taller viewport (height) to show more of a page that scrolls inside the app shell.
      const device = { ...compareDevice(width, screen.touch === true), ...(Number(screen.height) > 0 ? { height: Number(screen.height) } : {}) };
      // A screen may name one language (default English); its id carries it so pairs stay unique.
      const lang = ALL_LANGS.includes(screen.lang) ? screen.lang : "en";
      const meta = LANG_META[lang] || LANG_META.en;
      const id = screen.id || `${screenSlug(screen.path)}${lang === "en" ? "" : `-${lang}`}`;
      const path = localisedPath(screen.path, lang);
      const file = join(args.out, screen.role, id, `${width}-${theme}.jpg`);
      const rec = { role: screen.role, id, path, lang, width, height: device.height, theme, file: relative(args.out, file) };
      const { ctx, blocked } = await newDeskContext(browser, { device, theme, lang, state: states[screen.role], noJs: screen.noJs === true });
      let box = null;
      try {
        const page = await ctx.newPage();
        box = attachCollectors(page);
        if (screen.noJs === true) {
          // First paint: no script runs, so there is nothing to settle or audit. Load, let the
          // photo and fonts arrive, and keep what the viewport shows.
          const first = await page.goto(base + path, { waitUntil: "load", timeout: 25000 });
          rec.status = first?.status() ?? 0;
          rec.finalUrl = page.url().replace(base, "");
          rec.noJs = true;
          await page.waitForTimeout(Number(screen.wait) > 0 ? Number(screen.wait) : 1200);
          mkdirSync(dirname(file), { recursive: true });
          await page.screenshot({ path: file, type: "jpeg", quality: args.quality, scale: "css" });
          rec.capture = { mode: "viewport-no-js", height: device.height };
          rec.problems = [];
          rec.consoleErrors = [...box.consoleErrors];
          rec.failedRequests = [...box.failedRequests];
          rec.themeSavesBlocked = blocked.themeSaves || 0;
          records.push(rec);
          console.log(`[desk-screens] compare ${records.length}/${tasks.length} ${rec.role} ${rec.id} ${width} ${theme} (no JS)`);
          await ctx.close();
          continue;
        }
        const res = await settle(page, base + path);
        Object.assign(rec, lastSettle.get(page) || {});
        rec.status = res?.status() ?? 0;
        rec.finalUrl = page.url().replace(base, "");
        rec.stepErrors = await runCompareSteps(page, screen.steps);
        await page.waitForTimeout(300);
        const audit = await page.evaluate(auditInPage, { minTap: 44, errorText: ERROR_TEXT.source, lang, tag: lang === "en" ? null : meta.tag, rtl: Boolean(meta.rtl) });
        rec.problems = screenProblems({ ...rec, checks: audit.checks });
        rec.themeSeen = audit.theme;
        rec.overflow = {
          horizontal: audit.checks.horizontalOverflow,
          outsideViewport: audit.checks.outsideViewport,
          clippedText: audit.checks.clippedText,
        };
        // What is on screen at capture: skeletons still up, the tab bar, and whether the desk has content.
        Object.assign(
          rec,
          await page.evaluate((sel) => {
            const vis = (el) => el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== "hidden";
            const main = document.querySelector("main") || document.body;
            return {
              skeletonAtCapture: [...document.querySelectorAll(sel)].filter(vis).length,
              tabs: [...document.querySelectorAll("[data-ke='app-tab']")].filter(vis).map((el) => (el.textContent || "").trim()),
              mainTextLength: (main.innerText || "").trim().length,
              markers: ["today-tiles", "staff-centre", "centre-switcher", "app-menu", "attention-list"].filter((ke) => {
                const el = document.querySelector(`[data-ke='${ke}']`);
                return Boolean(el && vis(el));
              }),
            };
          }, SKELETON_SELECTOR),
        );
        if (screen.viewportOnly) {
          // Overlays and maps: what the viewport shows, not the page behind them.
          mkdirSync(dirname(file), { recursive: true });
          await page.screenshot({ path: file, type: "jpeg", quality: args.quality, scale: "css" });
          rec.capture = { mode: "viewport", height: device.height };
        } else {
          rec.capture = await capture(page, device, audit, file);
        }
      } catch (err) {
        rec.error = String(err?.message || err).split("\n")[0].slice(0, 200);
      }
      rec.consoleErrors = box ? [...box.consoleErrors] : [];
      rec.themeSavesBlocked = blocked.themeSaves || 0;
      rec.failedRequests = box ? [...box.failedRequests] : [];
      await ctx.close();
      records.push(rec);
      console.log(`[desk-screens] compare ${records.length}/${tasks.length} ${rec.role} ${rec.id} ${width} ${theme}${rec.error ? ` ERROR ${rec.error}` : ""}`);
    }
  });
  await Promise.all(workers);
  writeFileSync(join(args.out, "compare.json"), JSON.stringify({ name: spec.name, finishedAt: new Date().toISOString(), prepErrors, prepProbes, records }, null, 2));
}

async function main() {
  mkdirSync(join(args.out, "shards"), { recursive: true });
  if (args.startPreview) {
    startPreview();
  }
  await waitForBase(args.startPreview ? 120000 : 10000);
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    if (args.compare) {
      await runCompare(browser, args.compare);
      return;
    }
    const roles = args.role === "all" ? [...ROLES, "cross"] : args.role.split(",");
    for (const role of roles) {
      const startedAt = new Date().toISOString();
      if (role === "cross") {
        const results = await runCross(browser);
        writeFileSync(join(args.out, "cross.json"), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), base: "loopback", ...results }, null, 2));
        continue;
      }
      if (!SCREENS[role]) throw new Error(`unknown role ${role}`);
      const out = await runShard(browser, role);
      const id = args.shard || `${role}-${out.langs.join("")}-${out.devices.length}d`;
      writeFileSync(join(args.out, "shards", `${id}.json`), JSON.stringify({ shard: id, role, startedAt, finishedAt: new Date().toISOString(), base: "loopback", listing: LISTING_SLUG, ...out }));
      const bad = out.records.filter((r) => r.error).length;
      console.log(`[desk-screens] ${role}: ${out.records.length} screenshots, ${bad} capture errors`);
    }
  } finally {
    await browser.close();
    stopPreview();
  }
}

await main().catch((err) => {
  console.error(err);
  stopPreview();
  process.exit(1);
});
