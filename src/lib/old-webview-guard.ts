/**
 * Android 9 ships WebView 69, which cannot parse the app bundle (optional
 * chaining and other ES2020 syntax). The bundle then dies with a SyntaxError
 * and the screen stays blank. This classic ES5 script runs first, reads the
 * Chromium version, and on an engine that cannot parse the bundle shows one friendly screen with
 * a Play Store link to update Android System WebView. Build targets stay as
 * they are.
 */
export type OldWebViewCopy = { title: string; body: string; action: string };

export const WEBVIEW_PLAY_URL = "https://play.google.com/store/apps/details?id=com.google.android.webview";

export function oldWebViewGuardScript(copy: OldWebViewCopy): string {
  const text = JSON.stringify(copy).replace(/</g, "\\u003c");
  return [
    "(function(){",
    "var ok=true;",
    // Chromium below 80 cannot parse optional chaining (Android 9 ships WebView 69).
    // No eval test: the page's CSP blocks eval, and a refusal would only log noise.
    "var m=/Chrome\\/(\\d+)/.exec((window.navigator&&navigator.userAgent)||'');if(m&&+m[1]<80)ok=false;",
    "if(ok)return;",
    "var c=" + text + ";",
    "function show(){",
    "if(document.getElementById('ke-old-webview'))return;",
    "var d=document.createElement('div');d.id='ke-old-webview';",
    "d.setAttribute('role','alert');",
    "d.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;background:#f6f8fd;color:#0d1433;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center';",
    "var h=document.createElement('h1');h.style.cssText='font-size:22px;margin:0 0 12px';h.appendChild(document.createTextNode(c.title));",
    "var p=document.createElement('p');p.style.cssText='font-size:16px;line-height:1.45;margin:0 0 20px;max-width:28rem';p.appendChild(document.createTextNode(c.body));",
    "var a=document.createElement('a');a.href='" + WEBVIEW_PLAY_URL + "';a.target='_blank';a.rel='noopener';",
    "a.style.cssText='display:inline-block;min-height:44px;line-height:44px;padding:0 22px;border-radius:999px;background:#1a3790;color:#fff;font-weight:bold;text-decoration:none';",
    "a.appendChild(document.createTextNode(c.action));",
    "d.appendChild(h);d.appendChild(p);d.appendChild(a);",
    "(document.body||document.documentElement).appendChild(d);",
    "}",
    "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',show)}else{show()}",
    "})();",
  ].join("");
}
