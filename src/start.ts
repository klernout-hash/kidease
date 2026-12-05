import { createMiddleware, createStart } from "@tanstack/react-start";
import { reportError } from "@/lib/observe";
import { nativeAdminRedirectTarget } from "@/lib/native-admin";
import { clientIpFromHeaders, consumeServerFnBudget, serverFnRequiresVisitorIp } from "@/lib/server-fn-throttle";
import { bareServerFnRequest } from "@/lib/server-fn-request";
import { privateHttpZoneForPath } from "@/lib/gov/access";
import { privateHttpUnavailableResponse } from "@/lib/gov/http-isolation";

/**
 * Native shells must not document-GET /admin*. Cloudflare Access answers that
 * path before this app when it is on the DNS edge, so this hop only runs when
 * the request reaches Vercel. The destination is not under /admin.
 */
const credentialQueryMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return next();
  }
  const { credentialQueryLocation } = await import("@/lib/credential-query-guard");
  const path = credentialQueryLocation(url);
  if (!path) return next();
  return new Response(null, {
    status: 303,
    headers: {
      location: path,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
});

const nativeShellMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return next();
  }
  if (
    url.pathname === "/auth/app-return" ||
    url.pathname === "/auth/native-handoff" ||
    url.pathname === "/auth/native-prepare" ||
    url.pathname === "/auth/native-start"
  ) {
    const { handleNativeAuthAppReturn, handleNativeAuthHandoff, handleNativeAuthPrepare, handleNativeAuthStart } =
      await import("@/lib/auth/native-oauth-return.server");
    if (url.pathname === "/auth/app-return") return handleNativeAuthAppReturn(request);
    if (url.pathname === "/auth/native-prepare") return handleNativeAuthPrepare(request);
    if (url.pathname === "/auth/native-start") return handleNativeAuthStart(request);
    return handleNativeAuthHandoff(request);
  }
  const target = nativeAdminRedirectTarget({
    pathname: url.pathname,
    userAgent: request.headers.get("user-agent"),
    cookie: request.headers.get("cookie"),
  });
  if (!target) return next();
  const dest = new URL(target, url.origin);
  return new Response(null, {
    status: 302,
    headers: {
      location: `${dest.pathname}${dest.search}`,
      "cache-control": "no-store",
    },
  });
});

const sentryRequestMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  try {
    return await next();
  } catch (err) {
    const path = (() => {
      try {
        return new URL(request.url).pathname;
      } catch {
        return "ssr";
      }
    })();
    reportError(err, { route: path });
    throw err;
  }
});

const sentryFunctionMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  try {
    return await next();
  } catch (err) {
    reportError(err, { route: "server-fn" });
    throw err;
  }
});

/**
 * Shed a stuck tab before it reaches Neon. Runs on the HTTP `/_serverFn/`
 * request so a method mismatch (an old tab still POSTing) is counted too.
 * A normal desk load fits in the burst. No CF-Connecting-IP → allow, except
 * the image functions in `serverFnRequiresVisitorIp`, which get a 429.
 */
/** A plain visit to /_serverFn/ has no route component and used to 500. */
const bareServerFnMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  let pathname = "";
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return next();
  }
  if (!bareServerFnRequest(pathname, request.headers.get("x-tsr-serverfn"))) return next();
  return new Response("Bad request", {
    status: 400,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
});

const serverFnThrottleMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  let fnId = "";
  try {
    const path = new URL(request.url).pathname;
    const marker = "/_serverFn/";
    const at = path.indexOf(marker);
    if (at < 0) return next();
    fnId = decodeURIComponent((path.slice(at + marker.length).split("/")[0] || "").slice(0, 128));
  } catch {
    return next();
  }
  const ip = clientIpFromHeaders(request.headers);
  let decision: { ok: true } | { ok: false; retryAfterSec: number } = { ok: true };
  if (!ip && (await serverFnRequiresVisitorIp(fnId).catch(() => true))) {
    decision = { ok: false, retryAfterSec: 60 };
  } else {
    try {
      decision = consumeServerFnBudget(ip, fnId);
    } catch {
      return next();
    }
  }
  if (!decision.ok) {
    return new Response("Too many requests", {
      status: 429,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "retry-after": String(decision.retryAfterSec),
        "cache-control": "no-store",
      },
    });
  }
  return next();
});

/**
 * First-visit language from Vercel location headers. Runs before the page
 * renders so a Quebec visitor gets the French URL in one temporary hop.
 * A failure serves the URL they asked for.
 */
function skipDocumentLocale(request: Request): boolean {
  try {
    const path = new URL(request.url).pathname;
    return (
      path === "/img" ||
      path.startsWith("/assets/") ||
      path.startsWith("/photos/") ||
      path.startsWith("/fonts/") ||
      path.startsWith("/icons/") ||
      path.startsWith("/ingest")
    );
  } catch {
    return false;
  }
}

const localeRequestMiddleware = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  if (skipDocumentLocale(request)) return next();
  const { localeDocumentDecision, stampProfileLocaleCookie } = await import("@/lib/locale-choice.server");
  const decision = await localeDocumentDecision(request);
  if (decision.redirect) return decision.redirect;
  const result = await next();
  try {
    stampProfileLocaleCookie(request, result.response.headers, decision.hint);
  } catch {
    /* a locked response still renders */
  }
  return result;
});

const govHttpIsolation = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  let zone: ReturnType<typeof privateHttpZoneForPath>;
  try {
    zone = privateHttpZoneForPath(new URL(request.url).pathname);
  } catch {
    return privateHttpUnavailableResponse();
  }
  if (!zone) return next();
  try {
    const { blockGovernmentOnPrivateHttp } = await import("@/lib/server/gov-guard.server");
    const blocked = await blockGovernmentOnPrivateHttp(request);
    if (blocked) return blocked;
  } catch {
    return privateHttpUnavailableResponse();
  }
  return next();
});

/**
 * Markets. Canadian private HTTP APIs refuse an account that belongs to another
 * market. While only Canada is switched on (every deployment today) the guard
 * returns at its first line: no session read, no query, and the request
 * continues unchanged. Every other path is never looked at here.
 */
const marketHttpIsolation = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  let zone: ReturnType<typeof privateHttpZoneForPath> = null;
  try {
    zone = privateHttpZoneForPath(new URL(request.url).pathname);
  } catch {
    // govHttpIsolation has already answered a URL that cannot be read.
    return next();
  }
  if (!zone) return next();
  const { blockOtherMarketOnPrivateHttp } = await import("@/lib/server/market-guard.server");
  const blocked = await blockOtherMarketOnPrivateHttp();
  if (blocked) return blocked;
  return next();
});

export const startInstance = createStart(() => ({
  requestMiddleware: [
    bareServerFnMiddleware,
    credentialQueryMiddleware,
    nativeShellMiddleware,
    sentryRequestMiddleware,
    localeRequestMiddleware,
    serverFnThrottleMiddleware,
    govHttpIsolation,
    marketHttpIsolation,
  ],
  functionMiddleware: [sentryFunctionMiddleware],
}));
