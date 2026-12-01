#!/usr/bin/env node
/**
 * Drive the real KidEase Android app (play debug APK) on a running emulator.
 *
 *   node scripts/android-emulator-desks.mjs --device=pixel-7-api34 --apk=app-play-debug.apk --out=artifacts/android
 *
 * The APK's WebView points at http://127.0.0.1:8081 (scripts/android-debug-server.mjs) and
 * `adb reverse` carries that to the local `vite preview` with E2E_ROLE_FIXTURE=1. Desks sign
 * in through /api/e2e-seed on loopback only; no real accounts, no hosted hosts.
 *
 * Drives the WebView over the Chrome DevTools protocol (adb forward webview_devtools_remote_<pid>).
 * Navigation is by URL. The only tap is on a text field for the keyboard check: nothing is
 * typed or submitted, so no check-in, message or notification is sent.
 *
 * Writes <out>/<device>/<desk>/<slug>.jpg, logcat-<desk>.txt and <out>/<device>/result.json.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import {
  BLOCKED_URL_PATTERNS,
  PRODUCTION_HOST,
  DESKS,
  DEVICES,
  FORMS,
  SEED,
  SHARED_SEED,
  TABS,
  assertLoopbackBase,
  auditInPage,
  inferWebViewBounds,
  isLoopbackUrl,
  keyboardIssues,
  parseBars,
  statusBarContrast,
  systemDialogIn,
  parseWebViewBounds,
  parseWebViewVersion,
  parseWmDensity,
  parseWmSize,
  screenIssues,
  slugOf,
} from "./android-emulator-lib.mjs";

const PKG = "ca.kidease.app";
const ACTIVITY = `${PKG}/.MainActivity`;
const CDP_PORT = 9222;

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "1";
}

// base: the preview as the host sees it (shared seed). appBase: the WebView origin, the same
// preview through the job's loopback TLS proxy (scripts/android-loopback-tls.mjs) so Secure cookies stick.
const base = assertLoopbackBase(arg("base", "http://127.0.0.1:8081"));
const appBase = assertLoopbackBase(arg("app-base", base));
const deviceId = arg("device", "");
const device = DEVICES.find((d) => d.id === deviceId);
if (!device) throw new Error(`unknown --device ${deviceId}`);
const apk = arg("apk", "");
const outRoot = join(arg("out", "artifacts/android"), device.flavor, device.id);
const desks = arg("desks", "all") === "all" ? DESKS : arg("desks", "").split(",");
const deadline = Date.now() + Number(arg("budget-min", 28)) * 60000;
mkdirSync(outRoot, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(`[android ${device.id}]`, ...a);

function adb(args, opts = {}) {
  return execFileSync("adb", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: opts.timeout ?? 60000, stdio: ["ignore", "pipe", "pipe"], ...opts });
}
function sh(cmd, opts) {
  try {
    return adb(["shell", cmd], opts);
  } catch (err) {
    return String(err?.stdout || "");
  }
}

// ---------- device setup ----------

function deviceInfo() {
  const size = parseWmSize(sh("wm size"));
  const density = parseWmDensity(sh("wm density"));
  return {
    id: device.id,
    label: device.label,
    api: Number(sh("getprop ro.build.version.sdk").trim()),
    release: sh("getprop ro.build.version.release").trim(),
    model: sh("getprop ro.product.model").trim(),
    locale: sh("getprop persist.sys.locale").trim() || sh("getprop ro.product.locale").trim(),
    size,
    density,
    dpWidth: size && density ? Math.round((size.width * 160) / density) : null,
    dpHeight: size && density ? Math.round((size.height * 160) / density) : null,
    night: sh("cmd uimode night").trim(),
    fontScale: sh("settings get system font_scale").trim(),
    webview: parseWebViewVersion(sh("dumpsys webviewupdate")),
  };
}

function bars(screen) {
  const parsed = parseBars(sh("dumpsys window"), screen);
  const density = parseWmDensity(sh("wm density")) || 420;
  return {
    statusBottom: parsed.statusBottom ?? Math.round((24 * density) / 160),
    navTop: parsed.navTop,
    imeTop: parsed.imeTop,
    source: parsed.statusBottom == null ? "fallback-24dp" : "dumpsys",
  };
}

async function webViewBounds(screen, sysBars) {
  sh("rm -f /sdcard/ke-ui.xml");
  const xml = sh("uiautomator dump /sdcard/ke-ui.xml >/dev/null 2>&1; cat /sdcard/ke-ui.xml", { timeout: 25000 });
  const b = parseWebViewBounds(xml);
  if (b) return { ...b, source: "uiautomator" };
  const vp = await evaluate(() => ({ innerWidth: window.innerWidth, innerHeight: window.innerHeight, dpr: window.devicePixelRatio }));
  return inferWebViewBounds({ screen, bars: sysBars, ...vp });
}

function appPid() {
  return sh(`pidof ${PKG}`).trim().split(/\s+/)[0] || "";
}

async function launchApp() {
  sh(`am force-stop ${PKG}`);
  for (const origin of new Set([base, appBase])) {
    const port = new URL(origin).port || (origin.startsWith("https") ? "443" : "80");
    adb(["reverse", `tcp:${port}`, `tcp:${port}`]);
  }
  sh(`am start -W -n ${ACTIVITY}`, { timeout: 90000 });
  for (let i = 0; i < 60; i += 1) {
    const pid = appPid();
    if (pid) {
      const sockets = sh("cat /proc/net/unix");
      const name = `webview_devtools_remote_${pid}`;
      if (sockets.includes(`@${name}`)) {
        try {
          adb(["forward", "--remove", `tcp:${CDP_PORT}`]);
        } catch {
          /* none */
        }
        adb(["forward", `tcp:${CDP_PORT}`, `localabstract:${name}`]);
        return pid;
      }
    }
    await sleep(1000);
  }
  throw new Error("WebView devtools socket never appeared (debug build? WebView debugging on?)");
}

async function pageTarget() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json`);
      const list = await res.json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
      /* not yet */
    }
    await sleep(1000);
  }
  throw new Error("no WebView page target over CDP");
}

// ---------- CDP ----------

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.handlers.get(msg.method) || []) fn(msg.params);
      }
    });
    this.closed = new Promise((r) => this.ws.addEventListener("close", r));
  }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
  }
  send(method, params = {}, timeout = 30000) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, timeout);
      this.pending.set(id, {
        resolve: (v) => (clearTimeout(t), resolve(v)),
        reject: (e) => (clearTimeout(t), reject(e)),
      });
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  close() {
    try {
      this.ws.close();
    } catch {
      /* gone */
    }
  }
}

let cdp = null;
const live = { inflight: new Map(), console: [], external: new Set(), production: new Set(), loaded: false };

async function connect() {
  cdp?.close();
  const target = await pageTarget();
  cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.open();
  cdp.on("Network.requestWillBeSent", (p) => {
    const url = p.request?.url || "";
    if (!isLoopbackUrl(url)) {
      try {
        const host = new URL(url).hostname;
        live.external.add(host);
        if (PRODUCTION_HOST.test(host)) live.production.add(url.slice(0, 120));
      } catch {
        /* ignore */
      }
    }
    if (p.type !== "WebSocket" && p.type !== "EventSource") live.inflight.set(p.requestId, Date.now());
  });
  const done = (p) => live.inflight.delete(p.requestId);
  cdp.on("Network.loadingFinished", done);
  cdp.on("Network.loadingFailed", done);
  cdp.on("Page.loadEventFired", () => (live.loaded = true));
  cdp.on("Runtime.exceptionThrown", (p) => {
    const d = p.exceptionDetails || {};
    live.console.push(`exception: ${(d.exception?.description || d.text || "").split("\n")[0].slice(0, 200)}`);
  });
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type !== "error" && p.type !== "assert") return;
    const text = (p.args || []).map((a) => a.value ?? a.description ?? a.type).join(" ");
    live.console.push(`console.error: ${String(text).split("\n")[0].slice(0, 200)}`);
  });
  cdp.on("Log.entryAdded", (p) => {
    if (p.entry?.level !== "error") return;
    live.console.push(`${p.entry.source}: ${String(p.entry.text).slice(0, 160)}${p.entry.url ? ` (${p.entry.url.slice(0, 100)})` : ""}`);
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Network.enable");
  await cdp.send("Network.setBlockedURLs", { urls: BLOCKED_URL_PATTERNS });
  return target;
}

async function evaluate(fnOrExpr, arg, timeout = 30000) {
  const expression = typeof fnOrExpr === "function" ? `(${fnOrExpr.toString()})(${JSON.stringify(arg ?? null)})` : fnOrExpr;
  const res = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, timeout);
  if (res.exceptionDetails) throw new Error(`evaluate: ${res.exceptionDetails.exception?.description?.split("\n")[0] || res.exceptionDetails.text}`);
  return res.result?.value;
}

async function settle() {
  const start = Date.now();
  while (!live.loaded && Date.now() - start < 25000) await sleep(200);
  // Network idle for 800 ms, at most 10 s more.
  let quietSince = Date.now();
  const cap = Date.now() + 10000;
  while (Date.now() < cap) {
    for (const [id, t] of live.inflight) if (Date.now() - t > 15000) live.inflight.delete(id);
    if (live.inflight.size > 0) quietSince = Date.now();
    else if (Date.now() - quietSince > 800) break;
    await sleep(150);
  }
  await sleep(700);
}

async function navigate(path) {
  live.loaded = false;
  live.inflight.clear();
  const res = await cdp.send("Page.navigate", { url: `${appBase}${path}` });
  if (res?.errorText) throw new Error(`navigate ${path}: ${res.errorText}`);
  await settle();
}

async function screenshot(file) {
  const raw = execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 128 * 1024 * 1024, timeout: 30000 });
  // Foldables print "[Warning] Multiple displays were found..." ahead of the PNG.
  const at = raw.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const png = at > 0 ? raw.subarray(at) : raw;
  await sharp(png).resize({ width: 1080, withoutEnlargement: true }).jpeg({ quality: 68, mozjpeg: true }).toFile(file);
  return png;
}

/** Contrast of the status bar icons on the captured frame (device px rows 0..statusBottom). */
async function statusBarOf(png, statusBottom) {
  if (!png || !statusBottom) return null;
  try {
    const img = sharp(png);
    const meta = await img.metadata();
    const height = Math.min(statusBottom, meta.height || statusBottom);
    const { data, info } = await sharp(png).extract({ left: 0, top: 0, width: meta.width, height }).raw().toBuffer({ resolveWithObject: true });
    return statusBarContrast(data, info);
  } catch {
    return null;
  }
}

/**
 * Close a system "isn't responding" dialog (slow emulators ANR the launcher) so it does not
 * cover the app. Returns what was dismissed, or "".
 */
async function dismissSystemDialogs() {
  const found = systemDialogIn(sh("dumpsys window | grep -E 'mCurrentFocus'"));
  if (!found) return "";
  sh("am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS");
  await sleep(800);
  if (systemDialogIn(sh("dumpsys window | grep -E 'mCurrentFocus'"))) {
    // "Wait" keeps the stuck process; Back closes the dialog the same way.
    const xml = sh("uiautomator dump /sdcard/ke-anr.xml >/dev/null 2>&1; cat /sdcard/ke-anr.xml", { timeout: 20000 });
    const m = xml.match(/text="(?:Wait|Attendre|انتظار)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (m) sh(`input tap ${Math.round((Number(m[1]) + Number(m[3])) / 2)} ${Math.round((Number(m[2]) + Number(m[4])) / 2)}`);
    else sh("input keyevent 4");
    await sleep(800);
  }
  log(`dismissed system dialog: ${found}`);
  return found;
}

// ---------- desks ----------

async function seedInPage(body) {
  return evaluate(
    async (b) => {
      const r = await fetch("/api/e2e-seed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b), credentials: "include" });
      return { status: r.status, text: (await r.text()).slice(0, 160) };
    },
    body,
    90000,
  );
}

async function sessionEmail() {
  return evaluate(async () => {
    try {
      const r = await fetch("/api/auth/get-session", { credentials: "include" });
      const j = await r.json();
      return (j && j.user && j.user.email) || "";
    } catch (e) {
      return `error: ${e}`;
    }
  });
}

async function resetWebState() {
  await cdp.send("Network.clearBrowserCookies");
  await cdp.send("Storage.clearDataForOrigin", { origin: appBase, storageTypes: "cookies,local_storage,session_storage,indexeddb,cache_storage,service_workers" }).catch(() => undefined);
}

/**
 * French / Arabic devices: KidEase picks its language from geo (Quebec, New Brunswick) or a saved
 * choice, not from the device locale, so set the saved choice the way the language menu does.
 */
async function chooseLanguage() {
  if (!device.expectLang) return;
  await cdp.send("Network.setCookie", { name: "kidease-locale", value: device.expectLang, url: appBase, path: "/", sameSite: "Lax" }).catch(() => undefined);
  await evaluate((lang) => {
    try {
      localStorage.setItem("kidease-locale", lang);
    } catch {
      /* blocked */
    }
    return true;
  }, device.expectLang);
}

async function answerConsent() {
  // Cookie banner answered (analytics off) so it does not cover every screen. The first guest screen keeps it.
  await evaluate(() => {
    try {
      localStorage.setItem("kidease-analytics-consent", "denied");
    } catch {
      /* blocked */
    }
    return true;
  });
}

function insetsCss(view, sys, dpr) {
  return {
    top: Math.max(0, (sys.statusBottom ?? 0) - view.top) / dpr,
    bottom: sys.navTop ? Math.max(0, view.bottom - sys.navTop) / dpr : 0,
  };
}

function logcatFor(desk, pid) {
  let text = "";
  try {
    text = adb(["logcat", "-d", "-v", "threadtime", "*:E"], { timeout: 30000 });
  } catch (err) {
    text = String(err?.stdout || "");
  }
  const lines = text.split("\n").filter((l) => (pid && l.includes(` ${pid} `)) || /AndroidRuntime|FATAL|chromium|Capacitor|KidEase/.test(l));
  writeFileSync(join(outRoot, `logcat-${desk}.txt`), `${lines.join("\n")}\n`);
  try {
    adb(["logcat", "-c"]);
  } catch {
    /* ignore */
  }
  const mine = lines.filter((l) => pid && l.includes(` ${pid} `));
  return {
    errors: lines.filter((l) => / E /.test(l) || /FATAL/.test(l)).length,
    fatal: text.split("\n").filter((l) => /FATAL EXCEPTION|Process: ca\.kidease\.app/.test(l)).slice(0, 3),
    // Store SDK noise from this app: Google services on a no-GMS device, HMS on a GMS one.
    storeSdk: mine.filter((l) => /GooglePlayServices|GoogleApiManager|FirebaseApp|FirebaseMessaging|GmsClient|HmsPush|com\.huawei|AmazonAdm|com\.amazon\.device/.test(l)).slice(0, 5),
  };
}

async function findField() {
  return evaluate(() => {
    const sel = 'input:not([type]),input[type=text],input[type=email],input[type=search],input[type=tel],input[type=number],input[type=password],input[type=url],textarea';
    const fields = Array.from(document.querySelectorAll(sel)).filter((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return !el.disabled && !el.readOnly && r.width > 20 && r.height > 10 && s.visibility !== "hidden" && s.display !== "none";
    });
    const el = fields[fields.length - 1];
    if (!el) return null;
    // Put the field in the lower part of the screen: the hard case for the keyboard.
    el.scrollIntoView({ block: "center" });
    window.scrollBy(0, -Math.round(window.innerHeight * 0.25));
    let r = el.getBoundingClientRect();
    let cx = r.left + Math.min(r.width / 2, 40);
    let cy = r.top + r.height / 2;
    let hit = document.elementFromPoint(cx, cy);
    if (!(hit === el || el.contains(hit) || (hit && hit.control === el))) {
      el.scrollIntoView({ block: "center" });
      r = el.getBoundingClientRect();
      cx = r.left + Math.min(r.width / 2, 40);
      cy = r.top + r.height / 2;
      hit = document.elementFromPoint(cx, cy);
      if (!(hit === el || el.contains(hit) || (hit && hit.control === el))) return { blocked: true, name: el.name || el.id || el.type };
    }
    window.__keField = el;
    return { cx, cy, name: el.getAttribute("aria-label") || el.name || el.id || el.placeholder || el.type, vh: window.innerHeight };
  });
}

async function keyboardCheck(desk, view, dpr) {
  await dismissSystemDialogs();
  // The desk's form first, then its tabs, until one has a text field.
  const tried = [];
  let target = null;
  let formPath = FORMS[desk];
  for (const path of [FORMS[desk], ...TABS[desk].filter((p) => p !== FORMS[desk])].slice(0, 4)) {
    await navigate(path);
    tried.push(path);
    target = await findField();
    formPath = path;
    if (target && !target.blocked) break;
  }
  if (!target) return { skipped: true, detail: `no text field on ${tried.join(", ")}` };
  if (target.blocked) return { skipped: true, detail: `field ${target.name} covered by another element before the tap` };
  await sleep(400);
  const x = Math.round(view.left + target.cx * dpr);
  const y = Math.round(view.top + target.cy * dpr);
  await dismissSystemDialogs();
  sh(`input tap ${x} ${y}`);
  await sleep(2200);
  const ime = sh("dumpsys input_method");
  const imeShown = /mInputShown=true|isInputViewShown=true|mIsInputViewShown=true/.test(ime);
  const sys = bars(null);
  const after = await evaluate(() => {
    const el = window.__keField;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const vv = window.visualViewport;
    return { focused: document.activeElement === el, top: r.top, bottom: r.bottom, vh: window.innerHeight, vvBottom: vv ? vv.offsetTop + vv.height : window.innerHeight };
  });
  const file = join(outRoot, desk, "keyboard.jpg");
  await screenshot(file);
  let covered = false;
  let detail = "";
  if (after && imeShown) {
    const screenBottom = view.top + after.bottom * dpr;
    if (sys.imeTop && screenBottom > sys.imeTop + 2) {
      covered = true;
      detail = `field "${target.name}" bottom at ${Math.round(screenBottom)}px, keyboard top at ${sys.imeTop}px`;
    } else if (!sys.imeTop && after.bottom > after.vvBottom + 2) {
      covered = true;
      detail = `field "${target.name}" bottom ${Math.round(after.bottom)} below visible viewport ${Math.round(after.vvBottom)}`;
    }
  }
  // Hide the keyboard without leaving the page: blur first, Back only while the keyboard is up.
  await evaluate(() => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    return true;
  }).catch(() => undefined);
  await sleep(500);
  if (/mInputShown=true|isInputViewShown=true/.test(sh("dumpsys input_method"))) sh("input keyevent 4");
  return { path: formPath, field: target.name, tapped: true, imeShown, focused: after?.focused ?? false, imeTop: sys.imeTop, covered, detail, screenshot: `${desk}/keyboard.jpg` };
}

async function runDesk(desk, ctx) {
  const result = { desk, screens: [], issues: [], keyboard: null, logcatErrors: 0, session: "" };
  mkdirSync(join(outRoot, desk), { recursive: true });
  if (!appPid()) {
    log("app not running; relaunching");
    ctx.pid = await launchApp();
    await connect();
  }
  await resetWebState();
  await navigate("/");
  if (desk === "guest" && ctx.firstLaunchShot) {
    await screenshot(join(outRoot, desk, "first-launch.jpg"));
    ctx.firstLaunchShot = false;
  }
  await answerConsent();
  await chooseLanguage();
  if (SEED[desk]) {
    const seeded = await seedInPage(SEED[desk]);
    if (seeded.status !== 200) result.issues.push({ kind: "seed", detail: `seed ${SEED[desk].role} HTTP ${seeded.status} ${seeded.text}` });
    result.session = await sessionEmail();
    if (!result.session || result.session.startsWith("error")) result.issues.push({ kind: "no-session", detail: `get-session after seed: ${result.session || "none"}` });
  }
  for (const path of TABS[desk]) {
    if (Date.now() > deadline) {
      result.issues.push({ kind: "budget", detail: `time budget reached before ${path}` });
      break;
    }
    live.console = [];
    live.production.clear();
    const slug = slugOf(path);
    const screen = { path, slug, screenshot: `${desk}/${slug}.jpg` };
    try {
      await navigate(path);
      screen.audit = await evaluate(auditInPage, insetsCss(ctx.view, ctx.bars, ctx.dpr));
      screen.systemDialog = (await dismissSystemDialogs()) || undefined;
      const png = await screenshot(join(outRoot, desk, `${slug}.jpg`));
      screen.statusBar = await statusBarOf(png, ctx.bars.statusBottom);
    } catch (err) {
      screen.error = String(err?.message || err).slice(0, 200);
      try {
        await screenshot(join(outRoot, desk, `${slug}.jpg`));
      } catch {
        /* ignore */
      }
      if (!appPid()) {
        result.issues.push({ kind: "crash", detail: `app process gone after ${path}` });
        ctx.pid = await launchApp();
        await connect();
      }
    }
    screen.consoleErrors = [...new Set(live.console)].slice(0, 8);
    screen.productionRequests = [...live.production];
    screen.issues = screenIssues(screen, { desk, device });
    result.screens.push(screen);
    log(`${desk} ${path}: ${screen.issues.length ? screen.issues.map((i) => i.kind).join(",") : "ok"}${screen.consoleErrors.length ? ` js=${screen.consoleErrors.length}` : ""}`);
  }
  if (Date.now() < deadline) {
    try {
      result.keyboard = await keyboardCheck(desk, ctx.view, ctx.dpr);
    } catch (err) {
      result.keyboard = { skipped: true, detail: `keyboard check failed: ${String(err?.message || err).slice(0, 160)}` };
    }
    log(`${desk} keyboard: ${keyboardIssues(result.keyboard).map((i) => i.kind).join(",") || (result.keyboard?.skipped ? `skipped (${result.keyboard.detail})` : "ok")}`);
  }
  const lc = logcatFor(desk, ctx.pid);
  result.logcatErrors = lc.errors;
  result.storeSdkLog = lc.storeSdk;
  if (lc.fatal.length) result.issues.push({ kind: "native-crash", detail: lc.fatal.join(" | ").slice(0, 300) });
  if (lc.storeSdk.length && !device.gms) result.issues.push({ kind: "gms-on-no-gms", detail: lc.storeSdk[0].slice(0, 240) });
  return result;
}

async function seedShared() {
  for (const body of SHARED_SEED) {
    const res = await fetch(`${base}/api/e2e-seed`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`shared seed ${body.role} HTTP ${res.status}`);
  }
}

async function main() {
  const out = { device: null, flavor: device.flavor, gms: device.gms, startedAt: new Date().toISOString(), base, appBase, desks: {}, notes: [] };
  const save = () => writeFileSync(join(outRoot, "result.json"), `${JSON.stringify(out, null, 2)}\n`);
  try {
    const home = await fetch(base, { redirect: "manual" });
    log(`preview answered ${home.status}`);
    await seedShared();
    if (apk) {
      log(`installing ${apk}`);
      adb(["install", "-r", "-g", apk], { timeout: 180000 });
    }
    try {
      adb(["logcat", "-c"]);
    } catch {
      /* ignore */
    }
    out.device = deviceInfo();
    log(JSON.stringify(out.device));
    const ctx = { pid: await launchApp(), firstLaunchShot: true };
    const target = await connect();
    log(`CDP target ${target.url}`);
    await settle();
    ctx.dpr = (await evaluate(() => window.devicePixelRatio)) || (out.device.density || 420) / 160;
    ctx.bars = bars(out.device.size);
    ctx.view = await webViewBounds(out.device.size, ctx.bars);
    out.device.bars = ctx.bars;
    out.device.webViewBounds = ctx.view;
    out.device.dpr = ctx.dpr;
    out.device.launchUrl = target.url;
    log(`bars ${JSON.stringify(ctx.bars)} webview ${JSON.stringify(ctx.view)} dpr ${ctx.dpr}`);
    for (const desk of desks) {
      try {
        out.desks[desk] = await runDesk(desk, ctx);
      } catch (err) {
        out.desks[desk] = { desk, screens: [], issues: [{ kind: "desk-failed", detail: String(err?.message || err).slice(0, 300) }] };
        log(`${desk} failed: ${err?.stack || err}`);
      }
      save();
    }
  } catch (err) {
    out.notes.push(`run failed: ${String(err?.message || err).slice(0, 300)}`);
    log(err?.stack || err);
    try {
      await screenshot(join(outRoot, "failure.jpg"));
    } catch {
      /* ignore */
    }
  } finally {
    out.finishedAt = new Date().toISOString();
    save();
    cdp?.close();
  }
}

await main();
process.exit(0);
