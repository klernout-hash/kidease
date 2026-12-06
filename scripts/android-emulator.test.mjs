import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assertCertificatePem,
  assertLoopbackServerUrl,
  debugConfig,
  debugNetworkConfig,
  sourceConfigPath,
  targetConfigPath,
} from "./android-debug-server.mjs";
import {
  loopbackTarget,
  rewriteRequestHeaders,
  rewriteResponseHeaders,
} from "./android-loopback-tls.mjs";
import {
  DESKS,
  DEVICES,
  FORMS,
  FLAVORS,
  PRODUCTION_HOST,
  SEED,
  TABS,
  statusBarContrast,
  systemDialogIn,
  assertLoopbackBase,
  inferWebViewBounds,
  deskCell,
  matrix,
  parseBars,
  parseWebViewBounds,
  parseWebViewVersion,
  parseWmSize,
  screenIssues,
  slugOf,
} from "./android-emulator-lib.mjs";
import { buildReport, keptRuns, validRun } from "./android-emulator-publish.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => readFileSync(join(root, p), "utf8");

test("debug server URL: loopback http origins only", () => {
  assert.equal(assertLoopbackServerUrl("http://127.0.0.1:8081"), "http://127.0.0.1:8081");
  assert.equal(assertLoopbackServerUrl("http://10.0.2.2:8081/"), "http://10.0.2.2:8081");
  assert.equal(assertLoopbackServerUrl("https://127.0.0.1:8443"), "https://127.0.0.1:8443");
  for (const bad of [
    "https://www.kidease.ca",
    "http://kidease.vercel.app",
    "ftp://127.0.0.1:21",
    "http://127.0.0.1:8081/parent",
    "http://u:p@127.0.0.1:8081",
    "nope",
  ]) {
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
  assert.match(
    targetConfigPath("play"),
    /android\/app\/src\/playDebug\/assets\/capacitor\.config\.json$/,
  );
  assert.match(sourceConfigPath("amazon"), /src\/amazon\/assets/);
  assert.throws(() => targetConfigPath("playRelease"), /unknown flavour/);
  assert.match(src("android/.gitignore"), /app\/src\/playDebug\//);
});

test("cleartext is debug-only and loopback-only; main manifest stays https", () => {
  assert.match(
    src("android/app/src/debug/AndroidManifest.xml"),
    /networkSecurityConfig="@xml\/kidease_debug_network"/,
  );
  const nsc = src("android/app/src/debug/res/xml/kidease_debug_network.xml");
  assert.match(nsc, /<base-config cleartextTrafficPermitted="false"/);
  const domains = [...nsc.matchAll(/<domain[^>]*>([^<]+)<\/domain>/g)].map((m) => m[1]);
  assert.deepEqual(domains.sort(), ["10.0.2.2", "127.0.0.1", "localhost"]);
  assert.doesNotMatch(
    src("android/app/src/main/AndroidManifest.xml"),
    /usesCleartextTraffic|networkSecurityConfig/,
  );
  assert.equal(existsSync(join(root, "android/app/src/release")), false);
});

test("emulator matrix covers sizes, API levels, dark, font, French and RTL", () => {
  assert.ok(DEVICES.length >= 18 && DEVICES.length <= 24);
  for (const f of FLAVORS)
    assert.ok(
      DEVICES.some((d) => d.flavor === f),
      `flavour ${f}`,
    );
  for (const d of DEVICES)
    assert.ok(FLAVORS.includes(d.flavor) && ["google_apis", "default"].includes(d.target), d.id);
  assert.ok(
    DEVICES.filter((d) => d.flavor === "amazon" || d.flavor === "huawei").every(
      (d) => d.gms === false && (d.target === "default" || d.disableGms),
    ),
    "Fire and Huawei profiles run without Google services",
  );
  assert.ok(
    DEVICES.some((d) => d.flavor === "amazon" && d.target === "default") &&
      DEVICES.some((d) => d.flavor === "huawei" && d.target === "default"),
    "one pure AOSP image per no-GMS store",
  );
  assert.ok(
    DEVICES.filter((d) => d.flavor === "amazon").some((d) => d.wm?.density === 189),
    "Fire HD 8 density",
  );
  assert.equal(new Set(DEVICES.map((d) => d.id)).size, DEVICES.length);
  for (const api of [28, 31, 34, 35])
    assert.ok(
      DEVICES.some((d) => d.api === api),
      `api ${api}`,
    );
  assert.ok(DEVICES.some((d) => d.dark));
  assert.ok(DEVICES.some((d) => d.fontScale === 1.3));
  assert.ok(DEVICES.some((d) => d.locale?.startsWith("fr")));
  assert.ok(DEVICES.some((d) => d.rtl && d.locale === "ar"));
  assert.ok(DEVICES.some((d) => d.profile === "pixel_fold"));
  assert.ok(DEVICES.some((d) => d.profile === "pixel_tablet"));
  for (const d of DEVICES) assert.doesNotMatch(d.profile, /\s/);
  assert.equal(matrix().include.length, DEVICES.length);
  assert.deepEqual(matrix("pixel-7-api34").include, [
    { id: "pixel-7-api34", api: 34, profile: "pixel_7", target: "google_apis", flavor: "play" },
  ]);
  assert.equal(matrix("samsung").include.length, 3);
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
  assert.equal(
    (runner.match(/input tap/g) || []).length,
    2,
    "the keyboard field tap and the system dialog's Wait button only",
  );
  const anr = runner.slice(
    runner.indexOf("async function dismissSystemDialogs"),
    runner.indexOf("// ---------- desks ----------"),
  );
  assert.match(anr, /input tap/);
  assert.match(anr, /Wait/);
});

test("dumpsys parsing: API 34 InsetsSource and API 28 mStable", () => {
  const api34 = [
    "  InsetsSource id=1 type=statusBars frame=[0,0][1080,136] visible=true",
    "  InsetsSource id=2 type=navigationBars frame=[0,2337][1080,2400] visible=true",
    "  InsetsSource id=3 type=ime frame=[0,1500][1080,2400] visible=false",
  ].join("\n");
  assert.deepEqual(parseBars(api34), { statusBottom: 136, navTop: 2337, imeTop: null });
  assert.deepEqual(parseBars("    mStable=[0,63][1080,2094]", { width: 1080, height: 2220 }), {
    statusBottom: 63,
    navTop: 2094,
    imeTop: null,
  });
  assert.equal(
    parseBars("  InsetsSource id=2 type=navigationBars frame=[0,1480][1600,1600] visible=true", {
      width: 1600,
      height: 2560,
    }).navTop,
    null,
    "stale bars after wm size",
  );
  assert.deepEqual(
    parseWebViewBounds(
      '<node class="android.webkit.WebView" package="ca.kidease.app" bounds="[0,136][1080,2337]" />',
    ),
    { left: 0, top: 136, right: 1080, bottom: 2337 },
  );
  assert.deepEqual(parseWmSize("Physical size: 1080x2400\nOverride size: 1200x1920"), {
    width: 1200,
    height: 1920,
  });
  assert.deepEqual(
    parseWebViewVersion(
      "Current WebView package (name, version): (com.google.android.webview, 113.0.5672.136)",
    ),
    { pkg: "com.google.android.webview", version: "113.0.5672.136" },
  );
});

test("screen issues and the device x desk cell", () => {
  const audit = {
    url: "http://127.0.0.1:8081/login",
    lang: "en",
    dir: "ltr",
    textLength: 500,
    overflowPx: 24,
    overflowers: ["div.x"],
    statusOverlap: [],
    navOverlap: [],
    dark: false,
  };
  const kinds = screenIssues({ audit }, { desk: "parent", device: DEVICES.find((d) => d.rtl) }).map(
    (i) => i.kind,
  );
  assert.deepEqual(kinds, ["signed-out", "h-overflow", "locale", "rtl"]);
  assert.deepEqual(
    screenIssues(
      { audit: { ...audit, overflowPx: 0, url: "http://127.0.0.1:8081/" } },
      { desk: "guest", device: DEVICES[0] },
    ),
    [],
  );
  assert.equal(
    deskCell({ screens: [{ issues: [] }], keyboard: { tapped: true, imeShown: true } }).text,
    "pass",
  );
  assert.match(
    deskCell({ screens: [{ issues: [{ kind: "h-overflow" }], consoleErrors: ["x"] }] }).text,
    /^1 issue \(h-overflow\); js 1$/,
  );
});

test("publish: run ids, retention, summary table", () => {
  assert.equal(validRun("123456-1"), "123456-1");
  assert.throws(() => validRun("../x"));
  assert.deepEqual(
    keptRuns({
      current: "30-1",
      existing: ["10-1", "20-1", "README.md", "runs.txt", "5-2"],
      keep: 3,
    }),
    ["30-1", "20-1", "10-1"],
  );
  const results = DEVICES.map((d, i) => ({
    flavor: d.flavor,
    dir: `${d.flavor}/${d.id}`,
    ...(i === 0
      ? {
          id: d.id,
          device: { release: "14", api: 34, webview: { version: "113" } },
          desks: {
            guest: {
              screens: [
                {
                  path: "/",
                  screenshot: "guest/home.jpg",
                  issues: [{ kind: "h-overflow", detail: "wide" }],
                },
              ],
            },
          },
        }
      : { id: d.id, missing: true, desks: {} }),
  }));
  const { markdown, index } = buildReport(results, { run: "1-1", sha: "abc1234", repo: "o/r" });
  assert.match(
    markdown,
    /\| Device \| Android \/ WebView \| guest \| parent \| daycare \| staff \| admin \| government \|/,
  );
  assert.match(markdown, /1 issue \(h-overflow\)/);
  assert.match(
    markdown,
    /blob\/desk-screens\/android\/1-1\/play\/small-phone-api34\/guest\/home\.jpg/,
  );
  assert.match(markdown, /### Amazon Appstore \(`amazon` flavour\)/);
  assert.equal(index.devices.length, DEVICES.length);
});

test("workflow: loopback preview with the fixture, debug APK, report only, scoped write", () => {
  const wf = src(".github/workflows/android-emulator.yml");
  assert.match(wf, /permissions:\n {2}contents: read/);
  assert.match(wf, /E2E_ROLE_FIXTURE=1/);
  assert.match(wf, /-u DATABASE_URL/);
  assert.match(wf, /assemblePlayDebug/);
  assert.doesNotMatch(wf, /assemble\w*Release|bundle\w*Release|secrets\./);
  assert.match(wf, /android-debug-server\.mjs --url=https:\/\/127\.0\.0\.1:8443/);
  assert.match(wf, /continue-on-error: true/);
  assert.match(wf, /reactivecircus\/android-emulator-runner@[0-9a-f]{40} # v2\.\d+\.\d+/);
  assert.equal((wf.match(/contents: write/g) || []).length, 1);
});

test("debug server CLI writes the playDebug config from a flavour or main", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ke-dbg-"));
  mkdirSync(join(dir, "android/app/src/main/assets"), { recursive: true });
  writeFileSync(
    join(dir, "android/app/src/main/assets/capacitor.config.json"),
    JSON.stringify({ server: { url: "https://www.kidease.ca" } }),
  );
  assert.equal(
    sourceConfigPath("play", dir),
    join(dir, "android/app/src/main/assets/capacitor.config.json"),
  );
  assert.equal(
    targetConfigPath("play", dir),
    join(dir, "android/app/src/playDebug/assets/capacitor.config.json"),
  );
});

test("loopback TLS front: loopback target only, preview sees the http origin, redirects come back as https", () => {
  assert.throws(() => loopbackTarget("https://www.kidease.ca"), /loopback/);
  const target = loopbackTarget("http://127.0.0.1:8081");
  const publicOrigin = "https://127.0.0.1:8443";
  const req = rewriteRequestHeaders(
    {
      host: "127.0.0.1:8443",
      origin: publicOrigin,
      referer: `${publicOrigin}/parent`,
      cookie: "a=1",
    },
    { publicOrigin, target },
  );
  assert.deepEqual(req, {
    host: "127.0.0.1:8081",
    origin: "http://127.0.0.1:8081",
    referer: "http://127.0.0.1:8081/parent",
    cookie: "a=1",
  });
  assert.equal(
    rewriteResponseHeaders(
      { location: "http://127.0.0.1:8081/login?next=%2F" },
      { publicOrigin, target },
    ).location,
    "https://127.0.0.1:8443/login?next=%2F",
  );
  assert.equal(
    rewriteResponseHeaders({ location: "/parent" }, { publicOrigin, target }).location,
    "/parent",
  );
});

test("per-run certificate: PEM certificate only, trusted for loopback hosts only", () => {
  assert.throws(
    () => assertCertificatePem("-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----\n"),
    /certificate only/,
  );
  const xml = debugNetworkConfig({ withCa: true });
  assert.match(xml, /<base-config cleartextTrafficPermitted="false" \/>/);
  assert.equal((xml.match(/@raw\/kidease_loopback_ca/g) || []).length, 1);
  assert.ok(
    xml.indexOf("@raw/kidease_loopback_ca") > xml.indexOf("<domain-config"),
    "anchor scoped to the loopback domain-config",
  );
  assert.doesNotMatch(debugNetworkConfig({ withCa: false }), /trust-anchors/);
  assert.match(
    src(".github/workflows/android-emulator.yml"),
    /--url=https:\/\/127\.0\.0\.1:8443 --ca=/,
  );
});

test("WebView bounds when uiautomator cannot dump", () => {
  const screen = { width: 1080, height: 2400 };
  const bars = { statusBottom: 136, navTop: 2337 };
  assert.equal(
    inferWebViewBounds({ screen, bars, innerWidth: 411, innerHeight: 839, dpr: 2.625 }).top,
    136,
  );
  assert.equal(
    inferWebViewBounds({ screen, bars, innerWidth: 411, innerHeight: 914, dpr: 2.625 }).top,
    0,
  );
  assert.ok(
    PRODUCTION_HOST.test("www.kidease.ca") &&
      PRODUCTION_HOST.test("kidease.ca") &&
      PRODUCTION_HOST.test("x.vercel.app"),
  );
  assert.equal(
    PRODUCTION_HOST.test("media.kidease.ca"),
    false,
    "read-only photo CDN is not the app host",
  );
});

test("in-page code runs on Android 9's WebView 69 (no optional chaining or ??)", () => {
  const lib = src("scripts/android-emulator-lib.mjs");
  assert.doesNotMatch(lib.slice(lib.indexOf("export function auditInPage")), /\?\.|\?\?/);
});

test("status bar contrast, ANR dialogs, clipped and truncated text", () => {
  const strip = (fg) => {
    const w = 40;
    const h = 10;
    const d = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i += 1) d.set([246, 243, 238], i * 3);
    for (let y = 3; y < 7; y += 1) for (let x = 2; x < 8; x += 1) d.set(fg, (y * w + x) * 3);
    return statusBarContrast(d, { width: w, height: h, channels: 3 });
  };
  assert.ok(strip([255, 255, 255]).ratio < 3, "white icons on the light app background");
  assert.ok(strip([30, 30, 30]).ratio > 10, "dark icons");
  assert.match(
    systemDialogIn(
      "  mCurrentFocus=Window{1a u0 Application Not Responding: com.google.android.apps.nexuslauncher}",
    ),
    /Not Responding/,
  );
  assert.equal(
    systemDialogIn("  mCurrentFocus=Window{1a u0 ca.kidease.app/ca.kidease.app.MainActivity}"),
    "",
  );
  const audit = {
    url: "https://127.0.0.1:8443/provider?desk=today",
    lang: "en",
    dir: "ltr",
    textLength: 500,
    overflowPx: 0,
    overflowers: [],
    statusOverlap: [],
    navOverlap: [],
    clippedText: ['div "5 staff on shift" runs 40px past div.card'],
    truncatedText: ['button "Show door code"'],
  };
  const kinds = screenIssues(
    { audit, statusBar: { fg: "#ffffff", bg: "#f6f3ee", ratio: 1.1 }, systemDialog: "ANR" },
    { desk: "daycare", device: DEVICES[0] },
  ).map((i) => i.kind);
  assert.deepEqual(
    kinds,
    ["clipped-text", "truncated-label", "status-bar-contrast"],
    "a dismissed emulator dialog is a note, not an app issue",
  );
  assert.match(src("scripts/android-emulator-run.sh"), /hide_error_dialogs 1/);
});

test("store isolation as the user sees it", () => {
  const base = {
    url: "https://127.0.0.1:8443/",
    lang: "en",
    dir: "ltr",
    textLength: 500,
    overflowPx: 0,
    overflowers: [],
    statusOverlap: [],
    navOverlap: [],
  };
  const fire = DEVICES.find((d) => d.flavor === "amazon");
  const ua = "Mozilla/5.0 (Linux; Android 11) KidEaseNative KidEaseStoreAmazon KidEaseNoGms";
  assert.deepEqual(
    screenIssues(
      { path: "/", audit: { ...base, ua, storeHits: ["amazon: a"], googleSignIn: false } },
      { desk: "guest", device: fire },
    ),
    [],
  );
  const kinds = screenIssues(
    {
      path: "/",
      audit: {
        ...base,
        ua: "KidEaseNative",
        storeHits: ['play: a "Get it on Google Play"'],
        googleSignIn: true,
      },
    },
    { desk: "guest", device: fire },
  ).map((i) => i.kind);
  assert.deepEqual(kinds, ["foreign-store", "store-ua"]);
  const play = DEVICES.find((d) => d.flavor === "play");
  assert.deepEqual(
    screenIssues(
      {
        path: "/",
        audit: { ...base, ua: "x KidEaseNative", storeHits: ["play: a"], googleSignIn: true },
      },
      { desk: "guest", device: play },
    ),
    [],
  );
});
