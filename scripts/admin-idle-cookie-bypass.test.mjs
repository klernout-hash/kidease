/**
 * Spec for the admin idle cookie. These tests fail while any non-empty
 * `__Host-kidease.admin.seen` / `__Secure-kidease.admin.seen` value is treated
 * as a fresh 30-minute window.
 *
 * A proof the desk may accept is:
 *   body = base64url(JSON { v:1, uid, sid, exp })
 *   value = body + "." + base64url(HMAC-SHA256(secret, "admin-idle:" + body))
 * secret is BETTER_AUTH_SECRET, then ADMIN_EMAIL, then the preview fallback,
 * trimmed, the same order as `secret()` in src/lib/server/reauth.server.ts.
 * uid is the signed-in user id. sid is that session's unsigned token.
 * exp is a millisecond timestamp and must be in the future.
 * The proof has to match the session that was authorized for the action.
 * A missing cookie still uses per-session last-seen and session.createdAt.
 * Rejecting a proof must not write admin_idle_seen or a new idle cookie.
 */
import assert from "node:assert/strict";
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { parse as parseCookie } from "cookie-es";
import { KIDEASE_OPERATOR_EMAIL } from "../src/lib/admin-email.ts";
import {
  ADMIN_IDLE_COOKIE,
  SESSION_TOKEN_COOKIE,
  SHARED_ADMIN_IDLE_COOKIE,
  TWO_FACTOR_COOKIE,
  unsignedSessionToken,
} from "../src/lib/auth/cookies.ts";
import { ADMIN_IDLE_TTL_MS } from "../src/lib/reauth.ts";
import { signTwoFactorCookie } from "../src/lib/two-factor-cookie.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const key = "__kideaseAdminIdleBypassTest";
const prefix = "kidease-admin-idle-bypass-test:";
const testSecret = "local-admin-idle-bypass-only";
const operatorId = "synthetic-operator";
const sessionToken = "synthetic-session-token-only";
const childId = "child-synthetic";
const allergy = "peanuts";
const parentEmail = "parent@example.test";
const parentPhone = "555-0134";
const modules = {
  transport: `
    export function createMiddleware() {
      const chain = {
        client() { return chain; },
        server(run) { chain.run = run; return chain; },
      };
      return chain;
    }
    export function createServerOnlyFn(fn) { return fn; }
    export function createServerFn() {
      let guards = [];
      let validate = (value) => value;
      return {
        middleware(value) { guards = value; return this; },
        validator(value) { validate = value; return this; },
        handler(run) {
          return async (input = {}) => {
            const data = validate(input.data);
            const next = (index, context) => index === guards.length
              ? run({ data, context })
              : guards[index].run({
                  context,
                  next: (value) => next(index + 1, { ...context, ...(value?.context || {}) }),
                });
            return next(0, {});
          };
        },
      };
    }`,
  request: `
    export const getRequest = () => globalThis.${key}.request;
    export const getCookie = (name) => globalThis.${key}.cookie(name);
    export const setCookie = (name, value, options) => {
      globalThis.${key}.responseCookies.push({ name, value, options });
    };
    export const setResponseHeader = (name, value) => globalThis.${key}.responseHeaders.set(name, value);`,
  db: `export const getSql = async () => globalThis.${key}.sql;`,
  auth: `
    export const authConfigured = true;
    export const auth = { api: { getSession: (input) => globalThis.${key}.auth.api.getSession(input) } };
    export const readSessionToken = () => globalThis.${key}.rawSessionToken();`,
  notify: `
    export const ADMIN_EMAIL = "placeholder@example.test";
    export const lookupUser = async (userId) => {
      const user = globalThis.${key}.memory.user.find((row) => row.id === userId);
      return user
        ? { ...user, emailVerified: user.emailVerified === true }
        : { email: null, emailVerified: false, name: null };
    };
    export const notifyPlatform = async () => {};`,
  viewAs: `
    export const effectiveSessionUser = async (session) => ({ id: session.id, email: session.email });`,
};
const replacements = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/server.ts", "auth"],
    ["src/lib/server/notify.ts", "notify"],
    ["src/lib/server/view-as.ts", "viewAs"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);

function sourceFile(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find((item) => existsSync(item)) ?? null;
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: `${prefix}transport`, shortCircuit: true };
    if (specifier === "@tanstack/react-start/server") return { url: `${prefix}request`, shortCircuit: true };
    const file = sourceFile(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    const url = pathToFileURL(file).href;
    const mock = replacements.get(url);
    return { url: mock ? `${prefix}${mock}` : url, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (url.startsWith(prefix))
      return { format: "module", source: modules[url.slice(prefix.length)], shortCircuit: true };
    const loaded = nextLoad(url, context);
    const syntheticEnvModules = [
      "/src/lib/auth/verify.server.ts",
      "/src/lib/server/two-factor.server.ts",
      "/src/lib/server/reauth.server.ts",
    ];
    if (!syntheticEnvModules.some((file) => url.endsWith(file))) return loaded;
    const source = `const process = { get env() { return globalThis.${key}.env; } };\n${Buffer.from(loaded.source).toString("utf8")}`;
    return { ...loaded, source };
  },
});

function state() {
  return globalThis[key];
}

function signSessionCookie(token) {
  const sig = createHmac("sha256", testSecret).update(token).digest("base64");
  return `${token}.${sig}`;
}

/** Contract the idle cookie must verify. See the file header. */
export function signAdminIdleProof(userId, sid, exp, secret = testSecret) {
  const body = Buffer.from(
    JSON.stringify({ v: 1, uid: userId, sid, exp: Math.floor(exp) }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(`admin-idle:${body}`).digest("base64url");
  return `${body}.${sig}`;
}

function idleProofAccepts(raw, userId, sid, secret, now = Date.now()) {
  if (!raw || !secret) return false;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return false;
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = createHmac("sha256", secret).update(`admin-idle:${body}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  return (
    payload?.v === 1 &&
    payload.uid === userId &&
    payload.sid === sid &&
    Number.isFinite(payload.exp) &&
    payload.exp > now
  );
}

function setCookies(cookies) {
  const headers = new Headers({
    host: "127.0.0.1:8081",
    cookie: Object.entries(cookies)
      .filter(([, value]) => value != null)
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join("; "),
  });
  state().request = new Request("http://127.0.0.1:8081/_serverFn", { method: "POST", headers });
}

function reset() {
  const now = Date.now();
  const memory = {
    user: [
      {
        id: operatorId,
        name: "Synthetic Operator",
        email: KIDEASE_OPERATOR_EMAIL,
        emailVerified: true,
        createdAt: new Date(now - 2 * 60 * 60 * 1000),
        updatedAt: new Date(now),
      },
    ],
    session: [
      {
        id: "synthetic-session",
        token: sessionToken,
        userId: operatorId,
        createdAt: new Date(now - 2 * 60 * 60 * 1000),
        updatedAt: new Date(now - 2 * 60 * 60 * 1000),
        expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000),
      },
    ],
    account: [],
    verification: [],
  };
  const fixture = {
    memory,
    env: {
      BETTER_AUTH_SECRET: testSecret,
      FEATURE_PERSISTENT_SESSIONS: "0",
    },
    request: null,
    responseCookies: [],
    responseHeaders: new Map(),
    idleTouches: 0,
    touchedSession: null,
    childReads: 0,
    childAudits: 0,
    peopleReads: 0,
    documentStatus: "pending",
    licenseStatus: "unverified",
    centreUpdates: 0,
    seenAt: null,
  };
  fixture.auth = betterAuth({
    secret: testSecret,
    baseURL: "http://127.0.0.1:8081",
    database: memoryAdapter(memory),
    advanced: {
      useSecureCookies: false,
      cookies: { session_token: { name: SESSION_TOKEN_COOKIE } },
    },
    session: { cookieCache: { enabled: false }, disableSessionRefresh: true },
    logger: { disabled: true },
  });
  fixture.cookie = (name) => {
    const header = fixture.request?.headers.get("cookie") || "";
    return parseCookie(header)[name];
  };
  fixture.rawSessionToken = () => unsignedSessionToken(fixture.cookie(SESSION_TOKEN_COOKIE));
  fixture.query = async (text, values = []) => {
    if (/insert into profiles/i.test(text)) return [];
    if (/select role from profiles/i.test(text)) return [{ role: "admin" }];
    if (/select seen_at from admin_idle_seen/i.test(text))
      return fixture.seenAt ? [{ seen_at: fixture.seenAt }] : [];
    if (/insert into admin_idle_seen/i.test(text)) {
      fixture.idleTouches += 1;
      fixture.touchedSession = values[1];
      fixture.seenAt = new Date();
      return [];
    }
    if (/select "createdAt" from "session"/i.test(text))
      return fixture.memory.session.filter((row) => row.token === values[0] && row.userId === values[1]);
    if (/from children/i.test(text)) {
      fixture.childReads += 1;
      if (values[0] !== childId) return [];
      return [
        {
          id: childId,
          name: "Synthetic Child",
          immunization_status: "on_file",
          immunization_note: "",
          allergies: allergy,
          medications: "",
        },
      ];
    }
    if (/insert into child_profile_access/i.test(text)) {
      fixture.childAudits += 1;
      return [];
    }
    if (/from profiles p/i.test(text)) {
      fixture.peopleReads += 1;
      return [
        {
          user_id: "synthetic-parent",
          name: "Synthetic Parent",
          email: parentEmail,
          phone: parentPhone,
          city: "Winnipeg",
          role: "parent",
          created_at: new Date(now - 86_400_000).toISOString(),
          daycare_name: null,
        },
      ];
    }
    if (/update centre_documents/i.test(text)) {
      fixture.documentStatus = values[0];
      return [{ id: "doc-synthetic" }];
    }
    if (/from daycares where id/i.test(text)) {
      return [
        {
          id: "centre-synthetic",
          name: "Synthetic Centre",
          slug: "synthetic-centre",
          city: "Winnipeg",
          province: "MB",
          license_number: "MB-000",
          license_status: fixture.licenseStatus,
        },
      ];
    }
    if (/update daycares/i.test(text)) {
      fixture.centreUpdates += 1;
      fixture.licenseStatus = "matched";
      return [{ id: "centre-synthetic" }];
    }
    throw new Error(`Unexpected SQL: ${text.replace(/\s+/g, " ").slice(0, 180)}`);
  };
  fixture.sql = (parts, ...values) => fixture.query(parts.reduce((text, part, i) => text + (i ? `$${i}` : "") + part, ""), values);
  fixture.sql.query = fixture.query;
  globalThis[key] = fixture;
  fixture.baseCookies = {
    [SESSION_TOKEN_COOKIE]: signSessionCookie(sessionToken),
    [TWO_FACTOR_COOKIE]: signTwoFactorCookie(operatorId, now + 7 * 24 * 60 * 60 * 1000, testSecret),
  };
  setCookies(fixture.baseCookies);
  return fixture;
}

function staleDesk() {
  const old = new Date(Date.now() - ADMIN_IDLE_TTL_MS - 60_000);
  state().memory.session[0].createdAt = old;
  state().seenAt = old;
  state().idleTouches = 0;
  state().responseCookies = [];
  state().childReads = 0;
  state().childAudits = 0;
  state().peopleReads = 0;
  state().documentStatus = "pending";
  state().licenseStatus = "unverified";
  state().centreUpdates = 0;
}

function cookiesWithIdle(value, name = ADMIN_IDLE_COOKIE) {
  return { ...state().baseCookies, [name]: value };
}

async function settle(run) {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    return { ok: false, error };
  }
}

const previousDocumentsFlag = process.env.FEATURE_CENTRE_DOCUMENTS;
process.env.FEATURE_CENTRE_DOCUMENTS = "1";

const { readAdminChildHealth } = await import("../src/lib/server/child-health-log.ts");
const { searchAdminUsers } = await import("../src/lib/server/admin-people.ts");
const { reviewCentreDocument } = await import("../src/lib/server/centre-documents.ts");
const { reviewLicense } = await import("../src/lib/server/trust.ts");
const { canContinueAdminSession } = await import("../src/lib/server/reauth.ts");
const { assertAdminDesk } = await import("../src/lib/server/roles.ts");

after(() => {
  if (previousDocumentsFlag === undefined) delete process.env.FEATURE_CENTRE_DOCUMENTS;
  else process.env.FEATURE_CENTRE_DOCUMENTS = previousDocumentsFlag;
  hooks.deregister();
});

describe("admin idle cookie bypass", { concurrency: false }, () => {
beforeEach(() => {
  reset();
});

test("a fresh last-seen stamp still opens the child record without an idle cookie", async () => {
  state().memory.session[0].createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  state().seenAt = new Date(Date.now() - 5 * 60 * 1000);
  setCookies(state().baseCookies);
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.value?.allergies, allergy);
  assert.equal(state().childReads, 1);
  const written = state().responseCookies.filter((cookie) => cookie.name === ADMIN_IDLE_COOKIE);
  assert.equal(written.length, 1);
  assert.equal(idleProofAccepts(written[0].value, operatorId, sessionToken, testSecret), true);
});

test("no idle cookie and a stale desk refuses the child record without writing last-seen", async () => {
  staleDesk();
  setCookies(state().baseCookies);
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false);
  assert.match(result.error?.message || "", /Admin session timed out/);
  assert.equal(state().childReads, 0);
  assert.equal(state().childAudits, 0);
  assert.equal(state().idleTouches, 0);
});

test("a signed idle proof for this user and session still opens the child record", async () => {
  staleDesk();
  const proof = signAdminIdleProof(operatorId, sessionToken, Date.now() + 10 * 60 * 1000);
  assert.equal(idleProofAccepts(proof, operatorId, sessionToken, testSecret), true);
  setCookies(cookiesWithIdle(proof));
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.value?.allergies, allergy);
  assert.equal(state().touchedSession, sessionToken);
  const written = state().responseCookies.filter((cookie) => cookie.name === ADMIN_IDLE_COOKIE);
  assert.equal(written.length, 1);
  assert.equal(idleProofAccepts(written[0].value, operatorId, sessionToken, testSecret), true);
});

for (const [label, value] of [
  ["marker written by the desk", "1"],
  ["any other non-empty string", "forged"],
  ["zero", "0"],
]) {
  test(`unsigned host idle cookie (${label}) does not keep the child record open`, async () => {
    staleDesk();
    setCookies(cookiesWithIdle(value));
    const result = await settle(() => readAdminChildHealth({ data: { childId } }));
    assert.equal(result.ok, false, JSON.stringify(result.value));
    assert.match(result.error?.message || "", /Admin session timed out/);
    assert.equal(state().childReads, 0);
    assert.equal(state().childAudits, 0);
    assert.equal(state().idleTouches, 0);
    assert.equal(
      state().responseCookies.some((cookie) => cookie.name === ADMIN_IDLE_COOKIE || cookie.name === SHARED_ADMIN_IDLE_COOKIE),
      false,
    );
  });
}

test("unsigned shared idle cookie does not keep the child record open", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("1", SHARED_ADMIN_IDLE_COOKIE));
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.match(result.error?.message || "", /Admin session timed out/);
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
});

test("a signed proof for another session does not open this session's child record", async () => {
  staleDesk();
  const proof = signAdminIdleProof(operatorId, "synthetic-other-session", Date.now() + 10 * 60 * 1000);
  setCookies(cookiesWithIdle(proof));
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.match(result.error?.message || "", /Admin session timed out/);
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
  assert.equal(state().touchedSession, null);
});

test("a signed proof for another user does not open the child record", async () => {
  staleDesk();
  const proof = signAdminIdleProof("synthetic-other-user", sessionToken, Date.now() + 10 * 60 * 1000);
  setCookies(cookiesWithIdle(proof));
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
});

test("an expired signed proof does not open the child record or slide last-seen", async () => {
  staleDesk();
  const proof = signAdminIdleProof(operatorId, sessionToken, Date.now() - 1000);
  setCookies(cookiesWithIdle(proof));
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.match(result.error?.message || "", /Admin session timed out/);
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
});

test("a signature under a different secret does not open the child record", async () => {
  staleDesk();
  const proof = signAdminIdleProof(operatorId, sessionToken, Date.now() + 10 * 60 * 1000, "local-other-secret");
  setCookies(cookiesWithIdle(proof));
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
});

test("unsigned idle cookie does not return parent phone or email from people search", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("1"));
  const result = await settle(() => searchAdminUsers({ data: { q: "parent" } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.match(result.error?.message || "", /Admin session timed out/);
  assert.equal(state().peopleReads, 0);
  assert.equal(state().idleTouches, 0);
});

test("fresh last-seen still returns the parent row from people search", async () => {
  state().seenAt = new Date(Date.now() - 5 * 60 * 1000);
  state().memory.session[0].createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  setCookies(state().baseCookies);
  const result = await settle(() => searchAdminUsers({ data: { q: "parent" } }));
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.value?.[0]?.email, parentEmail);
  assert.equal(result.value?.[0]?.phone, parentPhone);
});

test("unsigned idle cookie does not approve a centre document", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("forged"));
  const result = await settle(() =>
    reviewCentreDocument({ data: { documentId: "doc-synthetic", decision: "approved" } }),
  );
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.match(result.error?.message || "", /Admin session timed out/);
  assert.equal(state().documentStatus, "pending");
  assert.equal(state().idleTouches, 0);
});

test("unsigned idle cookie does not mark a licence matched or slide the desk", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("1"));
  const result = await settle(() =>
    reviewLicense({ data: { daycareId: "centre-synthetic", action: "matched" } }),
  );
  assert.equal(state().licenseStatus, "unverified");
  assert.equal(state().centreUpdates, 0);
  assert.equal(state().idleTouches, 0);
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.match(result.error?.message || "", /Admin session timed out/);
  setCookies(state().baseCookies);
  const later = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(later.ok, false, JSON.stringify(later.value));
  assert.equal(state().childReads, 0);
});

test("unsigned idle cookie does not continue the admin session", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("1"));
  const result = await settle(() => canContinueAdminSession());
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.value?.ok, false);
  assert.equal(state().idleTouches, 0);
  assert.equal(
    state().responseCookies.some((cookie) => cookie.name === ADMIN_IDLE_COOKIE),
    false,
  );
});

test("opening the desk with an unsigned idle cookie does not slide last-seen", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("1"));
  const opened = await settle(() => assertAdminDesk());
  assert.equal(opened.ok, true, opened.error?.message);
  assert.equal(state().idleTouches, 0);
  setCookies(state().baseCookies);
  const result = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(result.ok, false, JSON.stringify(result.value));
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
});

test("one unsigned idle cookie must not make a later cookieless request fresh", async () => {
  staleDesk();
  setCookies(cookiesWithIdle("1"));
  const first = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(first.ok, false, JSON.stringify(first.value));
  assert.equal(state().idleTouches, 0);
  setCookies(state().baseCookies);
  const second = await settle(() => readAdminChildHealth({ data: { childId } }));
  assert.equal(second.ok, false, JSON.stringify(second.value));
  assert.equal(state().childReads, 0);
  assert.equal(state().idleTouches, 0);
});
});
