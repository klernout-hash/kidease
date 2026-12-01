/**
 * Spec for captcha on preview email sign-in, sign-up, and password reset.
 *
 * A preview host with both Turnstile keys set must refuse a missing or rejected
 * token before Better Auth checks a password, creates an account, sends a reset
 * link, or changes a password. These tests fail while that preview mode still
 * treats the token as optional.
 *
 * The mailbox key and the auth secret below are placeholders. Nothing here is a
 * live credential. Outbound mail and siteverify stay in-process.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.env.VERCEL_ENV = "preview";
process.env.TURNSTILE_SITE_KEY = "turnstile-site-placeholder";
process.env.TURNSTILE_SECRET_KEY = "turnstile-secret-placeholder";
process.env.BETTER_AUTH_SECRET = "placeholder-auth-secret-for-this-test-only";
process.env.RESEND_API_KEY = "re_placeholder";
process.env.BETTER_AUTH_TELEMETRY = "0";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.SENDGRID_API_KEY;
delete process.env.TITAN_APP_PASSWORD;

const PREVIEW_ORIGIN = "https://kidease-preview.vercel.app";
const PASSWORD = "Placeholder-pass-1!";
const NEXT_PASSWORD = "Placeholder-pass-2!";
const mailBodies = [];
let siteverify = { success: false, "error-codes": ["invalid-input-response"] };

globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
    return Response.json(siteverify);
  }
  if (url.includes("api.pwnedpasswords.com/range/")) {
    return new Response("\n", { status: 200 });
  }
  if (url.includes("api.resend.com/emails")) {
    mailBodies.push(typeof init?.body === "string" ? init.body : "");
    return Response.json({ id: "email_placeholder" });
  }
  throw new Error(`unexpected fetch ${url}`);
};

const vite = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
  logLevel: "error",
});
const authRoute = await vite.ssrLoadModule("/src/routes/api/auth/$.ts");
const authMod = await vite.ssrLoadModule("/src/lib/auth/server.ts");
const dbMod = await vite.ssrLoadModule("/src/lib/db.ts");
const verifyMod = await vite.ssrLoadModule("/src/lib/server/turnstile-verify.ts");
const handlers = authRoute.Route.options?.server?.handlers ?? authRoute.Route.server?.handlers;
if (typeof handlers?.POST !== "function") throw new Error("auth route POST handler is missing");

function startStorage() {
  return globalThis[Symbol.for("tanstack-start:event-storage")];
}

async function postAuth(pathname, body, extraHeaders = {}) {
  const request = new Request(`${PREVIEW_ORIGIN}${pathname}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: PREVIEW_ORIGIN,
      "cf-connecting-ip": "203.0.113.10",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const storage = startStorage();
  assert.ok(storage?.run, "Start request storage is missing");
  return storage.run({ request, requestUrl: new URL(request.url) }, () => handlers.POST({ request }));
}

async function readJson(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text.slice(0, 180) };
  }
}

function assertSecurityCheck(response, body) {
  const summary = {
    status: response.status,
    code: body.code ?? null,
    openedSession: typeof body.token === "string",
    resetAccepted: body.status === true,
  };
  assert.equal(response.status, 400, JSON.stringify(summary));
  assert.equal(body.code, "SECURITY_CHECK");
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(summary.openedSession, false);
}

async function userCount(email) {
  const pg = await dbMod.getPglite();
  const result = await pg.query(`select count(*)::int as n from "user" where lower(email) = $1`, [
    email.toLowerCase(),
  ]);
  return Number(result.rows[0].n);
}

async function resetTokenCount() {
  const pg = await dbMod.getPglite();
  const result = await pg.query(
    `select count(*)::int as n from "verification" where identifier like 'reset-password:%'`,
  );
  return Number(result.rows[0].n);
}

async function createParent(email) {
  const signedUp = await authMod.auth.api.signUpEmail({
    body: { name: "Parent", email, password: PASSWORD },
  });
  assert.equal(signedUp.user.email, email);
}

test.after(async () => {
  await vite.close();
});

test("production with both keys still rejects a missing token before sign-in", async () => {
  process.env.VERCEL_ENV = "production";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.production@example.com";
  await createParent(email);
  try {
    const response = await postAuth(
      "/api/auth/sign-in/email",
      { email, password: PASSWORD },
      { origin: "https://www.kidease.ca", "cf-connecting-ip": "203.0.113.11" },
    );
    const body = await readJson(response);
    assertSecurityCheck(response, body);
    assert.equal(await userCount(email), 1);
  } finally {
    process.env.VERCEL_ENV = "preview";
  }
});

test("preview sign-in with no token does not check the password or open a session", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.signin@example.com";
  await createParent(email);
  const response = await postAuth(
    "/api/auth/sign-in/email",
    { email, password: PASSWORD },
    { "cf-connecting-ip": "203.0.113.21" },
  );
  const body = await readJson(response);
  assertSecurityCheck(response, body);
});

test("preview sign-in with a rejected token does not open a session", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  siteverify = { success: false, "error-codes": ["invalid-input-response"] };
  const email = "parent.rejected@example.com";
  await createParent(email);
  const response = await postAuth(
    "/api/auth/sign-in/email",
    { email, password: PASSWORD, turnstileToken: "rejected-widget-token" },
    { "cf-connecting-ip": "203.0.113.22", "x-turnstile-token": "rejected-widget-token" },
  );
  const body = await readJson(response);
  assertSecurityCheck(response, body);
});

test("a fresh connecting IP does not skip the preview sign-in check", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.rotate@example.com";
  await createParent(email);
  const first = await postAuth(
    "/api/auth/sign-in/email",
    { email, password: "Placeholder-wrong-1!" },
    { "cf-connecting-ip": "203.0.113.31" },
  );
  const firstBody = await readJson(first);
  assertSecurityCheck(first, firstBody);
  const second = await postAuth(
    "/api/auth/sign-in/email",
    { email, password: PASSWORD },
    { "cf-connecting-ip": "203.0.113.32" },
  );
  const secondBody = await readJson(second);
  assertSecurityCheck(second, secondBody);
});

test("preview sign-up with no token does not create an account", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.signup@example.com";
  const beforeMail = mailBodies.length;
  const response = await postAuth(
    "/api/auth/sign-up/email",
    { name: "Parent", email, password: PASSWORD },
    { "cf-connecting-ip": "203.0.113.41" },
  );
  const body = await readJson(response);
  assertSecurityCheck(response, body);
  assert.equal(await userCount(email), 0);
  assert.equal(mailBodies.length, beforeMail);
});

test("preview password reset with no token does not send a link", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.reset@example.com";
  await createParent(email);
  const beforeMail = mailBodies.length;
  const beforeTokens = await resetTokenCount();
  const response = await postAuth(
    "/api/auth/request-password-reset",
    { email, redirectTo: `${PREVIEW_ORIGIN}/reset-password` },
    { "cf-connecting-ip": "203.0.113.51" },
  );
  const body = await readJson(response);
  assertSecurityCheck(response, body);
  assert.equal(mailBodies.length, beforeMail);
  assert.equal(await resetTokenCount(), beforeTokens);
});

test("preview forget-password with no token does not send a link", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.forgot@example.com";
  await createParent(email);
  const beforeMail = mailBodies.length;
  const beforeTokens = await resetTokenCount();
  const response = await postAuth(
    "/api/auth/forget-password",
    { email, redirectTo: `${PREVIEW_ORIGIN}/reset-password` },
    { "cf-connecting-ip": "203.0.113.52" },
  );
  const body = await readJson(response);
  assertSecurityCheck(response, body);
  assert.equal(mailBodies.length, beforeMail);
  assert.equal(await resetTokenCount(), beforeTokens);
});

test("preview reset-password with no token does not change the password", async () => {
  process.env.VERCEL_ENV = "preview";
  verifyMod.resetTurnstileVerifyCacheForTests();
  const email = "parent.choose@example.com";
  await createParent(email);
  const beforeMail = mailBodies.length;
  await authMod.auth.api.requestPasswordReset({
    body: { email, redirectTo: `${PREVIEW_ORIGIN}/reset-password` },
    headers: new Headers({ origin: PREVIEW_ORIGIN }),
  });
  assert.ok(mailBodies.length > beforeMail, "setup reset link was not issued");
  const sent = JSON.parse(mailBodies.at(-1) || "{}");
  const link = String(sent.text || "");
  const token = link.match(/reset-password\/([^?\s]+)/)?.[1] || "";
  assert.ok(token, "setup reset link had no token");
  const response = await postAuth(
    "/api/auth/reset-password",
    { token, newPassword: NEXT_PASSWORD },
    { "cf-connecting-ip": "203.0.113.61" },
  );
  const body = await readJson(response);
  assertSecurityCheck(response, body);
  const stillOld = await authMod.auth.api.signInEmail({
    body: { email, password: PASSWORD },
  });
  assert.equal(stillOld.user.email, email);
  await assert.rejects(
    () => authMod.auth.api.signInEmail({ body: { email, password: NEXT_PASSWORD } }),
    /invalid|password/i,
  );
});
