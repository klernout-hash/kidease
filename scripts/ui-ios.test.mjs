import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { canReuseRootContext, ROOT_REUSE_MS } from "../src/lib/root-context-reuse.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

/** Runs the bundled offline page script with a fake DOM, fetch and clock. */
function offlinePage({ fetchOk, leftAt = 0 }) {
  const html = read("native-www/index.html");
  // Our own bundled page has exactly one inline script; slice it out by position.
  const open = "<" + "script>";
  const start = html.indexOf(open) + open.length;
  const script = html.slice(start, html.lastIndexOf("</" + "script>"));
  const els = {};
  const el = (id) =>
    (els[id] ||= {
      id,
      textContent: "",
      hidden: false,
      children: [],
      setAttribute() {},
      addEventListener() {},
      replaceChildren() { this.children = []; },
      appendChild(c) { this.children.push(c); },
    });
  const timers = [];
  let now = 1_000_000;
  const store = leftAt ? { "ke-offline-left": String(leftAt) } : {};
  const body = { className: "ke-checking" };
  const calls = { fetch: 0, replace: [] };
  const ctx = {
    navigator: { language: "fr-CA" },
    document: {
      body,
      documentElement: {},
      visibilityState: "visible",
      getElementById: el,
      createElement: () => el(`n${Math.random()}`),
      addEventListener() {},
    },
    window: { addEventListener() {} },
    location: { replace: (u) => calls.replace.push(u) },
    sessionStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    fetch: () => {
      calls.fetch += 1;
      return fetchOk ? Promise.resolve({ type: "opaque" }) : Promise.reject(new TypeError("Load failed"));
    },
    setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = () => {}; },
    Date: { now: () => now },
    Array, JSON, String, Math,
  };
  ctx.window.Capacitor = undefined;
  runInNewContext(script, ctx);
  return {
    body,
    calls,
    async advance(ms) {
      const until = now + ms;
      for (;;) {
        await new Promise((r) => setImmediate(r));
        const next = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers.splice(timers.indexOf(next), 1, { fn: () => {}, at: Infinity });
        now = next.at;
        next.fn();
      }
      now = until;
      await new Promise((r) => setImmediate(r));
    },
  };
}

test("item 8: offline page says 'on this device' in EN and FR, never phone", () => {
  const page = read("native-www/index.html");
  assert.equal(page, read("android/app/src/main/assets/offline/index.html"));
  assert.doesNotMatch(page, /this phone|ce téléphone/);
  assert.match(page, /Saved on this device/);
  assert.match(page, /Enregistré sur cet appareil/);
  assert.match(page, /saved on this device are still here/);
  assert.match(page, /enregistrés sur cet appareil/);
  const web = read("public/offline.html");
  assert.match(web, /saved on this device/);
  assert.match(web, /sur cet appareil/);
  assert.doesNotMatch(web, /phone|téléphone/);
});

test("item 8: cold start retries the site twice before it shows offline", async () => {
  const page = offlinePage({ fetchOk: false });
  assert.equal(page.body.className, "ke-checking");
  await page.advance(1000);
  assert.equal(page.body.className, "ke-checking", "still checking after the first failure");
  await page.advance(4000);
  assert.equal(page.body.className, "", "shown after the first try and two retries fail");
  assert.ok(page.calls.fetch >= 3);
  assert.deepEqual(page.calls.replace, []);
});

test("item 8: any answer from the site (even an HTTP error) reopens it instead", async () => {
  const page = offlinePage({ fetchOk: true });
  await page.advance(10);
  assert.deepEqual(page.calls.replace, ["https://www.kidease.ca/"]);
  assert.equal(page.body.className, "ke-checking");
});

test("item 8: a site that keeps failing cannot loop; the page shows", async () => {
  const page = offlinePage({ fetchOk: true, leftAt: 1_000_000 - 2000 });
  await page.advance(10);
  assert.equal(page.body.className, "");
});

test("item 8: the apps' own checks show the page at once, the PWA retries too", () => {
  const page = read("native-www/index.html");
  assert.match(page, /window\.keRenderSaved = function \(raw\) \{\s*renderSaved\(raw\);\s*reveal\(\);/);
  assert.match(page, /setTimeout\(function \(\) \{ if \(!leaving\) reveal\(\); \}, 12000\)/);
  const ios = read("ios/App/App/KidEaseBridgeViewController.swift");
  assert.match(ios, /private func confirmOffline\(attempt: Int = 0\)/);
  assert.match(ios, /attempt < 2/);
  assert.match(ios, /self\.confirmOffline\(\)\n/);
  assert.match(ios, /done\(response is HTTPURLResponse\)/);
  const sw = read("public/sw.js");
  assert.match(sw, /function fetchDocument\(request, tries\)/);
  assert.match(sw, /tries >= 2 \|\| !isNetworkFailure\(error\)/);
  assert.match(sw, /fetchDocument\(request, 0\)\.catch/);
});

test("item 2: a desk tab switch reuses the root context; reload, new path and URL signals do not", () => {
  const prev = { pathname: "/provider", search: "?desk=today", at: 1000, value: { ok: 1 } };
  assert.equal(canReuseRootContext(prev, "/provider", "?desk=calendar", 2000), true);
  assert.equal(canReuseRootContext(prev, "/provider", "?desk=today", 2000), false, "same URL = invalidate");
  assert.equal(canReuseRootContext(prev, "/inbox", "?desk=calendar", 2000), false);
  assert.equal(canReuseRootContext(prev, "/provider", "?desk=calendar&lang=fr", 2000), false);
  assert.equal(canReuseRootContext(prev, "/provider", "?ke_store=microsoft", 2000), false);
  assert.equal(canReuseRootContext(prev, "/provider", "?desk=calendar", 1000 + ROOT_REUSE_MS), false);
  assert.equal(canReuseRootContext(null, "/provider", "?desk=calendar", 2000), false);
  const rootFile = read("src/routes/__root.tsx");
  assert.match(rootFile, /if \(typeof window === "undefined"\) return loadRootContext\(location\);/);
  assert.match(rootFile, /value\.roleChrome\.degraded \? null/);
  assert.match(rootFile, /seedRootReuse\(loadedContext, loadedPath, loadedSearch\)/);
});

test("item 6: calendar day shows the date and a separate open-spot chip with a key", () => {
  const cal = read("src/components/host-calendar-desk.tsx");
  assert.match(cal, /data-ke="host-day-date"/);
  assert.match(cal, /data-ke="host-day-spots"/);
  assert.match(cal, /self-end truncate rounded/);
  assert.match(cal, /data-ke="host-day-spots-key"[\s\S]*?\{copy\.spotsCount\}/);
});

test("item 7: Compliance and funding heading has no extra inset in the phone menu", () => {
  const css = read("src/styles.css");
  const at = css.indexOf('.ke-phone-cats [data-ke="owner-compliance-menu"] > h2');
  assert.ok(at > 0);
  assert.match(css.slice(at, at + 80), /padding: 0;/);
  const clean = css.indexOf("Clean look. Every rule below");
  assert.ok(clean < 0 || at < clean);
});

test("item 11: hero eyebrow and Open spots use the same resolved place", () => {
  const home = read("src/routes/index.tsx");
  assert.match(home, /const spotsOrigin = originSource \? origin : boot\.origin;/);
  assert.match(home, /spotsCity \? t\("exploreEyebrowIn"\)\.replace\("\{city\}", spotsCity\) : t\("exploreEyebrow"\)/);
  assert.match(home, /placeLabel=\{spotsOrigin\.label\}/);
  assert.doesNotMatch(read("src/lib/copy-en.ts"), /Free for families in Manitoba/);
  assert.doesNotMatch(read("src/lib/copy-fr.ts"), /familles au Manitoba/);
  assert.match(read("src/lib/copy-en.ts"), /exploreEyebrowIn: "Free for families in \{city\}"/);
  assert.match(read("src/lib/copy-fr.ts"), /exploreEyebrowIn: "Gratuit pour les familles à \{city\}"/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    assert.match(pack.exploreEyebrowIn, /\{city\}/, lang);
  }
});
