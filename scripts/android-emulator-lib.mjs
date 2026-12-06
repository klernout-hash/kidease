/**
 * Shared tables and pure helpers for the Android emulator desk run
 * (.github/workflows/android-emulator.yml, scripts/android-emulator-desks.mjs).
 * No I/O here so scripts/android-emulator.test.mjs can cover it.
 */

/**
 * Store flavours (android/app/build.gradle productFlavors). Microsoft ships the website as a
 * PWA (public/manifest.microsoft.webmanifest), not an Android flavour, so it is not here.
 * `ua`: tokens the shell must add; `foreign`: store names/links that must not show in that build.
 */
export const STORES = {
  play: {
    label: "Google Play",
    ua: ["KidEaseNative"],
    forbidUa: ["KidEaseStoreSamsung", "KidEaseStoreHuawei", "KidEaseStoreAmazon"],
    foreign: ["appgallery", "amazon", "galaxy", "apple"],
  },
  samsung: {
    label: "Samsung Galaxy Store",
    ua: ["KidEaseNative", "KidEaseStoreSamsung"],
    forbidUa: ["KidEaseStoreHuawei", "KidEaseStoreAmazon"],
    foreign: ["appgallery", "amazon", "apple"],
  },
  huawei: {
    label: "Huawei AppGallery",
    ua: ["KidEaseNative", "KidEaseStoreHuawei", "KidEaseNoGms"],
    forbidUa: ["KidEaseStoreSamsung", "KidEaseStoreAmazon"],
    foreign: ["play", "amazon", "galaxy", "apple"],
  },
  amazon: {
    label: "Amazon Appstore",
    ua: ["KidEaseNative", "KidEaseStoreAmazon"],
    forbidUa: ["KidEaseStoreSamsung", "KidEaseStoreHuawei", "KidEaseAmazonDevice"],
    foreign: ["play", "appgallery", "galaxy", "apple"],
  },
};
export const FLAVORS = Object.keys(STORES);

/**
 * Emulator profiles. `profile` is an avdmanager device id (no spaces). `wm` overrides the
 * display after boot for sizes that have no stock profile id. `target` "default" is the AOSP
 * image with no Google Play services (Fire OS and HarmonyOS/EMUI phones have none).
 * One CI job per profile.
 */
const PLAY = [
  { id: "small-phone-api34", label: "Small phone 360x640dp", api: 34, profile: "small_phone" },
  { id: "pixel-4a-api31", label: "Pixel 4a", api: 31, profile: "pixel_4a" },
  { id: "pixel-7-api34", label: "Pixel 7", api: 34, profile: "pixel_7" },
  { id: "pixel-9-pro-xl-api35", label: "Pixel 9 Pro XL", api: 35, profile: "pixel_9_pro_xl" },
  {
    id: "galaxy-412-fr-api34",
    label: "Galaxy-size 412x915dp, French (fr-CA)",
    api: 34,
    profile: "pixel_6",
    wm: { size: "1080x2400", density: 420 },
    locale: "fr-CA",
    expectLang: "fr",
  },
  { id: "pixel-fold-api34", label: "Pixel Fold (unfolded)", api: 34, profile: "pixel_fold" },
  {
    id: "tablet-7in-api31",
    label: '7" tablet 600x960dp (Nexus 7 size)',
    api: 31,
    profile: "medium_tablet",
    wm: { size: "1200x1920", density: 320 },
  },
  { id: "pixel-tablet-api35", label: 'Pixel Tablet 10"', api: 35, profile: "pixel_tablet" },
  {
    id: "pixel-3a-api28",
    label: "Pixel 3a, Android 9 (stock old WebView)",
    api: 28,
    profile: "pixel_3a",
  },
  {
    id: "pixel-7-dark-api35",
    label: "Pixel 7, system dark mode",
    api: 35,
    profile: "pixel_7",
    dark: true,
  },
  {
    id: "pixel-7-font130-api34",
    label: "Pixel 7, font scale 1.3",
    api: 34,
    profile: "pixel_7",
    fontScale: 1.3,
  },
  {
    id: "pixel-7-ar-api34",
    label: "Pixel 7, Arabic (RTL)",
    api: 34,
    profile: "pixel_7",
    locale: "ar",
    expectLang: "ar",
    rtl: true,
  },
].map((d) => ({ flavor: "play", target: "google_apis", gms: true, ...d }));

const OTHER_STORES = [
  // Amazon: Fire OS 8 is Android 11 with no Google services and an Amazon-updated WebView.
  // Fire HD 8 / HD 10: Google APIs image with Play services disabled (modern WebView, no GMS).
  // Fire-like phone: pure AOSP Android 11 image (no GMS, but its stock WebView is only 83).
  {
    flavor: "amazon",
    id: "amazon-fire-hd8-api34",
    label: "Fire HD 8 size 800x1280 @189dpi, GMS disabled",
    api: 34,
    profile: "medium_tablet",
    target: "google_apis",
    disableGms: true,
    wm: { size: "800x1280", density: 189 },
  },
  {
    flavor: "amazon",
    id: "amazon-fire-hd10-api34",
    label: "Fire HD 10 size 1200x1920 @224dpi, GMS disabled",
    api: 34,
    profile: "medium_tablet",
    target: "google_apis",
    disableGms: true,
    wm: { size: "1200x1920", density: 224 },
  },
  {
    flavor: "amazon",
    id: "amazon-fire-phone-aosp30",
    label: "Fire-like phone 1080x1920, AOSP Android 11 (no GMS, WebView 83)",
    api: 30,
    profile: "pixel_4a",
    target: "default",
    wm: { size: "1080x1920", density: 420 },
  },
  // Huawei: AppGallery phones and MatePads ship without Google services.
  {
    flavor: "huawei",
    id: "huawei-phone-api34",
    label: "Huawei-size phone 1080x2340 @480dpi, GMS disabled",
    api: 34,
    profile: "pixel_4a",
    target: "google_apis",
    disableGms: true,
    wm: { size: "1080x2340", density: 480 },
  },
  {
    flavor: "huawei",
    id: "huawei-matepad-aosp31",
    label: "MatePad-size tablet 1600x2560, AOSP Android 12 (no GMS)",
    api: 31,
    profile: "medium_tablet",
    target: "default",
    wm: { size: "1600x2560", density: 320 },
  },
  // Samsung: Galaxy devices have Google services.
  {
    flavor: "samsung",
    id: "samsung-galaxy-s-api34",
    label: "Galaxy S size 1080x2340 @420dpi",
    api: 34,
    profile: "pixel_7",
    target: "google_apis",
    wm: { size: "1080x2340", density: 420 },
  },
  {
    flavor: "samsung",
    id: "samsung-z-fold-api34",
    label: "Galaxy Z Fold unfolded 1812x2176 @420dpi",
    api: 34,
    profile: "pixel_fold",
    target: "google_apis",
    wm: { size: "1812x2176", density: 420 },
  },
  {
    flavor: "samsung",
    id: "samsung-galaxy-tab-api34",
    label: "Galaxy Tab size 1600x2560 @320dpi",
    api: 34,
    profile: "medium_tablet",
    target: "google_apis",
    wm: { size: "1600x2560", density: 320 },
  },
].map((d) => ({ gms: d.target !== "default" && !d.disableGms, ...d }));

export const DEVICES = [...PLAY, ...OTHER_STORES];

export const DESKS = ["guest", "parent", "daycare", "staff", "admin", "government"];

/** Main tabs per desk. URL navigation only: nothing here is tapped or submitted. */
export const TABS = {
  guest: ["/", "/search?q=Winnipeg", "/daycare/e2e-qa-centre", "/login", "/help", "/menu"],
  parent: [
    "/parent?tab=explore",
    "/parent?tab=saved",
    "/parent?tab=care",
    "/parent?tab=children",
    "/inbox?view=family",
    "/menu",
  ],
  daycare: [
    "/provider?desk=today",
    "/inbox?view=centre",
    "/provider?desk=listings",
    "/provider?desk=calendar",
    "/provider?desk=care",
    "/menu",
  ],
  staff: [
    "/provider?desk=today",
    "/provider?desk=care",
    "/inbox?view=centre",
    "/provider?desk=shift",
    "/menu",
  ],
  admin: ["/admin?tab=queue", "/admin?tab=daycares", "/admin?tab=people", "/support", "/menu"],
  government: ["/gov", "/gov/centres", "/gov/incidents", "/gov/reports", "/gov/settings", "/menu"],
};

/** One form per desk for the keyboard check: focus a text field with a real tap, never type or submit. */
export const FORMS = {
  guest: "/login",
  parent: "/menu?screen=account",
  daycare: "/provider?desk=listings",
  staff: "/menu?screen=account",
  admin: "/admin?tab=people",
  government: "/gov/centres",
};

/** Fixture role each desk signs in as through /api/e2e-seed (loopback + E2E_ROLE_FIXTURE=1 only). */
export const SEED = {
  guest: null,
  parent: { role: "parent", showcase: true, unlockHome: true, activity: true },
  daycare: { role: "provider", showcase: true, activity: true, unlockHome: true },
  staff: { role: "staff", showcase: true },
  admin: { role: "admin", showcase: true },
  government: { role: "government", showcase: true },
};
/** Shared data seeded once from the host before any desk (same order as desk-screens). */
export const SHARED_SEED = [SEED.daycare, SEED.parent];

/** Requests the WebView must never make from this run (production and hosted previews). */
export const BLOCKED_URL_PATTERNS = [
  "*://www.kidease.ca/*",
  "*://kidease.ca/*",
  "*.vercel.app/*",
  "*cloudflareaccess.com/*",
];
/** Production app hosts (not the read-only media CDN): the WebView must never call these from this run. */
export const PRODUCTION_HOST = /^(www\.)?kidease\.ca$|\.vercel\.app$/;

export const ERROR_TEXT =
  /something went wrong|page not found|this page (?:isn.t|is not) available|we couldn.t find (?:that|this) page|\b404\b/i;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
export function assertLoopbackBase(raw) {
  const url = new URL(String(raw));
  if (!["http:", "https:"].includes(url.protocol) || !LOOPBACK.has(url.hostname))
    throw new Error(`android-emulator: loopback base only (got ${url.origin})`);
  return url.origin;
}

export function isLoopbackUrl(raw) {
  try {
    const u = new URL(raw);
    if (["data:", "blob:", "about:", "chrome-error:", "chrome:"].includes(u.protocol)) return true;
    return LOOPBACK.has(u.hostname);
  } catch {
    return true;
  }
}

/** "/provider?desk=today" -> "provider-desk-today" */
export function slugOf(path) {
  const out = String(path)
    .replace(/^\/+/, "")
    .replace(/[?&=/]+/g, "-")
    .replace(/[^a-zA-Z0-9-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return out || "home";
}

/** GitHub matrix for the plan job. */
export function matrix(ids = "") {
  const want = String(ids || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const list = want.length
    ? DEVICES.filter((d) => want.includes(d.id) || want.includes(d.flavor))
    : DEVICES;
  return {
    include: list.map((d) => ({
      id: d.id,
      api: d.api,
      profile: d.profile,
      target: d.target,
      flavor: d.flavor,
    })),
  };
}

const FRAME = /(?:m?Frame|frame)=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/;
const VISIBLE = /(?:mVisible|visible)=(true|false)/;

/** Parse `dumpsys window` for system bar rectangles (device px). API 30+ InsetsSource lines, API 28 mStable fallback. */
export function parseBars(text, screen) {
  const lines = String(text || "").split("\n");
  let statusBottom = null;
  let navTop = null;
  let imeTop = null;
  for (const line of lines) {
    if (!/InsetsSource/.test(line) && !/type=/.test(line)) continue;
    const f = line.match(FRAME);
    if (!f) continue;
    const [x1, y1, x2, y2] = f.slice(1).map(Number);
    const vis = line.match(VISIBLE);
    const visible = vis ? vis[1] === "true" : true;
    if (!visible || x2 <= x1 || y2 <= y1) continue;
    if (/statusBars|ITYPE_STATUS_BAR/.test(line) && y1 === 0)
      statusBottom = Math.max(statusBottom ?? 0, y2);
    else if (/navigationBars|ITYPE_NAVIGATION_BAR/.test(line) && y1 > 0)
      navTop = Math.min(navTop ?? Infinity, y1);
    else if (/\bime\b|ITYPE_IME/.test(line) && y1 > 0) imeTop = Math.min(imeTop ?? Infinity, y1);
  }
  if (statusBottom == null || navTop == null) {
    const stable = String(text || "").match(/mStable=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (stable) {
      if (statusBottom == null) statusBottom = Number(stable[2]);
      if (navTop == null && screen?.height && Number(stable[4]) < screen.height)
        navTop = Number(stable[4]);
    }
  }
  if (navTop === Infinity) navTop = null;
  // After `wm size` rotates or resizes the display, dumpsys can still report the old bars.
  // A status bar sits in the top tenth and a nav bar in the bottom tenth; drop anything else.
  if (screen?.height) {
    if (statusBottom != null && statusBottom > screen.height * 0.1) statusBottom = null;
    if (navTop != null && navTop < screen.height * 0.85) navTop = null;
  }
  return { statusBottom, navTop, imeTop: imeTop === Infinity ? null : imeTop };
}

const lum = (r, g, b) => {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/**
 * Status bar icon contrast from raw RGB(A) pixels of the status bar strip. Background is the
 * median colour; the icons are the 2% of pixels furthest from it. WCAG ratio, needs 3:1 (UI).
 */
export function statusBarContrast(data, { width, height, channels }) {
  const rows = [];
  for (let y = Math.floor(height * 0.15); y < Math.ceil(height * 0.85); y += 1) rows.push(y);
  const px = [];
  for (const y of rows) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * channels;
      px.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  if (!px.length) return null;
  const ls = px.map((p) => lum(...p));
  const order = ls.map((l, i) => [l, i]).sort((a, b) => a[0] - b[0]);
  const bgIdx = order[Math.floor(order.length / 2)][1];
  const bg = px[bgIdx];
  const bgL = ls[bgIdx];
  const far = ls
    .map((l, i) => [Math.abs(l - bgL), i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, Math.max(1, Math.floor(px.length * 0.02)));
  const fg = [0, 1, 2].map((k) => far.reduce((n, [, i]) => n + px[i][k], 0) / far.length);
  const fgL = lum(...fg);
  const ratio = (Math.max(bgL, fgL) + 0.05) / (Math.min(bgL, fgL) + 0.05);
  return { bg: hex(bg), fg: hex(fg), ratio: Math.round(ratio * 100) / 100 };
}

/** "Application Not Responding" / "isn't responding" system dialog in `dumpsys window` focus lines. */
export function systemDialogIn(text) {
  const m = String(text || "").match(
    /mCurrentFocus=Window\{[^}]*?(Application Not Responding|Application Error|isn.t responding)[^}]*\}/i,
  );
  return m ? m[0].replace(/^mCurrentFocus=/, "").slice(0, 160) : "";
}

/** Bounds of the first android.webkit.WebView in a `uiautomator dump` (device px). */
export function parseWebViewBounds(xml) {
  const m = String(xml || "").match(
    /class="android\.webkit\.WebView"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/,
  );
  if (!m) return null;
  const [left, top, right, bottom] = m.slice(1).map(Number);
  return { left, top, right, bottom };
}

/**
 * WebView bounds when uiautomator cannot dump (API 34+ often never reaches "idle" with a live
 * WebView). Picks the system-bar layout whose height matches the WebView's innerHeight in px.
 */
export function inferWebViewBounds({ screen, bars, innerWidth, innerHeight, dpr }) {
  const h = Math.round(innerHeight * dpr);
  const w = Math.round(innerWidth * dpr) || screen?.width || 0;
  const H = screen?.height || h;
  const status = bars?.statusBottom || 0;
  const nav = bars?.navTop || H;
  const options = [
    { top: 0, bottom: H, layout: "edge-to-edge" },
    { top: status, bottom: nav, layout: "between-bars" },
    { top: status, bottom: H, layout: "below-status-bar" },
    { top: 0, bottom: nav, layout: "above-nav-bar" },
  ];
  let best = options[0];
  for (const o of options)
    if (Math.abs(o.bottom - o.top - h) < Math.abs(best.bottom - best.top - h)) best = o;
  if (Math.abs(best.bottom - best.top - h) <= Math.max(4, 3 * dpr))
    return {
      left: 0,
      top: best.top,
      right: w,
      bottom: best.bottom,
      source: `inferred-${best.layout}`,
    };
  const top = h <= H - status + 2 ? status : 0;
  return { left: 0, top, right: w, bottom: top + h, source: "inferred-height" };
}

/** "Physical size: 1080x2400\nOverride size: 1200x1920" -> the override when present. */
export function parseWmSize(text) {
  const over = String(text).match(/Override size:\s*(\d+)x(\d+)/);
  const phys = String(text).match(/Physical size:\s*(\d+)x(\d+)/);
  const m = over || phys;
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

export function parseWmDensity(text) {
  const over = String(text).match(/Override density:\s*(\d+)/);
  const phys = String(text).match(/Physical density:\s*(\d+)/);
  const m = over || phys;
  return m ? Number(m[1]) : null;
}

/** "(com.google.android.webview, 113.0.5672.136)" from `dumpsys webviewupdate`. */
export function parseWebViewVersion(text) {
  const m = String(text).match(
    /Current WebView package \(name, version\):\s*\(([^,]+),\s*([^)]+)\)/,
  );
  return m ? { pkg: m[1].trim(), version: m[2].trim() } : null;
}

/** Issues for one screen result (from the in-page audit plus host checks). */
export function screenIssues(screen, { desk, device }) {
  const out = [];
  const a = screen.audit;
  if (screen.error) out.push({ kind: "load", detail: screen.error });
  if (!a) return out;
  const path = (() => {
    try {
      return new URL(a.url).pathname;
    } catch {
      return "";
    }
  })();
  if (/ke-offline-page/.test(a.url || ""))
    out.push({ kind: "offline-page", detail: "bundled offline page shown instead of the site" });
  if (desk !== "guest" && /^\/(fr\/)?(login|sign-in)/.test(path))
    out.push({ kind: "signed-out", detail: `redirected to ${path}` });
  if (a.errorText) out.push({ kind: "error-text", detail: a.errorText });
  if (a.textLength < 30)
    out.push({ kind: "blank", detail: `only ${a.textLength} characters of text` });
  if (a.overflowPx > 1)
    out.push({
      kind: "h-overflow",
      detail: `page is ${a.overflowPx}px wider than the screen: ${a.overflowers.join(", ")}`,
    });
  if (a.statusOverlap?.length)
    out.push({ kind: "status-bar-overlap", detail: a.statusOverlap.join(", ") });
  if (a.navOverlap?.length) out.push({ kind: "nav-bar-overlap", detail: a.navOverlap.join(", ") });
  if (a.clippedText?.length) out.push({ kind: "clipped-text", detail: a.clippedText.join(", ") });
  if (a.truncatedText?.length)
    out.push({ kind: "truncated-label", detail: a.truncatedText.join(", ") });
  if (screen.statusBar && screen.statusBar.ratio != null && screen.statusBar.ratio < 3) {
    out.push({
      kind: "status-bar-contrast",
      detail: `status bar icons ${screen.statusBar.fg} on ${screen.statusBar.bg}, contrast ${screen.statusBar.ratio}:1 (needs 3:1)`,
    });
  }
  if (device?.expectLang && a.lang && !String(a.lang).toLowerCase().startsWith(device.expectLang)) {
    out.push({
      kind: "locale",
      detail: `language set to ${device.expectLang} (device ${device.locale}), page lang="${a.lang}"`,
    });
  }
  if (device?.rtl && a.dir !== "rtl")
    out.push({ kind: "rtl", detail: `dir="${a.dir || ""}" on an Arabic device` });
  // The app's default theme is light by design (src/lib/theme.ts), so only flag a WebView that does not report system dark.
  if (device?.dark && !a.prefersDark)
    out.push({
      kind: "dark-mode",
      detail: `system dark on, WebView prefers-color-scheme dark=false (theme=${a.theme || "-"})`,
    });
  const store = STORES[device?.flavor];
  if (store) {
    const foreign = (a.storeHits || []).filter((h) => store.foreign.includes(h.split(":")[0]));
    if (foreign.length)
      out.push({
        kind: "foreign-store",
        detail: `${store.label} build shows ${foreign.join(", ")}`,
      });
    if (screen.path === "/" && desk === "guest") {
      const ua = String(a.ua || "");
      const missing = store.ua.filter((t) => !ua.includes(t));
      const extra = store.forbidUa.filter((t) => ua.includes(t));
      const noGms = ua.includes("KidEaseNoGms");
      const wantNoGms = !device.gms || device.flavor === "huawei";
      if (missing.length || extra.length || noGms !== wantNoGms) {
        out.push({
          kind: "store-ua",
          detail: `User-Agent tokens: missing [${missing.join(" ")}], unexpected [${extra.join(" ")}], KidEaseNoGms=${noGms} (expected ${wantNoGms})`,
        });
      }
    }
  }
  if (screen.productionRequests?.length)
    out.push({
      kind: "production-request",
      detail: screen.productionRequests.slice(0, 3).join(", "),
    });
  return out;
}

export function keyboardIssues(kb) {
  if (!kb || kb.skipped) return [];
  if (kb.covered)
    return [
      { kind: "keyboard-covers-input", detail: kb.detail || "focused field is under the keyboard" },
    ];
  if (kb.tapped && !kb.imeShown)
    return [{ kind: "keyboard-not-shown", detail: "tap on the field did not raise the keyboard" }];
  return [];
}

/** Device x desk cell: "pass", or "N issues" with the kinds; JS/logcat errors are counted alongside. */
export function deskCell(deskResult) {
  if (!deskResult) return { text: "not run", issues: 0 };
  const issues = [...(deskResult.issues || [])];
  for (const s of deskResult.screens || []) issues.push(...(s.issues || []));
  issues.push(...keyboardIssues(deskResult.keyboard));
  const js = (deskResult.screens || []).reduce((n, s) => n + (s.consoleErrors?.length || 0), 0);
  const kinds = [...new Set(issues.map((i) => i.kind))];
  const base = issues.length
    ? `${issues.length} issue${issues.length === 1 ? "" : "s"} (${kinds.join(", ")})`
    : "pass";
  const extra = [
    js ? `js ${js}` : "",
    deskResult.logcatErrors ? `logcat ${deskResult.logcatErrors}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return { text: extra ? `${base}; ${extra}` : base, issues: issues.length, kinds, js };
}

/**
 * In-page audit. Serialised into Runtime.evaluate, so it must be self-contained and run on
 * old WebViews (Android 9 ships Chrome 69): no optional chaining or `??` in here.
 * `insets` are CSS px of the WebView that sit under the status bar (top) and the nav bar (bottom).
 */
export function auditInPage(insets) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const doc = document.documentElement;
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const cls =
      typeof el.className === "string" && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
        : "";
    const label = (el.getAttribute("aria-label") || el.textContent || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 30);
    return `${el.tagName.toLowerCase()}${id}${cls}${label ? ` "${label}"` : ""}`;
  };
  const clipsX = (el) => {
    for (let p = el.parentElement; p && p !== doc; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  const visible = (el, r) => {
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const all = Array.from(document.body ? document.body.querySelectorAll("*") : []);
  const overflowers = [];
  for (const el of all) {
    if (overflowers.length >= 4) break;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && r.left < vw && visible(el, r) && !clipsX(el))
      overflowers.push(`${describe(el)} right=${Math.round(r.right)}`);
  }
  const interactive =
    "a[href],button,input,select,textarea,[role=button],[role=tab],[role=link],h1,h2,h3";
  const fixedAncestor = (el) => {
    for (let p = el; p && p !== doc; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") return true;
    }
    return false;
  };
  const statusOverlap = [];
  const navOverlap = [];
  const top = (insets && insets.top) || 0;
  const bottom = (insets && insets.bottom) || 0;
  if (top > 0 || bottom > 0) {
    for (const el of document.querySelectorAll(interactive)) {
      const r = el.getBoundingClientRect();
      if (!visible(el, r)) continue;
      if (
        top > 0 &&
        r.top < top - 1 &&
        r.bottom > 1 &&
        (window.scrollY < 2 || fixedAncestor(el)) &&
        statusOverlap.length < 4
      ) {
        statusOverlap.push(
          `${describe(el)} top=${Math.round(r.top)} under ${Math.round(top)}px status bar`,
        );
      }
      if (
        bottom > 0 &&
        r.bottom > vh - bottom + 1 &&
        r.top < vh &&
        fixedAncestor(el) &&
        navOverlap.length < 4
      ) {
        navOverlap.push(
          `${describe(el)} bottom=${Math.round(r.bottom)} under ${Math.round(bottom)}px nav bar (viewport ${vh})`,
        );
      }
    }
  }
  // Text cut off without the user being able to see it: clipped by an overflow:hidden/clip
  // ancestor (not a scroll container), or an ellipsis on a short UI label (button, link, tab, heading).
  const clippedText = [];
  const truncatedText = [];
  const ownText = (el) => {
    let t = "";
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent;
    return t.trim();
  };
  const clipAncestor = (el) => {
    for (let p = el.parentElement; p && p !== doc && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      const ox = cs.overflowX;
      if (ox === "auto" || ox === "scroll") return null;
      if (ox === "hidden" || ox === "clip") return p;
    }
    return null;
  };
  for (const el of all) {
    if (clippedText.length >= 4 && truncatedText.length >= 4) break;
    const text = ownText(el);
    if (text.length < 2) continue;
    const r = el.getBoundingClientRect();
    if (!visible(el, r) || r.bottom < 0 || r.top > vh || r.width < 4) continue;
    const cs = getComputedStyle(el);
    const label =
      el.matches("button,a,[role=button],[role=tab],h1,h2,h3,h4,label") ||
      el.closest("button,a,[role=button],[role=tab]");
    if (cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) {
      if (label && !el.getAttribute("title") && truncatedText.length < 4)
        truncatedText.push(`${describe(el)} shows ${el.clientWidth}/${el.scrollWidth}px`);
      continue;
    }
    if (
      (cs.overflowX === "hidden" || cs.overflowX === "clip") &&
      el.scrollWidth > el.clientWidth + 2 &&
      cs.whiteSpace !== "normal"
    ) {
      if (clippedText.length < 4)
        clippedText.push(`${describe(el)} text ${el.scrollWidth}px in ${el.clientWidth}px`);
      continue;
    }
    const anc = clipAncestor(el);
    if (anc) {
      const ar = anc.getBoundingClientRect();
      if (
        (r.right > ar.right + 2 || r.left < ar.left - 2) &&
        r.left < ar.right &&
        r.right > ar.left &&
        clippedText.length < 4
      ) {
        clippedText.push(
          `${describe(el)} runs ${Math.round(Math.max(r.right - ar.right, ar.left - r.left))}px past ${describe(anc).slice(0, 40)}`,
        );
      }
    }
  }
  // Store isolation as the user sees it: store names and links on screen, Google sign-in.
  const storeOf = (str) => {
    const v = String(str || "").toLowerCase();
    if (/play\.google\.com|market:\/\/|google play/.test(v)) return "play";
    if (/appgallery|huawei\.com\/app/.test(v)) return "appgallery";
    if (/amazon\.com\/(gp\/mas|dp)|amzn\.|amazon appstore/.test(v)) return "amazon";
    if (/galaxystore|galaxy store|samsung\.com\/apps/.test(v)) return "galaxy";
    if (/apps\.apple\.com|itunes\.apple\.com|\bapp store\b/.test(v)) return "apple";
    return "";
  };
  const storeHits = [];
  for (const el of document.querySelectorAll("a[href],img[alt],button")) {
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const hit =
      storeOf(el.getAttribute("href")) ||
      storeOf(el.getAttribute("alt")) ||
      storeOf(el.textContent);
    if (hit && storeHits.length < 6) storeHits.push(`${hit}: ${describe(el).slice(0, 60)}`);
  }
  const textStores = [
    "Google Play",
    "AppGallery",
    "Amazon Appstore",
    "Galaxy Store",
    "App Store",
  ].filter((n) => new RegExp(`\\b${n}\\b`).test((document.body && document.body.innerText) || ""));
  for (const n of textStores) {
    const hit = storeOf(n);
    if (hit && !storeHits.some((h) => h.indexOf(`${hit}:`) === 0))
      storeHits.push(`${hit}: text "${n}"`);
  }
  const googleSignIn = Array.from(document.querySelectorAll("button,a,[role=button]")).some(
    (el) => {
      const r = el.getBoundingClientRect();
      return (
        visible(el, r) &&
        /(continue|sign in|log in|connect) with google|avec google/i.test(
          el.textContent || el.getAttribute("aria-label") || "",
        )
      );
    },
  );
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
  if (document.body) document.body.appendChild(probe);
  const ps = getComputedStyle(probe);
  const safeTop = parseFloat(ps.paddingTop) || 0;
  const safeBottom = parseFloat(ps.paddingBottom) || 0;
  probe.remove();
  const text = ((document.body && document.body.innerText) || "").trim();
  const errorRe =
    /something went wrong|page not found|this page (?:isn.t|is not) available|we couldn.t find (?:that|this) page|\b404\b/i;
  const errHit = text.match(errorRe);
  const prefersDark = matchMedia("(prefers-color-scheme: dark)").matches;
  const theme =
    doc.getAttribute("data-theme") ||
    (doc.classList.contains("dark") ? "dark" : doc.classList.contains("light") ? "light" : "");
  const bg = getComputedStyle(document.body || doc).backgroundColor;
  const rgb = (bg.match(/\d+(\.\d+)?/g) || []).map(Number);
  const darkBg =
    rgb.length >= 3 &&
    (rgb[3] === undefined || rgb[3] > 0.5) &&
    0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 90;
  return {
    url: location.href,
    title: document.title,
    lang: doc.getAttribute("lang") || "",
    dir: doc.getAttribute("dir") || getComputedStyle(doc).direction,
    navigatorLanguage: navigator.language,
    prefersDark,
    theme,
    dark: theme === "dark" || darkBg,
    vw,
    vh,
    dpr: window.devicePixelRatio,
    rootFontPx: parseFloat(getComputedStyle(doc).fontSize),
    bodyFontPx: parseFloat(getComputedStyle(document.body || doc).fontSize),
    overflowPx: Math.max(0, doc.scrollWidth - vw),
    overflowers,
    safeTop,
    safeBottom,
    statusOverlap,
    navOverlap,
    clippedText,
    truncatedText,
    storeHits,
    googleSignIn,
    textLength: text.length,
    errorText: errHit
      ? text.slice(Math.max(0, errHit.index - 30), errHit.index + 50).replace(/\s+/g, " ")
      : "",
    native: Boolean(
      window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform(),
    ),
    ua: navigator.userAgent,
  };
}
