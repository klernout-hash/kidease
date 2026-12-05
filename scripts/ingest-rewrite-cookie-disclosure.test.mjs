/**
 * Session cookies must not leave the deployment on the analytics ingest hop.
 *
 * Production routing is the Vercel edge, not the Nitro middleware. These tests
 * follow that order: vercel.json rewrites are compiled the way
 * @vercel/routing-utils 6.6.1 convertRewrites does (path-to-regexp 6.3.0,
 * strict + sensitive, delimiter "/"), an external dest is taken even when
 * check is true (packages/cli/src/util/dev/router.ts skips the filesystem
 * check for isDestUrl), and the outbound request copies every incoming
 * header the way http-proxy-node16 1.0.6 setupOutgoing does inside
 * proxyPass (packages/cli/src/util/dev/server.ts) unless a request.headers
 * transform deletes it first (packages/cli/src/util/dev/transforms.ts).
 * When no external rewrite matches, the request is the one
 * server/middleware/ingest-proxy.ts hands to proxyPosthogRequest.
 *
 * The browser attaches the cookies because posthog-js 1.454.8 fetches
 * api_host + "/e/" and "/s/" without setting credentials, and the Fetch
 * standard then defaults credentials mode to "same-origin" and appends
 * Cookie for a same-origin URL.
 */
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  REFRESH_TOKEN_COOKIE,
  SESSION_TOKEN_COOKIE,
  SHARED_REFRESH_TOKEN_COOKIE,
  SHARED_SESSION_TOKEN_COOKIE,
  SHARED_TWO_FACTOR_COOKIE,
  SHARED_TWO_FACTOR_DEVICE_COOKIE,
  TWO_FACTOR_COOKIE,
  TWO_FACTOR_DEVICE_COOKIE,
  shareOutboundAuthCookies,
} from "../src/lib/auth/cookies.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_ORIGIN = "https://www.kidease.ca";
const PLACEHOLDER_SESSION = "placeholder-session-token";
const PLACEHOLDER_FACTOR = "placeholder-second-factor";
const PLACEHOLDER_DEVICE = "placeholder-trusted-device";
const PLACEHOLDER_REFRESH = "placeholder-refresh-token";
const PLACEHOLDER_AUTHORIZATION = "Bearer placeholder-not-a-project-key";

const SESSION_COOKIE_NAMES = [
  SESSION_TOKEN_COOKIE,
  SHARED_SESSION_TOKEN_COOKIE,
  TWO_FACTOR_COOKIE,
  SHARED_TWO_FACTOR_COOKIE,
  TWO_FACTOR_DEVICE_COOKIE,
  SHARED_TWO_FACTOR_DEVICE_COOKIE,
  REFRESH_TOKEN_COOKIE,
  SHARED_REFRESH_TOKEN_COOKIE,
];

const INGEST_PATHS = ["/ingest/e/", "/ingest/s/", "/ingest/static/array.js", "/ingest/array/array.js"];

function readJson(path) {
  return JSON.parse(readFileSync(join(root, path), "utf8"));
}

function hostSetCookie(name, value) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax`;
}

/** Cookies a signed-in www host actually stores, built by the app's own helper. */
function storedAuthCookies() {
  const host = [
    hostSetCookie(SESSION_TOKEN_COOKIE, PLACEHOLDER_SESSION),
    hostSetCookie(TWO_FACTOR_COOKIE, PLACEHOLDER_FACTOR),
    hostSetCookie(TWO_FACTOR_DEVICE_COOKIE, PLACEHOLDER_DEVICE),
    hostSetCookie(REFRESH_TOKEN_COOKIE, PLACEHOLDER_REFRESH),
  ];
  return [...host, ...shareOutboundAuthCookies(host)];
}

function parseSetCookie(line) {
  const [pair, ...attrs] = line.split(";").map((part) => part.trim());
  const eq = pair.indexOf("=");
  const name = pair.slice(0, eq);
  const value = pair.slice(eq + 1);
  const cookie = {
    name,
    value,
    path: "/",
    secure: false,
    hostOnly: true,
    domain: "www.kidease.ca",
    sameSite: "lax",
  };
  for (const attr of attrs) {
    const [rawKey, rawVal] = attr.split("=");
    const key = rawKey.trim().toLowerCase();
    const val = rawVal?.trim() ?? "";
    if (key === "path") cookie.path = val || "/";
    if (key === "secure") cookie.secure = true;
    if (key === "domain") {
      cookie.hostOnly = false;
      cookie.domain = val.replace(/^\./, "").toLowerCase();
    }
    if (key === "samesite") cookie.sameSite = val.toLowerCase();
  }
  return cookie;
}

/**
 * RFC 6265 path-match plus host/domain match, for an https same-site request.
 * SameSite=Lax and Strict are both sent on a same-origin fetch.
 */
function cookieSentOnSameSiteHttps(cookie, requestUrl) {
  const url = new URL(requestUrl);
  if (cookie.secure && url.protocol !== "https:") return false;
  if (cookie.hostOnly) {
    if (url.hostname !== cookie.domain) return false;
  } else if (url.hostname !== cookie.domain && !url.hostname.endsWith(`.${cookie.domain}`)) {
    return false;
  }
  const path = cookie.path || "/";
  if (url.pathname !== path && !url.pathname.startsWith(path.endsWith("/") ? path : `${path}/`) && !url.pathname.startsWith(path)) {
    return false;
  }
  return cookie.sameSite === "lax" || cookie.sameSite === "strict" || cookie.sameSite === "none";
}

function browserCookieHeader(requestUrl) {
  const sent = storedAuthCookies()
    .map(parseSetCookie)
    .filter((cookie) => cookieSentOnSameSiteHttps(cookie, requestUrl));
  return sent.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

function cookieNames(header) {
  return String(header || "")
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .filter(Boolean);
}

function authorizationIsProjectKey(value) {
  const token = String(value || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  return /^phc_[A-Za-z0-9]+$/.test(token);
}

function leakedSessionNames(cookieHeader) {
  const names = new Set(cookieNames(cookieHeader));
  return SESSION_COOKIE_NAMES.filter((name) => names.has(name));
}

describe("analytics ingest does not disclose the session", () => {
  it("compiles ingest rewrites the way routing-utils 6.6.1 does", () => {
    assert.equal(sourceToRegex("/ingest/static/:path(.*)").source, "^\\/ingest\\/static(?:\\/(.*))$");
    assert.equal(sourceToRegex("/ingest/array/:path(.*)").source, "^\\/ingest\\/array(?:\\/(.*))$");
    assert.equal(sourceToRegex("/ingest/:path(.*)").source, "^\\/ingest(?:\\/(.*))$");
    assert.equal(interpolateDest("/ingest/:path(.*)", "https://us.i.posthog.com/:path"), "https://us.i.posthog.com/$1");
  });

  it("a same-origin ingest request includes the session, second-factor, and refresh cookies", () => {
    const header = browserCookieHeader(`${PAGE_ORIGIN}/ingest/e/`);
    const names = cookieNames(header);
    for (const name of SESSION_COOKIE_NAMES) {
      assert.ok(names.includes(name), `${name} is stored with Path=/ and is sent to /ingest`);
    }
    const auth = readFileSync(join(root, "src/lib/auth/server.ts"), "utf8");
    assert.match(auth, /defaultCookieAttributes:\s*\{\s*secure:\s*true,\s*sameSite:\s*"lax",\s*path:\s*"\/",\s*httpOnly:\s*true\s*\}/);
  });

  it("the production ingest hop does not forward those cookies or a non-project Authorization", async () => {
    const middleware = readFileSync(join(root, "server/middleware/ingest-proxy.ts"), "utf8");
    assert.match(middleware, /proxyPosthogRequest/);
    assert.match(readFileSync(join(root, "vite.config.ts"), "utf8"), /serverDir:\s*"\.\/server"/);
    const cookie = browserCookieHeader(`${PAGE_ORIGIN}/ingest/e/`);
    assert.ok(leakedSessionNames(cookie).length > 0);
    const leaks = [];
    for (const pathname of INGEST_PATHS) {
      const outbound = await productionIngestHop({
        pathname,
        search: "?ip=1",
        cookie,
        authorization: PLACEHOLDER_AUTHORIZATION,
      });
      const leaked = leakedSessionNames(outbound.cookie);
      if (leaked.length > 0) {
        leaks.push(`${pathname} forwarded session cookies to ${outbound.destination || "the application proxy"}`);
      }
      if (outbound.authorization && !authorizationIsProjectKey(outbound.authorization)) {
        leaks.push(`${pathname} forwarded Authorization to ${outbound.destination || "the application proxy"}`);
      }
    }
    assert.deepEqual(leaks, []);
  });
});

async function productionIngestHop({ pathname, search, cookie, authorization }) {
  const config = readJson("vercel.json");
  const headers = {
    host: "www.kidease.ca",
    cookie,
    authorization,
    "content-type": "application/json",
  };
  const rewrite = firstExternalIngestRule(config, pathname);
  if (rewrite) {
    const dest = substituteDest(rewrite, pathname, search);
    const forwarded = applyHeaderTransforms(headers, rewrite.transforms || []);
    const observed = await proxyPass(dest, forwarded);
    return { ...observed, destination: dest };
  }
  return applicationProxyHop(pathname, search, headers);
}

/** Edge rules that proxy /ingest before the Nitro function. `routes` are checked first. */
function firstExternalIngestRule(config, pathname) {
  for (const route of config.routes || []) {
    if (!route || route.handle || route.continue) continue;
    const pattern = route.src || route.source;
    const destination = route.dest || route.destination;
    if (typeof pattern !== "string" || typeof destination !== "string") continue;
    let matched = false;
    try {
      matched = new RegExp(pattern).test(pathname);
    } catch {
      matched = false;
    }
    if (!matched) continue;
    if (!isExternal(destination)) return null;
    return { source: pattern, destination, transforms: route.transforms || [], regex: true };
  }
  for (const rewrite of config.rewrites || []) {
    if (!rewrite || typeof rewrite.source !== "string" || typeof rewrite.destination !== "string") continue;
    if (!sourceToRegex(rewrite.source).test(pathname)) continue;
    if (!isExternal(rewrite.destination)) return null;
    return rewrite;
  }
  return null;
}

function isExternal(destination) {
  return /^https?:\/\//i.test(destination);
}

function substituteDest(rewrite, pathname, search) {
  const re = rewrite.regex ? new RegExp(rewrite.source) : sourceToRegex(rewrite.source);
  const match = re.exec(pathname);
  const template = rewrite.regex ? rewrite.destination : interpolateDest(rewrite.source, rewrite.destination);
  const path = template.replace(/\$(\d+)/g, (_, index) => match?.[Number(index)] ?? "");
  const url = new URL(path);
  if (search && !url.search) url.search = search;
  return url.href;
}

async function proxyPass(targetUrl, headers) {
  const target = new URL(targetUrl);
  const outgoing = { ...headers, connection: "close" };
  const observed = await new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      res.statusCode = 200;
      res.end("ok");
      resolve({
        cookie: req.headers.cookie || "",
        authorization: req.headers.authorization || "",
        url: req.url,
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      const req = httpRequest(
        {
          hostname: "127.0.0.1",
          port,
          path: `${target.pathname}${target.search}`,
          method: "POST",
          headers: outgoing,
        },
        (res) => {
          res.resume();
          res.on("end", () => server.close());
        },
      );
      req.on("error", (error) => {
        server.close();
        reject(error);
      });
      req.end("{}");
    });
  });
  return observed;
}

async function applicationProxyHop(pathname, search, headers) {
  const { proxyPosthogRequest } = await import("../src/lib/server/posthog-proxy.ts");
  const headerBag = new Headers();
  for (const [key, value] of Object.entries(headers)) headerBag.set(key, value);
  const request = new Request(`${PAGE_ORIGIN}${pathname}${search}`, {
    method: "POST",
    headers: headerBag,
    body: "{}",
  });
  const previous = globalThis.fetch;
  let outbound = null;
  globalThis.fetch = async (url, init) => {
    const bag = new Headers(init?.headers);
    outbound = {
      cookie: bag.get("cookie") || "",
      authorization: bag.get("authorization") || "",
      destination: String(url),
    };
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await proxyPosthogRequest(request);
  } finally {
    globalThis.fetch = previous;
  }
  return (
    outbound || {
      cookie: "",
      authorization: "",
      destination: "",
    }
  );
}

function applyHeaderTransforms(headers, transforms) {
  const next = {};
  for (const [key, value] of Object.entries(headers)) next[key.toLowerCase()] = value;
  for (const transform of transforms) {
    if (!transform || transform.type !== "request.headers" || !transform.target) continue;
    const key = transform.target.key;
    if (typeof key !== "string") continue;
    const name = key.toLowerCase();
    if (transform.op === "delete" && (transform.args == null || transform.args === "")) {
      delete next[name];
    } else if (transform.op === "set" && typeof transform.args === "string") {
      next[name] = transform.args;
    } else if (transform.op === "delete" && typeof transform.args === "string") {
      const current = next[name];
      if (current == null) continue;
      const kept = String(current)
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part.toLowerCase() !== transform.args.toLowerCase());
      if (kept.length === 0) delete next[name];
      else next[name] = kept.join(", ");
    }
  }
  return next;
}

function sourceToRegex(source) {
  const keys = [];
  return pathToRegexp(source, keys, { strict: true, sensitive: true, delimiter: "/" });
}

function interpolateDest(source, destination) {
  const keys = [];
  pathToRegexp(source, keys, { strict: true, sensitive: true, delimiter: "/" });
  let dest = destination;
  keys.forEach((key, index) => {
    if (typeof key.name !== "string") return;
    dest = dest.replace(new RegExp(`:${key.name}(?!\\w)`, "g"), `$${index + 1}`);
  });
  return dest;
}

/**
 * path-to-regexp 6.3.0, the copy @vercel/routing-utils 6.6.1 calls as
 * path-to-regexp-updated. Options match sourceToRegex in that package.
 */
function pathToRegexp(path, keys, options) {
  return tokensToRegexp(parsePath(path, options), keys, options);
}

function parsePath(str, options = {}) {
  const tokens = lex(str);
  const prefixes = options.prefixes || "./";
  const delimiter = options.delimiter === undefined ? "/#?" : options.delimiter;
  const result = [];
  let key = 0;
  let i = 0;
  let path = "";
  const tryConsume = (type) => {
    if (i < tokens.length && tokens[i].type === type) return tokens[i++].value;
    return undefined;
  };
  const consumeText = () => {
    let text = "";
    let value;
    while ((value = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR"))) text += value;
    return text;
  };
  while (i < tokens.length) {
    const char = tryConsume("CHAR");
    const name = tryConsume("NAME");
    const pattern = tryConsume("PATTERN");
    if (name || pattern) {
      let prefix = char || "";
      if (!prefixes.includes(prefix)) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || `[^${escapeRegExp(delimiter)}]+?`,
        modifier: tryConsume("MODIFIER") || "",
      });
      continue;
    }
    const value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    if (tryConsume("OPEN")) {
      const prefix = consumeText();
      const groupName = tryConsume("NAME") || "";
      const groupPattern = tryConsume("PATTERN") || "";
      consumeText();
      if (tokens[i]?.type !== "CLOSE") throw new TypeError("expected CLOSE");
      i += 1;
      result.push({
        name: groupName || (groupPattern ? key++ : ""),
        pattern: groupName && !groupPattern ? `[^${escapeRegExp(delimiter)}]+?` : groupPattern,
        prefix,
        suffix: "",
        modifier: tryConsume("MODIFIER") || "",
      });
      continue;
    }
    if (tokens[i]?.type !== "END") throw new TypeError(`Unexpected ${tokens[i]?.type}`);
    i += 1;
  }
  return result;
}

function lex(str) {
  const tokens = [];
  let i = 0;
  while (i < str.length) {
    const char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", value: str[++i] });
      i += 1;
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", value: str[i++] });
      continue;
    }
    if (char === ":") {
      let name = "";
      let j = i + 1;
      while (j < str.length) {
        const code = str.charCodeAt(j);
        if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name) throw new TypeError("Missing parameter name");
      tokens.push({ type: "NAME", value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      let count = 1;
      let pattern = "";
      let j = i + 1;
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count -= 1;
          if (count === 0) {
            j += 1;
            break;
          }
        } else if (str[j] === "(") {
          count += 1;
        }
        pattern += str[j++];
      }
      tokens.push({ type: "PATTERN", value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", value: str[i++] });
  }
  tokens.push({ type: "END", value: "" });
  return tokens;
}

function tokensToRegexp(tokens, keys, options = {}) {
  const strict = options.strict === true;
  const end = options.end !== false;
  const start = options.start !== false;
  const delimiter = options.delimiter === undefined ? "/#?" : options.delimiter;
  const delimiterRe = `[${escapeRegExp(delimiter)}]`;
  let route = start ? "^" : "";
  for (const token of tokens) {
    if (typeof token === "string") {
      route += escapeRegExp(token);
      continue;
    }
    const prefix = escapeRegExp(token.prefix);
    const suffix = escapeRegExp(token.suffix);
    if (token.pattern) {
      if (keys) keys.push(token);
      if (prefix || suffix) {
        route += `(?:${prefix}(${token.pattern})${suffix})${token.modifier}`;
      } else {
        route += `(${token.pattern})${token.modifier}`;
      }
    } else {
      route += `(?:${prefix}${suffix})${token.modifier}`;
    }
  }
  if (end) {
    if (!strict) route += `${delimiterRe}?`;
    route += "$";
  }
  return new RegExp(route, options.sensitive ? "" : "i");
}

function escapeRegExp(str) {
  return String(str).replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
