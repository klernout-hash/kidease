/**
 * Persistent sign-in must not treat a caller-chosen shell as the phone app.
 *
 * These tests fail while a signed-in caller can send a User-Agent containing
 * KidEaseNative, a shell flag, or a ke_store=microsoft cookie, with the
 * biometric flag set, and receive a 400-day session plus a step-up secret that
 * confirms the reauth cookie. Pickup changes, child deletion, payout-bank
 * setup, and email change then proceed with that cookie alone.
 *
 * They pass once those caller-chosen signals do not grant a shell session or
 * a usable step-up, an existing step-up hash is left in place unless the
 * current secret is presented, and the four actions still require a real
 * step-up. Password change is not covered: it still checks the current
 * password when a reauth cookie is already present.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getResponseHeaders } from "@tanstack/react-start/server";
import { emptyChild } from "../src/lib/child-profile.ts";
import { REAUTH_REQUIRED_MESSAGE } from "../src/lib/reauth.ts";
import { sha256Hex, signSessionToken } from "../src/lib/persistent-session.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const DAY_SEC = 24 * 60 * 60;
const SHELL_MAX_AGE = 400 * DAY_SEC;
const IDLE_LIMIT_MS = 13 * 60 * 60 * 1000;
const PARENT_ID = "parent-spoof";
const EMAIL = "parent-spoof@example.test";
const NEXT_EMAIL = "other-spoof@example.test";
const CHILD_ID = "ch-ada";
const PICKUP = "Ada Parent";
const ATTACK_PICKUP = "Mallory Example";
const CENTRE_ID = "centre-spoof";
const PLACEHOLDER_SECRET = "placeholder-not-a-real-secret-value";
const STEP_PLACEHOLDER = "placeholder-existing-step-up";

globalThis.__viteEnv = { SSR: true, DEV: false, PROD: true, MODE: "test" };
process.env.BETTER_AUTH_SECRET = PLACEHOLDER_SECRET;
process.env.FEATURE_PERSISTENT_SESSIONS = "1";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.KIDEASE_CONNECT_PAYMENTS;
delete process.env.KIDEASE_CONNECT_LIVE;

// Vite inlines this glob in the server bundle. The test reads the same SQL files.
const migrationSql = Object.fromEntries(
  readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .map((name) => [`/migrations/${name}`, readFileSync(join(root, "migrations", name), "utf8")]),
);
globalThis.__kideaseMigrationSql = migrationSql;

const outbound = [];
globalThis.fetch = async (input) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
  outbound.push(String(raw || ""));
  throw new Error("outbound network is blocked in this test");
};

function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:")) file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  const isFile = (candidate) => {
    try {
      return statSync(candidate).isFile();
    } catch {
      return false;
    }
  };
  return (
    [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`, join(file, "index.ts"), join(file, "index.tsx")].find(isFile) ??
    null
  );
}

const startMod = "test:tanstack-react-start";
const startSource = `
export function createServerOnlyFn(fn) { return fn; }
export function createIsomorphicFn() {
  const fn = () => fn;
  fn.client = () => fn;
  fn.server = () => fn;
  return fn;
}
export function createMiddleware() {
  const builder = {
    middleware() { return builder; },
    client() { return builder; },
    server(fn) { builder.handle = fn; return builder; },
  };
  return builder;
}
export function createServerFn() {
  const builder = {
    middleware(list) { builder.middlewareList = list; return builder; },
    validator(fn) { builder.validate = fn; return builder; },
    handler(fn) { builder.handle = fn; return builder; },
  };
  builder.__executeServer = async (opts) => {
    let data = opts?.data;
    if (builder.validate) data = await builder.validate(data);
    const chain = builder.middlewareList || [];
    let index = 0;
    const step = async (context) => {
      if (index >= chain.length) return builder.handle({ data, context });
      const mw = chain[index++];
      if (!mw?.handle) return step(context);
      return mw.handle({
        data,
        context,
        next: (nextCtx = {}) => step({ ...context, ...(nextCtx.context || {}) }),
      });
    };
    return { result: await step({}) };
  };
  return builder;
}
`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: startMod, shortCircuit: true };
    const file = resolveSource(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    return { url: pathToFileURL(file).href, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (url === startMod) return { format: "module", source: startSource, shortCircuit: true };
    const loaded = nextLoad(url, context);
    const finish = (result) => {
      if (!url.includes("/src/") || !result?.source) return result;
      let source = String(result.source).replaceAll("import.meta.env", "globalThis.__viteEnv");
      if (url.endsWith("/src/lib/server/pglite-sql.ts")) {
        source = source.replace(
          /const migrations = import\.meta\.glob\([\s\S]*?\) as Record<string, string>;/,
          "const migrations = globalThis.__kideaseMigrationSql;",
        );
      }
      return { ...result, source };
    };
    return loaded && typeof loaded.then === "function" ? loaded.then(finish) : finish(loaded);
  },
});

const eventStorage = globalThis[Symbol.for("tanstack-start:event-storage")];
const startStorage = globalThis[Symbol.for("tanstack-start:start-storage-context")];

let api;

async function loadApi() {
  if (api) return api;
  const [sessionFns, family, payments, security, db, auth] = await Promise.all([
    import("../src/lib/server/persistent-session.ts"),
    import("../src/lib/server/family.ts"),
    import("../src/lib/server/connect-payments.ts"),
    import("../src/lib/server/account-security.ts"),
    import("../src/lib/db.ts"),
    import("../src/lib/auth/server.ts"),
  ]);
  const sql = await db.getSql();
  api = { sessionFns, family, payments, security, sql, authSigningSecret: auth.authSigningSecret };
  return api;
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function absorb(jar, setCookies) {
  for (const line of setCookies) {
    const pair = String(line).split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const maxAge = /(?:^|;\s*)Max-Age=(\d+)/i.exec(line);
    if (maxAge && Number(maxAge[1]) === 0) jar.delete(name);
    else if (name) jar.set(name, value);
  }
}

function longCookie(setCookies) {
  return setCookies.some((line) => {
    const match = /(?:^|;\s*)Max-Age=(\d+)/i.exec(line);
    return Boolean(match && Number(match[1]) >= SHELL_MAX_AGE);
  });
}

function attackHeaders(spoof) {
  const headers = { host: "kidease.test", "user-agent": spoof.userAgent };
  if (spoof.secFetchSite) headers["sec-fetch-site"] = spoof.secFetchSite;
  headers["sec-fetch-mode"] = "cors";
  headers["sec-fetch-dest"] = "empty";
  return headers;
}

async function invoke(fn, data, jar, spoof) {
  const headers = new Headers(attackHeaders(spoof));
  const cookie = cookieHeader(jar);
  if (cookie) headers.set("cookie", cookie);
  const request = new Request("https://kidease.test/_server", { method: "POST", headers });
  return startStorage.run(
    { startOptions: {}, request, contextAfterGlobalMiddlewares: {} },
    () =>
      eventStorage.run({ request, requestUrl: new URL(request.url) }, async () => {
        const executed = await fn.__executeServer({ data, method: "POST", context: {} });
        const setCookies = getResponseHeaders().getSetCookie();
        absorb(jar, setCookies);
        if (executed && Object.prototype.hasOwnProperty.call(executed, "error") && executed.error) {
          throw executed.error;
        }
        return { result: executed?.result, setCookies };
      }),
  );
}

async function resetRows(sql) {
  await sql`delete from device_sessions where user_id = ${PARENT_ID}`;
  await sql`delete from stripe_checkout_errors where user_id = ${PARENT_ID}`.catch(() => undefined);
  await sql`delete from stripe_accounts where daycare_id = ${CENTRE_ID}`.catch(() => undefined);
  await sql`delete from children where id = ${CHILD_ID}`;
  await sql`delete from provider_daycares where user_id = ${PARENT_ID}`;
  await sql`delete from bookings where user_id = ${PARENT_ID}`.catch(() => undefined);
  await sql`delete from "session" where "userId" = ${PARENT_ID}`;
  await sql`delete from profiles where user_id = ${PARENT_ID}`;
  await sql`delete from "user" where id = ${PARENT_ID}`;
  await sql`delete from daycares where id = ${CENTRE_ID}`.catch(() => undefined);
}

async function seedWorld(sql, signingSecret, stepHash) {
  const token = randomBytes(18).toString("base64url");
  const signed = await signSessionToken(token, signingSecret);
  const sessionId = "sess-spoof";
  const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await sql`
    insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
    values (${PARENT_ID}, ${"Parent Example"}, ${EMAIL}, true, now(), now())
  `;
  await sql`
    insert into "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId")
    values (${sessionId}, ${soon}, ${token}, now(), now(), ${PARENT_ID})
  `;
  await sql`insert into profiles (user_id, role) values (${PARENT_ID}, ${"parent"})`;
  await sql`
    insert into children (id, user_id, name, birthdate, pickup_people)
    values (${CHILD_ID}, ${PARENT_ID}, ${"Ada Example"}, ${"2022-06-15"}, ${PICKUP})
  `;
  await sql`
    insert into daycares (
      id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
      address, city, province, postal_code, lat, lng, hours, hours_fr,
      age_min_months, age_max_months, photos
    ) values (
      ${CENTRE_ID}, ${"centre-spoof"}, ${"Spoof Centre"}, ${"Centre Spoof"}, ${"Care"}, ${"Soin"},
      ${"A centre"}, ${"Un centre"}, ${"1 Main"}, ${"Winnipeg"}, ${"MB"}, ${"R3C 0A1"},
      49.8, -97.1, ${"9-5"}, ${"9-5"}, 0, 60, ${""}
    )
  `;
  await sql`
    insert into provider_daycares (user_id, daycare_id) values (${PARENT_ID}, ${CENTRE_ID})
  `;
  await sql`
    insert into device_sessions (
      id, user_id, session_id, session_token, refresh_hash, step_up_hash,
      shell, remember, absolute_expires_at, idle_expires_at
    ) values (
      ${"ds_existing_spoof"}, ${PARENT_ID}, ${sessionId}, ${token}, ${stepHash}, ${stepHash},
      false, false, ${soon}, ${soon}
    )
  `;
  const jar = new Map();
  jar.set("__Host-grok-auth.session_token", signed);
  return jar;
}

function childPayload(pickupPeople) {
  return { id: CHILD_ID, ...emptyChild(), name: "Ada Example", birthdate: "2022-06-15", pickupPeople };
}

async function actionOutcome(run) {
  try {
    const value = await run();
    return { refused: false, result: value?.result ?? null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return { refused: message === REAUTH_REQUIRED_MESSAGE, message };
  }
}

const SPOOFS = [
  {
    name: "User-Agent containing KidEaseNative",
    userAgent: "Mozilla/5.0 KidEaseNative/1",
    shell: false,
    secFetchSite: "same-origin",
  },
  {
    name: "caller shell flag",
    userAgent: "Mozilla/5.0",
    shell: true,
    secFetchSite: null,
  },
  {
    name: "ke_store=microsoft cookie",
    userAgent: "Mozilla/5.0",
    shell: false,
    secFetchSite: "same-origin",
    storeCookie: true,
  },
];

describe("spoofed app shell cannot mint persistent step-up", { concurrency: false, timeout: 180_000 }, () => {
  test("a scripted cross-site call is refused before a shell session is stored", async () => {
    const loaded = await loadApi();
    await resetRows(loaded.sql);
    const stepHash = await sha256Hex(STEP_PLACEHOLDER);
    const jar = await seedWorld(loaded.sql, loaded.authSigningSecret(), stepHash);
    outbound.length = 0;
    await assert.rejects(
      () =>
        invoke(
          loaded.sessionFns.issuePersistentSession,
          { remember: false, shell: true, biometric: true, pushToken: "" },
          jar,
          { userAgent: "Mozilla/5.0 KidEaseNative/1", shell: true, secFetchSite: "cross-site" },
        ),
      (err) => err instanceof Error && err.message === "Forbidden: cross-site request blocked",
    );
    const rows = await loaded.sql`
      select step_up_hash, shell from device_sessions where user_id = ${PARENT_ID}
    `;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].step_up_hash === stepHash, true, "cross-site call replaced the step-up hash");
    assert.equal(rows[0].shell === true, false);
    assert.equal(outbound.length, 0);
  });

  test("the feature flag off does not issue a shell session", async () => {
    const loaded = await loadApi();
    await resetRows(loaded.sql);
    const stepHash = await sha256Hex(STEP_PLACEHOLDER);
    const jar = await seedWorld(loaded.sql, loaded.authSigningSecret(), stepHash);
    process.env.FEATURE_PERSISTENT_SESSIONS = "0";
    try {
      const issued = await invoke(
        loaded.sessionFns.issuePersistentSession,
        { remember: false, shell: true, biometric: true, pushToken: "" },
        jar,
        SPOOFS[0],
      );
      assert.equal(issued.result?.ok, false);
      assert.equal(issued.result?.skipped, true);
      assert.equal(typeof issued.result?.stepUpSecret === "string" && issued.result.stepUpSecret.length > 0, false);
      assert.equal(longCookie(issued.setCookies), false);
    } finally {
      process.env.FEATURE_PERSISTENT_SESSIONS = "1";
    }
    const rows = await loaded.sql`select step_up_hash from device_sessions where user_id = ${PARENT_ID}`;
    assert.equal(rows[0].step_up_hash === stepHash, true, "flag-off issue replaced the step-up hash");
  });

  for (const spoof of SPOOFS) {
    test(`${spoof.name} does not grant a 400-day session or step-up`, async () => {
      const loaded = await loadApi();
      await resetRows(loaded.sql);
      const stepHash = await sha256Hex(STEP_PLACEHOLDER);
      const jar = await seedWorld(loaded.sql, loaded.authSigningSecret(), stepHash);
      if (spoof.storeCookie) jar.set("ke_store", "microsoft");
      outbound.length = 0;
      process.env.FEATURE_PERSISTENT_SESSIONS = "1";

      const breaches = [];
      const issued = await invoke(
        loaded.sessionFns.issuePersistentSession,
        { remember: false, shell: spoof.shell, biometric: true, pushToken: "" },
        jar,
        spoof,
      );
      const secretReturned =
        typeof issued.result?.stepUpSecret === "string" && issued.result.stepUpSecret.length > 0;
      const refreshReturned =
        typeof issued.result?.refreshToken === "string" && issued.result.refreshToken.length > 0;
      if (secretReturned) breaches.push("step-up secret was returned to the caller");
      if (refreshReturned) breaches.push("refresh token was returned to the caller");
      if (issued.result?.shell === true) breaches.push("caller-chosen shell was accepted");
      if (longCookie(issued.setCookies)) breaches.push("response set a 400-day cookie");

      const device = await loaded.sql`
        select shell, step_up_hash, absolute_expires_at
        from device_sessions
        where user_id = ${PARENT_ID} and revoked_at is null
      `;
      if (device.length !== 1) breaches.push(`expected one device row, saw ${device.length}`);
      if (device[0]?.shell === true) breaches.push("device row was marked as the phone shell");
      if (device[0] && device[0].step_up_hash !== stepHash) breaches.push("existing step-up hash was replaced");
      const lifetime = device[0] ? new Date(device[0].absolute_expires_at).getTime() - Date.now() : 0;
      if (!(lifetime < IDLE_LIMIT_MS)) breaches.push(`absolute session lifetime ${lifetime} ms is the long shell window`);

      const presented = secretReturned ? issued.result.stepUpSecret : "placeholder-not-a-device-secret";
      const confirmed = await actionOutcome(() =>
        invoke(loaded.sessionFns.confirmPersistentBiometric, { secret: presented }, jar, spoof),
      );
      if (confirmed.result?.ok === true) breaches.push("confirm accepted the caller-supplied step-up secret");

      const pickupAttempt = await actionOutcome(() =>
        invoke(loaded.family.updateChild, childPayload(ATTACK_PICKUP), jar, spoof),
      );
      const pickup = await loaded.sql`select pickup_people from children where id = ${CHILD_ID}`;
      if (pickup[0]?.pickup_people !== PICKUP) breaches.push("pickup people changed");
      if (!pickupAttempt.refused) breaches.push(`pickup change was not refused (${pickupAttempt.message || "returned"})`);

      const deleteAttempt = await actionOutcome(() =>
        invoke(loaded.family.deleteChild, { id: CHILD_ID }, jar, spoof),
      );
      const stillThere = await loaded.sql`select id from children where id = ${CHILD_ID}`;
      if (stillThere.length !== 1) breaches.push("child row was deleted");
      if (!deleteAttempt.refused) breaches.push(`child delete was not refused (${deleteAttempt.message || "returned"})`);

      const emailAttempt = await actionOutcome(() =>
        invoke(loaded.security.changeAccountEmail, { newEmail: NEXT_EMAIL, currentPassword: "" }, jar, spoof),
      );
      const email = await loaded.sql`select email from "user" where id = ${PARENT_ID}`;
      if (email[0]?.email !== EMAIL) breaches.push("account email changed");
      if (!emailAttempt.refused) breaches.push(`email change was not refused (${emailAttempt.message || "returned"})`);

      const payoutAttempt = await actionOutcome(() =>
        invoke(loaded.payments.createConnectAccountSession, CENTRE_ID, jar, spoof),
      );
      const accounts = await loaded.sql`
        select daycare_id from stripe_accounts where daycare_id = ${CENTRE_ID}
      `.catch(() => []);
      const logged = await loaded.sql`
        select id from stripe_checkout_errors where user_id = ${PARENT_ID}
      `.catch(() => []);
      if (accounts.length !== 0) breaches.push("payout setup wrote a stripe account");
      if (logged.length !== 0) breaches.push("payout setup recorded an error after the step-up check");
      if (outbound.length !== 0) breaches.push("payout setup called the network");
      if (!payoutAttempt.refused) breaches.push(`payout setup was not refused (${payoutAttempt.message || "returned"})`);
      assert.deepEqual(breaches, []);
    });
  }
});
