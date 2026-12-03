import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ALL_LANGS,
  DEVICES,
  FAMILIES,
  INTL_DEVICES,
  INTL_LANGS,
  LANG_META,
  MENU_SCREENS,
  MENU_SECTIONS,
  PROVIDER_EXTRA_DESKS,
  REDUCED_DEVICES,
  ROLES,
  SCREENS,
  assertLoopbackBase,
  buildPlan,
  localisedPath,
  normalizePath,
  runsForLang,
  screenProblems,
  screenSlug,
  seedUrl,
} from "./desk-screens-lib.mjs";
import { guessLang, loadFlows, parseOutbound, validateFlows } from "./desk-flows.mjs";
import { keptFolders, validSha } from "./desk-screens-publish.mjs";
import { compactHits, groupProblems } from "./desk-screens-report.mjs";
import { DESK_NAV } from "../src/lib/desk-nav.ts";
import { GOV_PAGES } from "../src/lib/gov/desk.ts";
import { PARENT_URL_TABS } from "../src/lib/parent-tab.ts";
import { LANGUAGES, SHIPPED_LOCALES } from "../src/lib/languages.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

const keys = (role) => new Set(SCREENS[role].map((s) => normalizePath(s.path)));
const allKeys = new Set(ROLES.flatMap((r) => [...keys(r)]));
/** Does any screen of these roles carry this path and query pair? */
function covers(roles, pathname, param, value) {
  return roles.some((role) =>
    SCREENS[role].some((s) => {
      const u = new URL(s.path, "http://127.0.0.1");
      return (!pathname || u.pathname === pathname) && (!param || u.searchParams.get(param) === value);
    }),
  );
}
function hrefOf(item, fallback) {
  if (!item.href) return fallback(item);
  const q = item.search ? new URLSearchParams(item.search).toString() : "";
  return q ? `${item.href}?${q}` : item.href;
}

test("every DESK_NAV row has a screen on its desk", () => {
  for (const [desk, role, fallback] of [
    ["parent", "parent", () => null],
    ["daycare", "daycare", () => null],
    ["admin", "admin", (item) => `/admin?tab=${item.id}`],
  ]) {
    const have = keys(role);
    for (const item of DESK_NAV[desk]) {
      const href = hrefOf(item, fallback);
      if (!href) continue;
      assert.ok(have.has(normalizePath(href)), `${role} is missing ${desk} nav ${item.id} (${href})`);
    }
  }
});

test("every parent ?tab=, provider ?desk= and admin ?tab= value the router accepts is captured", () => {
  for (const tab of PARENT_URL_TABS) assert.ok(covers(["parent"], "/parent", "tab", tab), `parent tab ${tab}`);
  const navSrc = src("src/lib/desk-nav.ts");
  const ids = navSrc.match(/const PROVIDER_DESK_IDS[^=]*=\s*\[([\s\S]*?)\];/)[1].match(/"([a-z-]+)"/g).map((s) => s.slice(1, -1));
  assert.ok(ids.length > 20);
  for (const desk of ids) assert.ok(covers(["daycare"], "/provider", "desk", desk), `provider desk ${desk}`);
  for (const desk of PROVIDER_EXTRA_DESKS) assert.ok(ids.includes(desk), `PROVIDER_EXTRA_DESKS ${desk} is not a real desk`);
  const adminTabs = src("src/lib/account-notify.ts").match(/ADMIN_DESK_TABS = \[([\s\S]*?)\]/)[1].match(/"([a-z-]+)"/g).map((s) => s.slice(1, -1));
  for (const tab of adminTabs) assert.ok(covers(["admin"], "/admin", "tab", tab), `admin tab ${tab}`);
});

test("every government page is captured on the government desk", () => {
  for (const page of GOV_PAGES) assert.ok(keys("government").has(`/gov/${page.leaf}`), `gov ${page.leaf}`);
  assert.ok(keys("government").has("/gov"));
  const bar = src("src/components/app-tab-bar.tsx");
  for (const [, leaf] of bar.matchAll(/"\/gov\/([a-z-]+)"/g)) assert.ok(keys("government").has(`/gov/${leaf}`), `tab bar gov ${leaf}`);
});

test("every tab bar and Menu row in the JSX has a screen", () => {
  const files = ["src/components/app-tab-bar.tsx", "src/components/app-menu-screen.tsx"];
  let pairs = 0;
  for (const file of files) {
    for (const [, body] of src(file).matchAll(/search=\{\{([^}]*)\}\}/g)) {
      for (const [, key, value] of body.matchAll(/(desk|tab|view|screen|section|stat)\s*:\s*"([a-z-]+)"/g)) {
        pairs += 1;
        assert.ok(covers(ROLES, null, key, value), `${file}: no screen with ${key}=${value}`);
      }
    }
  }
  assert.ok(pairs > 25, `parsed only ${pairs} tab/menu entries`);
  // Staff tab bar: Today, My room, Messages, Me.
  for (const [k, v] of [["desk", "today"], ["desk", "care"], ["view", "centre"]]) assert.ok(covers(["staff"], null, k, v), `staff ${k}=${v}`);
  assert.ok(keys("staff").has("/menu"));
  // Guest tab bar: Explore, Saved (sign-in), Messages (sign-in), Profile (Menu). The other pages hang off Profile.
  for (const p of ["/", "/claim", "/help", "/login"]) assert.ok(keys("guest").has(p), `guest ${p}`);
});

test("Menu screens and sections match src/routes/menu.tsx", () => {
  const menu = src("src/routes/menu.tsx");
  const screens = [...menu.match(/const screen = ([^;]*);/)[1].matchAll(/s\.screen === "([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(screens)].sort(), [...MENU_SCREENS].sort());
  const sections = menu.match(/const SECTIONS = \[([^\]]*)\]/)[1].match(/"([a-z-]+)"/g).map((s) => s.slice(1, -1));
  assert.deepEqual(sections.sort(), [...MENU_SECTIONS].sort());
  for (const s of MENU_SCREENS) assert.ok(allKeys.has(`/menu?screen=${s}`), `menu screen ${s}`);
  for (const s of MENU_SECTIONS) assert.ok(allKeys.has(`/menu?section=${s}`), `menu section ${s}`);
  for (const role of ROLES) assert.ok(keys(role).has("/menu"), `${role} /menu`);
});

test("guest screens include home, search, a listing, French, and sign-in", () => {
  for (const p of ["/", "/search?q=Winnipeg", "/fr", "/login"]) assert.ok(keys("guest").has(normalizePath(p)), p);
  assert.ok(SCREENS.guest.some((s) => s.path.startsWith("/daycare/")));
  for (const role of ["parent"]) assert.ok(keys(role).has("/inbox?view=family"));
  for (const role of ["daycare", "staff"]) assert.ok(keys(role).has("/inbox?view=centre"));
});

test("slugs are unique per desk and file safe", () => {
  for (const role of ROLES) {
    const slugs = SCREENS[role].map((s) => s.slug);
    assert.equal(new Set(slugs).size, slugs.length, `${role} has duplicate slugs`);
    for (const slug of slugs) assert.match(slug, /^[a-z0-9-]+$/);
  }
  assert.equal(screenSlug("/provider?desk=today"), "provider-desk-today");
  assert.equal(screenSlug("/"), "home");
});

test("refuses non-loopback hosts before any seed request", () => {
  for (const bad of ["https://kidease.ca", "https://kidease.vercel.app", "http://10.0.0.5:8081", "https://127.0.0.1.nip.io", "file:///etc/passwd"]) {
    assert.throws(() => assertLoopbackBase(bad), /refusing|only http/);
    assert.throws(() => seedUrl(bad), /refusing|only http/);
  }
  assert.equal(seedUrl("http://127.0.0.1:8081"), "http://127.0.0.1:8081/api/e2e-seed");
  assert.equal(seedUrl("http://localhost:4173/"), "http://localhost:4173/api/e2e-seed");
  const run = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(root, "scripts/desk-screens.mjs"), "--base=https://kidease.ca", "--role=guest"], { encoding: "utf8", env: { ...process.env, DESK_SCREENS_BASE: "" } });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /refusing non-loopback host kidease\.ca/);
  const env = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(root, "scripts/desk-screens.mjs"), "--role=cross"], { encoding: "utf8", env: { ...process.env, DESK_SCREENS_BASE: "https://preview.vercel.app" } });
  assert.notEqual(env.status, 0);
  assert.match(env.stderr, /refusing non-loopback/);
});

test("device matrix covers the six stores and every device sits in one family", () => {
  const stores = new Set(DEVICES.map((d) => d.store));
  for (const s of ["apple", "google", "samsung", "amazon", "huawei", "microsoft"]) assert.ok(stores.has(s), s);
  for (const d of DEVICES) {
    assert.ok(FAMILIES.includes(d.family), `${d.id} family`);
    assert.ok(d.width > 0 && d.height > 0 && d.dpr >= 1, d.id);
  }
  assert.equal(new Set(DEVICES.map((d) => d.id)).size, DEVICES.length);
  for (const id of [...REDUCED_DEVICES, ...INTL_DEVICES]) assert.ok(DEVICES.some((d) => d.id === id), id);
  const want = { "iphone-se": [375, 667], "galaxy-z-fold-folded": [344, 882], "galaxy-z-fold-unfolded": [673, 841], "galaxy-s24": [360, 780], "win-snap-500": [500, 800] };
  for (const [id, [w, h]] of Object.entries(want)) {
    const d = DEVICES.find((x) => x.id === id);
    assert.deepEqual([d.width, d.height], [w, h], id);
  }
  assert.ok(DEVICES.filter((d) => d.textScale === 1.3).length >= 2);
  assert.ok(DEVICES.find((d) => d.store === "huawei").ua.includes("KidEaseNoGms"));
});

test("languages match the app: ten shipped, eight packs, Arabic right-to-left", () => {
  assert.deepEqual([...ALL_LANGS].sort(), [...SHIPPED_LOCALES].sort());
  const packs = readdirSync(join(root, "src/lib/i18n")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  assert.deepEqual([...INTL_LANGS].sort(), packs.sort());
  // Registered-but-pending languages (main's Indian-language list) are not captured yet.
  for (const lang of LANGUAGES.filter((item) => SHIPPED_LOCALES.includes(item.code))) {
    assert.equal(LANG_META[lang.code].tag, lang.bcp47, lang.code);
    assert.equal(LANG_META[lang.code].rtl, Boolean(lang.rtl), lang.code);
  }
  // English and French: every device, both themes. Others: six devices light, dark on the smallest phone.
  assert.equal(runsForLang("en").length, DEVICES.length * 2);
  assert.equal(runsForLang("fr").length, DEVICES.length * 2);
  assert.equal(runsForLang("ar").length, INTL_DEVICES.length + 1);
  assert.equal(localisedPath("/gov/centres", "fr"), "/fr/gov/centres");
  assert.equal(localisedPath("/provider?desk=today", "fr"), "/fr/provider?desk=today");
  assert.equal(localisedPath("/", "fr"), "/fr");
  assert.equal(localisedPath("/admin-ranking", "fr"), "/admin-ranking");
  assert.equal(localisedPath("/gov/centres", "de"), "/gov/centres");
});

test("CI plan shards every desk by store family for EN+FR and by language for the rest", () => {
  const plan = buildPlan();
  const ids = new Set(plan.map((s) => s.id));
  assert.equal(ids.size, plan.length);
  for (const role of ROLES) {
    for (const family of FAMILIES) assert.ok(ids.has(`${role}-${family}-enfr`), `${role}-${family}`);
    for (const lang of INTL_LANGS) assert.ok(ids.has(`${role}-intl-${lang}`), `${role}-${lang}`);
  }
  assert.ok(plan.length <= 256, "GitHub matrix limit");
  const covered = new Set(plan.filter((s) => s.langs === "en,fr").flatMap((s) => s.devices.split(",")));
  assert.equal(covered.size, DEVICES.length);
});

test("screen problems include language and RTL checks", () => {
  const rec = {
    checks: { horizontalOverflow: { scrollWidth: 400 }, smallTapTargets: { count: 0 } },
    langChecks: { langMismatch: "x", rawKeys: ["deskNavToday"], englishLeak: ["Find a daycare near you today"], tofu: ["U+0A2A"], localeFormat: ["money"] },
    rtl: { dir: "dir=ltr", tabOrder: "x", unflippedIcons: ["a"], textAlignLeft: [], notMirrored: ["b"] },
  };
  const p = screenProblems(rec);
  for (const name of ["horizontal-overflow", "lang-not-applied", "raw-copy-keys", "english-fallback", "tofu-glyphs", "locale-format", "rtl-dir-missing", "rtl-tab-order", "rtl-unflipped-icons", "rtl-not-mirrored"]) assert.ok(p.includes(name), name);
  assert.ok(!p.includes("rtl-text-align-left"));
});

test("desk-flows.json is a valid table and rejects bad rows", () => {
  const doc = validateFlows(loadFlows());
  assert.ok(doc.flows.length >= 6);
  for (const id of ["tour-request", "message-reply", "open-spots", "staff-checkin", "claim-review", "gov-counts"]) assert.ok(doc.flows.some((f) => f.id === id), id);
  assert.ok(doc.flows.some((f) => f.observers.some((o) => o.alert?.markRead)), "a flow checks mark read");
  assert.ok(doc.flows.some((f) => f.observers.some((o) => o.outbound?.sms === "held" && o.outbound?.push === "held")));
  for (const f of doc.flows) for (const o of f.observers) for (const step of [...(f.action.steps ?? []), ...(o.ui ?? []).flatMap((u) => u.steps ?? [])]) {
    if (step.goto) assert.ok(step.goto.startsWith("/"), "flows only open preview paths");
  }
  assert.throws(() => validateFlows({ flows: [{ id: "Bad Id", actor: "nobody", action: { type: "x" }, observers: [] }] }), /kebab-case[\s\S]*actor[\s\S]*action.type[\s\S]*observers/);
  assert.throws(() => validateFlows({ flows: [{ id: "a", feature: "f", actor: "parent", action: { type: "steps", steps: [{ goto: "https://kidease.ca" }] }, observers: [{ desk: "guest", alert: { bell: "increment" } }] }] }), /goto must be a path[\s\S]*guest has no alerts/);
});

test("outbound capture reads mail, SMS and push log lines without sending", () => {
  const out = parseOutbound([
    "[kidease-mail] e2e-parent@kidease.test Nouveau message de E2E Centre reply_to hello@kidease.ca",
    "[kidease-sms] admin_sms_unconfigured",
    "[kidease-outbound] blocked { channel: 'sms', reason: 'kill_switch' }",
    "unrelated",
  ]);
  assert.equal(out.email.length, 1);
  assert.equal(out.email[0].to, "e2e-parent@kidease.test");
  assert.equal(out.sms.length, 0);
  assert.equal(out.blocked.length, 1);
  assert.equal(guessLang(out.email[0].line), "fr");
  assert.equal(guessLang("New message from E2E Centre"), "en");
});

test("publish keeps the newest runs and never drops a run still pushing", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const plan = keptFolders({
    current: "eeeeeee",
    runs: ["ddddddd", "ccccccc", "bbbbbbb", "aaaaaaa"],
    folders: ["aaaaaaa", "bbbbbbb", "ccccccc", "ddddddd", "fffffff", "0000000", "latest", "README.md", "runs.txt"],
    keep: 3,
    startedAt: { fffffff: "2026-12-01T11:00:00Z", "0000000": "2026-11-30T01:00:00Z" },
    now,
  });
  // fffffff is still pushing shards; 0000000 started a day ago and never finished.
  assert.deepEqual(plan.keep.sort(), ["ccccccc", "ddddddd", "eeeeeee", "fffffff"]);
  assert.deepEqual(plan.runs, ["eeeeeee", "ddddddd", "ccccccc"]);
  assert.throws(() => validSha("../main"));
  assert.equal(validSha("abc1234"), "abc1234");
});

test("summary groups failures by desk, screen and device", () => {
  const grouped = groupProblems([
    { role: "parent", slug: "inbox-view-family", device: "iphone-se", lang: "en", theme: "light", problems: ["clipped-text"], details: { "clipped-text": "x" } },
    { role: "parent", slug: "inbox-view-family", device: "iphone-se", lang: "fr", theme: "dark", problems: ["clipped-text"], details: {} },
  ]);
  assert.equal(grouped.parent["inbox-view-family"]["clipped-text"].length, 2);
  assert.equal(compactHits(grouped.parent["inbox-view-family"]["clipped-text"]), "iphone-se (en light, fr dark)");
});

test("desk-screens workflow pins actions, scopes write access, and stays on loopback", () => {
  const wf = src(".github/workflows/desk-screens.yml");
  for (const [, ref] of wf.matchAll(/uses:\s*([^\s#]+)/g)) {
    if (ref.startsWith("./")) continue;
    assert.match(ref, /@[0-9a-f]{40}$/, `${ref} is not pinned to a commit`);
  }
  assert.match(wf, /^permissions:\s*\n\s+contents: read/m);
  assert.ok(!/secrets\.(?!GITHUB_TOKEN)/.test(wf), "no secrets beyond GITHUB_TOKEN");
  assert.ok(!/kidease\.ca|vercel\.app/.test(wf.replace(/#.*$/gm, "")), "no production or Vercel host");
  assert.match(wf, /desk-screens-publish\.mjs shard/);
  assert.match(wf, /desk-screens-publish\.mjs final/);
  assert.match(wf, /continue-on-error: true/);
});

test("compare spec for PR #1215 lists every requested screen and width", async () => {
  const spec = JSON.parse(src("scripts/desk-screens-compare/ui-1215.json"));
  const has = (role, path, width, id) => spec.screens.some((s) => s.role === role && s.path === path && s.widths.includes(width) && (!id || s.id === id));
  for (const w of [390, 834, 1280, 1440, 1920]) for (const p of ["/", "/fr"]) assert.ok(has("guest", p, w), `guest ${p} ${w}`);
  for (const w of [390, 1280]) assert.ok(has("guest", "/", w, "search-overlay"));
  for (const w of [390, 834, 1280]) assert.ok(has("guest", "/search?q=Winnipeg", w));
  assert.ok(has("guest", "/search?q=Winnipeg", 390, "search-map"));
  assert.ok(has("parent", "/inbox?view=family", 960, "inbox-family-thread"));
  for (const [p, w] of [["/provider?desk=employees", 1280], ["/provider?desk=screening", 1280], ["/provider?desk=tours", 1280], ["/provider?desk=requests", 1280], ["/inbox?view=centre", 960], ["/menu", 390], ["/provider?desk=listings", 834]]) assert.ok(has("daycare", p, w), `daycare ${p} ${w}`);
  for (const w of [390, 1280]) {
    assert.ok(has("admin", "/admin?tab=queue", w));
    assert.ok(has("government", "/gov", w));
    assert.ok(has("government", "/menu", w));
  }
  assert.deepEqual(spec.themes, ["light", "dark"]);
  const { pairRecords } = await import("./desk-screens-compare.mjs");
  const pairs = pairRecords([{ role: "guest", id: "home", width: 390, theme: "light" }], [{ role: "guest", id: "home", width: 390, theme: "light" }, { role: "guest", id: "fr", width: 390, theme: "dark" }]);
  assert.equal(pairs.length, 2);
  assert.equal(pairs.find((p) => p.key === "guest/fr/390-dark").before, null);
  const { compareSummary } = await import("./desk-screens-compare.mjs");
  const sum = compareSummary([{ key: "k", before: { role: "daycare", ttcMs: 1000 }, after: { role: "daycare", ttcMs: 4000, skeletonAtCapture: 1 } }]);
  assert.equal(sum.slower.length, 1);
  assert.equal(sum.stuckAfter.length, 1);
  const { validPrefix, KEEP_ALWAYS } = await import("./desk-screens-publish.mjs");
  assert.equal(validPrefix("compare/ui-1215/2865dfc"), "compare/ui-1215/2865dfc");
  assert.throws(() => validPrefix("compare/../main"));
  assert.throws(() => validPrefix("latest"));
  assert.ok(KEEP_ALWAYS.includes("compare"));
  assert.ok(KEEP_ALWAYS.includes("android"), "Android emulator results (#1227) survive the final squash");
  assert.ok(KEEP_ALWAYS.includes("ios"), "iOS simulator results (#1249) survive the final squash");
  assert.ok(KEEP_ALWAYS.includes("langs"), "Language matrix runs (langs/<sha>/) survive the final squash");
});

test("Windows pass: window sizes, 150% scale, snapped, Surface touch, Edge + Store UA, keyboard walk", async () => {
  const win = DEVICES.filter((d) => d.store === "microsoft");
  const size = (id) => {
    const d = win.find((x) => x.id === id);
    return [d.width, d.height, d.dpr, d.touch];
  };
  assert.deepEqual(size("win-1366"), [1366, 768, 1, false]);
  assert.deepEqual(size("win-1536"), [1536, 864, 1.25, false]);
  assert.deepEqual(size("win-1920"), [1920, 1080, 1, false]);
  assert.deepEqual(size("win-2560-150"), [1707, 960, 1.5, false]);
  assert.deepEqual(size("win-snap-1024"), [1024, 768, 1, false]);
  assert.deepEqual(size("surface-1368"), [1368, 912, 2, true]);
  for (const d of win) {
    assert.match(d.ua, /Edg\/\d+/);
    assert.match(d.ua, /KidEaseStoreMicrosoft/);
  }
  assert.equal(win.filter((d) => d.keyboard).length, 1);
  const { keyboardVerdict } = await import("./desk-screens-lib.mjs");
  const step = (id, extra = {}) => ({ id, label: id, ring: true, visible: true, inHeader: false, inNav: false, inMain: true, ...extra });
  const ok = keyboardVerdict([step("logo", { inHeader: true }), step("a"), step("b"), step("tab", { inNav: true })], 4);
  assert.equal(ok.trap, null);
  assert.deepEqual(ok.noRing, []);
  assert.ok(ok.header && ok.nav && ok.main);
  const trapped = keyboardVerdict([step("h", { inHeader: true }), ...Array.from({ length: 14 }, (_, i) => step(i % 2 ? "x" : "y"))], 20);
  assert.ok(trapped.trap);
  const noRing = keyboardVerdict([step("h", { inHeader: true, ring: false })], 3);
  assert.deepEqual(noRing.noRing, ["h"]);
  assert.ok(screenProblems({ keyboard: trapped }).includes("keyboard-trap"));
  assert.ok(screenProblems({ keyboard: noRing }).includes("keyboard-no-focus-ring"));
});

test("French route patterns escape every regex metacharacter", async () => {
  const { escapeRegExp, frenchRoutePatterns } = await import("./desk-screens-lib.mjs");
  assert.equal(escapeRegExp("a\\b-c.d"), "a\\\\b\\-c\\.d");
  const [re] = frenchRoutePatterns(["fr.a+b.tsx"]);
  assert.ok(re.test("/fr/a+b"));
  assert.ok(!re.test("/fr/aab"));
});
