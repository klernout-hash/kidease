/**
 * Language matrix: every shipped locale × every desk route, at 390 and 1280 px.
 *
 * Pure. No Playwright here, so `scripts/lang-matrix.test.mjs` loads it with no
 * browser. The locale list is SHIPPED_LOCALES from src/lib/languages.ts, so a
 * language that ships is checked with no change here. Routes come from
 * e2e/lang-matrix.routes.json: a new feature adds its desk route there
 * (docs/qa/feature-language-matrix.md).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { en } from "../src/lib/copy-en.ts";
import { LANGUAGES, SHIPPED_LOCALES } from "../src/lib/languages.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..");
export const ROUTES_FILE = join(ROOT, "e2e", "lang-matrix.routes.json");
export const ALLOWLIST_DIR = join(ROOT, "scripts", "i18n-allowlist");

/** The six desks. A route's `desk` must be one of these. */
export const DESKS = ["guest", "parent", "daycare", "staff", "admin", "government"];

/** Fixture role each desk signs in as through /api/e2e-seed (loopback only). Guest never signs in. */
export const SEED_ROLE = { guest: null, parent: "parent", daycare: "provider", staff: "staff", admin: "admin", government: "government" };

/** Seed bodies, the same showcase data scripts/desk-screens.mjs uses. */
export const SEED_BODY = {
  provider: { role: "provider", showcase: true, activity: true, unlockHome: true },
  parent: { role: "parent", showcase: true, unlockHome: true, activity: true },
  staff: { role: "staff", showcase: true },
  admin: { role: "admin", showcase: true },
  government: { role: "government", showcase: true },
};

/** Phone and desktop. */
export const VIEWPORTS = [
  { id: "390", width: 390, height: 844, mobile: true, dpr: 2 },
  { id: "1280", width: 1280, height: 800, mobile: false, dpr: 1 },
];

/** Locales whose UI script is Latin: the "English-looking text" heuristic is off for them. */
export const LATIN_LOCALES = new Set(["en", "fr", "es", "it", "de", "tl"]);

/** Shipped locales, straight from the app. Never a hardcoded list. */
export function shippedLocales() {
  return [...SHIPPED_LOCALES];
}

/** `<html lang>` and direction the app must apply for a locale (src/lib/languages.ts). */
export function localeExpectation(code) {
  const meta = LANGUAGES.find((l) => l.code === code);
  if (!meta) throw new Error(`lang-matrix: ${code} is not in LANGUAGES`);
  return { code, tag: meta.bcp47, dir: meta.rtl ? "rtl" : "ltr", native: meta.native, latin: LATIN_LOCALES.has(code) };
}

/**
 * Sample glyphs for the tofu check: the letters of the language's own name
 * (the picker label), so every script is probed even when a screen shows
 * little text.
 */
export function sampleGlyphs(code) {
  const { native } = localeExpectation(code);
  return [...new Set([...native].filter((c) => /\p{L}/u.test(c) && c.codePointAt(0) > 0x24f))];
}

export function readRoutes(file = ROUTES_FILE) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return validateRoutes(raw.routes ?? raw);
}

/** Throws on a malformed routes table. Returns the routes. */
export function validateRoutes(routes) {
  if (!Array.isArray(routes) || routes.length === 0) throw new Error("lang-matrix: routes must be a non-empty array");
  const ids = new Set();
  for (const r of routes) {
    const where = `route ${JSON.stringify(r?.id ?? r)}`;
    if (!r || typeof r !== "object") throw new Error(`${where}: not an object`);
    if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(String(r.id))) throw new Error(`${where}: id must be kebab-case`);
    if (ids.has(r.id)) throw new Error(`${where}: duplicate id`);
    ids.add(r.id);
    if (!DESKS.includes(r.desk)) throw new Error(`${where}: desk must be one of ${DESKS.join(", ")}`);
    if (typeof r.path !== "string" || !r.path.startsWith("/") || r.path.startsWith("//")) throw new Error(`${where}: path must start with /`);
    if (/[?&]lang=/.test(r.path)) throw new Error(`${where}: do not put lang= in the path; the matrix adds it`);
    if (typeof r.feature !== "string" || !r.feature.trim()) throw new Error(`${where}: feature is required`);
    if (r.ready !== undefined && typeof r.ready !== "string") throw new Error(`${where}: ready must be a CSS selector string`);
    if (r.allowEnglish !== undefined && (!Array.isArray(r.allowEnglish) || r.allowEnglish.some((s) => typeof s !== "string"))) {
      throw new Error(`${where}: allowEnglish must be an array of strings (regex sources)`);
    }
    for (const re of r.allowEnglish ?? []) new RegExp(re);
  }
  return routes;
}

/** `/search?q=x` + zh -> `/search?q=x&lang=zh`. */
export function withLang(path, code) {
  const url = new URL(path, "http://127.0.0.1");
  url.searchParams.set("lang", code);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * CI shards. One locale per shard while there are few; once there are more
 * locales than `maxShards`, locales are packed so the shard count stays flat
 * (32 locales at 12 shards -> 3 locales a shard). Order follows SHIPPED_LOCALES.
 */
export function buildPlan({ locales = shippedLocales(), maxShards = 12 } = {}) {
  const n = Math.max(1, Math.min(maxShards, locales.length));
  const per = Math.ceil(locales.length / n);
  const shards = [];
  for (let i = 0; i < locales.length; i += per) {
    const group = locales.slice(i, i + per);
    shards.push({ id: group.join("-"), locales: group.join(",") });
  }
  return shards;
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
/** Never seed, sign in or screenshot anywhere but this machine. */
export function assertLoopbackBase(base) {
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Error(`lang-matrix: not a URL: ${base}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`lang-matrix: only http(s), got ${url.protocol}`);
  if (!LOOPBACK.has(url.hostname)) throw new Error(`lang-matrix: refusing non-loopback host ${url.hostname}. The e2e seed only runs on a local preview.`);
  return url;
}

export function isLoopbackUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "about:") return true;
    return LOOPBACK.has(u.hostname);
  } catch {
    return false;
  }
}

/* ---------- Packs and the English allowlist ---------- */

export function loadPackSync(code) {
  if (code === "en") return en;
  const file = join(ROOT, "src", "lib", "i18n", `${code}.json`);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

export async function loadPack(code) {
  if (code === "fr") return (await import("../src/lib/copy-fr.ts")).fr;
  return loadPackSync(code);
}

/** Brand, unit and format terms that may stay English in every language (scripts/i18n-allowlist/_global.json). */
export function globalAllow() {
  const raw = JSON.parse(readFileSync(join(ALLOWLIST_DIR, "_global.json"), "utf8"));
  const values = new Set(raw.values ?? []);
  const patterns = (raw.patterns ?? []).map((p) => new RegExp(p, "u"));
  return { values, patterns, test: (v) => values.has(v) || patterns.some((re) => re.test(v)) };
}

/**
 * Per-locale keys allowed to equal English (scripts/i18n-allowlist/<code>.json):
 * `same` = reviewed, the word really is the same in this language (de "Name");
 * `todo` = not translated yet. Both pass the unit check; on screen a `todo`
 * string is reported as `untranslated`. Each maps key -> English value.
 */
export function localeAllow(code) {
  const file = join(ALLOWLIST_DIR, `${code}.json`);
  if (!existsSync(file)) return { same: {}, todo: {} };
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return { same: raw.same ?? {}, todo: raw.todo ?? {} };
}

export const PLACEHOLDER = /\{[a-zA-Z_][a-zA-Z0-9_]*\}/g;
export function placeholders(value) {
  return [...String(value).matchAll(PLACEHOLDER)].map((m) => m[0]).sort();
}

/** A value that is English text worth comparing: has a Latin word. */
export function hasLatinWord(value) {
  return /[A-Za-z]{2}/.test(String(value));
}

/** Keys whose value in `pack` is the same as English (case and spaces as is), ignoring global terms. */
export function identicalKeys(pack, enPack = en, allow = globalAllow()) {
  return Object.keys(enPack).filter((k) => typeof enPack[k] === "string" && pack?.[k] === enPack[k] && hasLatinWord(enPack[k]) && !allow.test(enPack[k]));
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * English strings to look for on a `code` page, from copy-en:
 * - exact/templates: values the pack translates differently. On screen they
 *   mean the page rendered English copy (`english-leak`).
 * - untranslated/untranslatedTemplates: values the pack still keeps in English
 *   and nobody has marked `same` (`untranslated`).
 * Global brand/unit terms are never reported. Templates become anchored regex
 * sources ({x} -> .+?).
 */
export function englishIndex(code, pack, enPack = en, allow = globalAllow(), local = localeAllow(code)) {
  const exact = new Set();
  const templates = new Set();
  const untranslated = new Set();
  const untranslatedTemplates = new Set();
  const keys = Object.keys(enPack);
  if (code === "en" || !pack) return { exact: [], templates: [], untranslated: [], untranslatedTemplates: [], keys };
  for (const [key, value] of Object.entries(enPack)) {
    if (typeof value !== "string" || !hasLatinWord(value) || allow.test(value)) continue;
    if (key in local.same) continue;
    const v = value.replace(/\s+/g, " ").trim();
    const literal = v.replace(PLACEHOLDER, "").replace(/[^A-Za-z]/g, "");
    if (literal.length < 3) continue;
    const same = pack[key] === value;
    if (/\{[a-zA-Z_]/.test(v)) {
      if (literal.length < 8) continue; // "{n} km": too little text to tell apart
      (same ? untranslatedTemplates : templates).add(`^${v.split(PLACEHOLDER).map(escapeRe).join(".+?")}$`);
    } else {
      (same ? untranslated : exact).add(v);
    }
  }
  // An English string that another key keeps as itself in this locale is not a rendering leak.
  for (const value of Object.values(pack)) {
    if (typeof value === "string") exact.delete(value.replace(/\s+/g, " ").trim());
  }
  for (const [key, value] of Object.entries(local.same)) {
    void key;
    untranslated.delete(String(value).replace(/\s+/g, " ").trim());
  }
  return { exact: [...exact], templates: [...templates], untranslated: [...untranslated], untranslatedTemplates: [...untranslatedTemplates], keys };
}

/* ---------- In the page ---------- */

/** Loading placeholders: DeskSkeleton/PageSkeleton use .ke-skel; Tailwind pulses and aria-busy too. */
export const SKELETON_SELECTOR = ".ke-skel,[class*='animate-pulse'],[data-ke*='skeleton'],[aria-busy='true']";

/** Text that means the screen failed to render. */
export const ERROR_TEXT = "something went wrong|page not found|this page (?:isn.t|is not) available|we couldn.t find (?:that|this) page";

/**
 * Runs inside the page. No closures: Playwright serialises the function body.
 * opts: { tag, dir, latin, keys, exact, templates, allowEnglish, samples, errorText, max }
 */
export function auditInPage(opts) {
  const max = opts.max || 8;
  const W = window.innerWidth;
  const doc = document.documentElement;
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const visible = (el) => {
    if (!el || el.closest("[aria-hidden=true],[inert],template,noscript")) return false;
    if (typeof el.checkVisibility === "function" && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const label = (el) => `${norm(el.getAttribute("aria-label") || el.textContent || el.tagName).slice(0, 50)} <${el.tagName.toLowerCase()}>`;

  // Visible strings: text nodes, short element texts (React splits "Hi {name}" into nodes), and UI attributes.
  const strings = new Map();
  const add = (s, where) => {
    const t = norm(s);
    if (t && !strings.has(t)) strings.set(t, where);
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const owners = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
    if (!norm(n.textContent) || !visible(el)) continue;
    add(n.textContent, el);
    owners.add(el);
  }
  for (const el of owners) {
    const t = norm(el.innerText);
    if (t.length <= 300) add(t, el);
  }
  for (const el of document.querySelectorAll("[placeholder],[aria-label],[title],img[alt],input[type=submit][value],input[type=button][value]")) {
    if (!visible(el)) continue;
    for (const a of ["placeholder", "aria-label", "title", "alt"]) if (el.getAttribute(a)) add(el.getAttribute(a), el);
    if (el.matches("input[type=submit],input[type=button]")) add(el.value, el);
  }
  add(document.title, doc);

  const keys = new Set(opts.keys || []);
  const exact = new Set(opts.exact || []);
  const templates = (opts.templates || []).map((s) => new RegExp(s));
  const untranslated = new Set(opts.untranslated || []);
  const untranslatedTemplates = (opts.untranslatedTemplates || []).map((s) => new RegExp(s));
  const allowEnglish = (opts.allowEnglish || []).map((s) => new RegExp(s));
  const untranslatedHits = [];
  const rawKeys = [];
  const placeholderHits = [];
  const englishLeak = [];
  const englishLike = [];
  const stop = /\b(?:the|you|your|to|for|and|of|in|with|is|are|on|this|that|from|we|our|can|will|not|or|at|be|has|have|no)\b/gi;
  for (const [t] of strings) {
    // A copy-en key, a key-shaped token from another copy module (two or more humps), or copy.x.
    if ((keys.has(t) && /^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/.test(t)) || /^[a-z]+(?:[A-Z][a-z0-9]+){2,}$/.test(t) || /^copy\.[\w.]+$/.test(t)) {
      if (rawKeys.length < max) rawKeys.push(t);
    }
    const ph = t.match(/\{[a-zA-Z_][a-zA-Z0-9_]*\}/);
    if (ph && placeholderHits.length < max) placeholderHits.push(`${ph[0]} in "${t.slice(0, 60)}"`);
    if (allowEnglish.some((re) => re.test(t))) continue;
    if (exact.size || templates.length) {
      if (exact.has(t) || (t.length <= 300 && templates.some((re) => re.test(t)))) {
        if (englishLeak.length < max && !englishLeak.includes(t)) englishLeak.push(t.slice(0, 120));
        continue;
      }
    }
    if (untranslated.has(t) || (t.length <= 300 && untranslatedTemplates.some((re) => re.test(t)))) {
      if (untranslatedHits.length < max && !untranslatedHits.includes(t)) untranslatedHits.push(t.slice(0, 120));
      continue;
    }
    if (!opts.latin) {
      for (const run of t.match(/[A-Za-z][A-Za-z'’,.-]*(?: [A-Za-z][A-Za-z'’,.-]*){2,}/g) || []) {
        if ((run.match(stop) || []).length >= 2 && englishLike.length < max) englishLike.push(run.slice(0, 100));
      }
    }
  }

  // Overflow.
  const horizontalOverflow = doc.scrollWidth > W + 1 ? `page ${doc.scrollWidth}px wide in a ${W}px viewport` : null;

  // Clipped text in buttons, tabs and links: scrollWidth > clientWidth on the control or a text box inside it.
  const clipped = [];
  const ellipsized = [];
  const controls = [...document.querySelectorAll("button,a[href],[role=tab],[role=button],[role=menuitem],[role=option],summary,label,select,input[type=submit],input[type=button]")].filter(visible);
  const seenBox = new Set();
  for (const ctl of controls) {
    const boxes = [ctl, ...ctl.querySelectorAll("*")].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && norm(n.textContent)));
    for (const el of boxes) {
      if (seenBox.has(el) || !visible(el)) continue;
      seenBox.add(el);
      if (el.clientWidth <= 0 || el.scrollWidth <= el.clientWidth + 1) continue;
      const s = getComputedStyle(el);
      const item = `${label(ctl)} ${el.scrollWidth}>${el.clientWidth}`;
      if (s.textOverflow === "ellipsis") {
        if (ellipsized.length < max) ellipsized.push(item);
      } else if (clipped.length < max) clipped.push(item);
    }
  }

  // Tofu: a letter whose bitmap equals the missing-glyph box in the page font.
  const tofu = [];
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const canvas = document.createElement("canvas");
  canvas.width = 40;
  canvas.height = 40;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const paint = (c) => {
    ctx.clearRect(0, 0, 40, 40);
    ctx.font = `28px ${font}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#000";
    ctx.fillText(c, 4, 20);
    const data = ctx.getImageData(0, 0, 40, 40).data;
    let h = 0;
    let ink = 0;
    for (let i = 3; i < data.length; i += 4) {
      h = (h * 31 + data[i]) | 0;
      if (data[i]) ink += 1;
    }
    return { h, ink, w: Math.round(ctx.measureText(c).width * 10) };
  };
  const notdef = [paint("\u{10FFFD}"), paint("͸"), paint("￿")];
  const isTofu = (c) => {
    const p = paint(c);
    // Some fonts draw .notdef as an empty advance, so a blank letter counts too.
    if (p.ink === 0 && p.w > 0) return true;
    return notdef.some((n) => (n.ink > 0 || n.w > 0) && n.h === p.h && n.w === p.w);
  };
  const letters = new Set(opts.samples || []);
  for (const [t] of strings) for (const c of t) if (c.codePointAt(0) > 0x24f && /\p{L}/u.test(c)) letters.add(c);
  let probed = 0;
  for (const c of letters) {
    if (probed++ > 600) break;
    if (isTofu(c)) {
      tofu.push(`${c} U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
      if (tofu.length >= max) break;
    }
  }

  const bodyText = norm(document.body.innerText);
  const errorText = bodyText.match(new RegExp(opts.errorText, "i"));
  const langAttr = doc.getAttribute("lang") || "";
  const dirAttr = doc.getAttribute("dir") || "ltr";
  const bodyDir = getComputedStyle(document.body).direction;
  return {
    title: document.title,
    lang: langAttr,
    dir: dirAttr,
    langMismatch: langAttr.toLowerCase() !== String(opts.tag).toLowerCase() ? `lang="${langAttr}", expected "${opts.tag}"` : null,
    dirMismatch: dirAttr !== opts.dir || bodyDir !== opts.dir ? `dir="${dirAttr}" (body ${bodyDir}), expected "${opts.dir}"` : null,
    rawKeys,
    placeholders: placeholderHits,
    englishLeak,
    untranslated: untranslatedHits,
    englishLike,
    horizontalOverflow,
    clipped,
    ellipsized,
    tofu,
    glyphsProbed: Math.min(probed, letters.size),
    errorText: errorText ? errorText[0] : null,
    textLength: bodyText.length,
    docHeight: Math.max(doc.scrollHeight, document.body.scrollHeight),
  };
}

/* ---------- Results ---------- */

/** Problems that make a cell fail (and, with LANG_MATRIX_BLOCKING=1, the job). */
export const ISSUE_NAMES = [
  "capture-error",
  "http-error",
  "error-text",
  "still-loading",
  "lang-mismatch",
  "dir-mismatch",
  "english-leak",
  "untranslated",
  "raw-key",
  "placeholder",
  "horizontal-overflow",
  "clipped-text",
  "tofu",
  "console-errors",
];
/** Shown in the index, never a failure. */
export const NOTE_NAMES = ["ellipsized", "english-like"];

export function recordProblems(rec) {
  const a = rec.audit || {};
  const issues = [];
  const notes = [];
  if (rec.error) issues.push("capture-error");
  if (rec.status >= 400) issues.push("http-error");
  if (a.errorText) issues.push("error-text");
  if (rec.skeletonStuck || (a.textLength !== undefined && a.textLength < 20)) issues.push("still-loading");
  if (a.langMismatch) issues.push("lang-mismatch");
  if (a.dirMismatch) issues.push("dir-mismatch");
  if (a.englishLeak?.length) issues.push("english-leak");
  if (a.untranslated?.length) issues.push("untranslated");
  if (a.rawKeys?.length) issues.push("raw-key");
  if (a.placeholders?.length) issues.push("placeholder");
  if (a.horizontalOverflow) issues.push("horizontal-overflow");
  if (a.clipped?.length) issues.push("clipped-text");
  if (a.tofu?.length) issues.push("tofu");
  if (rec.consoleErrors?.length) issues.push("console-errors");
  if (a.ellipsized?.length) notes.push("ellipsized");
  if (a.englishLike?.length) notes.push("english-like");
  return { issues, notes };
}

export function problemDetail(rec, name) {
  const a = rec.audit || {};
  const pick = {
    "capture-error": () => rec.error,
    "http-error": () => `HTTP ${rec.status}`,
    "error-text": () => a.errorText,
    "still-loading": () => (rec.skeletonStuck ? `skeleton still visible after ${rec.ttcMs} ms` : `only ${a.textLength} characters of text`),
    "lang-mismatch": () => a.langMismatch,
    "dir-mismatch": () => a.dirMismatch,
    "english-leak": () => a.englishLeak?.slice(0, 3).join(" · "),
    untranslated: () => a.untranslated?.slice(0, 3).join(" · "),
    "raw-key": () => a.rawKeys?.slice(0, 4).join(", "),
    placeholder: () => a.placeholders?.[0],
    "horizontal-overflow": () => a.horizontalOverflow,
    "clipped-text": () => a.clipped?.[0],
    tofu: () => a.tofu?.slice(0, 6).join(" "),
    "console-errors": () => rec.consoleErrors?.[0],
    ellipsized: () => a.ellipsized?.[0],
    "english-like": () => a.englishLike?.[0],
  }[name];
  return String((pick && pick()) ?? "")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .slice(0, 180);
}

/**
 * Merge shard records into the locale × route grid.
 * Returns { locales, routes, cells: { [locale]: { [routeId]: { issues, notes, viewports } } }, totals }.
 */
export function buildIndex(records, { routes, locales }) {
  const cells = {};
  const totals = { cells: 0, pass: 0, fail: 0, missing: 0, issues: {}, notes: {} };
  for (const code of locales) {
    cells[code] = {};
    for (const r of routes) cells[code][r.id] = { issues: [], notes: [], viewports: {}, missing: true };
  }
  for (const rec of records) {
    const cell = cells[rec.locale]?.[rec.route];
    if (!cell) continue;
    const { issues, notes } = recordProblems(rec);
    cell.missing = false;
    cell.viewports[rec.viewport] = {
      issues,
      notes,
      shot: rec.shot || null,
      details: Object.fromEntries([...issues, ...notes].map((p) => [p, problemDetail(rec, p)])),
      ttcMs: rec.ttcMs ?? null,
    };
    for (const p of issues) if (!cell.issues.includes(p)) cell.issues.push(p);
    for (const p of notes) if (!cell.notes.includes(p)) cell.notes.push(p);
  }
  for (const code of locales) {
    for (const r of routes) {
      const cell = cells[code][r.id];
      totals.cells += 1;
      if (cell.missing) totals.missing += 1;
      else if (cell.issues.length) totals.fail += 1;
      else totals.pass += 1;
      for (const p of cell.issues) totals.issues[p] = (totals.issues[p] || 0) + 1;
      for (const p of cell.notes) totals.notes[p] = (totals.notes[p] || 0) + 1;
    }
  }
  return { locales, routes: routes.map((r) => ({ id: r.id, desk: r.desk, path: r.path, feature: r.feature })), cells, totals };
}

/** Markdown: summary line, the locale × desk table, then every issue with its detail. */
export function indexMarkdown(index, { sha = "local", blocking = false } = {}) {
  const { totals, routes, locales, cells } = index;
  const lines = [];
  lines.push(`# Language matrix ${sha}`);
  lines.push("");
  lines.push(
    `${locales.length} locales × ${routes.length} desk routes × ${VIEWPORTS.map((v) => `${v.width}px`).join(" + ")}. ` +
      `**${totals.pass} pass, ${totals.fail} with issues${totals.missing ? `, ${totals.missing} not run` : ""}** of ${totals.cells} cells. ` +
      `${blocking ? "Blocking." : "Report-only (set LANG_MATRIX_BLOCKING=1 to block)."}`,
  );
  if (Object.keys(totals.issues).length) {
    lines.push("");
    lines.push(`Issues: ${Object.entries(totals.issues).map(([k, n]) => `${k} ${n}`).join(", ")}.`);
  }
  if (Object.keys(totals.notes).length) lines.push(`Notes (not failures): ${Object.entries(totals.notes).map(([k, n]) => `${k} ${n}`).join(", ")}.`);
  lines.push("");
  lines.push(`| locale | ${routes.map((r) => `${r.desk}<br>${r.id.replace(`${r.desk}-`, "")}`).join(" | ")} |`);
  lines.push(`| --- | ${routes.map(() => "---").join(" | ")} |`);
  for (const code of locales) {
    const row = routes.map((r) => {
      const c = cells[code][r.id];
      if (c.missing) return "not run";
      const shots = VIEWPORTS.map((v) => c.viewports[v.id]?.shot && `[${v.id}](${c.viewports[v.id].shot})`).filter(Boolean).join(" ");
      return `${c.issues.length ? `**${c.issues.join(", ")}**` : "pass"}${shots ? ` ${shots}` : ""}`;
    });
    lines.push(`| ${code} | ${row.join(" | ")} |`);
  }
  const detail = [];
  for (const code of locales) {
    for (const r of routes) {
      const c = cells[code][r.id];
      for (const [vp, v] of Object.entries(c.viewports)) {
        for (const p of v.issues) detail.push(`| ${code} | ${r.id} | ${vp} | ${p} | ${v.details[p] || ""} |`);
      }
    }
  }
  if (detail.length) {
    lines.push("");
    lines.push("## Issues");
    lines.push("");
    lines.push("| locale | route | width | issue | detail |");
    lines.push("| --- | --- | --- | --- | --- |");
    lines.push(...detail.slice(0, 2000));
    if (detail.length > 2000) lines.push(`| … | | | | ${detail.length - 2000} more in index.json |`);
  }
  lines.push("");
  lines.push("Checks and how to add a route: docs/qa/feature-language-matrix.md.");
  return `${lines.join("\n")}\n`;
}

/** The verdict. Report-only unless blocking. */
export function verdict(index, { blocking = false } = {}) {
  const failing = index.totals.fail + index.totals.missing;
  return { failing, exitCode: blocking && failing > 0 ? 1 : 0 };
}
