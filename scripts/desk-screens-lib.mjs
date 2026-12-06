/**
 * Desk screens: the screen list, device matrix and in-page checks.
 *
 * Pure. No Playwright here, so `scripts/desk-screens.test.mjs` can load it with
 * no browser and no node_modules. The screen list is built from the app's own
 * nav tables (DESK_NAV, GOV_PAGES, PARENT_URL_TABS, the staff filter), plus the
 * tab bar and Menu entries that live only in JSX. The test parses those JSX
 * files and fails when a tab or menu row has no screen here.
 */
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESK_NAV, visibleDeskNav } from "../src/lib/desk-nav.ts";
import { GOV_PAGES } from "../src/lib/gov/desk.ts";
import { PARENT_URL_TABS } from "../src/lib/parent-tab.ts";
import { STAFF_GRANTS, STAFF_HIDDEN_ACCOUNT_SECTIONS } from "../src/lib/staff-permissions.ts";

const here = dirname(fileURLToPath(import.meta.url));

export const ROLES = ["guest", "parent", "daycare", "staff", "admin", "government"];

/** Fixture role each desk signs in as through /api/e2e-seed. Guest never signs in. */
export const SEED_ROLE = {
  guest: null,
  parent: "parent",
  daycare: "provider",
  staff: "staff",
  admin: "admin",
  government: "government",
};

/** Store families. Each one is a CI shard per desk for English and French. */
export const FAMILIES = ["apple-phone", "apple-tablet", "google", "samsung", "amazon", "huawei", "microsoft", "microsoft-snap"];

const IOS_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD_SAFARI = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = (model) => `Mozilla/5.0 (Linux; Android 14; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36`;
const ANDROID_TAB = (model) => `Mozilla/5.0 (Linux; Android 14; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`;
/** Edge on Windows. The Microsoft Store shell adds KidEaseStoreMicrosoft (STORE_TOKENS.microsoft). */
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

/**
 * Store shell tokens. Same tokens the native wrappers add (src/lib/native-entitlements.ts,
 * scripts/store-viewports.mjs STORE_UAS). The web build picks the store channel from them.
 */
export const STORE_TOKENS = {
  apple: "KidEaseNative",
  google: "KidEaseNative",
  samsung: "KidEaseNative KidEaseStoreSamsung",
  amazon: "KidEaseNative KidEaseStoreAmazon KidEaseNoGms KidEaseAmazonDevice",
  huawei: "KidEaseNative KidEaseStoreHuawei KidEaseNoGms",
  microsoft: "KidEaseStoreMicrosoft",
};

function device(id, label, family, store, width, height, dpr, ua, extra = {}) {
  const touch = extra.touch ?? store !== "microsoft";
  const mobile = store !== "microsoft" && touch && width < 1366;
  return { id, label, family, store, width, height, dpr, mobile, ua: `${ua} ${STORE_TOKENS[store]}`, ...extra, touch };
}

/**
 * Device matrix, one row per store device class. Sizes are CSS viewports, dpr is
 * the real device pixel ratio. Checks run at that ratio; screenshots are saved
 * at 1 CSS px per image px (JPEG) to keep the branch small.
 * iPhone Duo poses and insets come from scripts/store-viewports.mjs DUO_POSES (#1015).
 * Galaxy Z Flip cover screen (~260×512) is skipped: the app does not run on the cover.
 */
export const DEVICES = [
  device("iphone-se", "iPhone SE", "apple-phone", "apple", 375, 667, 2, IOS_SAFARI),
  device("iphone-15", "iPhone 15/16", "apple-phone", "apple", 393, 852, 3, IOS_SAFARI),
  device("iphone-15-pro-max", "iPhone 15/16 Pro Max", "apple-phone", "apple", 430, 932, 3, IOS_SAFARI),
  device("iphone-duo-inner-landscape", "iPhone Duo inner, two-pane", "apple-phone", "apple", 951, 669, 3, IOS_SAFARI, { safe: { top: 0, right: 84, bottom: 34, left: 0 } }),
  device("iphone-duo-inner-portrait", "iPhone Duo inner, portrait", "apple-phone", "apple", 669, 951, 3, IOS_SAFARI, { safe: { top: 24, right: 0, bottom: 20, left: 0 } }),
  device("iphone-15-text130", "iPhone 15, large text 1.3×", "apple-phone", "apple", 393, 852, 3, IOS_SAFARI, { textScale: 1.3 }),
  device("ipad-mini", "iPad mini", "apple-tablet", "apple", 744, 1133, 2, IPAD_SAFARI),
  device("ipad-air", "iPad Air", "apple-tablet", "apple", 820, 1180, 2, IPAD_SAFARI),
  device("ipad-pro-13", "iPad Pro 13", "apple-tablet", "apple", 1032, 1376, 2, IPAD_SAFARI),
  device("ipad-landscape", "iPad landscape", "apple-tablet", "apple", 1180, 820, 2, IPAD_SAFARI),
  device("pixel-8", "Pixel 7/8", "google", "google", 412, 915, 2.625, ANDROID("Pixel 8")),
  device("pixel-fold-folded", "Pixel Fold folded", "google", "google", 412, 915, 2.625, ANDROID("Pixel Fold")),
  device("pixel-fold-unfolded", "Pixel Fold unfolded", "google", "google", 840, 700, 2.625, ANDROID("Pixel Fold")),
  device("pixel-tablet", "Pixel Tablet", "google", "google", 1280, 800, 2, ANDROID_TAB("Pixel Tablet")),
  device("galaxy-s24", "Galaxy S24", "samsung", "samsung", 360, 780, 3, ANDROID("SM-S921B")),
  device("galaxy-s24-ultra", "Galaxy S24 Ultra", "samsung", "samsung", 384, 824, 3.75, ANDROID("SM-S928B")),
  device("galaxy-z-flip", "Galaxy Z Flip main", "samsung", "samsung", 412, 1000, 2.625, ANDROID("SM-F741B")),
  device("galaxy-z-fold-folded", "Galaxy Z Fold folded", "samsung", "samsung", 344, 882, 3, ANDROID("SM-F956B")),
  device("galaxy-z-fold-unfolded", "Galaxy Z Fold unfolded, two-pane", "samsung", "samsung", 673, 841, 2.625, ANDROID("SM-F956B")),
  device("galaxy-tab-s9", "Galaxy Tab S9", "samsung", "samsung", 800, 1280, 2, ANDROID_TAB("SM-X710")),
  device("galaxy-tab-s9-text130", "Galaxy Tab S9, large text 1.3×", "samsung", "samsung", 800, 1280, 2, ANDROID_TAB("SM-X710"), { textScale: 1.3 }),
  device("fire-7", "Fire 7", "amazon", "amazon", 600, 1024, 1, ANDROID_TAB("KFQUWI")),
  device("fire-hd-8", "Fire HD 8 portrait", "amazon", "amazon", 800, 1280, 1.5, ANDROID_TAB("KFRAWI")),
  device("fire-hd-8-landscape", "Fire HD 8 landscape", "amazon", "amazon", 1280, 800, 1.5, ANDROID_TAB("KFRAWI")),
  device("fire-hd-10", "Fire HD 10 portrait", "amazon", "amazon", 1200, 1920, 1.5, ANDROID_TAB("KFTRWI")),
  device("fire-hd-10-landscape", "Fire HD 10 landscape", "amazon", "amazon", 1920, 1200, 1.5, ANDROID_TAB("KFTRWI")),
  device("huawei-p60", "Huawei P60 / Mate", "huawei", "huawei", 360, 780, 3, `${ANDROID("LNA-AL00")} HarmonyOS EMUI`),
  device("huawei-matepad", "Huawei MatePad", "huawei", "huawei", 1280, 800, 2, `${ANDROID_TAB("BAH4-W09")} HarmonyOS EMUI`),
  device("win-1280", "Windows app 1280×800", "microsoft", "microsoft", 1280, 800, 1, WINDOWS),
  device("win-1366", "Windows app 1366×768", "microsoft", "microsoft", 1366, 768, 1, WINDOWS, { keyboard: true }),
  device("win-1536", "Windows app 1536×864 (1920 at 125%)", "microsoft", "microsoft", 1536, 864, 1.25, WINDOWS),
  device("win-2560-150", "Windows app 2560×1440 at 150% (1707×960)", "microsoft", "microsoft", 1707, 960, 1.5, WINDOWS),
  device("win-1920", "Windows app 1920×1080", "microsoft-snap", "microsoft", 1920, 1080, 1, WINDOWS),
  device("win-snap-1024", "Windows app snapped 1024×768", "microsoft-snap", "microsoft", 1024, 768, 1, WINDOWS),
  device("win-snap-500", "Windows app snapped 500×800", "microsoft-snap", "microsoft", 500, 800, 1, WINDOWS),
  device("surface-1368", "Surface Pro, touch 1368×912", "microsoft-snap", "microsoft", 1368, 912, 2, WINDOWS, { touch: true }),
];

/** Optional quick set for local runs: --devices=reduced. CI always runs every device. */
export const REDUCED_DEVICES = ["iphone-15", "galaxy-z-fold-unfolded", "ipad-air", "win-1280"];

export const THEMES = ["light", "dark"];

/** English and French run on every device in light and dark. */
export const FULL_LANGS = ["en", "fr"];
/** The other eight language packs (src/lib/i18n/*.json) run light only on the devices most likely to break, plus dark on the smallest phone. */
export const INTL_LANGS = ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"];
export const ALL_LANGS = [...FULL_LANGS, ...INTL_LANGS];
export const INTL_DEVICES = ["iphone-se", "galaxy-s24", "galaxy-z-fold-folded", "ipad-mini", "fire-hd-8", "win-1280"];
export const INTL_DARK_DEVICES = ["iphone-se"];
/** Contact sheet of every language on one phone. */
export const LANG_SHEET_DEVICE = "iphone-se";

/** BCP 47 tag and direction, kept in step with src/lib/languages.ts by the test. */
export const LANG_META = {
  en: { tag: "en-CA", rtl: false },
  fr: { tag: "fr-CA", rtl: false },
  zh: { tag: "zh-Hans-CA", rtl: false },
  yue: { tag: "zh-HK", rtl: false },
  pa: { tag: "pa-Guru-CA", rtl: false },
  es: { tag: "es-CA", rtl: false },
  ar: { tag: "ar", rtl: true },
  tl: { tag: "fil-CA", rtl: false },
  it: { tag: "it-CA", rtl: false },
  de: { tag: "de-CA", rtl: false },
};

/** Locale cookie and storage key the app reads (src/lib/locale-geo.ts LOCALE_COOKIE, native-boot.tsx). */
export const LOCALE_COOKIE = "kidease-locale";
/** Theme storage key (src/lib/theme.ts THEME_STORAGE_KEY). */
export const THEME_KEY = "kidease-theme";

/** Which (device, theme) pairs one language captures. */
export function runsForLang(lang, devices = DEVICES) {
  const out = [];
  for (const d of devices) {
    if (FULL_LANGS.includes(lang)) {
      for (const theme of THEMES) out.push({ device: d, theme });
    } else if (INTL_DEVICES.includes(d.id)) {
      out.push({ device: d, theme: "light" });
      if (INTL_DARK_DEVICES.includes(d.id)) out.push({ device: d, theme: "dark" });
    }
  }
  return out;
}

/**
 * CI shards: one per desk × store family for English + French, and one per
 * desk × extra language. Cross-desk checks are their own shard.
 */
/** Signed-in desks first, guest last, so the slowest-to-reach shards are the ones that matter most. */
export const PLAN_ORDER = ["parent", "daycare", "staff", "admin", "government", "guest"];

export function buildPlan({ roles = ROLES, langs = ALL_LANGS, devices = DEVICES } = {}) {
  roles = [...roles].sort((a, b) => PLAN_ORDER.indexOf(a) - PLAN_ORDER.indexOf(b));
  const shards = [];
  const full = langs.filter((l) => FULL_LANGS.includes(l));
  const intl = langs.filter((l) => INTL_LANGS.includes(l));
  for (const role of roles) {
    if (full.length) {
      for (const family of FAMILIES) {
        const ids = devices.filter((d) => d.family === family).map((d) => d.id);
        if (ids.length) shards.push({ id: `${role}-${family}-${full.join("")}`, role, langs: full.join(","), devices: ids.join(",") });
      }
    }
    for (const lang of intl) {
      const ids = devices.filter((d) => INTL_DEVICES.includes(d.id)).map((d) => d.id);
      if (ids.length) shards.push({ id: `${role}-intl-${lang}`, role, langs: lang, devices: ids.join(",") });
    }
  }
  return shards;
}

/** Escape every regex metacharacter, backslash included. */
export function escapeRegExp(text) {
  return String(text).replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
}

/** French route patterns from src/routes/fr.*.tsx, e.g. "fr.gov_.centres" -> /fr/gov/centres. */
export function frenchRoutePatterns(files = readdirSync(join(here, "..", "src", "routes"))) {
  return files
    .filter((f) => /^fr(\.|$)/.test(f) && /\.tsx$/.test(f))
    .map((f) => f.replace(/\.tsx$/, ""))
    .map((name) => {
      const parts = name.split(".").map((part) => part.replace(/_$/, ""));
      if (parts[parts.length - 1] === "index") parts.pop();
      const source = parts.map((part) => (part.startsWith("$") ? "[^/]+" : escapeRegExp(part))).join("/");
      return new RegExp(`^/${source}/?$`);
    });
}

let frPatterns = null;
/** Path for a screen in a language. French uses /fr routes where they exist; every pack also sets the locale cookie. */
export function localisedPath(path, lang, patterns) {
  if (lang !== "fr") return path;
  if (path === "/fr" || path.startsWith("/fr/") || path.startsWith("/fr?")) return path;
  const list = patterns ?? (frPatterns ??= frenchRoutePatterns());
  const url = new URL(path, "http://127.0.0.1");
  const fr = url.pathname === "/" ? "/fr" : `/fr${url.pathname}`;
  if (!list.some((re) => re.test(fr))) return path;
  return `${fr}${url.search}`;
}

/** Menu leaves from src/routes/menu.tsx menuValidateSearch. The test checks this list against the source. */
export const MENU_SCREENS = ["earnings", "insights", "payments", "blocked", "notifications", "account", "language", "appearance", "accessibility"];
/** Menu sections from src/routes/menu.tsx SECTIONS. */
export const MENU_SECTIONS = ["resources", "guides", "help", "legal"];
/** Provider desks the router accepts that have no DESK_NAV row (src/lib/desk-nav.ts PROVIDER_DESK_IDS). */
export const PROVIDER_EXTRA_DESKS = ["staff", "stories", "sites", "contracts"];
/** Live listing created by the provider showcase seed. */
export const LISTING_SLUG = "e2e-qa-centre";

const ALL_FLAGS = {
  centreLinked: true,
  curriculumPack: true,
  coparentLink: true,
  staffTimesheets: true,
  providerPayroll: true,
  providerBooks: true,
  centreTools: ["menus"],
  familyVault: true,
  careDesk: true,
  tourCalendar: true,
  providerInsights: true,
  leadTracker: true,
  liveSupport: true,
  topRated: true,
  subscriptionsEnabled: true,
};

export function hrefOf(item) {
  if (!item.href) return null;
  const query = item.search ? new URLSearchParams(item.search).toString() : "";
  return query ? `${item.href}?${query}` : item.href;
}

/** Readable, file-safe slug: "/provider?desk=today" -> "provider-desk-today". */
export function screenSlug(path) {
  const out = String(path)
    .replace(/^\/+/, "")
    .replace(/[?&=/]+/g, "-")
    .replace(/[^a-zA-Z0-9-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return out || "home";
}

function push(list, seen, path, source) {
  const key = normalizePath(path);
  if (seen.has(key)) return;
  seen.add(key);
  list.push({ path, slug: screenSlug(path), source });
}

/** Sorted query so "/a?x=1&y=2" and "/a?y=2&x=1" are one screen. */
export function normalizePath(path) {
  const url = new URL(path, "http://127.0.0.1");
  const params = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();
  return `${url.pathname}${query ? `?${query}` : ""}`;
}

function menuScreens(list, seen, screens) {
  push(list, seen, "/menu", "menu");
  for (const screen of screens) push(list, seen, `/menu?screen=${screen}`, "menu-screen");
}

function deskNavScreens(list, seen, items, fallback) {
  for (const item of items) {
    const href = hrefOf(item) ?? fallback(item);
    if (href) push(list, seen, href, `desk-nav:${item.id}`);
  }
}

/** Every main screen per desk. */
export function buildScreens() {
  const out = {};

  {
    const list = [];
    const seen = new Set();
    push(list, seen, "/", "guest");
    push(list, seen, "/search?q=Winnipeg", "guest");
    push(list, seen, `/daycare/${LISTING_SLUG}`, "guest-listing");
    push(list, seen, "/fr", "guest");
    push(list, seen, "/login", "tab-bar");
    push(list, seen, "/login?next=/parent?tab=saved", "tab-bar");
    push(list, seen, "/claim", "tab-bar");
    push(list, seen, "/help", "tab-bar");
    push(list, seen, "/menu", "menu");
    for (const section of MENU_SECTIONS) push(list, seen, `/menu?section=${section}`, "menu-section");
    out.guest = list;
  }

  {
    const list = [];
    const seen = new Set();
    push(list, seen, "/", "tab-bar");
    deskNavScreens(list, seen, DESK_NAV.parent, () => null);
    for (const tab of PARENT_URL_TABS) push(list, seen, `/parent?tab=${tab}`, "parent-tab");
    push(list, seen, "/parent", "parent-tab");
    push(list, seen, "/inbox?view=family", "tab-bar");
    menuScreens(list, seen, ["payments", "blocked", "notifications", "account", "language", "appearance", "accessibility"]);
    out.parent = list;
  }

  {
    const list = [];
    const seen = new Set();
    deskNavScreens(list, seen, DESK_NAV.daycare, () => null);
    for (const desk of PROVIDER_EXTRA_DESKS) push(list, seen, `/provider?desk=${desk}`, "provider-desk");
    push(list, seen, "/inbox?view=centre", "tab-bar");
    menuScreens(list, seen, MENU_SCREENS);
    out.daycare = list;
  }

  {
    const list = [];
    const seen = new Set();
    push(list, seen, "/provider?desk=today", "tab-bar");
    push(list, seen, "/provider?desk=care", "tab-bar");
    push(list, seen, "/inbox?view=centre", "tab-bar");
    const staffNav = visibleDeskNav("daycare", { ...ALL_FLAGS, centreOwner: false, centreRole: "staff", centreGrants: STAFF_GRANTS });
    deskNavScreens(
      list,
      seen,
      staffNav.filter((item) => !(STAFF_HIDDEN_ACCOUNT_SECTIONS).includes(item.search?.section ?? "")),
      () => null,
    );
    menuScreens(list, seen, ["blocked", "notifications", "account", "language", "appearance", "accessibility"]);
    out.staff = list;
  }

  {
    const list = [];
    const seen = new Set();
    push(list, seen, "/admin?tab=queue", "tab-bar");
    push(list, seen, "/admin?tab=queue&stat=waiting", "tab-bar");
    push(list, seen, "/admin?tab=daycares", "tab-bar");
    push(list, seen, "/admin?tab=people", "tab-bar");
    deskNavScreens(list, seen, DESK_NAV.admin, (item) => `/admin?tab=${item.id}`);
    menuScreens(list, seen, ["blocked", "notifications", "account", "language", "appearance", "accessibility"]);
    out.admin = list;
  }

  {
    const list = [];
    const seen = new Set();
    push(list, seen, "/gov", "tab-bar");
    for (const page of GOV_PAGES) push(list, seen, `/gov/${page.leaf}`, `gov-page:${page.leaf}`);
    menuScreens(list, seen, ["blocked", "notifications", "account", "language", "appearance", "accessibility"]);
    out.government = list;
  }

  return out;
}

export const SCREENS = buildScreens();

/** Never seed, screenshot or sign in anywhere but this machine. */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
export function assertLoopbackBase(base) {
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Error(`desk-screens: not a URL: ${base}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`desk-screens: only http(s), got ${url.protocol}`);
  if (!LOOPBACK.has(url.hostname)) {
    throw new Error(`desk-screens: refusing non-loopback host ${url.hostname}. The e2e seed only runs on a local preview.`);
  }
  return url;
}

/** URL for /api/e2e-seed. Throws for any non-loopback base before a request is made. */
export function seedUrl(base) {
  assertLoopbackBase(base);
  return new URL("/api/e2e-seed", base).href;
}

export function parseList(raw, all) {
  if (!raw) return all;
  const want = String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return all.filter((item) => want.includes(typeof item === "string" ? item : item.id) || want.includes(item.group));
}

/** Text that means the screen failed to render. */
export const ERROR_TEXT = /something went wrong|page not found|this page (?:isn.t|is not) available|we couldn.t find (?:that|this) page|\b404\b/i;

/**
 * Runs inside the page. No closures: Playwright serialises the function body.
 * Returns the automatic checks for one screen.
 */
export function auditInPage(opts) {
  const minTap = opts.minTap;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const doc = document.documentElement;
  const max = 8;
  const hiddenUp = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return true;
      if (p !== el && p.tagName === "DETAILS" && !p.open) {
        const summary = [...p.children].find((c) => c.tagName === "SUMMARY");
        if (!summary || !summary.contains(el)) return true;
      }
    }
    return false;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && !hiddenUp(el) && !el.closest("[inert],[aria-hidden=true]");
  };
  const name = (el) => {
    const label = (el.dataset && el.dataset.ke) || el.getAttribute("aria-label") || (el.textContent || "").trim() || el.tagName;
    return `${String(label).replace(/\s+/g, " ").slice(0, 50)} <${el.tagName.toLowerCase()}>`;
  };
  const clippedByScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(hidden|auto|scroll|clip)/.test(s.overflowX)) return true;
    }
    return false;
  };
  const positioned = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") return true;
    }
    return false;
  };
  const all = [...document.body.querySelectorAll("*")];
  const shown = all.filter((el) => !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "svg", "path"].includes(el.tagName) && visible(el));

  const horizontalOverflow = doc.scrollWidth > W + 1 ? { scrollWidth: doc.scrollWidth, viewport: W } : null;

  const outside = [];
  for (const el of shown) {
    if (outside.length >= max) break;
    if (el.children.length > 0 && !el.matches("a,button,input,select,textarea,img")) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > W + 1 || r.left < -1) && !clippedByScroller(el)) outside.push(`${name(el)} x=${Math.round(r.left)}..${Math.round(r.right)}`);
  }

  const clipped = [];
  for (const el of shown) {
    if (clipped.length >= max) break;
    const s = getComputedStyle(el);
    if (!/(hidden|clip)/.test(s.overflowX) && !/(hidden|clip)/.test(s.overflow)) continue;
    if (s.textOverflow === "ellipsis") continue;
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!ownText) continue;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) clipped.push(`${name(el)} ${el.scrollWidth}>${el.clientWidth}`);
  }

  const bars = shown.filter((el) => {
    const pos = getComputedStyle(el).position;
    if (pos !== "fixed" && pos !== "sticky") return false;
    const r = el.getBoundingClientRect();
    return r.width > 40 && r.height > 8 && r.height < H * 0.6;
  });
  const fixedOverlap = [];
  for (let i = 0; i < bars.length && fixedOverlap.length < max; i += 1) {
    for (let j = i + 1; j < bars.length && fixedOverlap.length < max; j += 1) {
      const a = bars[i];
      const b = bars[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 4 && h > 4) fixedOverlap.push(`${name(a)} × ${name(b)} (${Math.round(w)}×${Math.round(h)})`);
    }
  }

  const controls = shown.filter((el) => el.matches("a[href],button,[role=button],input:not([type=hidden]),select,summary,[role=tab],[role=menuitem]"));
  const smallTaps = [];
  let smallCount = 0;
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (r.width >= minTap && r.height >= minTap) continue;
    // Inline text links inside a sentence are exempt (WCAG 2.5.8 inline exception).
    if (el.tagName === "A" && getComputedStyle(el).display === "inline" && el.parentElement && (el.parentElement.textContent || "").trim().length > (el.textContent || "").trim().length + 8) continue;
    smallCount += 1;
    if (smallTaps.length < max) smallTaps.push(`${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }

  const emptyButtons = [];
  for (const el of controls) {
    if (emptyButtons.length >= max) break;
    if (!el.matches("a[href],button,[role=button]")) continue;
    const text = (el.textContent || "").trim();
    const labelled = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title");
    const img = el.querySelector("img[alt]:not([alt='']),svg title,[aria-label]");
    if (!text && !labelled && !img) emptyButtons.push(name(el));
  }

  const lines = String(document.body.innerText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);
  const counts = new Map();
  for (const l of lines) counts.set(l, (counts.get(l) || 0) + 1);
  const duplicateText = [...counts.entries()]
    .filter(([, n]) => n > 1)
    .slice(0, max)
    .map(([l, n]) => `${l.slice(0, 60)} ×${n}`);

  const bodyText = String(document.body.innerText || "");
  const errorTextMatch = bodyText.match(new RegExp(opts.errorText, "i"));

  // Inner scroll container: desk shells scroll <main> instead of the page.
  let inner = null;
  for (const el of shown) {
    const s = getComputedStyle(el);
    if (!/(auto|scroll)/.test(s.overflowY)) continue;
    const extra = el.scrollHeight - el.clientHeight;
    if (extra < 24 || el.clientHeight < H * 0.4) continue;
    if (!inner || extra > inner.extra) inner = { extra, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight, name: name(el) };
  }

  // ---- Language checks ----
  const lang = opts.lang || "en";
  const lineSet = new Set(lines);
  const rawKeys = [];
  for (const el of shown) {
    if (rawKeys.length >= max) break;
    for (const n of el.childNodes) {
      if (n.nodeType !== 3) continue;
      const t = n.textContent.trim();
      if (/^(?:copy\.)?[a-z]+(?:[A-Z][a-z0-9]+){1,}$/.test(t) || /^copy\.[\w.]+$/.test(t)) rawKeys.push(t);
    }
  }
  let englishLeak = [];
  if (lang !== "en" && Array.isArray(opts.enLines)) {
    const en = new Set(opts.enLines);
    // A sentence, not a name: at least two common English words. Daycare names and addresses stay out.
    const stop = /\b(?:the|you|your|a|an|to|for|near|and|of|in|with|is|are|on|this|that|from|by|we|our|can|will|not|no|or|at|it|be|has|have|was)\b/gi;
    englishLeak = [...lineSet].filter((l) => l.length >= 20 && en.has(l) && (l.match(stop) || []).length >= 2).slice(0, max);
  }
  // Tofu: a character that measures like the .notdef glyph has no font.
  const tofu = [];
  if (!["en", "fr", "es", "it", "de", "tl"].includes(lang)) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const font = getComputedStyle(document.body).font || "16px sans-serif";
    ctx.font = font;
    const notdef = [ctx.measureText("\u{10FFFD}").width, ctx.measureText("\u{E0FFF}").width];
    const chars = [...new Set([...String(document.body.innerText || "")].filter((c) => c.codePointAt(0) > 0x2fff))].slice(0, 400);
    for (const c of chars) {
      const w = ctx.measureText(c).width;
      if (notdef.includes(w) && w > 0) tofu.push(`U+${c.codePointAt(0).toString(16).toUpperCase()}`);
      if (tofu.length >= max) break;
    }
  }
  // Numbers, dates, money: compare the page with Intl for this locale.
  const localeFormat = [];
  if (lang !== "en" && opts.tag) {
    const sample = new Intl.NumberFormat(opts.tag, { style: "currency", currency: "CAD" }).format(1234.5);
    const symbolFirst = /^[^\d]/.test(sample.trim());
    const decimalComma = /\d,\d{2}\D*$/.test(sample);
    const money = bodyText.match(/(?:CA)?\$\s?\d[\d,.\u00a0\u202f ]*\d|\d[\d,.\u00a0\u202f ]*\s?\$/g) || [];
    for (const m of money.slice(0, 40)) {
      const first = m.trim().startsWith("$") || m.trim().startsWith("CA$");
      if (first !== symbolFirst) localeFormat.push(`money "${m.trim()}" expected like "${sample}"`);
      else if (decimalComma && /\d\.\d{2}\b/.test(m)) localeFormat.push(`decimal "${m.trim()}" expected like "${sample}"`);
      if (localeFormat.length >= max) break;
    }
    const months = bodyText.match(/\b(?:January|February|March|April|June|July|August|September|October|November|December|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.? \d{1,2})\b/g) || [];
    for (const m of months.slice(0, max - localeFormat.length)) localeFormat.push(`English date "${m}"`);
  }
  const langAttr = doc.getAttribute("lang") || "";
  const dirAttr = doc.getAttribute("dir") || getComputedStyle(doc).direction;
  const langChecks = {
    lang: langAttr,
    dir: dirAttr,
    langMismatch: opts.tag && langAttr && langAttr.toLowerCase() !== String(opts.tag).toLowerCase() ? `lang="${langAttr}" expected "${opts.tag}"` : null,
    rawKeys,
    englishLeak,
    tofu,
    localeFormat,
  };
  // ---- Right-to-left ----
  let rtl = null;
  if (opts.rtl) {
    const issues = { dir: null, tabOrder: null, unflippedIcons: [], textAlignLeft: [], notMirrored: [] };
    if (dirAttr !== "rtl" || getComputedStyle(document.body).direction !== "rtl") issues.dir = `dir=${dirAttr} body=${getComputedStyle(document.body).direction}`;
    const tabs = [...document.querySelectorAll("[data-ke='app-tab']")].filter(visible);
    if (tabs.length > 1) {
      const a = tabs[0].getBoundingClientRect();
      const b = tabs[tabs.length - 1].getBoundingClientRect();
      if (a.left < b.left) issues.tabOrder = `first tab at x=${Math.round(a.left)} is left of last at x=${Math.round(b.left)}`;
    }
    const icons = [...document.querySelectorAll("svg[class*='chevron-left'],svg[class*='chevron-right'],svg[class*='arrow-left'],svg[class*='arrow-right']")].filter(visible);
    for (const icon of icons) {
      if (issues.unflippedIcons.length >= max) break;
      let flipped = false;
      for (let p = icon, i = 0; p && i < 4; p = p.parentElement, i += 1) {
        const tr = getComputedStyle(p).transform;
        if (tr && tr !== "none" && /matrix\(-1/.test(tr)) flipped = true;
      }
      if (!flipped) {
        const host = icon.closest("a,button,[data-ke]");
        issues.unflippedIcons.push(`${String(icon.getAttribute("class") || "").match(/(chevron|arrow)-(left|right)/)?.[0]} in ${host ? name(host) : "page"}`);
      }
    }
    for (const el of shown) {
      if (issues.textAlignLeft.length >= max) break;
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 3);
      if (ownText && getComputedStyle(el).textAlign === "left") issues.textAlignLeft.push(name(el));
    }
    if (Array.isArray(opts.enMarks)) {
      const seenKe = new Map();
      for (const el of document.querySelectorAll("[data-ke]")) {
        const ke = el.dataset.ke;
        if (seenKe.has(ke) || !visible(el)) continue;
        seenKe.set(ke, el);
      }
      for (const mark of opts.enMarks) {
        if (issues.notMirrored.length >= max) break;
        const el = seenKe.get(mark.ke);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width > W * 0.8 || mark.w > W * 0.8) continue;
        const cx = r.left + r.width / 2;
        const want = W - mark.cx;
        if (Math.abs(cx - want) > 24 && Math.abs(cx - mark.cx) <= 24) issues.notMirrored.push(`${mark.ke} stays at x≈${Math.round(cx)} (mirror ${Math.round(want)})`);
      }
    }
    rtl = issues;
  }

  return {
    title: document.title,
    lang: langChecks,
    rtl,
    theme: doc.dataset.resolvedTheme || null,
    desk: doc.dataset.desk || null,
    docHeight: Math.max(doc.scrollHeight, document.body.scrollHeight),
    innerScroll: inner,
    checks: {
      horizontalOverflow,
      outsideViewport: outside,
      clippedText: clipped,
      fixedBarOverlap: fixedOverlap,
      smallTapTargets: { count: smallCount, sample: smallTaps },
      duplicateText,
      emptyButtons,
      errorText: errorTextMatch ? errorTextMatch[0] : null,
      positionedCount: shown.filter(positioned).length,
    },
  };
}

/**
 * Runs inside the page after each Tab press: what has focus and whether it shows a focus ring.
 * No closures: Playwright serialises the function body.
 */
export function focusInPage() {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { none: true };
  const s = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none");
  const label = ((el.dataset && el.dataset.ke) || el.getAttribute("aria-label") || (el.textContent || "").trim() || el.tagName).replace(/\s+/g, " ").slice(0, 40);
  return {
    id: `${el.tagName.toLowerCase()}|${label}|${Math.round(r.left)},${Math.round(r.top)}`,
    label: `${label} <${el.tagName.toLowerCase()}>`,
    ring: Boolean(ring),
    visible: r.width > 0 && r.height > 0,
    inHeader: Boolean(el.closest("header,[data-ke='desk-header'],[data-ke-shell] > header")),
    inNav: Boolean(el.closest("nav,[data-ke='app-tab-bar'],[data-ke='app-menu']")),
    inMain: Boolean(el.closest("main")),
  };
}

/** Keyboard verdict from the focus sequence of one Tab walk. */
export function keyboardVerdict(steps, focusables) {
  const real = steps.filter((s) => !s.none);
  const unique = new Set(real.map((s) => s.id));
  const tail = real.slice(-10).map((s) => s.id);
  const trap = focusables > 6 && real.length >= 12 && new Set(tail).size <= 2 && unique.size < Math.min(focusables, 8);
  return {
    tabs: steps.length,
    reached: unique.size,
    focusables,
    noRing: [...new Map(real.filter((s) => s.visible && !s.ring).map((s) => [s.id, s.label])).values()].slice(0, 8),
    hidden: [...new Map(real.filter((s) => !s.visible).map((s) => [s.id, s.label])).values()].slice(0, 8),
    header: real.some((s) => s.inHeader),
    nav: real.some((s) => s.inNav),
    // Content: anything past the header and nav. A missing <main> landmark is reported on its own.
    main: real.some((s) => s.inMain || (!s.inHeader && !s.inNav)),
    mainLandmark: real.some((s) => s.inMain),
    trap: trap ? tail.slice(0, 3) : null,
  };
}

/** Problem names for one screen record, for the summary. */
export function screenProblems(rec) {
  const c = rec.checks || {};
  const out = [];
  if (rec.error) out.push("capture-error");
  if (rec.status >= 400) out.push(`http-${rec.status}`);
  if (c.horizontalOverflow) out.push("horizontal-overflow");
  if (c.outsideViewport?.length) out.push("outside-viewport");
  if (c.clippedText?.length) out.push("clipped-text");
  if (c.fixedBarOverlap?.length) out.push("fixed-bar-overlap");
  if (c.smallTapTargets?.count) out.push("small-tap-targets");
  if (c.duplicateText?.length) out.push("duplicate-text");
  if (c.emptyButtons?.length) out.push("empty-buttons");
  if (c.errorText) out.push("error-text");
  if (rec.consoleErrors?.length) out.push("console-errors");
  if (rec.failedRequests?.length) out.push("failed-requests");
  if (rec.themeMismatch) out.push("theme-mismatch");
  const k = rec.keyboard;
  if (k) {
    if (k.noRing?.length) out.push("keyboard-no-focus-ring");
    if (k.trap) out.push("keyboard-trap");
    if (k.focusables > 3 && (!k.header || !k.main)) out.push("keyboard-skips-region");
    if (k.hidden?.length) out.push("keyboard-focus-hidden");
  }
  const l = rec.langChecks || {};
  if (l.langMismatch) out.push("lang-not-applied");
  if (l.rawKeys?.length) out.push("raw-copy-keys");
  if (l.englishLeak?.length) out.push("english-fallback");
  if (l.tofu?.length) out.push("tofu-glyphs");
  if (l.localeFormat?.length) out.push("locale-format");
  const r = rec.rtl;
  if (r) {
    if (r.dir) out.push("rtl-dir-missing");
    if (r.tabOrder) out.push("rtl-tab-order");
    if (r.unflippedIcons?.length) out.push("rtl-unflipped-icons");
    if (r.textAlignLeft?.length) out.push("rtl-text-align-left");
    if (r.notMirrored?.length) out.push("rtl-not-mirrored");
  }
  return out;
}

/** One-line detail for a problem, for summary.md. */
export function problemDetail(rec, problem) {
  const c = rec.checks || {};
  const l = rec.langChecks || {};
  const r = rec.rtl || {};
  const pick = {
    "capture-error": () => rec.error,
    "horizontal-overflow": () => `page ${c.horizontalOverflow?.scrollWidth}px wide`,
    "outside-viewport": () => c.outsideViewport?.[0],
    "clipped-text": () => c.clippedText?.[0],
    "fixed-bar-overlap": () => c.fixedBarOverlap?.[0],
    "small-tap-targets": () => `${c.smallTapTargets?.count}: ${c.smallTapTargets?.sample?.[0] ?? ""}`,
    "duplicate-text": () => c.duplicateText?.[0],
    "empty-buttons": () => c.emptyButtons?.[0],
    "error-text": () => c.errorText,
    "console-errors": () => rec.consoleErrors?.[0],
    "failed-requests": () => rec.failedRequests?.[0],
    "theme-mismatch": () => `resolved ${rec.themeSeen}`,
    "lang-not-applied": () => l.langMismatch,
    "raw-copy-keys": () => l.rawKeys?.slice(0, 3).join(", "),
    "english-fallback": () => l.englishLeak?.[0],
    "tofu-glyphs": () => l.tofu?.slice(0, 6).join(" "),
    "locale-format": () => l.localeFormat?.[0],
    "keyboard-no-focus-ring": () => rec.keyboard?.noRing?.slice(0, 3).join(", "),
    "keyboard-trap": () => `stuck on ${rec.keyboard?.trap?.join(" / ")}`,
    "keyboard-skips-region": () => `header ${rec.keyboard?.header ? "yes" : "no"}, main ${rec.keyboard?.main ? "yes" : "no"} after ${rec.keyboard?.tabs} tabs`,
    "keyboard-focus-hidden": () => rec.keyboard?.hidden?.slice(0, 3).join(", "),
    "rtl-dir-missing": () => r.dir,
    "rtl-tab-order": () => r.tabOrder,
    "rtl-unflipped-icons": () => r.unflippedIcons?.[0],
    "rtl-text-align-left": () => r.textAlignLeft?.[0],
    "rtl-not-mirrored": () => r.notMirrored?.[0],
  }[problem];
  const out = pick ? pick() : "";
  return String(out ?? "").replace(/\s+/g, " ").slice(0, 160);
}

/** Runs inside the page: English text lines and marker positions, the baseline for other languages. */
export function baselineInPage() {
  const W = window.innerWidth;
  const lines = [...new Set(String(document.body.innerText || "").split("\n").map((l) => l.trim()).filter((l) => l.length >= 12))];
  const marks = [];
  const seen = new Set();
  for (const el of document.querySelectorAll("[data-ke]")) {
    const ke = el.dataset.ke;
    if (seen.has(ke)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > window.innerHeight * 3) continue;
    seen.add(ke);
    marks.push({ ke, cx: r.left + r.width / 2, w: r.width });
    if (marks.length >= 200) break;
  }
  return { lines, marks, width: W };
}

/** Per role: problem -> number of screenshots that hit it. */
export function summarise(records) {
  const byRole = {};
  for (const rec of records) {
    const role = (byRole[rec.role] ??= { screens: 0, devices: {}, problems: {} });
    role.screens += 1;
    role.devices[rec.device] = (role.devices[rec.device] || 0) + 1;
    for (const p of screenProblems(rec)) role.problems[p] = (role.problems[p] || 0) + 1;
  }
  return byRole;
}
