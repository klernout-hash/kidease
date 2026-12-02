#!/usr/bin/env node
/**
 * Drive the real KidEase iOS app (Debug, simulator build) on up to 3 simulators at once.
 *
 *   node scripts/ios-sim-desks.mjs --profiles=iphone-17,iphone-17-pro --app=build/App.app \
 *     --ca=tls/ca.pem --cert=tls/leaf.pem --key=tls/leaf-key.pem --out=artifacts/ios
 *
 * Each simulator gets a copy of the app whose bundled capacitor.config.json points at its own
 * loopback TLS front (https://127.0.0.1:8443+i, scripts/ios-sim-harness.mjs) over the job's
 * `vite preview` with E2E_ROLE_FIXTURE=1. The source tree and any store build are untouched.
 * Desks sign in through /api/e2e-seed on loopback only. Navigation is by URL; the only tap is on
 * a text field for the keyboard check (nothing typed or submitted).
 *
 * Writes <out>/<profile>/<pass>/<desk>/<slug>.jpg and <out>/<profile>/result.json.
 */
import { execFile, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { startFront } from "./ios-sim-harness.mjs";
import {
  DESKS,
  FORMS,
  PROFILES,
  SEED,
  SHARED_SEED,
  SPINNER_LIMIT_MS,
  SPINNER_TEXT,
  TABS,
  assertLoopbackBase,
  auditInPage,
  keyboardIssues,
  passesFor,
  resolveDevice,
  screenIssues,
  slugOf,
  statusBarContrast,
} from "./ios-sim-lib.mjs";

const BUNDLE_ID = "ca.kidease.app";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "1";
}

const base = assertLoopbackBase(arg("base", "http://127.0.0.1:8081"));
const profiles = arg("profiles", "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((id) => {
    const p = PROFILES.find((x) => x.id === id);
    if (!p) throw new Error(`unknown profile ${id}`);
    return p;
  });
const appPath = arg("app", "");
const ca = arg("ca", "");
const cert = arg("cert", "");
const key = arg("key", "");
const outRoot = arg("out", "artifacts/ios");
const deadline = Date.now() + Number(arg("budget-min", 32)) * 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Never a synchronous child process here: this process also runs each simulator's TLS front
 * (scripts/ios-sim-harness.mjs). A blocking `simctl` on one device froze the event loop, so
 * the other devices' pages got no answer ("no harness hello") and their own calls timed out.
 */
function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: opts.timeout ?? 120000 }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        reject(err);
      } else resolve(stdout);
    });
  });
}
function simctl(args, opts = {}) {
  return run("xcrun", ["simctl", ...args], opts);
}
async function trySimctl(args, opts) {
  try {
    return await simctl(args, opts);
  } catch (err) {
    return `ERR ${String(err?.stderr || err?.message || err).slice(0, 200)}`;
  }
}

const IDB = (() => {
  const r = spawnSync("idb", ["--help"], { encoding: "utf8" });
  return r.status === 0;
})();

async function seedShared() {
  for (const body of SHARED_SEED) {
    const res = await fetch(`${base}/api/e2e-seed`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`shared seed ${body.role} HTTP ${res.status}`);
  }
}

/** Copy the app and point its bundled config at this device's TLS front. */
async function appCopyFor(udid, origin) {
  const dir = join("/tmp", "ke-ios", udid);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, "App.app");
  cpSync(appPath, dest, { recursive: true });
  const cfgPath = join(dest, "capacitor.config.json");
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  cfg.server = { ...(cfg.server || {}), url: origin, hostname: "localhost", cleartext: false };
  cfg.ios = { ...(cfg.ios || {}), webContentsDebuggingEnabled: true };
  writeFileSync(cfgPath, `${JSON.stringify(cfg, null, "\t")}\n`);
  await run("codesign", ["--force", "--deep", "--sign", "-", "--timestamp=none", dest]).catch(() => "");
  return dest;
}

async function screenshot(udid, file) {
  const png = `${file}.png`;
  await simctl(["io", udid, "screenshot", "--type=png", png], { timeout: 60000 });
  const buf = readFileSync(png);
  rmSync(png, { force: true });
  await sharp(buf).resize({ width: 1179, withoutEnlargement: true }).jpeg({ quality: 68, mozjpeg: true }).toFile(file);
  return buf;
}

async function statusBarOf(png, audit) {
  try {
    const meta = await sharp(png).metadata();
    const scale = audit && audit.vw ? meta.width / audit.vw : 3;
    const topPt = audit && audit.safeTop > 10 ? audit.safeTop : 20;
    const height = Math.min(meta.height, Math.round(topPt * scale));
    const { data, info } = await sharp(png).extract({ left: 0, top: 0, width: meta.width, height }).raw().toBuffer({ resolveWithObject: true });
    return statusBarContrast(data, info);
  } catch {
    return null;
  }
}

async function findField(ch) {
  return ch.call(() => {
    const sel = "input:not([type]),input[type=text],input[type=email],input[type=search],input[type=tel],input[type=number],input[type=password],input[type=url],textarea";
    const fields = Array.from(document.querySelectorAll(sel)).filter((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return !el.disabled && !el.readOnly && r.width > 20 && r.height > 10 && s.visibility !== "hidden" && s.display !== "none";
    });
    const el = fields[fields.length - 1];
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    window.scrollBy(0, -Math.round(window.innerHeight * 0.25));
    let r = el.getBoundingClientRect();
    let hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
    if (!(hit === el || el.contains(hit))) {
      el.scrollIntoView({ block: "center" });
      r = el.getBoundingClientRect();
      hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2);
      if (!(hit === el || el.contains(hit))) return { blocked: true };
    }
    window.__keField = el;
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2, name: el.getAttribute("aria-label") || el.name || el.id || el.placeholder || el.type };
  });
}

async function keyboardCheck(ctx, desk, dir) {
  const { ch, udid, origin } = ctx;
  let target = null;
  let formPath = FORMS[desk];
  for (const path of [FORMS[desk], ...TABS[desk].filter((p) => p !== FORMS[desk])].slice(0, 4)) {
    await ch.navigate(`${origin}${path}`);
    await sleep(800);
    target = await findField(ch);
    formPath = path;
    if (target && !target.blocked) break;
  }
  if (!target || target.blocked) return { skipped: true, detail: `no tappable text field on ${desk}` };
  await sleep(300);
  let tapped = false;
  if (IDB) {
    tapped = await run("idb", ["ui", "tap", "--udid", udid, String(Math.round(target.x)), String(Math.round(target.y))], { timeout: 30000 }).then(
      () => true,
      () => false,
    );
  }
  if (!tapped) await ch.evaluate("if (window.__keField) window.__keField.focus(); return true;");
  await sleep(1800);
  const after = await ch.call(() => {
    const el = window.__keField;
    if (!el) return null;
    const vv = window.visualViewport;
    const vvBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const keyboardUp = Boolean(vv && vv.height < window.innerHeight - 120);
    const r = el.getBoundingClientRect();
    let bar = "";
    if (keyboardUp) {
      for (const n of document.querySelectorAll("nav,[role=tablist],footer,div,aside")) {
        const s = getComputedStyle(n);
        if (s.position !== "fixed" && s.position !== "sticky") continue;
        const b = n.getBoundingClientRect();
        if (b.width < window.innerWidth * 0.5 || b.height < 30 || b.height > 160 || s.visibility === "hidden" || s.display === "none" || Number(s.opacity) < 0.1) continue;
        if (b.top < vvBottom - 2 && b.bottom > vvBottom - b.height - 4 && b.bottom <= vvBottom + 4 && b.top > (vv ? vv.offsetTop : 0) + 40) {
          bar = `${n.tagName.toLowerCase()}${n.getAttribute("aria-label") ? ` "${n.getAttribute("aria-label")}"` : ""} ${Math.round(b.height)}px sits on top of the keyboard${b.top < r.bottom && b.bottom > r.top ? " and covers the field" : ""}`;
          break;
        }
      }
    }
    return { focused: document.activeElement === el, keyboardUp, vvBottom, fieldBottom: r.bottom, bar };
  });
  const shot = join(dir, "keyboard.jpg");
  await screenshot(udid, shot);
  await ch.evaluate("if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true;").catch(() => undefined);
  const covered = Boolean(after && after.keyboardUp && after.fieldBottom > after.vvBottom + 2);
  return {
    path: formPath,
    field: target.name,
    tapped,
    tool: tapped ? "idb" : "js-focus",
    keyboardUp: Boolean(after && after.keyboardUp),
    focused: Boolean(after && after.focused),
    covered,
    detail: covered ? `field bottom ${Math.round(after.fieldBottom)} below visible ${Math.round(after.vvBottom)}` : "",
    tabBarOverKeyboard: after && after.bar ? after.bar : "",
    screenshot: shot,
  };
}

async function waitSpinner(ch) {
  const t0 = Date.now();
  let seen = false;
  while (Date.now() - t0 < SPINNER_LIMIT_MS + 500) {
    const on = await ch.evaluate(`return ${SPINNER_TEXT}.test((document.body && document.body.innerText) || "");`, 10000).catch(() => false);
    if (!on) return seen ? Date.now() - t0 : null;
    seen = true;
    await sleep(500);
  }
  return Date.now() - t0;
}

async function launchFresh(ctx, pass) {
  const { udid, origin } = ctx;
  await trySimctl(["terminate", udid, BUNDLE_ID]);
  await trySimctl(["uninstall", udid, BUNDLE_ID]);
  await simctl(["install", udid, ctx.app], { timeout: 300000 });
  await trySimctl(["ui", udid, "appearance", pass.dark ? "dark" : "light"]);
  await trySimctl(["ui", udid, "content_size", pass.xxxl ? "accessibility-extra-extra-extra-large" : "large"]);
  const before = ctx.ch.hellos;
  await simctl(["launch", udid, BUNDLE_ID], { timeout: 180000 });
  await ctx.ch.waitHello(before, 90000);
  await ctx.ch.call(
    (lang) => {
      try {
        localStorage.setItem("kidease-analytics-consent", "denied");
        localStorage.setItem("kidease-locale", lang);
      } catch {
        /* blocked */
      }
      document.cookie = `kidease-locale=${lang}; path=/; samesite=lax; secure`;
      return true;
    },
    pass.lang,
  );
  void origin;
}

async function walkPass(ctx, pass, result) {
  const passOut = { pass, desks: {} };
  result.passes[pass.id] = passOut;
  try {
    await launchFresh(ctx, pass);
  } catch (err) {
    passOut.error = `launch failed: ${String(err?.message || err).slice(0, 200)}`;
    try {
      await screenshot(ctx.udid, join(outRoot, ctx.profile.id, `${pass.id}-launch-failure.jpg`));
    } catch {
      /* ignore */
    }
    return;
  }
  for (const desk of DESKS) {
    const dr = { desk, screens: [], issues: [], keyboard: null, session: "" };
    passOut.desks[desk] = dr;
    const dir = join(outRoot, ctx.profile.id, pass.id, desk);
    mkdirSync(dir, { recursive: true });
    try {
      if (SEED[desk]) {
        const seeded = await ctx.ch.call(
          async (b) => {
            const r = await fetch("/api/e2e-seed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b), credentials: "include" });
            const s = await fetch("/api/auth/get-session", { credentials: "include" }).then((x) => x.json()).catch(() => null);
            return { status: r.status, email: (s && s.user && s.user.email) || "" };
          },
          SEED[desk],
          90000,
        );
        dr.session = seeded.email;
        if (seeded.status !== 200) dr.issues.push({ kind: "seed", detail: `seed ${SEED[desk].role} HTTP ${seeded.status}` });
        if (!seeded.email) dr.issues.push({ kind: "no-session", detail: "no session after the fixture sign-in" });
      }
    } catch (err) {
      dr.issues.push({ kind: "seed", detail: String(err?.message || err).slice(0, 200) });
    }
    for (const path of TABS[desk]) {
      if (Date.now() > deadline) {
        dr.issues.push({ kind: "budget", detail: `time budget reached before ${path}` });
        break;
      }
      const slug = slugOf(path);
      const screen = { path, slug, screenshot: `${ctx.profile.id}/${pass.id}/${desk}/${slug}.jpg` };
      try {
        await ctx.ch.navigate(`${ctx.origin}${path}`);
        await ctx.ch.evaluate("window.__keErrors && window.__keErrors.splice(0); return true;").catch(() => undefined);
        screen.spinnerMs = await waitSpinner(ctx.ch);
        await sleep(700);
        screen.audit = await ctx.ch.call(auditInPage, null, 30000);
        screen.consoleErrors = [...new Set((await ctx.ch.evaluate("return (window.__keErrors || []).slice(0, 12);").catch(() => [])) || [])];
      } catch (err) {
        screen.error = String(err?.message || err).slice(0, 200);
      }
      try {
        const png = await screenshot(ctx.udid, join(dir, `${slug}.jpg`));
        screen.statusBar = await statusBarOf(png, screen.audit);
      } catch (err) {
        screen.error = screen.error || `screenshot: ${String(err?.message || err).slice(0, 120)}`;
      }
      screen.issues = screenIssues(screen, { desk, pass });
      dr.screens.push(screen);
      console.log(`[ios ${ctx.profile.id} ${pass.id}] ${desk} ${path}: ${screen.issues.map((i) => i.kind).join(",") || "ok"}${screen.consoleErrors && screen.consoleErrors.length ? ` js=${screen.consoleErrors.length}` : ""}`);
    }
    if (pass.id === "en" && Date.now() < deadline) {
      try {
        dr.keyboard = await keyboardCheck(ctx, desk, dir);
        if (dr.keyboard.screenshot) dr.keyboard.screenshot = `${ctx.profile.id}/${pass.id}/${desk}/keyboard.jpg`;
      } catch (err) {
        dr.keyboard = { skipped: true, detail: `keyboard check failed: ${String(err?.message || err).slice(0, 160)}` };
      }
      console.log(`[ios ${ctx.profile.id}] ${desk} keyboard: ${keyboardIssues(dr.keyboard).map((i) => i.kind).join(",") || (dr.keyboard.skipped ? `skipped (${dr.keyboard.detail})` : "ok")}`);
    }
  }
}

let bootQueue = Promise.resolve();
function oneBootAtATime(task) {
  const next = bootQueue.then(task, task);
  bootQueue = next.catch(() => undefined);
  return next;
}

async function runDevice(profile, index, list) {
  const result = { profile: profile.id, label: profile.label, startedAt: new Date().toISOString(), device: null, passes: {}, notes: [] };
  const save = () => {
    mkdirSync(join(outRoot, profile.id), { recursive: true });
    writeFileSync(join(outRoot, profile.id, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
  };
  try {
    const pick = resolveDevice(profile, list);
    if (!pick) throw new Error(`no simulator device type on this runner for ${profile.want.join(" / ")}`);
    const port = 8443 + index;
    const front = await startFront({ port, target: base, cert, key });
    const udid = (await simctl(["create", `ke-${profile.id}`, pick.typeId, pick.runtimeId])).trim();
    result.device = { ...pick, udid, port, tapTool: IDB ? "idb" : "js-focus" };
    console.log(`[ios ${profile.id}] ${pick.type} on ${pick.runtime} (${udid})${pick.exact ? "" : " - closest available"}`);
    // One boot at a time: three simulators booting together on a hosted runner did not
    // finish inside ten minutes each. Once booted they are walked side by side.
    await oneBootAtATime(async () => {
      const t0 = Date.now();
      await simctl(["boot", udid], { timeout: 300000 });
      await simctl(["bootstatus", udid, "-b"], { timeout: 900000 });
      // A simulator that has only just booted can be slow to take the certificate: one more try.
      await simctl(["keychain", udid, "add-root-cert", ca], { timeout: 240000 }).catch(() =>
        sleep(5000).then(() => simctl(["keychain", udid, "add-root-cert", ca], { timeout: 240000 })),
      );
      console.log(`[ios ${profile.id}] booted in ${Math.round((Date.now() - t0) / 1000)} s`);
    });
    const app = await appCopyFor(udid, front.publicOrigin);
    const ctx = { profile, udid, ch: front.channel, origin: front.publicOrigin, app };
    for (const pass of passesFor(profile)) {
      if (Date.now() > deadline) {
        result.notes.push(`time budget reached before pass ${pass.id}`);
        break;
      }
      await walkPass(ctx, pass, result);
      save();
    }
    await trySimctl(["shutdown", udid]);
  } catch (err) {
    result.notes.push(`run failed: ${String(err?.message || err).slice(0, 300)}`);
    console.log(`[ios ${profile.id}] ${err?.stack || err}`);
  }
  result.finishedAt = new Date().toISOString();
  save();
  return result;
}

async function main() {
  mkdirSync(outRoot, { recursive: true });
  if (!existsSync(appPath)) throw new Error(`no app at ${appPath}`);
  await seedShared();
  const list = JSON.parse(await simctl(["list", "-j", "devicetypes", "runtimes"]));
  writeFileSync(join(outRoot, `simctl-${profiles.map((p) => p.id).join("_")}.json`), `${JSON.stringify({ devicetypes: list.devicetypes.map((t) => t.name), runtimes: list.runtimes.map((r) => `${r.name} ${r.isAvailable === false ? "(unavailable)" : ""}`) }, null, 2)}\n`);
  console.log(`[ios] tap tool: ${IDB ? "idb" : "none (JS focus only)"}`);
  // Three simulators at a time, staggered so the boots do not all fight for the disk at once.
  const results = await Promise.all(profiles.map((p, i) => sleep(i * 15000).then(() => runDevice(p, i, list))));
  // A shard where no simulator got past launch tested nothing: say so with a red job,
  // not a green one. The report and the artifacts are still written and uploaded.
  return results.some((r) => Object.values(r.passes).some((pass) => !pass.error && Object.keys(pass.desks).length > 0));
}

const ranSomething = await main();
if (!ranSomething) console.error("[ios] no simulator got past launch on this shard");
process.exit(ranSomething ? 0 : 1);
