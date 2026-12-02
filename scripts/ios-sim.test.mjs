import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { HARNESS_JS, injectHarness, loopbackTarget, rewriteRequestHeaders, rewriteResponseHeaders } from "./ios-sim-harness.mjs";
import { DESKS, PROFILES, SHARDS, TABS, assertLoopbackBase, auditInPage, deskCell, keyboardIssues, matrix, passesFor, resolveDevice, screenIssues, statusBarContrast } from "./ios-sim-lib.mjs";
import { billedMinutes, buildReport, keptRuns, validRun } from "./ios-sim-publish.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => readFileSync(join(root, p), "utf8");

test("workflow: manual only, loopback fixture, scoped permissions, pinned actions", () => {
  const wf = src(".github/workflows/ios-simulator.yml");
  const on = wf.slice(wf.indexOf("\non:"), wf.indexOf("\npermissions:"));
  assert.match(on, /workflow_dispatch:/);
  assert.doesNotMatch(on, /\n {2}(push|pull_request|pull_request_target|schedule|workflow_run|repository_dispatch):/);
  assert.match(wf, /permissions:\n {2}contents: read/);
  assert.match(wf, /E2E_ROLE_FIXTURE=1/);
  assert.match(wf, /-u DATABASE_URL/);
  assert.doesNotMatch(wf, /secrets\.|vercel\.app|www\.kidease\.ca\/api/);
  assert.equal((wf.match(/contents: write/g) || []).length, 1);
  assert.match(wf, /CODE_SIGNING_ALLOWED=NO/);
  assert.match(wf, /grep -q '"url": "https:\/\/www\.kidease\.ca"'/, "the built app keeps the production config; only per-simulator copies are patched");
});

test("profiles: 14, one simulator per runner, dark on 2, largest type on 1, every desk", () => {
  assert.equal(PROFILES.length, 14);
  assert.equal(SHARDS.length, 14);
  assert.ok(SHARDS.every((s) => s.length === 1));
  assert.deepEqual(SHARDS.flat().sort(), PROFILES.map((p) => p.id).sort());
  assert.equal(PROFILES.filter((p) => (p.passes || []).includes("dark")).length, 2);
  assert.equal(PROFILES.filter((p) => (p.passes || []).includes("xxxl-type")).length, 1);
  for (const id of ["iphone-se", "iphone-16e", "iphone-17e", "iphone-17", "iphone-18-pro", "iphone-18-pro-max", "iphone-fold", "ipad-mini", "ipad-air-11", "ipad-pro-12-9", "ipad-pro-13"]) assert.ok(PROFILES.some((p) => p.id === id), id);
  assert.deepEqual(passesFor(PROFILES.find((p) => p.id === "iphone-17-pro")).map((p) => p.id), ["en", "fr", "en-dark"]);
  assert.equal(matrix().include.length, 14);
  assert.deepEqual(matrix("ipad-mini").include, [{ shard: "s11", profiles: "ipad-mini" }]);
  assert.deepEqual(DESKS, ["guest", "parent", "daycare", "staff", "admin", "government"]);
  for (const d of DESKS) assert.ok(TABS[d].length >= 4);
});

test("device resolution picks the closest model on the newest runtime that supports it", () => {
  const list = {
    devicetypes: [
      { name: "iPhone 16 Pro", identifier: "t.16pro" },
      { name: "iPhone 17 Pro", identifier: "t.17pro" },
    ],
    runtimes: [
      { name: "iOS 18.6", identifier: "r.18", version: "18.6", isAvailable: true, supportedDeviceTypes: [{ identifier: "t.16pro" }] },
      { name: "iOS 26.1", identifier: "r.26", version: "26.1", isAvailable: true, supportedDeviceTypes: [{ identifier: "t.16pro" }, { identifier: "t.17pro" }] },
    ],
  };
  assert.deepEqual(resolveDevice(PROFILES.find((p) => p.id === "iphone-18-pro"), list), { type: "iPhone 17 Pro", typeId: "t.17pro", runtime: "iOS 26.1", runtimeId: "r.26", exact: false });
  assert.equal(resolveDevice(PROFILES.find((p) => p.id === "iphone-17-pro"), list).exact, true);
  assert.equal(resolveDevice(PROFILES.find((p) => p.id === "ipad-mini"), list), null);
});

test("loopback only: base, TLS target", () => {
  assert.equal(assertLoopbackBase("http://127.0.0.1:8081"), "http://127.0.0.1:8081");
  for (const bad of ["https://www.kidease.ca", "https://kidease.vercel.app", "http://10.1.2.3:8081"]) assert.throws(() => assertLoopbackBase(bad));
  assert.throws(() => loopbackTarget("https://kidease.vercel.app"));
  const target = loopbackTarget("http://127.0.0.1:8081");
  const publicOrigin = "https://127.0.0.1:8443";
  assert.deepEqual(rewriteRequestHeaders({ origin: publicOrigin, referer: `${publicOrigin}/x` }, { publicOrigin, target }), { origin: "http://127.0.0.1:8081", referer: "http://127.0.0.1:8081/x", host: "127.0.0.1:8081", "accept-encoding": "identity" });
  assert.equal(rewriteResponseHeaders({ location: "http://127.0.0.1:8081/login" }, { publicOrigin, target }).location, "https://127.0.0.1:8443/login");
});

test("harness: injected first in <head>, CSP meta dropped, runs on old WebKit", () => {
  const out = injectHarness('<html><head lang="en"><meta http-equiv="Content-Security-Policy" content="script-src \'self\'"><title>x</title></head></html>');
  assert.match(out, /<head lang="en"><script src="\/__ke\/h\.js"><\/script><title>/);
  assert.doesNotMatch(out, /Content-Security-Policy/i);
  assert.doesNotMatch(HARNESS_JS, /\?\.|\?\?|=>/, "ES2017 function syntax only");
  new Function(HARNESS_JS);
  const audit = auditInPage.toString();
  assert.doesNotMatch(audit, /\?\.|\?\?/);
});

test("status bar contrast ignores the Dynamic Island and flags white-on-light icons", () => {
  const w = 60;
  const h = 10;
  const strip = (icon) => {
    const d = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i += 1) d.set([246, 243, 238], i * 3);
    for (let y = 2; y < 8; y += 1) for (let x = 24; x < 36; x += 1) d.set([0, 0, 0], (y * w + x) * 3); // island
    for (let y = 3; y < 7; y += 1) for (let x = 6; x < 14; x += 1) d.set(icon, (y * w + x) * 3); // clock
    return statusBarContrast(d, { width: w, height: h, channels: 3 });
  };
  assert.ok(strip([255, 255, 255]).ratio < 3);
  assert.ok(strip([20, 20, 20]).ratio > 10);
});

test("issues: spinner, contrast in dark, black boxes, keyboard and tab bar", () => {
  const audit = { url: "https://127.0.0.1:8443/parent", lang: "en", textLength: 400, overflowPx: 0, overflowers: [], clippedText: [], truncatedText: [], lowContrast: ['p "x" 2.1:1'], blackBoxes: ["div 300x80 bg rgb(0,0,0)"] };
  const kinds = screenIssues({ audit, spinnerMs: 16000, statusBar: { fg: "#ffffff", bg: "#f6f3ee", ratio: 1.1 } }, { desk: "parent", pass: { id: "en-dark", lang: "en", dark: true } }).map((i) => i.kind);
  assert.deepEqual(kinds, ["desk-spinner-stuck", "low-contrast-dark", "black-box", "status-bar-contrast"]);
  assert.deepEqual(screenIssues({ audit: { ...audit, lang: "en", lowContrast: [], blackBoxes: [] } }, { desk: "guest", pass: { id: "fr", lang: "fr" } }).map((i) => i.kind), ["locale"]);
  assert.deepEqual(keyboardIssues({ tapped: true, keyboardUp: true, covered: false, tabBarOverKeyboard: "nav 64px sits on top of the keyboard" }).map((i) => i.kind), ["tab-bar-over-keyboard"]);
  assert.equal(deskCell({ screens: [{ issues: [] }], keyboard: { tapped: true, keyboardUp: true } }).text, "pass");
});

test("runner taps only text fields and never submits", () => {
  const runner = src("scripts/ios-sim-desks.mjs");
  assert.equal((runner.match(/"ui", "tap"/g) || []).length, 1);
  assert.doesNotMatch(runner, /\.click\(|\.submit\(|requestSubmit|sendkey|"text"/);
  assert.match(runner, /assertLoopbackBase/);
});

test("runner never blocks the event loop that serves the simulators, and a shard that ran nothing is red", () => {
  const runner = src("scripts/ios-sim-desks.mjs");
  // The same process runs each device's TLS front, so a synchronous simctl starves the pages.
  assert.doesNotMatch(runner, /execFileSync|execSync\(/);
  assert.equal((runner.match(/spawnSync\(/g) || []).length, 1); // the one-off `idb --help` probe at start-up
  for (const line of runner.split("\n")) {
    if (/\b(simctl|trySimctl)\(\[/.test(line) && !/function /.test(line)) assert.match(line, /await |\.then\(|return run\(|=> simctl\(/, line.trim());
  }
  assert.match(runner, /process\.exit\(ranSomething \? 0 : 1\)/);
});

test("publish: billed minutes and cost, report, retention", () => {
  const jobs = [
    { name: "app", labels: ["macos-26"], started_at: "2026-12-01T10:00:00Z", completed_at: "2026-12-01T10:09:10Z" },
    { name: "sims s1", labels: ["macos-26"], started_at: "2026-12-01T10:10:00Z", completed_at: "2026-12-01T10:30:00Z" },
    { name: "prep", labels: ["ubuntu-latest"], started_at: "2026-12-01T09:50:00Z", completed_at: "2026-12-01T09:55:30Z" },
  ];
  const cost = billedMinutes(jobs);
  assert.equal(cost.macos, 30);
  assert.equal(cost.linux, 6);
  assert.equal(cost.usd, 1.86);
  assert.equal(validRun("123-1"), "123-1");
  assert.throws(() => validRun("../x"));
  assert.deepEqual(keptRuns({ current: "9-1", existing: ["1-1", "5-1", "README.md"], keep: 2 }), ["9-1", "5-1"]);
  const results = PROFILES.map((p, i) => (i ? { id: p.id, label: p.label, missing: true, passes: {} } : { id: p.id, label: p.label, device: { type: "iPhone SE (3rd generation)", runtime: "iOS 26.1", exact: true, tapTool: "idb" }, passes: { en: { desks: { guest: { screens: [{ path: "/", screenshot: "iphone-se/en/guest/home.jpg", issues: [{ kind: "black-box", detail: "x" }] }] } } } } }));
  const { markdown, index } = buildReport(results, { run: "1-1", sha: "abc1234", repo: "o/r", cost });
  assert.match(markdown, /30 billed macOS minutes x \$0\.062 = \*\*\$1\.86\*\*/);
  assert.match(markdown, /### English\n\n\| Device \| guest \| parent \| daycare \| staff \| admin \| government \|/);
  assert.match(markdown, /blob\/desk-screens\/ios\/1-1\/iphone-se\/en\/guest\/home\.jpg/);
  assert.equal(index.devices.length, 14);
});

test("native shell: the configured loopback server counts as the live site (no reload, no production probe)", () => {
  const swift = src("ios/App/App/KidEaseBridgeViewController.swift");
  assert.match(swift, /static func isConfiguredServer\(_ url: URL, _ server: URL\?\) -> Bool/);
  assert.match(swift, /return Self\.isConfiguredServer\(url, bridge\?\.config\.serverURL\)/);
});

test("every native plugin declares pluginMethods with its type, so the simulator build compiles", () => {
  // Without the annotation Swift infers [CAPPluginMethod?] from the failable
  // initialiser and the class no longer conforms to CAPBridgedPlugin (build fails).
  const dir = join(root, "ios/App/App");
  const files = readdirSync(dir).filter((name) => name.endsWith(".swift"));
  assert.ok(files.length > 3);
  for (const name of files) {
    const text = readFileSync(join(dir, name), "utf8");
    assert.doesNotMatch(text, /let pluginMethods\s*=/, name);
  }
});
