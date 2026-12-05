import { isPosthogProxyPath, posthogUpstreamUrl } from "../posthog-proxy.ts";

const HOP =
  /^(host|connection|keep-alive|proxy-authenticate|proxy-authorization|te|trailers|transfer-encoding|upgrade|content-length)$/i;

/**
 * Only these request headers reach PostHog. Everything else (Cookie,
 * Authorization, platform headers such as x-vercel-oidc-token) stays here.
 */
const FORWARDED_REQUEST_HEADERS = new Set([
  "accept",
  "accept-language",
  "cache-control",
  "content-encoding",
  "content-type",
  "if-modified-since",
  "if-none-match",
  "origin",
  "referer",
  "user-agent",
]);

function rewriteSetCookie(value: string): string {
  return value
    .split(";")
    .map((part) => (/^\s*domain=/i.test(part) ? "" : part))
    .filter((part) => part.trim().length > 0)
    .join(";");
}

/**
 * Forward a first-party `/ingest` request to PostHog US.
 * Never forwards Cookie / Authorization, so session cookies never leave kidease.ca.
 * Production must reach PostHog through this function, not an edge rewrite,
 * because an edge rewrite forwards every incoming header.
 */
export async function proxyPosthogRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!isPosthogProxyPath(url.pathname)) {
    return new Response("Not Found", { status: 404 });
  }

  const dest = posthogUpstreamUrl(url.pathname, url.search);
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!FORWARDED_REQUEST_HEADERS.has(key.toLowerCase())) return;
    headers.set(key, value);
  });
  headers.set("host", new URL(dest).host);
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const forwardedProto = request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "") || "https";
  const forwardedFor = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
  if (forwardedHost) headers.set("x-forwarded-host", forwardedHost.split(",")[0].trim());
  if (forwardedProto) headers.set("x-forwarded-proto", forwardedProto.split(",")[0].trim());
  if (forwardedFor) headers.set("x-forwarded-for", forwardedFor);

  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers,
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  const upstream = await fetch(dest, init);
  const out = new Headers();
  upstream.headers.forEach((value, key) => {
    // fetch() already decoded the body, so the upstream encoding no longer applies.
    if (HOP.test(key) || key === "set-cookie" || key === "content-encoding") return;
    out.set(key, value);
  });
  const setCookies =
    typeof upstream.headers.getSetCookie === "function" ? upstream.headers.getSetCookie() : [];
  for (const cookie of setCookies) {
    out.append("set-cookie", rewriteSetCookie(cookie));
  }

  applyIngestCors(out, request);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: out,
  });
}

/** Capacitor / preview hosts may POST cross-origin to www.kidease.ca/ingest. */
function applyIngestCors(headers: Headers, request: Request): void {
  const origin = request.headers.get("origin") || "";
  if (origin) headers.set("access-control-allow-origin", origin);
  else headers.set("access-control-allow-origin", "*");
  headers.set("access-control-allow-methods", "GET, HEAD, POST, PUT, PATCH, OPTIONS");
  headers.set("vary", "origin");
  const requested = request.headers.get("access-control-request-headers");
  headers.set("access-control-allow-headers", requested || "content-type");
}

export function ingestProxyHandlers() {
  const run = ({ request }: { request: Request }) => proxyPosthogRequest(request);
  const options = ({ request }: { request: Request }) => {
    const headers = new Headers();
    applyIngestCors(headers, request);
    return new Response(null, { status: 204, headers });
  };
  return {
    GET: run,
    HEAD: run,
    POST: run,
    PUT: run,
    PATCH: run,
    OPTIONS: options,
  };
}
