/**
 * The app bundle is built for Chromium 91 (vite target "chrome91"; WebView 91
 * also gets the shims in public/legacy-boot.js). Older engines fail on it:
 * Android 9's WebView 69 cannot parse it (SyntaxError) and WebView 83 dies on
 * missing APIs (String.prototype.replaceAll), so the screen stays blank or
 * stuck on "Opening your desk…". This classic ES5 script runs first in <head>,
 * before any app JS, reads the Chromium version, and on an engine below the
 * minimum shows one friendly screen. With Google Play: update Android System
 * WebView, with a Play Store link. On Fire and other devices without Google
 * Play: a plain "update your device" message. No polyfills.
 */
export type OldWebViewCopy = {
  title: string;
  body: string;
  action: string;
  /** Fire and other devices without Google Play. */
  deviceTitle?: string;
  deviceBody?: string;
};

export const WEBVIEW_PLAY_URL = "https://play.google.com/store/apps/details?id=com.google.android.webview";

/** Lowest Chromium major the bundle runs on. Keep in step with vite.config.ts. */
export const MIN_WEBVIEW_MAJOR = 91;

/** Fire tablets (Silk, KF* models, Amazon store build) and builds without Google Play. */
export const NO_PLAY_UA = "KidEaseStoreAmazon|KidEaseNoGms|Silk\\/|\\bKF[A-Z]{2,6}\\b|\\bAFT[A-Z0-9]";

export function oldWebViewGuardScript(copy: OldWebViewCopy): string {
  const text = JSON.stringify({
    title: copy.title,
    body: copy.body,
    action: copy.action,
    deviceTitle: copy.deviceTitle || copy.title,
    deviceBody: copy.deviceBody || copy.body,
  }).replace(/</g, "\\u003c");
  return [
    "(function(){",
    "var ua=(window.navigator&&navigator.userAgent)||'';",
    // No eval test: the page's CSP blocks eval, and a refusal would only log noise.
    "var m=/Chrome\\/(\\d+)/.exec(ua);",
    "if(!m||+m[1]>=" + MIN_WEBVIEW_MAJOR + ")return;",
    "var c=" + text + ";",
    "var play=/Android/.test(ua)&&!/" + NO_PLAY_UA + "/.test(ua);",
    // Tell src/client.tsx not to start React: on WebView 83 the bundle parses,
    // hydrates, then throws (replaceAll) and React clears the whole document,
    // overlay included. WebView 69 cannot parse the bundle at all.
    "window.__keOldEngine=true;",
    "try{document.documentElement.setAttribute('data-ke-old-engine','1')}catch(e){}",
    // The native splash stays up until React hides it (launchAutoHide is off),
    // so hide it here, through the plugin or the raw Android bridge.
    "function unsplash(){try{var C=window.Capacitor;if(C&&C.Plugins&&C.Plugins.SplashScreen){C.Plugins.SplashScreen.hide();return}}catch(e){}",
    "try{if(window.androidBridge&&window.androidBridge.postMessage){window.androidBridge.postMessage(JSON.stringify({type:'message',callbackId:'ke-old-engine',pluginId:'SplashScreen',methodName:'hide',options:{}}))}}catch(e){}",
    "try{var w=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.bridge;if(w){w.postMessage({type:'message',callbackId:'ke-old-engine',pluginId:'SplashScreen',methodName:'hide',options:{}})}}catch(e){}}",
    "function show(){",
    "if(document.getElementById('ke-old-webview'))return;",
    "var d=document.createElement('div');d.id='ke-old-webview';",
    "d.setAttribute('role','alert');",
    "d.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;background:#f6f8fd;color:#0d1433;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center';",
    "var h=document.createElement('h1');h.style.cssText='font-size:22px;margin:0 0 12px';h.appendChild(document.createTextNode(play?c.title:c.deviceTitle));",
    "var p=document.createElement('p');p.style.cssText='font-size:16px;line-height:1.45;margin:0 0 20px;max-width:28rem';p.appendChild(document.createTextNode(play?c.body:c.deviceBody));",
    "d.appendChild(h);d.appendChild(p);",
    "if(play){",
    "var a=document.createElement('a');a.href='" + WEBVIEW_PLAY_URL + "';a.target='_blank';a.rel='noopener';",
    "a.style.cssText='display:inline-block;min-height:44px;line-height:44px;padding:0 22px;border-radius:999px;background:#1a3790;color:#fff;font-weight:bold;text-decoration:none';",
    "a.appendChild(document.createTextNode(c.action));",
    "d.appendChild(a);",
    "}",
    "(document.body||document.documentElement).appendChild(d);",
    "unsplash();try{setTimeout(unsplash,600);setTimeout(unsplash,2000)}catch(e){}",
    "}",
    "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',show)}else{show()}",
    "})();",
  ].join("");
}
