/**
 * Sign-in rate limits must follow the address Vercel saw, not a caller-supplied
 * Cf-Connecting-Ip. These tests fail while that header is the rate-limit key.
 *
 * Run:
 *   node --experimental-strip-types --test --test-concurrency=1 scripts/auth-rate-limit-ip.test.mjs
 *
 * The suite boots the real Better Auth handler (database rate-limit storage on
 * the embedded Postgres the preview path uses). It does not call a live host.
 */
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";

process.env.VERCEL_ENV = "production";
process.env.BETTER_AUTH_TELEMETRY = "0";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.TURNSTILE_SITE_KEY;
delete process.env.TURNSTILE_SECRET_KEY;
delete process.env.RESEND_API_KEY;
delete process.env.SENDGRID_API_KEY;
delete process.env.TITAN_APP_PASSWORD;

globalThis.__kideaseViteEnv = { SSR: true, PROD: true, DEV: false };

register(new URL("./auth-rate-limit-ip-loader.mjs", import.meta.url), import.meta.url);

const { decideRequest } = await import("./request-guard.mjs");
const { auth } = await import("../src/lib/auth/server.ts");
const { EMAIL_STATUS_MAX } = await import("../src/lib/auth/email-status-plugin.ts");
const { AUTH_FORGOT_MAX, AUTH_LOGIN_MAX, AUTH_SIGNUP_MAX } = await import("../src/lib/auth-rate-limit.ts");
const { PASSKEY_RATE_MAX } = await import("../src/lib/passkey-policy.ts");
const { turnstileMode } = await import("../src/lib/turnstile-mode.ts");

const PLATFORM_IP = "198.51.100.10";
const HOST = "kidease-git.vercel.app";
const ORIGIN = "https://www.kidease.ca";
const KNOWN_EMAIL = "parent.fixture@example.com";

function attackHeaders(n) {
  const headers = new Headers();
  headers.set("host", HOST);
  headers.set("origin", ORIGIN);
  headers.set("content-type", "application/json");
  headers.set("cf-connecting-ip", `203.0.113.${(n % 200) + 1}`);
  headers.set("cf-ray", `${n.toString(16).padStart(8, "0")}-YYZ`);
  headers.set("x-real-ip", PLATFORM_IP);
  headers.set("x-vercel-forwarded-for", PLATFORM_IP);
  headers.set("x-forwarded-for", PLATFORM_IP);
  return headers;
}

// The control visitor has its own platform address. With the fix the cap follows
// that address, so sharing PLATFORM_IP would use up the rotating test's allowance.
const CONTROL_PLATFORM_IP = "198.51.100.77";

function stableHeaders() {
  const headers = attackHeaders(1);
  headers.set("cf-connecting-ip", "203.0.113.50");
  headers.set("cf-ray", "stable000-YYZ");
  headers.set("x-real-ip", CONTROL_PLATFORM_IP);
  headers.set("x-vercel-forwarded-for", CONTROL_PLATFORM_IP);
  headers.set("x-forwarded-for", CONTROL_PLATFORM_IP);
  return headers;
}

async function postAuth(pathname, body, headers) {
  const request = new Request(`https://${HOST}${pathname}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return auth.handler(request);
}

let burstQueue = Promise.resolve();

function enqueue(task) {
  const run = burstQueue.then(task, task);
  burstQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function burst(pathname, body, max, headerFor) {
  return enqueue(async () => {
    const statuses = [];
    let lastBody = "";
    for (let n = 1; n <= max + 1; n += 1) {
      const response = await postAuth(pathname, body, headerFor(n));
      statuses.push(response.status);
      lastBody = await response.text();
    }
    return { statuses, lastBody };
  });
}

test("vercel.app still serves the auth API", () => {
  for (const pathname of [
    "/api/auth/email-status",
    "/api/auth/sign-in/email",
    "/api/auth/sign-up/email",
    "/api/auth/request-password-reset",
    "/api/auth/forget-password",
    "/api/auth/passkey/login/options",
    "/api/auth/passkey/login/verify",
    "/api/auth/passkey/register/options",
    "/api/auth/passkey/register/verify",
  ]) {
    assert.deepEqual(
      decideRequest({ host: HOST, pathname, method: "POST" }),
      { action: "next" },
      pathname,
    );
  }
});

// When this spec was written a preview with Turnstile keys still accepted a
// sign-in without a captcha, so the address cap was the only brake there.
// #1205 has since made every host with both keys enforce the captcha. The cap
// below must hold either way.
test("a host with both Turnstile keys enforces the captcha", () => {
  assert.equal(turnstileMode({ siteKey: "site", secretKey: "secret" }), "enforce");
});

test("a stable visitor IP is capped on the email check", { timeout: 180_000 }, async () => {
  const { statuses } = await burst(
    "/api/auth/email-status",
    { email: "other.fixture@example.com" },
    EMAIL_STATUS_MAX,
    () => stableHeaders(),
  );
  assert.equal(statuses.at(-1), 429, statuses.join(","));
  assert.ok(statuses.slice(0, -1).every((status) => status !== 429), statuses.join(","));
});

const cappedPaths = [
  {
    name: "email-status",
    pathname: "/api/auth/email-status",
    body: { email: KNOWN_EMAIL },
    max: EMAIL_STATUS_MAX,
  },
  {
    name: "sign-in",
    pathname: "/api/auth/sign-in/email",
    body: { email: KNOWN_EMAIL, password: "guess-not-a-secret" },
    max: AUTH_LOGIN_MAX,
  },
  {
    name: "sign-up",
    pathname: "/api/auth/sign-up/email",
    body: { name: "Parent Fixture", email: "new.fixture@example.com", password: "guess-not-a-secret" },
    max: AUTH_SIGNUP_MAX,
  },
  {
    name: "request-password-reset",
    pathname: "/api/auth/request-password-reset",
    body: { email: "nobody.fixture@example.com" },
    max: AUTH_FORGOT_MAX,
  },
  {
    name: "forget-password",
    pathname: "/api/auth/forget-password",
    body: { email: "nobody.fixture@example.com" },
    max: AUTH_FORGOT_MAX,
  },
  {
    name: "passkey-login-options",
    pathname: "/api/auth/passkey/login/options",
    body: {},
    max: PASSKEY_RATE_MAX,
  },
  {
    name: "passkey-login-verify",
    pathname: "/api/auth/passkey/login/verify",
    body: {},
    max: PASSKEY_RATE_MAX,
  },
  {
    name: "passkey-register-options",
    pathname: "/api/auth/passkey/register/options",
    body: {},
    max: PASSKEY_RATE_MAX,
  },
  {
    name: "passkey-register-verify",
    pathname: "/api/auth/passkey/register/verify",
    body: {},
    max: PASSKEY_RATE_MAX,
  },
];

let knownUserReady = null;
function ensureKnownUser() {
  knownUserReady ??= auth.$context.then((ctx) =>
    ctx.internalAdapter.createUser({
      name: "Parent Fixture",
      email: KNOWN_EMAIL,
      emailVerified: true,
    }),
  );
  return knownUserReady;
}

for (const item of cappedPaths) {
  test(`rotating Cf-Connecting-Ip does not lift the ${item.name} cap`, { timeout: 180_000 }, async () => {
    if (item.name === "email-status" || item.name === "sign-in") await ensureKnownUser();
    const { statuses, lastBody } = await burst(item.pathname, item.body, item.max, attackHeaders);
    assert.equal(
      statuses.at(-1),
      429,
      `${item.pathname} statuses ${statuses.join(",")} body ${lastBody.slice(0, 240)}`,
    );
    assert.ok(
      statuses.slice(0, -1).every((status) => status !== 429),
      `${item.pathname} capped too early ${statuses.join(",")}`,
    );
  });
}
