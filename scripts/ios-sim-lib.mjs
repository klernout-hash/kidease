/**
 * Shared tables and pure helpers for the iOS simulator desk run
 * (.github/workflows/ios-simulator.yml, scripts/ios-sim-desks.mjs). No I/O here.
 */

/**
 * Profiles. `want` is a preference list of simctl device type names; the job uses the first
 * one the runner's Xcode has (the closest real model) and records what it used.
 * `passes` are extra walks on the same booted device: dark appearance, largest Dynamic Type.
 */
export const PROFILES = [
  { id: "iphone-se", label: "iPhone SE size (4.7\")", want: ["iPhone SE (3rd generation)", "iPhone SE (2nd generation)"] },
  { id: "iphone-16e", label: "iPhone 16e", want: ["iPhone 16e"] },
  { id: "iphone-17e", label: "iPhone 17e", want: ["iPhone 17e", "iPhone 16e"], passes: ["xxxl-type"] },
  { id: "iphone-17", label: "iPhone 17", want: ["iPhone 17", "iPhone 16"] },
  { id: "iphone-17-pro", label: "iPhone 17 Pro", want: ["iPhone 17 Pro", "iPhone 16 Pro"], passes: ["dark"] },
  { id: "iphone-17-pro-max", label: "iPhone 17 Pro Max", want: ["iPhone 17 Pro Max", "iPhone 16 Pro Max"] },
  { id: "iphone-air", label: "iPhone Air", want: ["iPhone Air", "iPhone 16 Plus"] },
  { id: "iphone-18-pro", label: "iPhone 18 Pro", want: ["iPhone 18 Pro", "iPhone 17 Pro", "iPhone 16 Pro"] },
  { id: "iphone-18-pro-max", label: "iPhone 18 Pro Max", want: ["iPhone 18 Pro Max", "iPhone 17 Pro Max", "iPhone 16 Pro Max"] },
  { id: "iphone-fold", label: "Duo / foldable (unfolded)", want: ["iPhone Fold", "iPhone Duo", "iPad mini (A17 Pro)", "iPad mini (6th generation)"] },
  { id: "ipad-mini", label: "iPad mini", want: ["iPad mini (A17 Pro)", "iPad mini (6th generation)"] },
  { id: "ipad-air-11", label: "iPad Air 11\"", want: ["iPad Air 11-inch (M3)", "iPad Air 11-inch (M2)", "iPad Air (5th generation)"], passes: ["dark"] },
  { id: "ipad-pro-12-9", label: "iPad Pro 12.9\"", want: ["iPad Pro (12.9-inch) (6th generation)", "iPad Pro (12.9-inch) (5th generation)"] },
  { id: "ipad-pro-13", label: "iPad Pro 13\"", want: ["iPad Pro 13-inch (M5)", "iPad Pro 13-inch (M4)"] },
];

/** About 5 jobs, 3 simulators booted at a time in each. */
// One simulator per runner. A hosted macOS runner takes 3 to 7 minutes to boot one iOS 26
// simulator; with two or three on one runner the later ones booted into a starved machine and
// never loaded the app (runs 46798075411 and 46803674140). GitHub runs five macOS jobs at a time.
export const SHARDS = [
  ["iphone-se"],
  ["iphone-16e"],
  ["iphone-17e"],
  ["iphone-17"],
  ["iphone-17-pro"],
  ["iphone-17-pro-max"],
  ["iphone-air"],
  ["iphone-18-pro"],
  ["iphone-18-pro-max"],
  ["iphone-fold"],
  ["ipad-mini"],
  ["ipad-air-11"],
  ["ipad-pro-12-9"],
  ["ipad-pro-13"],
];

export const DESKS = ["guest", "parent", "daycare", "staff", "admin", "government"];
export const LANGS = ["en", "fr"];

/** Main tabs per desk. URL navigation only: nothing here is tapped or submitted. */
export const TABS = {
  guest: ["/", "/search?q=Winnipeg", "/daycare/e2e-qa-centre", "/login", "/help", "/menu"],
  parent: ["/parent?tab=explore", "/parent?tab=saved", "/parent?tab=care", "/parent?tab=children", "/inbox?view=family", "/menu"],
  daycare: ["/provider?desk=today", "/inbox?view=centre", "/provider?desk=listings", "/provider?desk=calendar", "/provider?desk=care", "/menu"],
  staff: ["/provider?desk=today", "/provider?desk=care", "/inbox?view=centre", "/provider?desk=shift", "/menu"],
  admin: ["/admin?tab=queue", "/admin?tab=daycares", "/admin?tab=people", "/support", "/menu"],
  government: ["/gov", "/gov/centres", "/gov/incidents", "/gov/reports", "/gov/settings", "/menu"],
};

/** Keyboard check: the first of these (form, then tabs) with a text field. Focus only, never type or submit. */
export const FORMS = { guest: "/login", parent: "/menu?screen=account", daycare: "/provider?desk=listings", staff: "/menu?screen=account", admin: "/admin?tab=people", government: "/gov/centres" };

/** Fixture role per desk through /api/e2e-seed (loopback + E2E_ROLE_FIXTURE=1 only). */
export const SEED = {
  guest: null,
  parent: { role: "parent", showcase: true, unlockHome: true, activity: true },
  daycare: { role: "provider", showcase: true, activity: true, unlockHome: true },
  staff: { role: "staff", showcase: true },
  admin: { role: "admin", showcase: true },
  government: { role: "government", showcase: true },
};
export const SHARED_SEED = [SEED.daycare, SEED.parent];

/** Price Kyle approved for the GitHub macOS runner, US$ per runner-minute. */
export const MACOS_USD_PER_MINUTE = 0.062;

export const SPINNER_TEXT = /Opening your desk|Ouverture de votre bureau/;
export const SPINNER_LIMIT_MS = 15000;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
export function assertLoopbackBase(raw) {
  const url = new URL(String(raw));
  if (!["http:", "https:"].includes(url.protocol) || !LOOPBACK.has(url.hostname)) throw new Error(`ios-sim: loopback base only (got ${url.origin})`);
  return url.origin;
}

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

/** Walks for one profile: EN and FR always; dark / largest type passes in English. */
export function passesFor(profile) {
  const out = LANGS.map((lang) => ({ id: lang, lang, dark: false, xxxl: false }));
  for (const p of profile.passes || []) {
    if (p === "dark") out.push({ id: "en-dark", lang: "en", dark: true, xxxl: false });
    if (p === "xxxl-type") out.push({ id: "en-xxxl", lang: "en", dark: false, xxxl: true });
  }
  return out;
}

/** GitHub matrix: one job per shard, or only the shards holding the requested profile ids. */
export function matrix(ids = "") {
  const want = String(ids || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const shards = SHARDS.map((profiles, i) => ({ shard: `s${i + 1}`, profiles: want.length ? profiles.filter((p) => want.includes(p)) : profiles })).filter((s) => s.profiles.length);
  return { include: shards.map((s) => ({ shard: s.shard, profiles: s.profiles.join(",") })) };
}

/**
 * Pick the device type and runtime for a profile from `xcrun simctl list -j devicetypes runtimes`.
 * Newest available iOS runtime that supports the type.
 */
export function resolveDevice(profile, list) {
  const types = list.devicetypes || [];
  const runtimes = (list.runtimes || []).filter((r) => r.isAvailable !== false && /iOS/i.test(r.name || r.platform || ""));
  const version = (r) => String(r.version || "0").split(".").map(Number);
  const newer = (a, b) => {
    const x = version(a);
    const y = version(b);
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  };
  for (const name of profile.want) {
    const type = types.find((t) => t.name === name);
    if (!type) continue;
    const fits = runtimes.filter((r) => !r.supportedDeviceTypes || r.supportedDeviceTypes.some((s) => s.identifier === type.identifier)).sort((a, b) => newer(b, a));
    if (fits.length) return { type: type.name, typeId: type.identifier, runtime: fits[0].name, runtimeId: fits[0].identifier, exact: name === profile.want[0] };
  }
  return null;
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
 * Status bar icon contrast from raw pixels of the top strip. Only the clock (left) and the
 * battery/signal (right) columns: the notch / Dynamic Island in the middle is black hardware.
 */
export function statusBarContrast(data, { width, height, channels }) {
  const px = [];
  for (let y = Math.floor(height * 0.2); y < Math.ceil(height * 0.85); y += 1) {
    for (let x = 0; x < width; x += 2) {
      const f = x / width;
      if (!((f > 0.04 && f < 0.33) || (f > 0.67 && f < 0.96))) continue;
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

/** Issues for one screen result. */
export function screenIssues(screen, { desk, pass }) {
  const out = [];
  const a = screen.audit;
  if (screen.error) out.push({ kind: "load", detail: screen.error });
  if (screen.spinnerMs != null && screen.spinnerMs >= SPINNER_LIMIT_MS) out.push({ kind: "desk-spinner-stuck", detail: `"Opening your desk…" still showing after ${Math.round(screen.spinnerMs / 1000)} s` });
  if (!a) return out;
  const path = (() => {
    try {
      return new URL(a.url).pathname;
    } catch {
      return "";
    }
  })();
  if (desk !== "guest" && /^\/(fr\/)?(login|sign-in)/.test(path)) out.push({ kind: "signed-out", detail: `redirected to ${path}` });
  if (a.errorText) out.push({ kind: "error-text", detail: a.errorText });
  if (a.textLength < 30) out.push({ kind: "blank", detail: `only ${a.textLength} characters of text` });
  if (a.overflowPx > 1) out.push({ kind: "h-overflow", detail: `page is ${a.overflowPx}px wider than the screen: ${a.overflowers.join(", ")}` });
  if (a.clippedText && a.clippedText.length) out.push({ kind: "clipped-text", detail: a.clippedText.join(", ") });
  if (a.truncatedText && a.truncatedText.length) out.push({ kind: "truncated-label", detail: a.truncatedText.join(", ") });
  if (a.lowContrast && a.lowContrast.length) out.push({ kind: pass && pass.dark ? "low-contrast-dark" : "low-contrast", detail: a.lowContrast.join(", ") });
  if (a.blackBoxes && a.blackBoxes.length) out.push({ kind: "black-box", detail: a.blackBoxes.join(", ") });
  if (pass && pass.lang === "fr" && a.lang && !String(a.lang).toLowerCase().startsWith("fr")) out.push({ kind: "locale", detail: `French chosen, page lang="${a.lang}"` });
  if (screen.statusBar && screen.statusBar.ratio != null && screen.statusBar.ratio < 3) {
    out.push({ kind: "status-bar-contrast", detail: `status bar ${screen.statusBar.fg} on ${screen.statusBar.bg}, ${screen.statusBar.ratio}:1 (needs 3:1)` });
  }
  return out;
}

export function keyboardIssues(kb) {
  if (!kb || kb.skipped) return [];
  const out = [];
  if (kb.covered) out.push({ kind: "keyboard-covers-input", detail: kb.detail || "focused field is under the keyboard" });
  if (kb.tabBarOverKeyboard) out.push({ kind: "tab-bar-over-keyboard", detail: kb.tabBarOverKeyboard });
  if (kb.tapped && !kb.keyboardUp) out.push({ kind: "keyboard-not-shown", detail: "tap on the field did not raise the keyboard" });
  return out;
}

export function deskCell(deskResult) {
  if (!deskResult) return { text: "not run", issues: 0 };
  const issues = [...(deskResult.issues || [])];
  for (const s of deskResult.screens || []) issues.push(...(s.issues || []));
  issues.push(...keyboardIssues(deskResult.keyboard));
  const js = (deskResult.screens || []).reduce((n, s) => n + ((s.consoleErrors && s.consoleErrors.length) || 0), 0);
  const kinds = [...new Set(issues.map((i) => i.kind))];
  const base = issues.length ? `${issues.length} (${kinds.join(", ")})` : "pass";
  return { text: js ? `${base}; js ${js}` : base, issues: issues.length, kinds, js };
}

/**
 * In-page audit, run in WKWebView through the harness. Self-contained; no optional chaining
 * so iOS 15 WebKit can run it.
 */
export function auditInPage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const doc = document.documentElement;
  const all = Array.from(document.body ? document.body.querySelectorAll("*") : []);
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const cls = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "";
    const label = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 30);
    return `${el.tagName.toLowerCase()}${id}${cls}${label ? ` "${label}"` : ""}`;
  };
  const visible = (el, r) => {
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const clipsX = (el) => {
    for (let p = el.parentElement; p && p !== doc; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  const ownText = (el) => {
    let t = "";
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent;
    return t.trim();
  };
  const rgba = (str) => {
    const m = String(str || "").match(/[\d.]+/g);
    if (!m) return null;
    return [Number(m[0]), Number(m[1]), Number(m[2]), m[3] === undefined ? 1 : Number(m[3])];
  };
  const L = (c) => {
    const f = (v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05);
  const bgOf = (el) => {
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.backgroundImage && s.backgroundImage !== "none") return null;
      const c = rgba(s.backgroundColor);
      if (c && c[3] > 0.5) return c;
    }
    return [255, 255, 255, 1];
  };

  const overflowers = [];
  const clippedText = [];
  const truncatedText = [];
  const lowContrast = [];
  const blackBoxes = [];
  const clipAncestor = (el) => {
    for (let p = el.parentElement; p && p !== doc && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll") return null;
      if (ox === "hidden" || ox === "clip") return p;
    }
    return null;
  };
  const pageBg = bgOf(document.body || doc) || [255, 255, 255, 1];
  const lightPage = L(pageBg) > 0.6;
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const onScreen = r.bottom > 0 && r.top < vh * 2;
    if (overflowers.length < 4 && r.right > vw + 1 && r.left < vw && !clipsX(el)) overflowers.push(`${describe(el)} right=${Math.round(r.right)}`);
    const s = getComputedStyle(el);
    // Black boxes: near-black neutral panels on a light page (the dark-scheme leak).
    if (lightPage && blackBoxes.length < 4 && r.width >= 64 && r.height >= 40 && onScreen && !/^(IMG|VIDEO|CANVAS|SVG|PICTURE|IFRAME)$/.test(el.tagName.toUpperCase())) {
      const c = rgba(s.backgroundColor);
      if (c && c[3] > 0.8 && Math.max(c[0], c[1], c[2]) < 40 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 16) blackBoxes.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)} bg ${s.backgroundColor}`);
    }
    const text = ownText(el);
    if (text.length < 2 || !onScreen) continue;
    // Text contrast: WCAG AA 4.5:1, 3:1 for large text.
    if (lowContrast.length < 6 && !el.closest("[disabled],[aria-disabled=true]")) {
      const fg = rgba(s.color);
      const bg = bgOf(el);
      if (fg && bg && fg[3] > 0.3) {
        const size = parseFloat(s.fontSize);
        const bold = Number(s.fontWeight) >= 700;
        const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
        const blended = [0, 1, 2].map((k) => fg[k] * fg[3] + bg[k] * (1 - fg[3]));
        const cr = ratio(blended, bg);
        if (cr < need) lowContrast.push(`${describe(el)} ${Math.round(cr * 100) / 100}:1 (${s.color} on rgb(${bg.slice(0, 3).join(",")}))`);
      }
    }
    const label = el.matches("button,a,[role=button],[role=tab],h1,h2,h3,h4,label") || el.closest("button,a,[role=button],[role=tab]");
    if (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) {
      if (label && !el.getAttribute("title") && truncatedText.length < 4) truncatedText.push(`${describe(el)} shows ${el.clientWidth}/${el.scrollWidth}px`);
      continue;
    }
    if ((s.overflowX === "hidden" || s.overflowX === "clip") && el.scrollWidth > el.clientWidth + 2 && s.whiteSpace !== "normal") {
      if (clippedText.length < 4) clippedText.push(`${describe(el)} text ${el.scrollWidth}px in ${el.clientWidth}px`);
      continue;
    }
    const anc = clipAncestor(el);
    if (anc && clippedText.length < 4) {
      const ar = anc.getBoundingClientRect();
      if ((r.right > ar.right + 2 || r.left < ar.left - 2) && r.left < ar.right && r.right > ar.left) clippedText.push(`${describe(el)} runs ${Math.round(Math.max(r.right - ar.right, ar.left - r.left))}px past ${describe(anc).slice(0, 40)}`);
    }
  }
  const body = (document.body && document.body.innerText) || "";
  const errHit = body.match(/something went wrong|page not found|this page (?:isn.t|is not) available|we couldn.t find (?:that|this) page|\b404\b/i);
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
  if (document.body) document.body.appendChild(probe);
  const ps = getComputedStyle(probe);
  const safeTop = parseFloat(ps.paddingTop) || 0;
  const safeBottom = parseFloat(ps.paddingBottom) || 0;
  probe.remove();
  const theme = doc.getAttribute("data-theme") || (doc.classList.contains("dark") ? "dark" : doc.classList.contains("light") ? "light" : "");
  return {
    url: location.href,
    lang: doc.getAttribute("lang") || "",
    dir: doc.getAttribute("dir") || getComputedStyle(doc).direction,
    prefersDark: matchMedia("(prefers-color-scheme: dark)").matches,
    theme,
    pageBg: `rgb(${pageBg.slice(0, 3).join(",")})`,
    vw,
    vh,
    dpr: window.devicePixelRatio,
    rootFontPx: parseFloat(getComputedStyle(doc).fontSize),
    overflowPx: Math.max(0, doc.scrollWidth - vw),
    overflowers,
    clippedText,
    truncatedText,
    lowContrast,
    blackBoxes,
    safeTop,
    safeBottom,
    textLength: body.trim().length,
    errorText: errHit ? body.slice(Math.max(0, errHit.index - 30), errHit.index + 50).replace(/\s+/g, " ") : "",
    native: Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()),
    ua: navigator.userAgent,
  };
}
