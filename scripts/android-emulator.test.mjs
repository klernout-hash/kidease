import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { assertLoopbackServerUrl, debugConfig, sourceConfigPath, targetConfigPath } from "./android-debug-server.mjs";
import { DESKS, DEVICES, FORMS, SEED, TABS, assertLoopbackBase, deskCell, matrix, parseBars, parseWebViewBounds, parseWebViewVersion, parseWmSize, screenIssues, slugOf } from "./android-emulator-lib.mjs";
import { buildReport, keptRuns, validRun } from "./android-emulator-publish.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => readFileSync(join(root, p), "utf8");

test("debug server URL: loopback http origins only", () => {
  assert.equal(assertLoopbackServerUrl("http://127.0.0.1:8081"), "http://127.0.0.1:8081");
  assert.equal(assertLoopbackServerUrl("http://10.0.2.2:8081/"), "http://10.0.2.2:8081");
  for (const bad of ["https://www.kidease.ca", "http://kidease.vercel.app", "https://127.0.0.1:8081", "http://127.0.0.1:8081/parent", "http://u:p@127.0.0.1:8081", "nope"]) {
    assert.throws(() => assertLoopbackServerUrl(bad), /android-debug-server/);
  }
});

test("debug config only swaps the WebView origin and lives in the <flavor>Debug source set", () => {
  const prod = JSON.parse(src("android/app/src/main/assets/capacitor.config.json"));
  const next = debugConfig(prod, "http://127.0.0.1:8081");
  assert.equal(next.server.url, "http://127.0.0.1:8081");
  assert.equal(next.server.cleartext, true);
  assert.equal(next.android.webContentsDebuggingEnabled, true);
  assert.equal(next.appendUserAgent, prod.appendUserAgent);
  assert.deepEqual(next.plugins, prod.plugins);
  assert.equal(prod.server.url, "https://www.kidease.ca", "input config is not mutated");
  assert.match(targetConfigPath("play"), /android\/app\/src\/playDebug\/assets\/capacitor\.config\.json$/);
  assert.match(sourceConfigPath("amazon"), /src\/amazon\/assets/);
  assert.throws(() => targetConfigPath("playRelease"), /unknown flavour/);
  assert.match(src("android/.gitignore"), /app\/src\/playDebug\//);
});

test("cleartext is debug-only and loopback-only; main manifest stays https", () => {
  assert.match(src("android/app/src/debug/AndroidManifest.xml"), /networkSecurityConfig="@xml\/kidease_debug_network"/);
  const nsc = src("android/app/src/debug/res/xml/kidease_debug_network.xml");
  assert.match(nsc, /<base-config cleartextTrafficPermitted="false"/);
  const domains = [...nsc.matchAll(/<domain[^>]*>([^<]+)<\/domain>/g)].map((m) => m[1]);
  assert.deepEqual(domains.sort(), ["10.0.2.2", "127.0.0.1", "localhost"]);
  assert.doesNotMatch(src("android/app/src/main/AndroidManifest.xml"), /usesCleartextTraffic|networkSecurityConfig/);
  assert.equal(existsSync(join(root, "android/app/src/release")), false);
});

test("emulator matrix covers sizes, API levels, dark, font, French and RTL", () => {
  assert.ok(DEVICES.length >= 10 && DEVICES.length <= 13);
  assert.equal(new Set(DEVICES.map((d) => d.id)).size, DEVICES.length);
  for (const api of [28, 31, 34, 35]) assert.ok(DEVICES.some((d) => d.api === api), `api ${api}`);
  assert.ok(DEVICES.some((d) => d.dark));
  assert.ok(DEVICES.some((d) => d.fontScale === 1.3));
  assert.ok(DEVICES.some((d) => d.locale?.startsWith("fr")));
  assert.ok(DEVICES.some((d) => d.rtl && d.locale === "ar"));
  assert.ok(DEVICES.some((d) => d.profile === "pixel_fold"));
  assert.ok(DEVICES.some((d) => d.profile === "pixel_tablet"));
  for (const d of DEVICES) assert.doesNotMatch(d.profile, /\s/);
  assert.equal(matrix().include.length, DEVICES.length);
  assert.deepEqual(matrix("pixel-7-api34").include, [{ id: "pixel-7-api34", api: 34, profile: "pixel_7" }]);
});

test("every desk has tabs, a form and a fixture role (guest signs in as nobody)", () => {
  for (const desk of DESKS) {
    assert.ok(TABS[desk].length >= 4, desk);
    assert.ok(FORMS[desk], desk);
    for (const p of [...TABS[desk], FORMS[desk]]) assert.match(p, /^\//);
  }
  assert.equal(SEED.guest, null);
  assert.equal(SEED.daycare.role, "provider");
  assert.equal(slugOf("/provider?desk=today"), "provider-desk-today");
  assert.equal(slugOf("/"), "home");
});

test("the runner never targets a non-loopback base and never taps check-in", () => {
  assert.equal(assertLoopbackBase("http://127.0.0.1:8081"), "http://127.0.0.1:8081");
  assert.throws(() => assertLoopbackBase("https://www.kidease.ca"));
  assert.throws(() => assertLoopbackBase("http://kidease.vercel.app"));
  const runner = src("scripts/android-emulator-desks.mjs");
  assert.doesNotMatch(runner, /\.click\(|\.submit\(|requestSubmit|keyevent 66/);
  assert.equal((runner.match(/input tap/g) || []).length, 1, "only the keyboard field tap");
});

test("dumpsys parsing: API 34 InsetsSource and API 28 mStable", () => {
  const api34 = [
    "  InsetsSource id=1 type=statusBars frame=[0,0][1080,136] visible=true",
    "  InsetsSource id=2 type=navigationBars frame=[0,2337][1080,2400] visible=true",
    "  InsetsSource id=3 type=ime frame=[0,1500][1080,2400] visible=false",
  ].join("\n");
  assert.deepEqual(parseBars(api34), { statusBottom: 136, navTop: 2337, imeTop: null });
  assert.deepEqual(parseBars("    mStable=[0,63][1080,2094]", { width: 1080, height: 2220 }), { statusBottom: 63, navTop: 2094, imeTop: null });
  assert.deepEqual(parseWebViewBounds('<node class="android.webkit.WebView" package="ca.kidease.app" bounds="[0,136][1080,2337]" />'), { left: 0, top: 136, right: 1080, bottom: 2337 });
  assert.deepEqual(parseWmSize("Physical size: 1080x2400\nOverride size: 1200x1920"), { width: 1200, height: 1920 });
  assert.deepEqual(parseWebViewVersion("Current WebView package (name, version): (com.google.android.webview, 113.0.5672.136)"), { pkg: "com.google.android.webview", version: "113.0.5672.136" });
});

test("screen issues and the device x desk cell", () => {
  const audit = { url: "http://127.0.0.1:8081/login", lang: "en", dir: "ltr", textLength: 500, overflowPx: 24, overflowers: ["div.x"], statusOverlap: [], navOverlap: [], dark: false };
  const kinds = screenIssues({ audit }, { desk: "parent", device: DEVICES.find((d) => d.rtl) }).map((i) => i.kind);
  assert.deepEqual(kinds, ["signed-out", "h-overflow", "locale", "rtl"]);
  assert.deepEqual(screenIssues({ audit: { ...audit, overflowPx: 0, url: "http://127.0.0.1:8081/" } }, { desk: "guest", device: DEVICES[0] }), []);
  assert.equal(deskCell({ screens: [{ issues: [] }], keyboard: { tapped: true, imeShown: true } }).text, "pass");
  assert.match(deskCell({ screens: [{ issues: [{ kind: "h-overflow" }], consoleErrors: ["x"] }] }).text, /^1 issue \(h-overflow\); js 1$/);
});

test("publish: run ids, retention, summary table", () => {
  assert.equal(validRun("123456-1"), "123456-1");
  assert.throws(() => validRun("../x"));
  assert.deepEqual(keptRuns({ current: "30-1", existing: ["10-1", "20-1", "README.md", "runs.txt", "5-2"], keep: 3 }), ["30-1", "20-1", "10-1"]);
  const results = DEVICES.map((d, i) => (i === 0 ? { id: d.id, device: { release: "14", api: 34, webview: { version: "113" } }, desks: { guest: { screens: [{ path: "/", screenshot: "guest/home.jpg", issues: [{ kind: "h-overflow", detail: "wide" }] }] } } } : { id: d.id, missing: true, desks: {} }));
  const { markdown, index } = buildReport(results, { run: "1-1", sha: "abc1234", repo: "o/r" });
  assert.match(markdown, /\| Device \| Android \/ WebView \| guest \| parent \| daycare \| staff \| admin \| government \|/);
  assert.match(markdown, /1 issue \(h-overflow\)/);
  assert.match(markdown, /blob\/desk-screens\/android\/1-1\/small-phone-api34\/guest\/home\.jpg/);
  assert.equal(index.devices.length, DEVICES.length);
});

test("workflow: loopback preview with the fixture, debug APK, report only, scoped write", () => {
  const wf = src(".github/workflows/android-emulator.yml");
  assert.match(wf, /permissions:\n {2}contents: read/);
  assert.match(wf, /E2E_ROLE_FIXTURE=1/);
  assert.match(wf, /-u DATABASE_URL/);
  assert.match(wf, /assemblePlayDebug/);
  assert.doesNotMatch(wf, /assemble\w*Release|bundle\w*Release|secrets\./);
  assert.match(wf, /android-debug-server\.mjs --url=http:\/\/127\.0\.0\.1:8081/);
  assert.match(wf, /continue-on-error: true/);
  assert.match(wf, /reactivecircus\/android-emulator-runner@[0-9a-f]{40} # v2\.\d+\.\d+/);
  assert.equal((wf.match(/contents: write/g) || []).length, 1);
});

test("debug server CLI writes the playDebug config from a flavour or main", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ke-dbg-"));
  mkdirSync(join(dir, "android/app/src/main/assets"), { recursive: true });
  writeFileSync(join(dir, "android/app/src/main/assets/capacitor.config.json"), JSON.stringify({ server: { url: "https://www.kidease.ca" } }));
  assert.equal(sourceConfigPath("play", dir), join(dir, "android/app/src/main/assets/capacitor.config.json"));
  assert.equal(targetConfigPath("play", dir), join(dir, "android/app/src/playDebug/assets/capacitor.config.json"));
});
