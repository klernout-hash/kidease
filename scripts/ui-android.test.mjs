import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { oldWebViewGuardScript, WEBVIEW_PLAY_URL } from "../src/lib/old-webview-guard.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const copy = { title: "Please update Android System WebView", body: "KidEase needs a newer WebView.", action: "Update in the Play Store" };

function fakeDocument() {
  const nodes = [];
  const make = (tag) => ({
    tag,
    style: {},
    attrs: {},
    children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(child) { this.children.push(child); if (this === body) nodes.push(child); return child; },
  });
  const body = make("body");
  return {
    nodes,
    readyState: "complete",
    body,
    documentElement: make("html"),
    getElementById: (id) => nodes.find((n) => n.id === id) || null,
    createElement: make,
    createTextNode: (text) => ({ text }),
    addEventListener() {},
  };
}

test("an engine that cannot parse the bundle gets the WebView update screen", () => {
  const document = fakeDocument();
  runInNewContext(oldWebViewGuardScript(copy), { document, window: { navigator: {} }, navigator: { userAgent: "Mozilla/5.0 (Linux; Android 9) Chrome/69.0.3497.100 Mobile Safari/537.36" } });
  const screen = document.nodes.find((n) => n.id === "ke-old-webview");
  assert.ok(screen, "update screen shown");
  const [h, p, a] = screen.children;
  assert.equal(h.children[0].text, copy.title);
  assert.equal(p.children[0].text, copy.body);
  assert.equal(a.href, WEBVIEW_PLAY_URL);
  assert.equal(a.children[0].text, copy.action);
});

test("a modern engine never sees the update screen", () => {
  const document = fakeDocument();
  runInNewContext(oldWebViewGuardScript(copy), { document, window: { navigator: {} }, navigator: { userAgent: "Chrome/124.0" } });
  assert.equal(document.nodes.length, 0);
});

test("a CSP that blocks eval on a modern engine never triggers the update screen", () => {
  const document = fakeDocument();
  const CspFunction = function () { const err = new Error("Refused to evaluate a string as JavaScript"); err.name = "EvalError"; throw err; };
  runInNewContext(oldWebViewGuardScript(copy), { document, Function: CspFunction, window: { navigator: {} }, navigator: { userAgent: "Mozilla/5.0 Chrome/131.0 Safari/537.36" } });
  assert.equal(document.nodes.length, 0);
});

test("Android 9's WebView 69 is caught from the user agent even when eval is blocked", () => {
  const document = fakeDocument();
  const CspFunction = function () { const err = new Error("Refused"); err.name = "EvalError"; throw err; };
  runInNewContext(oldWebViewGuardScript(copy), { document, Function: CspFunction, window: { navigator: {} }, navigator: { userAgent: "Mozilla/5.0 (Linux; Android 9; wv) Chrome/69.0.3497.100 Mobile Safari/537.36" } });
  assert.ok(document.nodes.find((n) => n.id === "ke-old-webview"));
});

test("the guard is ES5 and runs first in <head>, with copy in every pack", () => {
  const script = oldWebViewGuardScript(copy);
  // Only the tested string uses ?. — the script itself must parse on ES5.
  assert.doesNotThrow(() => new Function(script));
  // No eval at runtime (the CSP would refuse it and log a violation on every page).
  assert.doesNotMatch(script, /new Function|eval\(/);
  assert.doesNotMatch(script, /=>|`|\?\.|\blet\b|\bconst\b/);
  const rootTsx = read("src/routes/__root.tsx");
  assert.ok(rootTsx.indexOf("oldWebViewGuardScript(") < rootTsx.indexOf('src="/legacy-boot.js'));
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    for (const key of ["webviewUpdateTitle", "webviewUpdateBody", "webviewUpdateAction", "parentFindCareFor", "parentHelloName"]) {
      assert.equal(typeof pack[key], "string", `${lang} ${key}`);
    }
    assert.match(pack.parentFindCareFor, /\{name\}/, lang);
  }
  assert.notEqual(JSON.parse(read("src/lib/i18n/ar.json")).parentFindCareFor, "Find care {name} will love.");
});

test("Android fixes stay wired", () => {
  // 1. Status bar icons follow the theme, repainted after the bridge starts.
  const boot = read("src/components/theme-boot.tsx");
  assert.match(boot, /\[400, 1500\]\.map/);
  assert.match(boot, /visibilitychange/);
  // Capacitor's Style.Light is dark icons (for a light page). Light app = Style.Light.
  assert.match(read("src/lib/native.ts"), /style: dark \? Style\.Dark : Style\.Light/);
  assert.match(read("capacitor.config.ts"), /StatusBar: \{[\s\S]*?style: "LIGHT"/);
  assert.match(read("android/app/src/main/res/values/styles.xml"), /<item name="android:windowLightStatusBar">true<\/item>/);
  // System dark mode must not put a dark window behind the dark status icons (Android 15 edge-to-edge).
  assert.match(read("android/app/src/main/res/values/styles.xml"), /<item name="android:windowBackground">#F6F8FD<\/item>/);
  // 2. The tab bar hides while typing with the keyboard up (Android resize too).
  const keyboard = read("src/components/keyboard-inset.tsx");
  assert.match(keyboard, /markKeyboard\(nativeOpen \|\| \(typing\(\) && \(gap > 120 \|\| baseline\.height - now > 150\)\)\)/);
  // 3. Legacy CSS no longer slips a node between React's head tags.
  assert.match(read("public/legacy-boot.js"), /\(document\.head \|\| document\.documentElement\)\.appendChild\(style\)/);
  assert.doesNotMatch(read("public/legacy-boot.js"), /insertBefore\(style, link\.nextSibling\)/);
  // 5. Names are bidi-isolated in the parent headings.
  for (const file of ["src/components/parent-home.tsx", "src/components/parent-explore-hello.tsx"]) {
    const text = read(file);
    assert.match(text, /<bdi>\{name\}<\/bdi>/, file);
    assert.match(text, /withName\(t\("parentFindCareFor"\), childFirst\)/, file);
  }
  // 7. Work desks overlay the logo row without :has() (WebView 91).
  assert.match(read("src/components/shell.tsx"), /data-overlay=\{workDeskRole\(chrome\.role\) \? "1" : undefined\}/);
  assert.match(read("src/styles.css"), /\[data-ke="desk-guest-header"\]\[data-overlay="1"\] \{\s*position: absolute !important;/);
  // 8. Staff never call the owner-only screening read.
  const urgency = read("src/components/today-urgency-home.tsx");
  assert.match(urgency, /if \(!owner\) \{\s*setScreening\(\[\]\);\s*return;\s*\}\s*void listProviderScreening\(\)/);
  assert.equal((read("src/routes/provider.tsx").match(/owner=\{centreOwner && !staffDesk\}/g) || []).length, 2);
});
