#!/usr/bin/env node
/**
 * Loopback TLS front for the CI emulator run: https://127.0.0.1:<listen> -> http://127.0.0.1:<target>.
 *
 *   node scripts/android-loopback-tls.mjs --listen=8443 --target=http://127.0.0.1:8081 --cert=c.pem --key=k.pem
 *
 * Why: Android WebView drops Secure / __Host- session cookies on http://127.0.0.1, so the
 * fixture sign-in never sticks there (desktop Chromium keeps them). Over https it does.
 * The certificate is made per run for 127.0.0.1 / localhost only, and only the debug APK built
 * in the same run trusts it (scripts/android-debug-server.mjs --ca).
 *
 * The preview sees exactly what a desktop loopback run sends: Host, Origin and Referer are
 * rewritten to the http target, and redirects are mapped back to the https origin.
 * Binds 127.0.0.1 only. Refuses a non-loopback target.
 */
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

export function loopbackTarget(raw) {
  const url = new URL(String(raw));
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`android-loopback-tls: loopback http target only (got ${url.origin})`);
  return url;
}

/** Request headers as the http preview expects them. */
export function rewriteRequestHeaders(headers, { publicOrigin, target }) {
  const out = { ...headers, host: target.host };
  for (const key of ["origin", "referer"]) {
    if (typeof out[key] === "string" && out[key].startsWith(publicOrigin)) out[key] = target.origin + out[key].slice(publicOrigin.length);
  }
  return out;
}

/** Response headers as the https WebView expects them. */
export function rewriteResponseHeaders(headers, { publicOrigin, target }) {
  const out = { ...headers };
  if (typeof out.location === "string" && out.location.startsWith(target.origin)) out.location = publicOrigin + out.location.slice(target.origin.length);
  return out;
}

if (process.argv[1] && process.argv[1].endsWith("android-loopback-tls.mjs")) {
  const listen = Number(arg("listen", 8443));
  const target = loopbackTarget(arg("target", "http://127.0.0.1:8081"));
  const publicOrigin = `https://127.0.0.1:${listen}`;
  const server = https.createServer({ cert: readFileSync(arg("cert", "")), key: readFileSync(arg("key", "")) }, (req, res) => {
    const upstream = http.request(
      { host: target.hostname, port: target.port || 80, method: req.method, path: req.url, headers: rewriteRequestHeaders(req.headers, { publicOrigin, target }) },
      (up) => {
        res.writeHead(up.statusCode || 502, rewriteResponseHeaders(up.headers, { publicOrigin, target }));
        up.pipe(res);
      },
    );
    upstream.on("error", (err) => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end(`android-loopback-tls: ${err.message}`);
    });
    req.pipe(upstream);
  });
  server.listen(listen, "127.0.0.1", () => console.log(`[android-loopback-tls] ${publicOrigin} -> ${target.origin}`));
}
