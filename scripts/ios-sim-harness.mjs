/**
 * Loopback TLS front + in-page test harness for the iOS simulator run.
 *
 * One front per simulator: https://127.0.0.1:<port> -> the local `vite preview` (http). The
 * simulator's app is built to load that port, so each device has its own channel.
 *
 * - WKWebView keeps the Secure / __Host- session cookie only over https, so the fixture sign-in
 *   sticks. The certificate is a per-run CA trusted only inside these simulators.
 * - HTML responses get <script src="/__ke/h.js">, a small harness that long-polls this front for
 *   commands (navigate, evaluate) and reports JS errors. WKWebView has no DevTools socket
 *   reachable from CI, so this is how the runner drives the page. CI only: the front exists only
 *   inside the workflow job, never on a hosted site.
 * - The preview sees what a desktop loopback run sends: Host, Origin and Referer are rewritten
 *   to the http target, redirects are mapped back. Binds 127.0.0.1 only.
 */
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

export function loopbackTarget(raw) {
  const url = new URL(String(raw));
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`ios-sim-harness: loopback http target only (got ${url.origin})`);
  return url;
}

export function rewriteRequestHeaders(headers, { publicOrigin, target }) {
  const out = { ...headers, host: target.host, "accept-encoding": "identity" };
  for (const key of ["origin", "referer"]) {
    if (typeof out[key] === "string" && out[key].startsWith(publicOrigin)) out[key] = target.origin + out[key].slice(publicOrigin.length);
  }
  return out;
}

export function rewriteResponseHeaders(headers, { publicOrigin, target }) {
  const out = { ...headers };
  if (typeof out.location === "string" && out.location.startsWith(target.origin)) out.location = publicOrigin + out.location.slice(target.origin.length);
  return out;
}

/** Put the harness first in <head>, and drop any CSP meta so the harness may evaluate commands. */
export function injectHarness(html) {
  const tag = '<script src="/__ke/h.js"></script>';
  let out = String(html).replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, "");
  const m = out.match(/<head[^>]*>/i);
  return m ? out.replace(m[0], `${m[0]}${tag}`) : `${tag}${out}`;
}

/** Page side. Plain ES2017 so iOS 15 WebKit runs it. */
export const HARNESS_JS = `(function () {
  if (window.__keHarness) return;
  window.__keHarness = 1;
  var errs = [];
  function push(s) { try { errs.push(String(s).slice(0, 240)); if (errs.length > 60) errs.shift(); } catch (e) {} }
  window.__keErrors = errs;
  var oe = console.error;
  console.error = function () {
    try { push("console.error: " + Array.prototype.map.call(arguments, function (a) { return a && a.message ? a.message : String(a); }).join(" ")); } catch (e) {}
    return oe.apply(console, arguments);
  };
  window.addEventListener("error", function (e) {
    var t = e.target;
    if (t && t !== window && (t.src || t.href)) push("resource: " + (t.src || t.href).slice(0, 140));
    else push("exception: " + (e.message || "error") + (e.filename ? " (" + String(e.filename).slice(-60) + ":" + e.lineno + ")" : ""));
  }, true);
  window.addEventListener("unhandledrejection", function (e) { push("unhandledrejection: " + (e.reason && e.reason.message ? e.reason.message : e.reason)); });
  function post(path, body) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  }
  function run(cmd) {
    if (cmd.type === "nav") {
      return post("/__ke/result", { id: cmd.id, out: { ok: true } }).then(function () { location.assign(cmd.url); return "stop"; });
    }
    var p;
    try { p = Promise.resolve(new Function("return (async function () {" + cmd.code + "})()")()); } catch (e) { p = Promise.reject(e); }
    return p.then(function (v) { return { ok: true, value: v }; }, function (e) { return { ok: false, error: String(e && e.message ? e.message : e) }; })
      .then(function (out) { return post("/__ke/result", { id: cmd.id, out: out }); });
  }
  function loop() {
    fetch("/__ke/next?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (cmd) {
        if (!cmd || !cmd.id) return setTimeout(loop, 50);
        return run(cmd).then(function (r) { if (r !== "stop") setTimeout(loop, 20); });
      })
      .catch(function () { setTimeout(loop, 400); });
  }
  function hello() {
    post("/__ke/hello", { href: location.href }).catch(function () {}).then(function () { loop(); });
  }
  if (document.readyState === "complete") setTimeout(hello, 1200);
  else window.addEventListener("load", function () { setTimeout(hello, 1200); });
})();`;

/** One device's command channel. */
export class Channel {
  constructor() {
    this.seq = 0;
    this.queue = [];
    this.waiters = [];
    this.results = new Map();
    this.hellos = 0;
    this.lastHello = null;
    this.helloWaiters = [];
  }
  _dispatch() {
    while (this.queue.length && this.waiters.length) {
      const res = this.waiters.shift();
      if (res.writableEnded) continue;
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(this.queue.shift()));
    }
  }
  _send(cmd, timeout) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.results.delete(id);
        this.queue = this.queue.filter((c) => c.id !== id);
        reject(new Error(`harness ${cmd.type} timed out`));
      }, timeout);
      this.results.set(id, (out) => {
        clearTimeout(t);
        resolve(out);
      });
      this.queue.push({ id, ...cmd });
      this._dispatch();
    });
  }
  async evaluate(code, timeout = 30000) {
    const out = await this._send({ type: "eval", code }, timeout);
    if (!out.ok) throw new Error(`evaluate: ${out.error}`);
    return out.value;
  }
  /** Run a self-contained function in the page with one JSON argument. */
  call(fn, arg, timeout) {
    return this.evaluate(`return (${fn.toString()})(${JSON.stringify(arg === undefined ? null : arg)});`, timeout);
  }
  /** Navigate and wait for the new page's harness to say hello. */
  async navigate(url, timeout = 45000) {
    const before = this.hellos;
    await this._send({ type: "nav", url }, 20000);
    return this.waitHello(before, timeout);
  }
  waitHello(after, timeout = 60000) {
    if (this.hellos > after) return Promise.resolve(this.lastHello);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("page did not load (no harness hello)")), timeout);
      this.helloWaiters.push({ after, done: (h) => (clearTimeout(t), resolve(h)) });
    });
  }
  _hello(body) {
    this.hellos += 1;
    this.lastHello = { ...body, at: Date.now() };
    const ready = this.helloWaiters.filter((w) => this.hellos > w.after);
    this.helloWaiters = this.helloWaiters.filter((w) => !(this.hellos > w.after));
    for (const w of ready) w.done(this.lastHello);
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", () => resolve(Buffer.alloc(0)));
  });
}

/** Start one front. Returns { channel, close }. */
export function startFront({ port, target: rawTarget, cert, key }) {
  const target = loopbackTarget(rawTarget);
  const publicOrigin = `https://127.0.0.1:${port}`;
  const channel = new Channel();
  const server = https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, async (req, res) => {
    const path = (req.url || "/").split("?")[0];
    if (path === "/__ke/h.js") {
      res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
      return res.end(HARNESS_JS);
    }
    if (path === "/__ke/next") {
      channel.waiters.push(res);
      const t = setTimeout(() => {
        channel.waiters = channel.waiters.filter((w) => w !== res);
        if (!res.writableEnded) {
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end("{}");
        }
      }, 8000);
      res.on("close", () => clearTimeout(t));
      return channel._dispatch();
    }
    if (path === "/__ke/result" || path === "/__ke/hello") {
      let body = {};
      try {
        body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      } catch {
        body = {};
      }
      if (path === "/__ke/hello") channel._hello(body);
      else {
        const done = channel.results.get(body.id);
        if (done) {
          channel.results.delete(body.id);
          done(body.out || { ok: false, error: "no output" });
        }
      }
      res.writeHead(204);
      return res.end();
    }
    const upstream = http.request({ host: target.hostname, port: target.port || 80, method: req.method, path: req.url, headers: rewriteRequestHeaders(req.headers, { publicOrigin, target }) }, async (up) => {
      const headers = rewriteResponseHeaders(up.headers, { publicOrigin, target });
      const html = String(headers["content-type"] || "").includes("text/html") && req.method === "GET";
      if (!html) {
        res.writeHead(up.statusCode || 502, headers);
        return up.pipe(res);
      }
      const chunks = [];
      up.on("data", (c) => chunks.push(c));
      up.on("end", () => {
        const body = Buffer.from(injectHarness(Buffer.concat(chunks).toString("utf8")), "utf8");
        delete headers["content-length"];
        delete headers["content-encoding"];
        delete headers["transfer-encoding"];
        delete headers["content-security-policy"];
        delete headers["content-security-policy-report-only"];
        headers["content-length"] = String(body.length);
        res.writeHead(up.statusCode || 200, headers);
        res.end(body);
      });
    });
    upstream.on("error", (err) => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end(`ios-sim-harness: ${err.message}`);
    });
    req.pipe(upstream);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ channel, publicOrigin, close: () => server.close() })));
}
