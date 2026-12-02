import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { consentStore, restoreNativeAnalyticsConsent, ANALYTICS_CONSENT_KEY } from "../src/lib/analytics-consent.ts";
import { biometricPlatform, withBiometric, BIOMETRIC_KEY } from "../src/lib/passkey-wording.ts";
import { MIN_WEBVIEW_MAJOR, oldWebViewGuardScript, WEBVIEW_PLAY_URL } from "../src/lib/old-webview-guard.ts";
import { englishFallbackProps } from "../src/lib/fallback-lang.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

/** Like a Capacitor plugin: a Proxy that answers every property, `then` included. */
function capacitorPluginProxy(store) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "get") return async ({ key }) => ({ value: store.has(key) ? store.get(key) : null });
        if (prop === "set") return async ({ key, value }) => { store.set(key, value); };
        return () => { throw new Error(`"Preferences.${String(prop)}()" is not implemented on android`); };
      },
    },
  );
}

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

test("1: awaiting the raw plugin proxy throws, the wrapper does not, and the choice persists natively", async () => {
  const store = new Map();
  const proxy = capacitorPluginProxy(store);
  // The bug: an async function that returns the proxy makes `await` call proxy.then().
  await assert.rejects((async () => proxy)(), /Preferences\.then\(\)" is not implemented on android/);
  const prefs = await (async () => consentStore(proxy))();
  await prefs.set({ key: ANALYTICS_CONSENT_KEY, value: "granted" });
  assert.equal(store.get(ANALYTICS_CONSENT_KEY), "granted");
  // A fresh WebView (storage wiped) restores the native copy.
  const web = memoryStorage();
  assert.equal(await restoreNativeAnalyticsConsent(prefs, web), "granted");
  assert.equal(web.getItem(ANALYTICS_CONSENT_KEY), "granted");
  const banner = read("src/components/cookie-consent-banner.tsx");
  assert.doesNotMatch(banner, /return Preferences;/);
  // The banner now takes #1222's shared plain store (get / set / remove), never the proxy.
  assert.match(banner, /return nativePreferencesStore\(\);/);
  assert.doesNotMatch(read("src/lib/native-plugin.ts"), /return Preferences;/);
});

test("2: the screen-reader-only fee line has no styled child to spill past its box", () => {
  const page = read("src/routes/daycare.$slug.tsx");
  assert.match(page, /<p className="sr-only" data-ke="fee-ask-centre">\{t\("feeAskCentre"\)\}<\/p>/);
});

test("4: right-to-left desks keep the switcher clear and English lines keep their full stop", () => {
  const css = read("src/styles.css");
  assert.match(css, /html\[dir="rtl"\]\[data-desk="1"\] \[data-ke="desk-guest-header"\]\[data-overlay="1"\],[\s\S]*?right: auto !important;\s*left: max\(/);
  assert.match(css, /html\[dir="rtl"\]\[data-desk="1"\] \[data-ke="desk-work-header"\] \{\s*padding-right: [^;]+;\s*padding-left: calc\(/);
  assert.match(css, /html\[dir="rtl"\] :is\(p, h1, h2, h3, h4, li, label, dt, dd, legend\) \{\s*unicode-bidi: plaintext;/);
  const clean = css.indexOf("Clean look. Every rule below");
  assert.ok(clean < 0 || css.indexOf('html[dir="rtl"][data-desk="1"]') < clean);
  assert.deepEqual(englishFallbackProps("ar"), { lang: "en", dir: "ltr" });
  assert.deepEqual(englishFallbackProps("fr"), {});
  assert.deepEqual(englishFallbackProps("en"), {});
  assert.match(read("src/routes/provider.tsx"), /data-ke="staff-hours-card" \{\.\.\.englishFallbackProps\(locale\)\}/);
  assert.match(read("src/components/staff-certs.tsx"), /data-ke="my-ece-certs"\s*\{\.\.\.englishFallbackProps\(locale\)\}/);
});

test("6: passkey wording follows the platform in EN, FR and every pack", () => {
  assert.equal(biometricPlatform("apple"), "apple");
  for (const store of ["google", "samsung", "huawei", "amazon"]) assert.equal(biometricPlatform(store), "android");
  assert.equal(biometricPlatform("web", "Mozilla/5.0 (Linux; Android 14) Chrome/124"), "android");
  assert.equal(biometricPlatform("web", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "apple");
  assert.equal(biometricPlatform("web", "Mozilla/5.0 (Windows NT 10.0) Chrome/124"), "other");
  assert.equal(withBiometric("Sign in with {biometric}", "fingerprint or face unlock"), "Sign in with fingerprint or face unlock");
  assert.equal(withBiometric("{biometric} sign-in is on for this device.", "fingerprint or face unlock"), "Fingerprint or face unlock sign-in is on for this device.");
  const en = read("src/lib/copy-en.ts");
  const fr = read("src/lib/copy-fr.ts");
  assert.match(en, /passkeyBiometricAndroid: "fingerprint or face unlock"/);
  assert.match(en, /passkeyBiometricApple: "Face ID \/ Touch ID"/);
  assert.match(fr, /passkeyBiometricApple: "Face ID \/ Touch ID"/);
  assert.doesNotMatch(en + fr, /Face ID \/ fingerprint|Face ID \/ empreinte/);
  const keys = ["passkeySignIn", "passkeyOfferTitle", "passkeySettingsTitle", "passkeyNone", "passkeyAdded", "passkeyFailed", "passkeyUnsupported"];
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    for (const key of keys) assert.match(pack[key], /\{biometric\}/, `${lang} ${key}`);
    for (const key of Object.values(BIOMETRIC_KEY)) assert.equal(typeof pack[key], "string", `${lang} ${key}`);
    assert.doesNotMatch(JSON.stringify(keys.map((k) => pack[k])), /Face ID/, lang);
  }
  for (const file of ["src/routes/login.tsx", "src/components/passkey-settings.tsx", "src/components/passkey-offer.tsx"]) {
    const text = read(file);
    assert.match(text, /const pk = usePasskeyText\(\);/, file);
    assert.doesNotMatch(text, /\bt\("passkey(SignIn|OfferTitle|SettingsTitle|None|Added|Failed|Unsupported)"\)/, file);
  }
});

function fakeDocument() {
  const nodes = [];
  const make = (tag) => ({
    tag, style: {}, attrs: {}, children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(child) { this.children.push(child); if (this === body) nodes.push(child); return child; },
  });
  const body = make("body");
  return {
    nodes, readyState: "complete", body, documentElement: make("html"),
    getElementById: (id) => nodes.find((n) => n.id === id) || null,
    createElement: make, createTextNode: (text) => ({ text }), addEventListener() {},
  };
}
const copy = { title: "Please update Android System WebView", body: "Needs a newer WebView.", action: "Update in the Play Store", deviceTitle: "Please update this device", deviceBody: "Install the latest system update." };
function guard(userAgent) {
  const document = fakeDocument();
  runInNewContext(oldWebViewGuardScript(copy), { document, window: { navigator: {} }, navigator: { userAgent } });
  return document.nodes.find((n) => n.id === "ke-old-webview");
}

test("11: WebView below the bundle minimum gets the update screen before app JS", () => {
  assert.match(read("vite.config.ts"), new RegExp(`"chrome${MIN_WEBVIEW_MAJOR}"`));
  const w83 = guard("Mozilla/5.0 (Linux; Android 11; wv) AppleWebKit/537.36 Chrome/83.0.4103.120 Mobile Safari/537.36 KidEaseNative");
  assert.ok(w83, "WebView 83 (replaceAll missing) is caught");
  assert.equal(w83.children[0].children[0].text, copy.title);
  assert.equal(w83.children[2].href, WEBVIEW_PLAY_URL);
  const fire = guard("Mozilla/5.0 (Linux; Android 11; KFMAWI; wv) Chrome/83.0.4103.120 Safari/537.36 KidEaseNative KidEaseStoreAmazon KidEaseNoGms");
  assert.ok(fire, "Fire is caught");
  assert.equal(fire.children[0].children[0].text, copy.deviceTitle);
  assert.equal(fire.children[1].children[0].text, copy.deviceBody);
  assert.equal(fire.children.length, 2, "no Play Store link on Fire");
  assert.equal(guard("Mozilla/5.0 (Linux; Android 12; wv) Chrome/91.0.4472.114 Mobile Safari/537.36"), undefined);
  assert.equal(guard("Mozilla/5.0 (Linux; Android 14; wv) Chrome/113.0.5672.136 Mobile Safari/537.36 KidEaseStoreAmazon"), undefined);
  const rootTsx = read("src/routes/__root.tsx");
  assert.match(rootTsx, /deviceTitle: t\("webviewUpdateDeviceTitle"\)/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    assert.equal(typeof pack.webviewUpdateDeviceTitle, "string", lang);
    assert.equal(typeof pack.webviewUpdateDeviceBody, "string", lang);
  }
  assert.doesNotMatch(oldWebViewGuardScript(copy), /=>|`|\?\.|\blet\b|\bconst\b|new Function|eval\(/);
});

test("9: WebView 91 layer-free CSS adds no node for React to trip over", () => {
  const boot = read("public/legacy-boot.js");
  assert.match(boot, /"adoptedStyleSheets" in document/);
  assert.match(boot, /sheet\.replaceSync\(flat\)/);
  assert.ok(boot.indexOf("adoptedStyleSheets") < boot.indexOf('document.createElement("style")'));
  assert.match(read("src/routes/__root.tsx"), /legacy-boot\.js\?v=3/);
});

test("rerun fixes: status bar icons, old-engine gate stops React and lifts the splash, safe root reuse", () => {
  // Capacitor's Style.Light = dark icons for a light page. The app is light.
  assert.match(read("src/lib/native.ts"), /style: dark \? Style\.Dark : Style\.Light/);
  for (const file of ["ios/App/App/capacitor.config.json", "android/app/src/main/assets/capacitor.config.json"]) {
    assert.match(read(file), /"StatusBar": \{\s*"style": "LIGHT"/, file);
  }
  const script = oldWebViewGuardScript(copy);
  assert.match(script, /window\.__keOldEngine=true;/);
  assert.match(script, /pluginId:'SplashScreen',methodName:'hide'/);
  assert.ok(script.indexOf("__keOldEngine") > script.indexOf(">=91)return;"), "only engines below the minimum are flagged");
  assert.match(read("src/client.tsx"), /if \(\(window as Window & \{ __keOldEngine\?: boolean \}\)\.__keOldEngine\) return;/);
  const document = fakeDocument();
  const posted = [];
  const window = { navigator: {}, androidBridge: { postMessage: (m) => posted.push(JSON.parse(m)) } };
  runInNewContext(script, { document, window, navigator: { userAgent: "Mozilla/5.0 (Linux; Android 11; wv) Chrome/83.0.4103.120 Mobile Safari/537.36" } });
  assert.equal(window.__keOldEngine, true);
  assert.deepEqual(posted[0], { type: "message", callbackId: "ke-old-engine", pluginId: "SplashScreen", methodName: "hide", options: {} });
  assert.match(read("src/routes/__root.tsx"), /rootReuse\?\.value\.roleChrome\.signedIn === true && canReuseRootContext/);
  assert.match(read("src/client.tsx"), /onRecoverableError\(error, info\)/);
});
