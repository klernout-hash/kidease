#!/usr/bin/env node
/**
 * Point a DEBUG Android build's WebView at a loopback dev server.
 *
 *   node scripts/android-debug-server.mjs --url=http://127.0.0.1:8081 --flavors=play
 *
 * Writes android/app/src/<flavor>Debug/assets/capacitor.config.json (git-ignored), a copy of
 * the flavour's (or main's) config with server.url swapped. Android merges the <flavor>Debug
 * source set into that one debug variant only, ahead of main and the flavour, so release and
 * store builds (<flavor>Release) never see it. Run after `npx cap sync android`.
 *
 * Only loopback http URLs are accepted: 127.0.0.1 / localhost (through `adb reverse`) or
 * 10.0.2.2 (the emulator's alias for the host). Never a hosted or production URL.
 * --clean removes every generated <flavor>Debug config.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FLAVORS = ["play", "samsung", "huawei", "amazon"];
const LOOPBACK = new Set(["127.0.0.1", "localhost", "10.0.2.2"]);

/** Throws unless `raw` is http://<loopback>:<port> with no path, query, or credentials. */
export function assertLoopbackServerUrl(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    throw new Error(`android-debug-server: not a URL: ${raw}`);
  }
  if (url.protocol !== "http:") throw new Error(`android-debug-server: http only (got ${url.protocol})`);
  if (!LOOPBACK.has(url.hostname)) throw new Error(`android-debug-server: loopback hosts only (got ${url.hostname})`);
  if (url.username || url.password) throw new Error("android-debug-server: no credentials in the URL");
  if (url.pathname !== "/" || url.search || url.hash) throw new Error("android-debug-server: origin only, no path or query");
  return url.origin;
}

/** The debug config: same as the store config, with the WebView on `origin`. */
export function debugConfig(config, origin) {
  const next = structuredClone(config);
  next.server = { ...(next.server || {}) };
  next.server.url = origin;
  next.server.hostname = "localhost";
  next.server.cleartext = true;
  next.android = { ...(next.android || {}), webContentsDebuggingEnabled: true };
  return next;
}

export function sourceConfigPath(flavor, base = root) {
  const own = join(base, "android/app/src", flavor, "assets/capacitor.config.json");
  return existsSync(own) ? own : join(base, "android/app/src/main/assets/capacitor.config.json");
}

export function targetConfigPath(flavor, base = root) {
  if (!FLAVORS.includes(flavor)) throw new Error(`android-debug-server: unknown flavour ${flavor}`);
  return join(base, "android/app/src", `${flavor}Debug`, "assets/capacitor.config.json");
}

function arg(name, fallback) {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "1";
}

if (process.argv[1] && process.argv[1].endsWith("android-debug-server.mjs")) {
  const flavors = String(arg("flavors", "play")).split(",").map((s) => s.trim()).filter(Boolean);
  if (arg("clean")) {
    for (const flavor of FLAVORS) rmSync(dirname(dirname(targetConfigPath(flavor))), { recursive: true, force: true });
    console.log("[android-debug-server] removed generated debug configs");
  } else {
    const origin = assertLoopbackServerUrl(arg("url", ""));
    for (const flavor of flavors) {
      const config = JSON.parse(readFileSync(sourceConfigPath(flavor), "utf8"));
      const out = targetConfigPath(flavor);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify(debugConfig(config, origin), null, "\t")}\n`);
      console.log(`[android-debug-server] ${flavor}Debug WebView -> ${origin}`);
    }
  }
}
