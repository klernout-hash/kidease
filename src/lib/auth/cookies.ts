/**
 * Session cookie names and apex/www sharing.
 *
 * Better Auth still issues `__Host-grok-auth.*` (no Domain) so grok.me /
 * preview siblings cannot toss a `Domain=.grok.me` cookie at this app.
 *
 * `__Host-` is host-only: a session set on kidease.ca is invisible on
 * www.kidease.ca and the other way around. Production also sets
 * `__Secure-kidease.*` with `Domain=kidease.ca` so both public hosts share
 * the same session (and 2FA device) token.
 */
import { deployedRuntime, forwardedRequest, loopbackHost } from "../e2e-role-cookie.ts";
import {
  ADMIN_IDLE_COOKIE,
  REAUTH_COOKIE,
  SHARED_ADMIN_IDLE_COOKIE,
  SHARED_REAUTH_COOKIE,
} from "../reauth.ts";

export { ADMIN_IDLE_COOKIE, REAUTH_COOKIE, SHARED_ADMIN_IDLE_COOKIE, SHARED_REAUTH_COOKIE };

export const SESSION_TOKEN_COOKIE = "__Host-grok-auth.session_token";
export const SHARED_SESSION_TOKEN_COOKIE = "__Secure-kidease.session_token";
/**
 * Loopback preview only. WebKit will not keep a Secure `__Host-` cookie on
 * http://127.0.0.1, so the e2e seed copies the same session token here.
 */
export const E2E_SESSION_COOKIE = "kidease.e2e_session";

export const TWO_FACTOR_COOKIE = "__Host-kidease.2fa";
export const SHARED_TWO_FACTOR_COOKIE = "__Secure-kidease.2fa";
/** 30-day trusted device — survives sign-out. Not expired with the session. */
export const TWO_FACTOR_DEVICE_COOKIE = "__Host-kidease.2fa.device";
export const SHARED_TWO_FACTOR_DEVICE_COOKIE = "__Secure-kidease.2fa.device";
/** Rotating refresh for a phone or a 30-day website sign-in. HttpOnly. */
export const REFRESH_TOKEN_COOKIE = "__Host-kidease.refresh";
export const SHARED_REFRESH_TOKEN_COOKIE = "__Secure-kidease.refresh";

/** Registrable domain only — never `www.kidease.ca` (that would not share with apex). */
export const KIDEASE_COOKIE_DOMAIN = "kidease.ca";

const SESSION_HOST_TO_SHARED: Record<string, string> = {
  [SESSION_TOKEN_COOKIE]: SHARED_SESSION_TOKEN_COOKIE,
  ["__Host-grok-auth.session_data"]: "__Secure-kidease.session_data",
  ["__Host-grok-auth.account_data"]: "__Secure-kidease.account_data",
  ["__Host-grok-auth.dont_remember"]: "__Secure-kidease.dont_remember",
  [TWO_FACTOR_COOKIE]: SHARED_TWO_FACTOR_COOKIE,
  [REAUTH_COOKIE]: SHARED_REAUTH_COOKIE,
  [ADMIN_IDLE_COOKIE]: SHARED_ADMIN_IDLE_COOKIE,
  [REFRESH_TOKEN_COOKIE]: SHARED_REFRESH_TOKEN_COOKIE,
};

const DEVICE_HOST_TO_SHARED: Record<string, string> = {
  [TWO_FACTOR_DEVICE_COOKIE]: SHARED_TWO_FACTOR_DEVICE_COOKIE,
};

const HOST_TO_SHARED: Record<string, string> = {
  ...SESSION_HOST_TO_SHARED,
  ...DEVICE_HOST_TO_SHARED,
};

const SHARED_TO_HOST = Object.fromEntries(
  Object.entries(HOST_TO_SHARED).map(([host, shared]) => [shared, host]),
);

export function hostnameOf(hostHeader?: string | null): string {
  const first = String(hostHeader ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!first) return "";
  if (first.startsWith("[")) {
    const end = first.indexOf("]");
    return end >= 0 ? first.slice(1, end) : first;
  }
  return first.split(":")[0] ?? "";
}

/** Apex + www only — not grok.me, vercel.app, or localhost. */
export function isKideasePublicHost(hostHeader?: string | null): boolean {
  const host = hostnameOf(hostHeader);
  return host === "kidease.ca" || host === "www.kidease.ca";
}

export function parseCookieHeader(header?: string | null): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of String(header ?? "").split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const name = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (name && !out.has(name)) out.set(name, value);
  }
  return out;
}

export function pickCookieValue(
  header: string | null | undefined,
  names: readonly string[],
): string | null {
  const cookies = parseCookieHeader(header);
  for (const name of names) {
    const value = cookies.get(name);
    if (value) return value;
  }
  return null;
}

const HMAC_SHA256_BASE64URL = /^[A-Za-z0-9_-]+$/;
const HMAC_SHA256_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const HMAC_SHA256_HEX = /^[0-9a-fA-F]+$/;

function unwrapCookieToken(raw: string): string {
  const trimmed = raw.trim().replace(/^"|"$/g, "");
  if (!trimmed.includes("%")) return trimmed;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

/**
 * Better Auth `setSignedCookie` (better-call) HMACs the session token as
 * `token.signature`. Production 1.7 uses SHA-256 **base64urlnopad** (43 chars,
 * no `=`). #239 only stripped 44-char padded base64, so `session.token` lookups
 * never matched. Also accept padded base64 and hex.
 */
export function isSessionCookieSignature(sig: string): boolean {
  if (!sig) return false;
  if (sig.length === 43 && HMAC_SHA256_BASE64URL.test(sig)) return true;
  if (sig.length === 44 && sig.endsWith("=") && HMAC_SHA256_BASE64.test(sig)) return true;
  if (sig.length === 64 && HMAC_SHA256_HEX.test(sig)) return true;
  return false;
}

/**
 * The `session` table stores the unsigned token. Strip a Better Auth cookie
 * HMAC before any DB lookup. Leaves unsigned tokens and bearer values unchanged.
 */
export function unsignedSessionToken(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const value = unwrapCookieToken(String(raw));
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot < 1) return value;
  const sig = value.slice(dot + 1);
  if (isSessionCookieSignature(sig)) return value.slice(0, dot);
  return value;
}

/** Prefer the host-only cookie, then the shared apex/www alias. */
export function readSessionTokenFromHeader(header?: string | null): string | null {
  return pickCookieValue(header, [SESSION_TOKEN_COOKIE, SHARED_SESSION_TOKEN_COOKIE]);
}

export function readTwoFactorFromHeader(header?: string | null): string | null {
  return pickCookieValue(header, [
    TWO_FACTOR_COOKIE,
    SHARED_TWO_FACTOR_COOKIE,
    TWO_FACTOR_DEVICE_COOKIE,
    SHARED_TWO_FACTOR_DEVICE_COOKIE,
  ]);
}

/**
 * Copy a shared `__Secure-kidease.*` cookie onto the `__Host-` name Better Auth
 * reads, so getSession works after a www↔apex hop.
 */
/** A real session token is long. Empty or placeholder host cookies are not. */
function inboundCookieUsable(value: string | undefined): boolean {
  if (!value) return false;
  const token = unsignedSessionToken(value);
  return Boolean(token && token.length >= 16);
}

/**
 * On a loopback preview with E2E_ROLE_FIXTURE=1, copy the non-secure e2e
 * session cookie onto the name Better Auth reads. Public hosts are unchanged.
 */
export function withE2eSessionCookie(cookieHeader?: string | null, host?: string | null): string {
  const raw = cookieHeader || "";
  if (process.env.E2E_ROLE_FIXTURE !== "1" || deployedRuntime() || !loopbackHost(String(host || ""))) return raw;
  const cookies = parseCookieHeader(raw);
  const e2e = cookies.get(E2E_SESSION_COOKIE);
  if (!e2e || inboundCookieUsable(cookies.get(SESSION_TOKEN_COOKIE))) return raw;
  cookies.set(SESSION_TOKEN_COOKIE, e2e);
  return [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

/** Host for {@link withE2eSessionCookie}. Never X-Forwarded-Host, and nothing behind a proxy. */
export function e2eSessionCookieHost(headers: Headers): string {
  return forwardedRequest(headers) ? "" : headers.get("host") || "";
}

export function aliasInboundAuthCookies(cookieHeader?: string | null): string {
  const cookies = parseCookieHeader(cookieHeader);
  for (const [shared, host] of Object.entries(SHARED_TO_HOST)) {
    const value = cookies.get(shared);
    // A blank or junk __Host- cookie must not hide the shared apex/www session.
    if (value && !inboundCookieUsable(cookies.get(host))) cookies.set(host, value);
  }
  return [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

export function requestWithAliasedAuthCookies(request: Request): Request {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const raw = request.headers.get("cookie");
  const aliased = isKideasePublicHost(host) ? aliasInboundAuthCookies(raw) : raw || "";
  const next = withE2eSessionCookie(aliased, e2eSessionCookieHost(request.headers));
  if (next === (raw || "")) return request;
  const headers = new Headers(request.headers);
  headers.set("cookie", next);
  const method = request.method || "GET";
  const init: RequestInit & { duplex?: "half" } = { method, headers };
  if (method !== "GET" && method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }
  const url = /^https?:/i.test(request.url)
    ? request.url
    : new URL(request.url || "/", `http://${host || "127.0.0.1"}`).href;
  return new Request(url, init);
}

function cookieNameOf(setCookie: string): string {
  return setCookie.split("=", 1)[0]?.trim() ?? "";
}

function stripDomain(setCookie: string): string {
  return setCookie.replace(/;\s*domain=[^;]*/gi, "");
}

/**
 * Duplicate each `__Host-` Set-Cookie as `__Secure-kidease.*` with
 * `Domain=kidease.ca`. Browsers reject `__Host-` cookies that carry Domain.
 */
export function shareOutboundAuthCookies(setCookieHeaders: string[]): string[] {
  const extra: string[] = [];
  for (const header of setCookieHeaders) {
    const name = cookieNameOf(header);
    const shared = HOST_TO_SHARED[name];
    if (!shared) continue;
    const valueAndAttrs = header.slice(name.length);
    const sharedHeader = stripDomain(`${shared}${valueAndAttrs}`)
      .replace(/;\s*samesite=[^;]*/i, "")
      .concat(`; Domain=${KIDEASE_COOKIE_DOMAIN}; SameSite=Lax`);
    extra.push(sharedHeader);
  }
  return extra;
}

export function mergeSetCookieHeaders(
  existing: string[],
  requestHost?: string | null,
): string[] {
  if (!isKideasePublicHost(requestHost)) return existing;
  return [...existing, ...shareOutboundAuthCookies(existing)];
}

export function applySharedAuthCookies(request: Request, response: Response): Response {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
  if (!isKideasePublicHost(host)) return response;
  const existing =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : response.headers.get("set-cookie")
        ? [response.headers.get("set-cookie") as string]
        : [];
  const merged = mergeSetCookieHeaders(existing, host);
  if (merged.length === existing.length) return response;
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const cookie of merged) headers.append("set-cookie", cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function expireHostAuthCookie(name: string): string {
  return `${name}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function expireSharedAuthCookie(name: string): string {
  return `${name}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0; Domain=${KIDEASE_COOKIE_DOMAIN}`;
}

/**
 * Expire host-only + shared session cookies (including this-login 2FA).
 * Trusted-device 2FA cookies are left alone so "Remember this device" survives sign-out.
 */
export function expireAuthCookieHeaders(publicHost = false): string[] {
  const host = Object.keys(SESSION_HOST_TO_SHARED).map(expireHostAuthCookie);
  if (!publicHost) return host;
  return [...host, ...Object.values(SESSION_HOST_TO_SHARED).map(expireSharedAuthCookie)];
}

/** Expire trusted-device cookies on this browser (revoke this device). */
export function expireTrustedDeviceCookieHeaders(publicHost = false): string[] {
  const host = Object.keys(DEVICE_HOST_TO_SHARED).map(expireHostAuthCookie);
  if (!publicHost) return host;
  return [...host, ...Object.values(DEVICE_HOST_TO_SHARED).map(expireSharedAuthCookie)];
}

export function isAuthSignOutPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, "").endsWith("/sign-out");
}

export function applyExpiredAuthCookies(request: Request, response: Response): Response {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
  const extras = expireAuthCookieHeaders(isKideasePublicHost(host));
  const headers = new Headers(response.headers);
  for (const cookie of extras) headers.append("set-cookie", cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
