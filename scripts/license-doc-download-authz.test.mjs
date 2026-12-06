/**
 * Security spec for GET /api/license-docs/{daycareId}.
 *
 * These assertions describe the safe outcome. They fail while any active
 * centre role (staff, read-only, or a custom member with no document grant)
 * can still read the centre's private licence scan.
 *
 * The request walks the same steps as production: the private HTTP guard in
 * src/start.ts, then the route handler. SQL is PGLite. The session is the
 * signed-in user id. The email-code cookie is signed with an obvious
 * placeholder, not a server secret. File bytes are synthetic.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { TWO_FACTOR_COOKIE } from "../src/lib/auth/cookies.ts";
import { signTwoFactorCookie } from "../src/lib/two-factor-cookie.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__licenseDocDownloadAuthz";
const prefix = "license-doc-download-authz:";
const STEP_UP_PLACEHOLDER = "step-up-placeholder";

delete process.env.DATABASE_URL;
delete process.env.BETTER_AUTH_SECRET;

const CENTRE_A = "centre-a";
const CENTRE_B = "centre-b";
const BYTES_A = Buffer.from("%PDF-1.1 centre-a licence scan");
const BYTES_B = Buffer.from("%PDF-1.1 centre-b licence scan");
const FILE_A = `data:application/pdf;base64,${BYTES_A.toString("base64")}`;
const FILE_B = `data:application/pdf;base64,${BYTES_B.toString("base64")}`;

const virtual = {
  start: `
    export function createServerFn() {
      const builder = {
        middleware() { return builder; },
        validator() { return builder; },
        handler(fn) { return fn; },
      };
      return builder;
    }
    export function createMiddleware() {
      const options = {};
      const api = {
        options,
        middleware() { return api; },
        validator(fn) { options.validator = fn; return api; },
        client(fn) { options.client = fn; return api; },
        server(fn) { options.server = fn; return api; },
      };
      return api;
    }
    export function createServerOnlyFn(fn) { return fn; }
    export function createIsomorphicFn() {
      const api = { server(fn) { return fn; }, client(fn) { return fn; } };
      return api;
    }
  `,
  server: `
    export function getRequest() { return globalThis.${stateKey}.request ?? null; }
    export function getCookie(name) {
      const cookies = globalThis.${stateKey}.cookies || {};
      return Object.prototype.hasOwnProperty.call(cookies, name) ? cookies[name] : undefined;
    }
    export function setCookie() {}
    export function setResponseStatus() {}
  `,
  db: `
    export function getSql() { return Promise.resolve(globalThis.${stateKey}.sql); }
    export function getSqlWithin() { return getSql(); }
    export function ensureDbReady() { return Promise.resolve(); }
  `,
  verify: `
    export class UnauthorizedError extends Error {
      constructor() { super("Unauthorized"); this.status = 401; this.name = "UnauthorizedError"; }
    }
    export async function getSessionUser() {
      const id = globalThis.${stateKey}.actorId;
      if (!id) return null;
      return { id, email: null };
    }
    export async function requireUserId() {
      const user = await getSessionUser();
      if (!user) throw new UnauthorizedError();
      return user.id;
    }
    export async function getVerifiedAuthSession() { return null; }
  `,
};

function sourceFile(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find(existsSync) ?? null;
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: `${prefix}start`, shortCircuit: true };
    if (specifier === "@tanstack/react-start/server")
      return { url: `${prefix}server`, shortCircuit: true };
    const file = sourceFile(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    if (file.endsWith(`${join("src", "lib", "db.ts")}`))
      return { url: `${prefix}db`, shortCircuit: true };
    if (file.endsWith(`${join("src", "lib", "auth", "verify.server.ts")}`))
      return { url: `${prefix}verify`, shortCircuit: true };
    return { url: pathToFileURL(file).href, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(prefix)) return nextLoad(url, context);
    return { format: "module", source: virtual[url.slice(prefix.length)], shortCircuit: true };
  },
});

const { blockGovernmentOnPrivateHttp } = await import("../src/lib/server/gov-guard.server.ts");
const { blockOtherMarketOnPrivateHttp } = await import("../src/lib/server/market-guard.server.ts");
const licenseRoute = await import("../src/routes/api/license-docs.$daycareId.ts");
const downloadHandler = licenseRoute.Route.options.server.handlers.GET;

const pg = new PGlite();
await pg.exec(`
  create table daycares (
    id text primary key,
    license_photo text,
    license_expiry date
  );
  create table listing_claims (
    id text primary key,
    daycare_id text,
    user_id text,
    license_photo text,
    created_at timestamptz not null default now()
  );
  create table provider_daycares (user_id text, daycare_id text, primary key (user_id, daycare_id));
  create table centre_members (
    id text primary key,
    daycare_id text not null,
    user_id text not null,
    role text not null,
    status text not null,
    permission_preset text,
    permissions jsonb
  );
  create table "user" (
    id text primary key,
    name text,
    email text,
    "emailVerified" boolean
  );
  create table profiles (
    user_id text primary key,
    role text,
    display_name text,
    phone text,
    city text,
    created_at timestamptz not null default now()
  );
  create table account ("userId" text, "providerId" text);
  create table second_factor_prefs (
    user_id text primary key,
    parent_opt_in boolean,
    provider_grace_started_at timestamptz
  );
`);

function state() {
  return globalThis[stateKey];
}

function sqlFor(database) {
  const run = async (text, values = []) => (await database.query(text, values)).rows;
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values = []) => run(text, values);
  return sql;
}

async function seed() {
  await pg.exec(`
    delete from second_factor_prefs;
    delete from centre_members;
    delete from provider_daycares;
    delete from listing_claims;
    delete from profiles;
    delete from account;
    delete from "user";
    delete from daycares;
  `);
  await pg.query(`insert into daycares (id, license_photo) values ($1, $2), ($3, $4)`, [
    CENTRE_A,
    FILE_A,
    CENTRE_B,
    FILE_B,
  ]);
  const people = [
    ["owner-a", "Owner A", "owner.a@example.invalid", "provider"],
    ["staff-a", "Staff A", "staff.a@example.invalid", "provider"],
    ["reader-a", "Reader A", "reader.a@example.invalid", "provider"],
    ["custom-a", "Custom A", "custom.a@example.invalid", "provider"],
    ["revoked-a", "Revoked A", "revoked.a@example.invalid", "provider"],
    ["parent-staff", "Parent Staff", "parent.staff@example.invalid", "parent"],
    ["stranger", "Stranger", "stranger@example.invalid", "provider"],
    ["dual", "Dual", "dual@example.invalid", "provider"],
  ];
  for (const [id, name, email, role] of people) {
    await pg.query(
      `insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, true)`,
      [id, name, email],
    );
    await pg.query(`insert into profiles (user_id, role) values ($1, $2)`, [id, role]);
  }
  await pg.query(
    `insert into provider_daycares (user_id, daycare_id) values ('owner-a', $1), ('dual', $1)`,
    [CENTRE_A],
  );
  const members = [
    ["cm-staff", CENTRE_A, "staff-a", "staff", "active", null, null],
    ["cm-reader", CENTRE_A, "reader-a", "read_only", "active", null, null],
    ["cm-custom", CENTRE_A, "custom-a", "staff", "active", "custom", "{}"],
    ["cm-revoked", CENTRE_A, "revoked-a", "staff", "revoked", null, null],
    ["cm-parent", CENTRE_A, "parent-staff", "staff", "active", null, null],
    ["cm-dual", CENTRE_B, "dual", "staff", "active", null, null],
  ];
  for (const row of members) {
    await pg.query(
      `insert into centre_members (id, daycare_id, user_id, role, status, permission_preset, permissions)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      row,
    );
  }
  const now = new Date().toISOString();
  await pg.query(
    `insert into second_factor_prefs (user_id, provider_grace_started_at) values
      ('owner-a', $1), ('staff-a', $1), ('parent-staff', $1), ('dual', $1), ('revoked-a', $1)`,
    [now],
  );
}

function signIn(actorId, { verified = false } = {}) {
  state().actorId = actorId;
  state().cookies = {};
  if (verified) {
    process.env.BETTER_AUTH_SECRET = STEP_UP_PLACEHOLDER;
    state().cookies[TWO_FACTOR_COOKIE] = signTwoFactorCookie(
      actorId,
      Date.now() + 60 * 60 * 1000,
      STEP_UP_PLACEHOLDER,
    );
  } else {
    delete process.env.BETTER_AUTH_SECRET;
  }
}

async function storedPhoto(daycareId) {
  const rows = await pg.query(`select license_photo from daycares where id = $1`, [daycareId]);
  return rows.rows[0]?.license_photo ?? null;
}

/**
 * src/start.ts runs the government/private-zone guard, then the market guard,
 * then the route. A blocked response never reaches the licence handler.
 */
async function download(daycareId) {
  const request = new Request(
    `https://kidease.test/api/license-docs/${encodeURIComponent(daycareId)}`,
  );
  state().request = request;
  const zoned = await blockGovernmentOnPrivateHttp(request);
  if (zoned) return zoned;
  const marketed = await blockOtherMarketOnPrivateHttp();
  if (marketed) return marketed;
  return downloadHandler({ params: { daycareId }, request });
}

async function readBody(response) {
  return Buffer.from(await response.arrayBuffer());
}

function leaked(body, secret) {
  return body.equals(secret) || body.includes(secret);
}

beforeEach(async () => {
  delete process.env.BETTER_AUTH_SECRET;
  globalThis[stateKey] = { actorId: null, request: null, cookies: {}, sql: sqlFor(pg) };
  await seed();
});

after(async () => {
  await pg.close();
  hooks.deregister();
  delete globalThis[stateKey];
  delete process.env.BETTER_AUTH_SECRET;
});

describe("licence scan download", { concurrency: false }, () => {
  test("the centre owner inside the email-code grace window receives only that centre's scan", async () => {
    signIn("owner-a");
    const before = await storedPhoto(CENTRE_A);
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(response.status, 200);
    assert.equal(body.equals(BYTES_A), true);
    assert.equal(leaked(body, BYTES_B), false);
    assert.equal(await storedPhoto(CENTRE_A), before);
    assert.equal(await storedPhoto(CENTRE_B), FILE_B);
  });

  test("the centre owner does not receive another centre's scan", async () => {
    signIn("owner-a");
    const beforeB = await storedPhoto(CENTRE_B);
    const response = await download(CENTRE_B);
    const body = await readBody(response);
    assert.notEqual(response.status, 200);
    assert.equal(leaked(body, BYTES_A), false);
    assert.equal(leaked(body, BYTES_B), false);
    assert.equal(await storedPhoto(CENTRE_B), beforeB);
  });

  test("an owner whose email-code grace has ended and who has no email code does not receive the scan", async () => {
    signIn("owner-a");
    await pg.query(
      `update second_factor_prefs set provider_grace_started_at = '2000-01-01T00:00:00Z' where user_id = 'owner-a'`,
    );
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.notEqual(response.status, 200);
    assert.equal(leaked(body, BYTES_A), false);
    assert.equal(await storedPhoto(CENTRE_A), FILE_A);
  });

  test("an owner past the grace window who passed the email-code check receives that centre's scan", async () => {
    await pg.query(
      `update second_factor_prefs set provider_grace_started_at = '2000-01-01T00:00:00Z' where user_id = 'owner-a'`,
    );
    signIn("owner-a", { verified: true });
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(response.status, 200);
    assert.equal(body.equals(BYTES_A), true);
    assert.equal(leaked(body, BYTES_B), false);
  });

  test("a signed-in stranger with no centre role does not receive the scan", async () => {
    signIn("stranger");
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.notEqual(response.status, 200);
    assert.equal(leaked(body, BYTES_A), false);
  });

  test("a revoked staff membership does not receive the scan", async () => {
    signIn("revoked-a");
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.notEqual(response.status, 200);
    assert.equal(leaked(body, BYTES_A), false);
    assert.equal(await storedPhoto(CENTRE_A), FILE_A);
  });

  test("a guest with no session does not receive the scan", async () => {
    signIn(null);
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.notEqual(response.status, 200);
    assert.equal(leaked(body, BYTES_A), false);
    assert.equal(await storedPhoto(CENTRE_A), FILE_A);
  });

  test("staff whose email-code grace has ended and who have no email code do not receive the scan", async () => {
    signIn("staff-a");
    await pg.query(
      `update second_factor_prefs set provider_grace_started_at = '2000-01-01T00:00:00Z' where user_id = 'staff-a'`,
    );
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(body.equals(BYTES_A), false);
    assert.notEqual(response.status, 200);
    assert.equal(await storedPhoto(CENTRE_A), FILE_A);
  });

  test("staff inside the email-code grace window do not receive their centre's licence scan", async () => {
    signIn("staff-a");
    const before = await storedPhoto(CENTRE_A);
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(body.equals(BYTES_A), false, "staff received the centre licence scan");
    assert.notEqual(response.status, 200, `staff download status ${response.status}`);
    assert.equal(leaked(body, BYTES_B), false);
    assert.equal(await storedPhoto(CENTRE_A), before);
    assert.equal(await storedPhoto(CENTRE_B), FILE_B);
  });

  test("a read-only member who passed the email-code check does not receive the licence scan", async () => {
    await pg.query(
      `insert into second_factor_prefs (user_id, provider_grace_started_at) values ('reader-a', '2000-01-01T00:00:00Z')`,
    );
    signIn("reader-a", { verified: true });
    const before = await storedPhoto(CENTRE_A);
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(body.equals(BYTES_A), false, "read-only member received the centre licence scan");
    assert.notEqual(response.status, 200, `read-only download status ${response.status}`);
    assert.equal(await storedPhoto(CENTRE_A), before);
  });

  test("staff with no document grant, and no email code, do not receive the licence scan", async () => {
    signIn("custom-a");
    const before = await storedPhoto(CENTRE_A);
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(body.equals(BYTES_A), false, "custom staff received the centre licence scan");
    assert.notEqual(response.status, 200, `custom staff download status ${response.status}`);
    assert.equal(await storedPhoto(CENTRE_A), before);
  });

  test("staff at one centre do not receive another centre's licence scan", async () => {
    signIn("staff-a");
    const beforeB = await storedPhoto(CENTRE_B);
    const response = await download(CENTRE_B);
    const body = await readBody(response);
    assert.notEqual(response.status, 200);
    assert.equal(leaked(body, BYTES_A), false);
    assert.equal(leaked(body, BYTES_B), false);
    assert.equal(await storedPhoto(CENTRE_B), beforeB);
  });

  test("an owner of one centre who is only staff at another does not receive the other centre's scan", async () => {
    signIn("dual");
    const own = await download(CENTRE_A);
    const ownBody = await readBody(own);
    assert.equal(own.status, 200);
    assert.equal(ownBody.equals(BYTES_A), true);
    assert.equal(leaked(ownBody, BYTES_B), false);

    const other = await download(CENTRE_B);
    const otherBody = await readBody(other);
    assert.equal(
      otherBody.equals(BYTES_B),
      false,
      "staff membership received the other centre licence scan",
    );
    assert.notEqual(other.status, 200, `staff centre download status ${other.status}`);
    assert.equal(leaked(otherBody, BYTES_A), false);
    assert.equal(await storedPhoto(CENTRE_A), FILE_A);
    assert.equal(await storedPhoto(CENTRE_B), FILE_B);
  });

  test("a parent-role staff login is stopped before the licence file is read", async () => {
    signIn("parent-staff");
    const response = await download(CENTRE_A);
    const body = await readBody(response);
    assert.equal(response.status, 403);
    assert.equal(leaked(body, BYTES_A), false);
    assert.equal(await storedPhoto(CENTRE_A), FILE_A);
  });
});
