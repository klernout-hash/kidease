import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, afterEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Step-up and email two-factor cookies must be signed only with BETTER_AUTH_SECRET.
 * These assertions describe that safe outcome. They fail while a missing auth
 * secret still signs and accepts those cookies with the admin email setting or
 * a string committed in source.
 *
 * The request cookie parser is the TanStack Start helper this app imports.
 * WebAuthn and the passkey store are substituted only so the real passkey
 * issuer can run; the cookie check afterwards is the real two-factor gate.
 * Placeholders below are not credentials.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const prefix = "step-up-fallback-secret:";
const stateKey = "__stepUpFallbackSecret";
const USER = "operator-user";
const OTHER = "other-user";
const AUTH_SECRET = "step-up-test-placeholder";
const ADMIN_MAILBOX = "desk@example.test";
const DEVICE = "dev_fixture";

const savedEnv = {
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  ADMIN_EMAIL: process.env.ADMIN_EMAIL,
};

globalThis[stateKey] = { passkeyHandlers: [] };

const virtual = {
  zod: `
    function schema() {
      const node = () => node;
      node.min = () => node;
      node.max = () => node;
      node.optional = () => node;
      return node;
    }
    export const string = () => schema();
    export const unknown = () => schema();
    export const object = () => schema();
  `,
  webauthn: `
    export async function generateRegistrationOptions() { return { challenge: "register-challenge" }; }
    export async function generateAuthenticationOptions() { return { challenge: "login-challenge" }; }
    export async function verifyRegistrationResponse() { return { verified: false }; }
    export async function verifyAuthenticationResponse(input) {
      const state = globalThis.${stateKey};
      state.webauthnInput = input;
      return { verified: true, authenticationInfo: { newCounter: 2, userVerified: true } };
    }
  `,
  apierror: `
    export class APIError extends Error {
      static from(status, body = {}) {
        const err = new APIError(body.message || String(status));
        err.status = status;
        err.code = body.code;
        return err;
      }
    }
  `,
  authapi: `
    export function createAuthEndpoint(path, options, handler) {
      const endpoint = { path, options, handler };
      globalThis.${stateKey}.passkeyHandlers.push(endpoint);
      return endpoint;
    }
    export const createAuthMiddleware = () => ({});
  `,
  baapi: `export const sessionMiddleware = { id: "session" };`,
  bacookies: `export async function setSessionCookie() {}`,
  passkeys: `
    export class PasskeyRateError extends Error {}
    export class PasskeyLimitError extends Error {}
    export async function assertPasskeyRoom() {}
    export async function deletePasskey() { return false; }
    export async function findPasskey(id) { return globalThis.${stateKey}.passkey || null; }
    export async function listPasskeyIds() { return []; }
    export async function listPasskeysForUser() { return []; }
    export async function logPasskeyEvent() {}
    export async function openPasskeyChallenge() { return "challenge-id-placeholder-32"; }
    export async function savePasskey() {}
    export async function takePasskeyChallenge() { return globalThis.${stateKey}.challenge || null; }
    export async function touchPasskey() {}
  `,
  viewas: `
    export class ViewAsReadOnlyError extends Error {
      constructor() { super("View as user is read-only."); }
    }
  `,
};

function sourceFile(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find((candidate) => {
    try {
      return readFileSync(candidate);
    } catch {
      return false;
    }
  });
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = {
      zod: "zod",
      "@simplewebauthn/server": "webauthn",
      "@better-auth/core/error": "apierror",
      "@better-auth/core/api": "authapi",
      "better-auth/api": "baapi",
      "better-auth/cookies": "bacookies",
    }[specifier];
    if (stub) return { url: `${prefix}${stub}`, shortCircuit: true };
    const file = sourceFile(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    if (file.endsWith(`${join("src", "lib", "server", "passkeys.ts")}`))
      return { url: `${prefix}passkeys`, shortCircuit: true };
    if (file.endsWith(`${join("src", "lib", "view-as.ts")}`))
      return { url: `${prefix}viewas`, shortCircuit: true };
    return { url: pathToFileURL(file).href, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(prefix)) return nextLoad(url, context);
    return { format: "module", source: virtual[url.slice(prefix.length)], shortCircuit: true };
  },
});

const serverCookieRuntime = pathToFileURL(
  join(root, "node_modules/@tanstack/start-server-core/dist/esm/internal-request-response.js"),
).href;
const { getResponseHeaders, withStartRequest } = await import(serverCookieRuntime);
const {
  REAUTH_COOKIE,
  SHARED_REAUTH_COOKIE,
  ReauthRequiredError,
  signReauthCookie,
  signReauthStamp,
} = await import("../src/lib/reauth.ts");
const {
  assertGraceReauth,
  assertRecentReauth,
  isCurrentUserRecentlyReauthed,
  isStepUpFresh,
  writeReauthCookie,
} = await import("../src/lib/server/reauth.server.ts");
const {
  TWO_FACTOR_COOKIE,
  TWO_FACTOR_DEVICE_COOKIE,
  SHARED_TWO_FACTOR_COOKIE,
  SHARED_TWO_FACTOR_DEVICE_COOKIE,
} = await import("../src/lib/auth/cookies.ts");
const { parseTwoFactorDevice, signTwoFactorCookie, signTwoFactorDeviceCookie } = await import(
  "../src/lib/two-factor-cookie.ts"
);
const {
  assertTwoFactorVerified,
  isCurrentUserTwoFactorVerified,
  writeTwoFactorDeviceCookie,
  writeTwoFactorSessionCookie,
} = await import("../src/lib/server/two-factor.server.ts");
const { passkeyPlugin } = await import("../src/lib/auth/passkey-plugin.ts");

const FALLBACK_SOURCES = [
  "src/lib/server/reauth.server.ts",
  "src/lib/server/two-factor.server.ts",
  "src/lib/server/two-factor.ts",
  "src/lib/auth/passkey-plugin.ts",
  "src/routes/api/e2e-seed.ts",
];

function restoreEnv() {
  for (const name of Object.keys(savedEnv)) {
    if (savedEnv[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[name];
  }
}

function committedFallbackKeys() {
  const keys = new Set();
  const pattern = /process\.env\.BETTER_AUTH_SECRET\s*\|\|\s*process\.env\.ADMIN_EMAIL\s*\|\|\s*"([^"]*)"/g;
  for (const rel of FALLBACK_SOURCES) {
    const text = readFileSync(join(root, rel), "utf8");
    for (const match of text.matchAll(pattern)) {
      const key = match[1].trim();
      if (key) keys.add(key);
    }
  }
  return [...keys];
}

function outsiderKeys() {
  const keys = new Set(committedFallbackKeys());
  const mailbox = process.env.ADMIN_EMAIL?.trim();
  if (mailbox) keys.add(mailbox);
  return [...keys];
}

function cookieHeader(pairs) {
  return pairs.map(([name, value]) => `${name}=${value}`).join("; ");
}

function requestCookieFromSetCookies(lines) {
  return lines.map((line) => line.split(";")[0].trim()).filter(Boolean).join("; ");
}

function inRequest(header, run) {
  const request = new Request("https://kidease.ca/admin", {
    headers: {
      host: "kidease.ca",
      "x-forwarded-host": "kidease.ca",
      cookie: header,
    },
  });
  const scoped = withStartRequest(async () => {
    await run();
    return new Response(null, { status: 204 });
  });
  return scoped(request, {});
}

function issuedSetCookies() {
  const headers = getResponseHeaders();
  return typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
}

async function expectNoStepUpCookies(write) {
  let count = -1;
  await inRequest("", async () => {
    try {
      write();
    } catch {
      // Refusing before a cookie is set is the safe outcome.
    }
    count = issuedSetCookies().length;
  });
  assert.equal(count, 0);
}

async function expectReauthRefused(raw, userId) {
  for (const name of [REAUTH_COOKIE, SHARED_REAUTH_COOKIE]) {
    await inRequest(cookieHeader([[name, raw]]), () => {
      assert.equal(isCurrentUserRecentlyReauthed(userId), false);
      assert.equal(isStepUpFresh(userId, "high"), false);
      assert.equal(isStepUpFresh(userId, "grace"), false);
      assert.throws(() => assertRecentReauth(userId), ReauthRequiredError);
      assert.throws(() => assertGraceReauth(userId), ReauthRequiredError);
    });
  }
}

async function expectTwoFactorRefused(raw, userId) {
  for (const name of [
    TWO_FACTOR_COOKIE,
    SHARED_TWO_FACTOR_COOKIE,
    TWO_FACTOR_DEVICE_COOKIE,
    SHARED_TWO_FACTOR_DEVICE_COOKIE,
  ]) {
    await inRequest(cookieHeader([[name, raw]]), () => {
      assert.equal(isCurrentUserTwoFactorVerified(userId), false);
      assert.throws(() => assertTwoFactorVerified(userId), (err) => {
        assert.equal(err instanceof Error && err.message, "Two-factor verification required");
        return true;
      });
    });
  }
}

after(() => {
  hooks.deregister();
  restoreEnv();
  delete globalThis[stateKey];
});

afterEach(() => {
  restoreEnv();
});

test("a configured auth secret issues a step-up only for that user", async () => {
  process.env.BETTER_AUTH_SECRET = AUTH_SECRET;
  delete process.env.ADMIN_EMAIL;
  let issued = [];
  await inRequest("", async () => {
    writeReauthCookie(USER);
    writeTwoFactorSessionCookie(USER);
    issued = issuedSetCookies();
  });
  assert.ok(issued.length >= 2);
  const header = requestCookieFromSetCookies(issued);
  await inRequest(header, () => {
    assert.equal(isCurrentUserRecentlyReauthed(USER), true);
    assertRecentReauth(USER);
    assertGraceReauth(USER);
    assert.equal(isCurrentUserTwoFactorVerified(USER), true);
    assertTwoFactorVerified(USER);
  });
  await inRequest(header, () => {
    assert.equal(isCurrentUserRecentlyReauthed(OTHER), false);
    assert.throws(() => assertRecentReauth(OTHER), ReauthRequiredError);
    assert.equal(isCurrentUserTwoFactorVerified(OTHER), false);
    assert.throws(() => assertTwoFactorVerified(OTHER), /Two-factor verification required/);
  });
  const foreign = signReauthStamp(USER, Date.now(), ADMIN_MAILBOX);
  await expectReauthRefused(foreign, USER);
  await expectTwoFactorRefused(signTwoFactorCookie(USER, Date.now() + 60_000, ADMIN_MAILBOX), USER);
});

test("missing auth secret does not issue a step-up or two-factor cookie", async () => {
  const setups = [
    () => {
      delete process.env.BETTER_AUTH_SECRET;
      delete process.env.ADMIN_EMAIL;
    },
    () => {
      delete process.env.BETTER_AUTH_SECRET;
      process.env.ADMIN_EMAIL = `  ${ADMIN_MAILBOX}  `;
    },
    () => {
      process.env.BETTER_AUTH_SECRET = "";
      delete process.env.ADMIN_EMAIL;
    },
  ];
  for (const setup of setups) {
    setup();
    await expectNoStepUpCookies(() => writeReauthCookie(USER));
    await expectNoStepUpCookies(() => writeTwoFactorSessionCookie(USER));
    await expectNoStepUpCookies(() => writeTwoFactorDeviceCookie(USER, 60_000));
  }
});

test("a source fallback does not pass the gates when no auth secret or admin email is set", async () => {
  delete process.env.BETTER_AUTH_SECRET;
  delete process.env.ADMIN_EMAIL;
  const now = Date.now();
  for (const key of committedFallbackKeys()) {
    await expectReauthRefused(signReauthStamp(USER, now, key), USER);
    await expectReauthRefused(signReauthCookie(USER, now + 10 * 60 * 1000, key), USER);
    await expectTwoFactorRefused(signTwoFactorCookie(USER, now + 60_000, key), USER);
    await expectTwoFactorRefused(signTwoFactorDeviceCookie(USER, DEVICE, now + 60_000, key), USER);
    await expectReauthRefused(signReauthStamp(OTHER, now, key), USER);
    await expectTwoFactorRefused(signTwoFactorCookie(OTHER, now + 60_000, key), USER);
  }
});

test("a known fallback key does not pass admin step-up or the two-factor gate", async () => {
  delete process.env.BETTER_AUTH_SECRET;
  process.env.ADMIN_EMAIL = `  ${ADMIN_MAILBOX}  `;
  const keys = outsiderKeys();
  assert.ok(keys.includes(ADMIN_MAILBOX));
  const now = Date.now();
  for (const key of keys) {
    await expectReauthRefused(signReauthStamp(USER, now, key), USER);
    await expectReauthRefused(signReauthCookie(USER, now + 10 * 60 * 1000, key), USER);
    await expectTwoFactorRefused(signTwoFactorCookie(USER, now + 60_000, key), USER);
    await expectTwoFactorRefused(signTwoFactorDeviceCookie(USER, DEVICE, now + 60_000, key), USER);
    await expectReauthRefused(signReauthStamp(OTHER, now, key), USER);
    await expectTwoFactorRefused(signTwoFactorCookie(OTHER, now + 60_000, key), USER);
  }
});

test("passkey sign-in does not mint a two-factor cookie when the auth secret is missing", async () => {
  delete process.env.BETTER_AUTH_SECRET;
  process.env.ADMIN_EMAIL = ADMIN_MAILBOX;
  const challenge = "c".repeat(32);
  globalThis[stateKey].challenge = challenge;
  globalThis[stateKey].passkey = {
    id: "credential-placeholder",
    userId: USER,
    publicKey: new Uint8Array([1]),
    counter: 0,
    transports: [],
  };
  globalThis[stateKey].passkeyHandlers = [];
  const plugin = passkeyPlugin();
  const login = plugin.endpoints.passkeyLoginVerify;
  assert.equal(login.path, "/passkey/login/verify");
  const set = [];
  try {
    await login.handler({
      body: {
        challengeId: challenge,
        response: { id: "credential-placeholder" },
      },
      headers: new Headers({ "user-agent": "step-up-test" }),
      request: new Request("https://kidease.ca/api/auth/passkey/login/verify", { method: "POST" }),
      context: {
        internalAdapter: {
          async findUserById(id) {
            return { id, email: ADMIN_MAILBOX };
          },
          async createSession(id) {
            return { id: "session-placeholder", userId: id, token: "session-token-placeholder" };
          },
        },
      },
      async setCookie(name, value) {
        set.push({ name, value });
      },
      json(body) {
        return body;
      },
    });
  } catch {
    // Refusing the step-up cookie may reject the sign-in step. That is safe
    // when no cookie was stored.
  }
  const seen = globalThis[stateKey].webauthnInput;
  assert.equal(seen.expectedChallenge, challenge);
  assert.equal(seen.credential.id, "credential-placeholder");
  for (const cookie of set) {
    assert.equal(parseTwoFactorDevice(cookie.value, ADMIN_MAILBOX), null);
    for (const key of committedFallbackKeys()) {
      assert.equal(parseTwoFactorDevice(cookie.value, key), null);
    }
    await expectTwoFactorRefused(cookie.value, USER);
  }
  assert.equal(set.length, 0);
});
