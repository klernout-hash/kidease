/**
 * Production CSP builder.
 *
 * Vercel static headers cannot vary a nonce per request, so the live policy is
 * set in `server/middleware/csp.ts` (Nitro). `vercel.json` must not also send
 * Content-Security-Policy — browsers enforce every CSP header, and a second
 * static policy without the nonce would block TanStack inline hydration.
 *
 * script-src and script-src-elem allow blob: and data: because Cloudflare
 * Turnstile's challenge loads those URLs in the parent page. frame-src and
 * child-src do the same for the challenge frame. Hosts stay listed.
 * scripts (channel-boot, TanStack <Scripts />) can load Stripe /
 * Turnstile / PostHog. Those SDKs append scripts with createElement.
 * The map script is injected by our nonce'd app code (strict-dynamic). Google
 * Maps is the default. OpenFreeMap tiles stay allowed for the backup.
 * Sign in with Google stays on form-action for accounts.google.com.
 *
 * style-src is nonce-only (no 'unsafe-inline'). SSR <style> tags are stamped
 * after render. Radix / Sonner inject <style> at runtime — a nonce'd
 * boot script copies document.currentScript.nonce onto createElement("style").
 *
 * script-src includes 'wasm-unsafe-eval' so the listing-photo HEIC decoder
 * (libheif) can compile WebAssembly. That token does not allow eval or
 * new Function, and script-src still has no 'unsafe-inline'.
 *
 * style-src-attr keeps 'unsafe-inline' for React style={{}} (BrandMark pin,
 * Sonner, Floating UI / Radix position, dynamic meters, marketing mocks).
 * Attribute XSS is not a script gadget in current browsers; dropping this
 * would break TanStack / Radix without a CSS-variable rewrite of popovers.
 */

/** Site fonts inject stylesheets. The map CSS is bundled. style-src stays nonce-first. */
export const CSP_STYLE_HOSTS = [
  "https://fonts.googleapis.com",
  "https://fonts.gstatic.com",
  "https://maps.googleapis.com",
  "https://maps.gstatic.com",
];

export const CSP_SCRIPT_HOSTS = [
  "https://maps.googleapis.com",
  "https://maps.gstatic.com",
  "https://js.stripe.com",
  // Stripe Connect embedded components (daycare payouts setup) load connect.js here.
  "https://connect-js.stripe.com",
  "https://challenges.cloudflare.com",
  "https://*.challenges.cloudflare.com",
  "https://us.i.posthog.com",
  "https://us-assets.i.posthog.com",
];

/** Google Maps JS, plus OpenFreeMap vector tiles and EOX satellite imagery. */
export const CSP_CONNECT_HOSTS = [
  "https://maps.googleapis.com",
  "https://maps.gstatic.com",
  "https://tiles.openfreemap.org",
  "https://tiles.maps.eox.at",
  "https://api.stripe.com",
  "https://connect-js.stripe.com",
  "https://*.kidease.ca",
  "https://kidease.ca",
  "https://challenges.cloudflare.com",
  "https://*.challenges.cloudflare.com",
  "https://us.i.posthog.com",
  "https://us-assets.i.posthog.com",
  "https://*.ingest.sentry.io",
  "https://*.ingest.us.sentry.io",
  "https://*.ingest.de.sentry.io",
  "https://*.twilio.com",
  "wss://*.twilio.com",
];

export const CSP_FRAME_HOSTS = [
  "https://js.stripe.com",
  // Connect embedded components render in frames from this host.
  "https://connect-js.stripe.com",
  "https://hooks.stripe.com",
  "https://challenges.cloudflare.com",
  "https://*.challenges.cloudflare.com",
];

/** Public listing photos. Production is media.kidease.ca; r2.dev is optional/dev. */
export const CSP_IMG_HOSTS = [
  "https://media.kidease.ca",
  "https://pub-9e5f137809844fcdb6d6671cd909f312.r2.dev",
  "https://*.r2.dev",
];

/**
 * Classic script: copies its own nonce onto runtime <style> tags.
 * createElement covers Sonner. innerHTML / insertAdjacentHTML cover SDKs
 * that inject a style tag as HTML (Turnstile). script-src stays strict.
 */
export const STYLE_NONCE_BOOT =
  '(function(){var n=document.currentScript&&document.currentScript.nonce;if(!n)return;var c=Document.prototype.createElement;var open="<"+"style";Document.prototype.createElement=function(t,o){var e=c.call(this,t,o);if(String(t).toLowerCase()==="style"){try{e.nonce=n}catch(err){}e.setAttribute("nonce",n)}return e;};function stamp(html){var s=String(html==null?"":html);if(s.toLowerCase().indexOf(open)<0)return s;return s.replace(new RegExp(open+"\\\\b([^>]*)>","gi"),function(full,attrs){if(/(?:^|\\s)nonce\\s*=/i.test(attrs))return full;return open+" nonce=\\""+n+"\\""+attrs+">";});}function patch(proto,key){var d;try{d=Object.getOwnPropertyDescriptor(proto,key);}catch(err){return;}if(!d||typeof d.set!="function"||typeof d.get!="function")return;Object.defineProperty(proto,key,{configurable:!0,enumerable:d.enumerable,get:d.get,set:function(v){d.set.call(this,stamp(v));}});}patch(Element.prototype,"innerHTML");patch(Element.prototype,"outerHTML");var ins=Element.prototype.insertAdjacentHTML;Element.prototype.insertAdjacentHTML=function(p,h){return ins.call(this,p,stamp(h));};})();';

export function generateNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin);
}

export function buildContentSecurityPolicy(nonce) {
  const token = String(nonce ?? "").trim();
  if (!token) throw new Error("CSP nonce is required");
  if (/['\s;]/.test(token)) throw new Error("CSP nonce contains unsafe characters");

  const scriptSrc = ["'self'", `'nonce-${token}'`, "'strict-dynamic'", "'wasm-unsafe-eval'", "blob:", "data:", ...CSP_SCRIPT_HOSTS].join(" ");
  // script-src-elem does not inherit strict-dynamic. Turnstile and the map
  // insert <script src> tags. The host list here is what the browser enforces.
  const scriptElem = ["'self'", `'nonce-${token}'`, "blob:", "data:", ...CSP_SCRIPT_HOSTS].join(" ");
  const styleSrc = ["'self'", `'nonce-${token}'`, ...CSP_STYLE_HOSTS].join(" ");
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `script-src-elem ${scriptElem}`,
    `style-src ${styleSrc}`,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' data: blob: https: ${CSP_IMG_HOSTS.join(" ")}`,
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src 'self' data: blob: ${CSP_CONNECT_HOSTS.join(" ")}`,
    "media-src 'self' blob: mediastream:",
    "worker-src 'self' blob: data:",
    `frame-src blob: data: ${CSP_FRAME_HOSTS.join(" ")}`,
    "child-src blob: data: https://challenges.cloudflare.com https://*.challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * A real nonce attribute. `\bnonce` is wrong here: the word boundary matches
 * the hyphen in `data-ke-style-nonce=""`, so the style boot script was left
 * without a nonce and the browser blocked it.
 */
function hasNonceAttribute(attrs) {
  return /(?:^|\s)nonce\s*=/i.test(String(attrs ?? ""));
}

function scriptType(attrs) {
  return (String(attrs).match(/(?:^|\s)type\s*=\s*["']([^"']+)["']/i)?.[1] || "").trim().toLowerCase();
}

function scriptSrc(attrs) {
  return String(attrs).match(/(?:^|\s)src\s*=\s*["']([^"']+)["']/i)?.[1] || "";
}

/** App scripts only. JSON-LD and a foreign src stay without a nonce so CSP blocks them. */
export function shouldNonceAppScript(attrs) {
  if (hasNonceAttribute(attrs)) return false;
  const type = scriptType(attrs);
  if (type === "application/ld+json" || type === "application/json") return false;
  if (type && type !== "module" && type !== "importmap") return false;
  const src = scriptSrc(attrs);
  if (!src) return true;
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  try {
    const url = new URL(src);
    if (url.protocol !== "https:") return false;
    return CSP_SCRIPT_HOSTS.some((allowed) => {
      const host = allowed.replace(/^https:\/\//, "");
      if (host.startsWith("*.")) return url.hostname.endsWith(host.slice(1));
      return url.hostname === host;
    });
  } catch {
    return false;
  }
}

/** Stamp a nonce onto scripts this app emits. Leave JSON-LD and unknown hosts alone. */
export function applyScriptNonces(html, nonce) {
  const token = String(nonce ?? "").trim();
  if (!token) return String(html ?? "");
  return String(html ?? "").replace(/<script\b([^>]*)>/gi, (full, attrs) => {
    if (!shouldNonceAppScript(attrs)) return full;
    return `<script nonce="${token}"${attrs}>`;
  });
}

/** Stamp nonce onto every <style> that does not already have one. */
export function applyStyleNonces(html, nonce) {
  const token = String(nonce ?? "").trim();
  if (!token) return String(html ?? "");
  return String(html ?? "").replace(/<style\b([^>]*)>/gi, (full, attrs) => {
    if (hasNonceAttribute(attrs)) return full;
    return `<style nonce="${token}"${attrs}>`;
  });
}

/** Inject the runtime style-nonce boot as the first child of <head>. */
export function applyStyleNonceBoot(html, nonce) {
  const token = String(nonce ?? "").trim();
  const source = String(html ?? "");
  if (!token) return source;
  if (/\bdata-ke-style-nonce\b/.test(source)) return source;
  const tag = `<script data-ke-style-nonce nonce="${token}">${STYLE_NONCE_BOOT}</script>`;
  if (/<head\b/i.test(source)) {
    return source.replace(/<head\b[^>]*>/i, (open) => `${open}${tag}`);
  }
  return tag + source;
}

/**
 * Cloudflare Email Obfuscation injects /cdn-cgi/scripts/.../email-decode.min.js
 * without a nonce. strict-dynamic blocks that script, hydration breaks, and
 * the address stays scrambled. These comments are Cloudflare's per-page off switch.
 */
export function applyEmailObfuscationOff(html) {
  const source = String(html ?? "");
  if (source.includes("<!--email_off-->")) return source;
  let out = source;
  if (/<head\b/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (open) => `${open}<!--email_off-->`);
  } else {
    out = `<!--email_off-->${out}`;
  }
  if (/<\/body>/i.test(out)) {
    out = out.replace(/<\/body>/i, "<!--/email_off--></body>");
  } else {
    out += "<!--/email_off-->";
  }
  return out;
}

/**
 * Drop route-graph modulepreload hints. They are not required to boot.
 * Leaving them in makes the browser compile the whole route graph before
 * the server-rendered headline can paint.
 * Image and font preloads stay.
 */
export function stripModulePreloads(html) {
  return String(html).replace(/<link\b[^>]*\brel=["']modulepreload["'][^>]*>/gi, "");
}

export function applyDocumentNonces(html, nonce) {
  return applyEmailObfuscationOff(
    applyStyleNonces(applyScriptNonces(applyStyleNonceBoot(html, nonce), nonce), nonce),
  );
}

/** Home only. Search and login keep their preloads so those pages stay fast. */
export function stripModulePreloadsForPath(html, pathname) {
  if (pathname !== "/" && pathname !== "/fr" && pathname !== "/fr/") return html;
  return stripModulePreloads(html);
}

export function isHtmlResponse(contentType) {
  return /text\/html/i.test(String(contentType ?? ""));
}

/**
 * Documents must revalidate so HTML never points at deleted hashed /assets/*.
 * Shared caches (Vercel and Cloudflare) must not keep a copy: a stale document
 * is what leaves an open tab requesting the previous release's chunk names.
 */
export const HTML_DOCUMENT_CACHE_CONTROL = "no-cache, must-revalidate";
export const HTML_DOCUMENT_CDN_CACHE_CONTROL = "no-store";

/** An upstream private/no-store policy is stricter than document revalidation. */
export function hasPrivateCacheControl(headers) {
  const directives = String(headers.get("Cache-Control") || "")
    .split(",")
    .map((part) => part.trim().toLowerCase().split("=")[0].trim());
  return directives.includes("private") || directives.includes("no-store");
}

export function applyHtmlDocumentCacheHeaders(headers) {
  if (!hasPrivateCacheControl(headers)) headers.set("Cache-Control", HTML_DOCUMENT_CACHE_CONTROL);
  headers.set("CDN-Cache-Control", HTML_DOCUMENT_CDN_CACHE_CONTROL);
  headers.set("Cloudflare-CDN-Cache-Control", HTML_DOCUMENT_CDN_CACHE_CONTROL);
  headers.set("Vercel-CDN-Cache-Control", HTML_DOCUMENT_CDN_CACHE_CONTROL);
}
