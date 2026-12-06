/**
 * Password reset must not treat an http address on the public KidEase hosts as a
 * safe place to send the reset token.
 *
 * These tests fail while that is still true. They pass once production auth
 * trusts only https for those hosts, and a reset callback that is not a relative
 * path or https on kidease.ca / www.kidease.ca is refused before the email is
 * sent and again when the link is opened.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createServer } from "vite";
import { withStartRequest } from "../node_modules/@tanstack/start-server-core/dist/esm/internal-request-response.js";

const PASSWORD = "Test-only-placeholder-1";
const NEW_PASSWORD = "Replacement-placeholder-2";
const PARENT_EMAIL = "parent.reset-http@example.com";
const HTTPS_ORIGIN = "https://www.kidease.ca";
const HTTP_WWW = "http://www.kidease.ca/reset-password";
const HTTP_APEX = "http://kidease.ca/reset-password";
const HTTPS_CALLBACK = "https://www.kidease.ca/reset-password";
const RELATIVE_CALLBACK = "/reset-password";
const FOREIGN_CALLBACK = "https://evil.example/reset-password";

process.env.VERCEL_ENV = "production";
process.env.BETTER_AUTH_SECRET = "test-only-placeholder-secret-value";
process.env.RESEND_API_KEY = "test-only-placeholder";
process.env.TURNSTILE_SITE_KEY = "test-only-placeholder";
process.env.TURNSTILE_SECRET_KEY = "test-only-placeholder";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.BETTER_AUTH_URL;
delete process.env.TITAN_APP_PASSWORD;
delete process.env.SENDGRID_API_KEY;

const mailPayloads = [];
const siteverifyPayloads = [];

globalThis.fetch = async (input, init) => {
  const href = String(input instanceof Request ? input.url : input);
  const host = new URL(href).host;
  const body =
    typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : "";
  if (host === "api.resend.com") {
    mailPayloads.push(body);
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }
  if (host === "api.sendgrid.com") {
    mailPayloads.push(body);
    return new Response("", { status: 202 });
  }
  if (host === "challenges.cloudflare.com") {
    siteverifyPayloads.push(body);
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (host === "api.pwnedpasswords.com") return new Response("", { status: 200 });
  return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
};

let vite;
let postAuth;
let getAuth;
let resetTurnstileCache;
let turnstileSerial = 0;

function cookieHeader(response) {
  const list = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  return list.map((row) => row.split(";")[0]).filter(Boolean).join("; ");
}

function urlsInMail() {
  const found = [];
  for (const payload of mailPayloads) {
    let text = payload;
    try {
      const parsed = JSON.parse(payload);
      text = `${parsed.text || ""}\n${parsed.html || ""}`;
    } catch {
      text = payload;
    }
    for (const match of text.matchAll(/https:\/\/[^\s"'<>]+/g)) found.push(match[0].replace(/&amp;/g, "&"));
  }
  return found;
}

function callbackOf(mailUrl) {
  return new URL(mailUrl).searchParams.get("callbackURL") || "";
}

function redirectFacts(location) {
  if (!location) return { protocol: "", hasToken: false, httpWithToken: false };
  const parsed = new URL(location, HTTPS_ORIGIN);
  const hasToken = parsed.searchParams.has("token");
  return {
    protocol: parsed.protocol,
    hasToken,
    httpWithToken: parsed.protocol === "http:" && hasToken,
  };
}

async function authRequest(method, pathname, { origin, json, cookie, search } = {}) {
  const url = new URL(pathname, HTTPS_ORIGIN);
  if (search) {
    for (const [key, value] of Object.entries(search)) url.searchParams.set(key, value);
  }
  const headers = new Headers({ host: "www.kidease.ca", origin: origin || HTTPS_ORIGIN });
  if (cookie) headers.set("cookie", cookie);
  if (json) headers.set("content-type", "application/json");
  headers.set("x-turnstile-token", `test-only-turnstile-token-${++turnstileSerial}`);
  resetTurnstileCache?.();
  const request = new Request(url, { method, headers, body: json ? JSON.stringify(json) : undefined });
  return method === "GET" ? getAuth(request) : postAuth(request);
}

function assertNoHttpMail(redirectTo) {
  const mailed = urlsInMail().filter((item) => callbackOf(item) === redirectTo);
  assert.equal(mailed.length, 0);
}

describe("password reset http callback", { concurrency: false }, () => {
  before(async () => {
    vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
    const turnstile = await vite.ssrLoadModule("/src/lib/server/turnstile-verify.ts");
    resetTurnstileCache = turnstile.resetTurnstileVerifyCacheForTests;
    const route = await vite.ssrLoadModule("/src/routes/api/auth/$.ts");
    const handlers = route.Route.options.server.handlers;
    postAuth = withStartRequest((request) => handlers.POST({ request }));
    getAuth = withStartRequest((request) => handlers.GET({ request }));
    const signup = await authRequest("POST", "/api/auth/sign-up/email", {
      json: { name: "Parent Example", email: PARENT_EMAIL, password: PASSWORD },
    });
    assert.equal(signup.status, 200, `sign-up failed with status ${signup.status}`);
    mailPayloads.length = 0;
    siteverifyPayloads.length = 0;
  });

  after(async () => {
    await vite?.close();
  });

  test("the sign-in security check does not bind the reset callback", async () => {
    siteverifyPayloads.length = 0;
    mailPayloads.length = 0;
    const response = await authRequest("POST", "/api/auth/request-password-reset", {
      origin: HTTPS_ORIGIN,
      json: { email: PARENT_EMAIL, redirectTo: HTTP_WWW },
    });
    assert.ok(siteverifyPayloads.length > 0, "the security check did not run");
    for (const payload of siteverifyPayloads) {
      assert.equal(payload.includes("redirectTo"), false);
      assert.equal(payload.includes("callbackURL"), false);
      assert.equal(payload.includes("reset-password"), false);
    }
    assertNoHttpMail(HTTP_WWW);
    assert.ok(response.status === 400 || response.status === 403, `status ${response.status}`);
  });

  test("an http callback on the apex host is refused before the reset email", async () => {
    mailPayloads.length = 0;
    const response = await authRequest("POST", "/api/auth/request-password-reset", {
      origin: "https://kidease.ca",
      json: { email: PARENT_EMAIL, redirectTo: HTTP_APEX },
    });
    assertNoHttpMail(HTTP_APEX);
    assert.ok(response.status === 400 || response.status === 403, `status ${response.status}`);
  });

  test("an http request origin does not make an http callback trusted", async () => {
    mailPayloads.length = 0;
    const response = await authRequest("POST", "/api/auth/request-password-reset", {
      origin: "http://www.kidease.ca",
      json: { email: PARENT_EMAIL, redirectTo: HTTP_WWW },
    });
    assertNoHttpMail(HTTP_WWW);
    assert.ok(response.status === 400 || response.status === 403, `status ${response.status}`);
  });

  test("opening the reset link does not put the token on an http callback", async () => {
    mailPayloads.length = 0;
    const issued = await authRequest("POST", "/api/auth/request-password-reset", {
      origin: HTTPS_ORIGIN,
      json: { email: PARENT_EMAIL, redirectTo: RELATIVE_CALLBACK },
    });
    assert.equal(issued.status, 200, `relative callback was refused with status ${issued.status}`);
    const link = urlsInMail().find((item) => item.includes("/reset-password/"));
    assert.ok(link, "relative callback did not send a reset link");
    const open = new URL(link);
    assert.equal(open.protocol, "https:");
    open.searchParams.set("callbackURL", HTTP_WWW);
    const response = await getAuth(new Request(open, { method: "GET", headers: { host: "www.kidease.ca" } }));
    const facts = redirectFacts(response.headers.get("location"));
    let tookOver = false;
    if (facts.httpWithToken) {
      const token = new URL(response.headers.get("location")).searchParams.get("token");
      const signedIn = await authRequest("POST", "/api/auth/sign-in/email", {
        json: { email: PARENT_EMAIL, password: PASSWORD },
      });
      const cookie = cookieHeader(signedIn);
      const before = await authRequest("GET", "/api/auth/get-session", { cookie });
      const beforeBody = await before.json().catch(() => null);
      const reset = await authRequest("POST", "/api/auth/reset-password", {
        json: { newPassword: NEW_PASSWORD, token },
      });
      const after = await authRequest("GET", "/api/auth/get-session", { cookie });
      const afterBody = await after.json().catch(() => null);
      tookOver = reset.status === 200 && Boolean(beforeBody?.user) && !afterBody?.user;
    }
    assert.deepEqual(
      { httpWithToken: facts.httpWithToken, protocol: facts.protocol, tookOver },
      { httpWithToken: false, protocol: facts.protocol === "http:" ? "https:" : facts.protocol, tookOver: false },
    );
  });

  test("a foreign https callback is refused", async () => {
    mailPayloads.length = 0;
    const response = await authRequest("POST", "/api/auth/request-password-reset", {
      origin: HTTPS_ORIGIN,
      json: { email: PARENT_EMAIL, redirectTo: FOREIGN_CALLBACK },
    });
    assert.equal(urlsInMail().filter((item) => callbackOf(item) === FOREIGN_CALLBACK).length, 0);
    assert.ok(response.status === 400 || response.status === 403, `status ${response.status}`);
  });

  test("https and relative callbacks on the public host still send a reset link", async () => {
    for (const redirectTo of [HTTPS_CALLBACK, RELATIVE_CALLBACK]) {
      mailPayloads.length = 0;
      const response = await authRequest("POST", "/api/auth/request-password-reset", {
        origin: HTTPS_ORIGIN,
        json: { email: PARENT_EMAIL, redirectTo },
      });
      assert.equal(response.status, 200, `${redirectTo} status ${response.status}`);
      const link = urlsInMail().find((item) => item.includes("/reset-password/"));
      assert.ok(link, `${redirectTo} did not send a link`);
      assert.equal(new URL(link).protocol, "https:");
      assert.equal(callbackOf(link), redirectTo);
      const opened = await getAuth(new Request(link, { method: "GET", headers: { host: "www.kidease.ca" } }));
      const facts = redirectFacts(opened.headers.get("location"));
      assert.equal(facts.httpWithToken, false);
      assert.equal(facts.hasToken, true);
      if (redirectTo.startsWith("https:")) assert.equal(facts.protocol, "https:");
    }
  });
});
