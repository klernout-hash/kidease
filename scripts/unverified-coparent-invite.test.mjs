import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { hashPassword } from "better-auth/crypto";
import { emailAndPasswordConfig, emailVerificationConfig } from "../src/lib/auth/email-password.ts";
import { resolveRequiredUserId } from "../src/lib/access-control.ts";

/**
 * Co-parent email acceptance must not turn an email string into a family
 * membership unless that same user row is email-verified for that same address.
 * The check has to be true on the activating update, not only on an earlier read.
 * Sessions, SQL, and mail are fixture boundaries. Sign-up uses the app's
 * email/password config. The accept handler, family home, bills, and inbox
 * are the real modules.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__unverifiedCoparentInviteTest";
const prefix = "unverified-coparent-invite:";
const inviteEmail = "invited.parent@example.test";
const inviteStored = "Invited.Parent@Example.test";
const priorEmail = "prior@example.test";
const outsiderEmail = "outsider@example.test";
const decoyEmail = "decoy@example.test";
const attackerId = "user-attacker";
const ownerId = "user-owner";
const decoyId = "user-decoy";
const daycareId = "daycare-synthetic";
const childId = "child-synthetic";
const childName = "Synthetic Child";
const allergy = "synthetic-peanut";
const medication = "synthetic-med";
const emergencyName = "synthetic-emergency";
const pickupPeople = "synthetic-pickup";
const homeAddress = "synthetic-home";
const messageBody = "synthetic family note about the week";
const paymentAmount = 424242;
const placeholderPassword = "placeholder-password";
const placeholderInviteToken = "placeholder-invite-token-ok";

delete process.env.POSTHOG_FLAGS_KEY;
process.env.FEATURE_COPARENT_EMAIL = "true";

const virtual = {
  serverFn: `
    export function createServerFn() {
      let validate = (value) => value;
      const builder = {
        middleware() { return builder; },
        validator(fn) { validate = fn; return builder; },
        handler(fn) {
          return async (input = {}) => fn({
            context: { userId: globalThis.${stateKey}.userId },
            data: validate(input.data),
          });
        },
      };
      return builder;
    }
    export const createServerOnlyFn = (fn) => fn;
    export const createMiddleware = () => ({ server(fn) { return fn; } });
  `,
  middleware: `
    export const authMiddleware = {};
    export const secondFactorMiddleware = {};
    export const sessionBearerMiddleware = {};
    export const govAuthMiddleware = {};
  `,
  db: `export const getSql = async () => globalThis.${stateKey}.sql;
    export const getSqlWithin = async () => globalThis.${stateKey}.sql;
    export const dbSource = "pglite";
    export function ensureDbReady() { return Promise.resolve(); }
    export function getPglite() { return Promise.reject(new Error("fixture queries use getSql")); }`,
  authServer: `
    export const authConfigured = true;
    export const auth = { api: {} };
    export function readSessionToken() { return null; }
    export function authSigningSecret() { return "placeholder-signup-secret"; }
  `,
  verifyServer: `
    export const authConfigured = true;
    export class UnauthorizedError extends Error {}
    export async function getSessionUser() {
      return { id: globalThis.${stateKey}.userId, email: null };
    }
    export async function getVerifiedAuthSession() {
      return {
        id: globalThis.${stateKey}.userId,
        email: null,
        emailVerified: false,
        sessionId: null,
        expiresAtMs: Date.now() + 60_000,
        token: null,
        createdAtMs: Date.now(),
      };
    }
    export async function requireUserId() {
      return globalThis.${stateKey}.userId;
    }
  `,
  request: `
    export function setCookie(name, value) { globalThis.${stateKey}.jar.set(name, String(value)); }
    export function getCookie(name) { return globalThis.${stateKey}.jar.get(name); }
    export function setResponseHeader() {}
    export function setResponseStatus() {}
    export function getRequest() {
      const cookie = [...globalThis.${stateKey}.jar.entries()].map(([name, value]) => name + "=" + value).join("; ");
      return { headers: { get(header) { return header === "cookie" ? cookie : null; } } };
    }
  `,
};
const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/middleware.ts", "middleware"],
    ["src/lib/auth/server.ts", "authServer"],
    ["src/lib/auth/verify.server.ts", "verifyServer"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);
function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [
    `${file}.ts`,
    `${file}.tsx`,
    `${file}.mjs`,
    join(file, "index.ts"),
    join(file, "index.tsx"),
    file,
  ].find((candidate) => existsSync(candidate) && isFile(candidate)) ?? null;
}
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start")
      return { url: `${prefix}serverFn`, shortCircuit: true };
    if (specifier === "@tanstack/react-start/server")
      return { url: `${prefix}request`, shortCircuit: true };
    const file = resolveSource(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    const url = pathToFileURL(file).href;
    return { url: mockFiles.has(url) ? `${prefix}${mockFiles.get(url)}` : url, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    return url.startsWith(prefix)
      ? { format: "module", source: virtual[url.slice(prefix.length)], shortCircuit: true }
      : nextLoad(url, context);
  },
});

const { acceptCoparentInvite, familyScopeFor } = await import("../src/lib/server/coparent.ts");
const { changeAccountEmail } = await import("../src/lib/server/account-security.ts");
const { getFamily, updateChild } = await import("../src/lib/server/family.ts");
const { listParentBills } = await import("../src/lib/server/billing.ts");
const { listInbox } = await import("../src/lib/server/inbox.ts");

const pg = new PGlite();
await pg.exec(`
  create table "user" (
    id text primary key,
    name text not null,
    email text not null unique,
    "emailVerified" boolean not null,
    "createdAt" timestamptz not null default now(),
    "updatedAt" timestamptz not null default now()
  );
  create table "account" (
    id text primary key,
    "accountId" text not null,
    "providerId" text not null,
    "userId" text not null,
    password text,
    "createdAt" timestamptz not null default now(),
    "updatedAt" timestamptz not null default now()
  );
  create table profiles (
    user_id text primary key,
    role text,
    display_name text,
    phone text,
    city text,
    locale text,
    upgrade_card_dismissed_at timestamptz
  );
  create table daycares (
    id text primary key,
    name text not null,
    slug text,
    photos text,
    phone text,
    claim_status text,
    claimed_at timestamptz,
    screening_on_file boolean,
    financial_flags jsonb,
    schedule_options jsonb,
    province text
  );
  create table children (
    id text primary key,
    user_id text not null,
    name text not null,
    preferred_name text,
    birthdate text,
    allergies text,
    epi_pen boolean,
    medical_notes text,
    medications text,
    doctor_name text,
    doctor_phone text,
    foods_like text,
    foods_avoid text,
    diet text,
    likes text,
    comfort_item text,
    nap_routine text,
    toilet text,
    home_language text,
    soothes text,
    fears text,
    emergency_name text,
    emergency_phone text,
    pickup_people text,
    photo_ok boolean,
    sunscreen_ok boolean,
    notes text,
    immunization_status text,
    immunization_note text,
    home_address text,
    created_at timestamptz not null default now()
  );
  create table bookings (
    id text primary key,
    user_id text not null,
    daycare_id text not null,
    child_id text,
    conversation_id text,
    start_month text,
    start_date text,
    schedule text,
    days text,
    parent_note text,
    parent_name text,
    age_group text,
    status text not null,
    monthly_amount numeric,
    created_at timestamptz not null default now()
  );
  create table payments (
    id text primary key,
    user_id text not null,
    daycare_id text not null,
    booking_id text,
    amount numeric,
    method text,
    status text,
    reference text,
    invoice_id text,
    created_at timestamptz not null default now()
  );
  create table invoices (
    id text primary key,
    number text,
    booking_id text,
    parent_user_id text,
    daycare_id text,
    child_id text,
    period text,
    status text,
    currency text,
    subtotal numeric,
    platform_fee numeric,
    total numeric,
    amount_cents int,
    platform_fee_cents int,
    net_cents int,
    due_at timestamptz,
    paid_at timestamptz,
    memo text,
    created_by text,
    stripe_checkout_session_id text,
    stripe_payment_intent_id text,
    receipt_url text,
    sent_at timestamptz,
    created_at timestamptz not null default now(),
    payment_state text,
    last_error_code text,
    failed_at timestamptz,
    refunded_cents int,
    refund_state text,
    refunded_at timestamptz,
    refund_method_label text
  );
  create table conversations (
    id text primary key,
    daycare_id text not null,
    user_id text not null,
    last_at timestamptz not null default now(),
    staff_note text,
    assigned_user_id text
  );
  create table messages (
    id text primary key,
    conversation_id text not null,
    body text,
    sender text,
    kind text,
    created_at timestamptz not null default now()
  );
  create table conversation_user_state (
    conversation_id text,
    user_id text,
    starred boolean,
    archived_at timestamptz,
    marked_unread boolean
  );
  create table conversation_reads (
    conversation_id text,
    user_id text,
    last_read_at timestamptz
  );
  create table lead_requests (
    id text primary key,
    conversation_id text,
    kind text
  );
  create table tour_requests (
    id text primary key,
    conversation_id text,
    status text,
    created_at timestamptz not null default now(),
    hold_expires_at timestamptz,
    child_name text,
    preferred_times text,
    centre_note text
  );
  create table centre_members (
    id text primary key,
    daycare_id text,
    user_id text,
    role text,
    status text
  );
  create table provider_daycares (
    user_id text,
    daycare_id text
  );
  create table shortlist_shares (
    owner_user_id text,
    accepted_user_id text,
    accepted_at timestamptz
  );
  create table saved_daycares (
    user_id text,
    daycare_id text,
    track_status text,
    call_note text,
    tour_note text,
    created_at timestamptz not null default now()
  );
  create table coparent_links (
    id text primary key,
    owner_user_id text not null,
    member_user_id text,
    access text not null,
    status text not null,
    invite_token text not null,
    invite_email text,
    expires_at timestamptz,
    created_at timestamptz not null default now(),
    accepted_at timestamptz,
    removed_at timestamptz
  );
  create table coparent_verifications (
    id text primary key,
    link_id text,
    daycare_id text,
    status text
  );
  create table custody_restrictions (
    id text primary key,
    daycare_id text,
    child_id text,
    guardian_user_id text,
    mode text,
    lifted_at timestamptz
  );
  create table safety_blocks (
    blocker_user_id text,
    blocked_user_id text,
    daycare_id text
  );
  create table coparent_audit (
    id text primary key,
    link_id text,
    daycare_id text,
    child_id text,
    actor_user_id text,
    action text,
    detail text
  );
  create table child_profile_access (
    id text primary key,
    child_id text,
    actor_id text,
    action text,
    daycare_id text
  );
`);

function state() {
  return globalThis[stateKey];
}

function runQuery(text, values = []) {
  const acceptUpdate = /update\s+coparent_links/i.test(text) && /accepted_at/i.test(text);
  if (state().swapBeforeAccept && acceptUpdate) {
    state().swapBeforeAccept = false;
    return pg
      .query(`update "user" set email = $2, "emailVerified" = true where id = $1`, [attackerId, outsiderEmail])
      .then(() =>
        pg.query(`update "user" set email = $2, "emailVerified" = true where id = $1`, [decoyId, inviteEmail]),
      )
      .then(() => pg.query(text, values))
      .then((result) => result.rows);
  }
  if (state().demoteBeforeAccept && acceptUpdate) {
    state().demoteBeforeAccept = false;
    return pg
      .query(`update "user" set "emailVerified" = false where id = $1`, [attackerId])
      .then(() => pg.query(text, values))
      .then((result) => result.rows);
  }
  return pg.query(text, values).then((result) => result.rows);
}

after(async () => {
  await pg.close();
  hooks.deregister();
  delete globalThis[stateKey];
});

beforeEach(async () => {
  await pg.exec(`
    truncate "user", "account", profiles, daycares, children, bookings, payments, invoices,
      conversations, messages, conversation_user_state, conversation_reads, lead_requests,
      tour_requests, centre_members, provider_daycares, shortlist_shares, saved_daycares,
      coparent_links, coparent_verifications, custody_restrictions, safety_blocks,
      coparent_audit, child_profile_access;
  `);
  await pg.query(
    `insert into "user" (id, name, email, "emailVerified") values
      ($1, 'Synthetic attacker', $2, false),
      ($3, 'Synthetic owner', 'owner@example.test', true),
      ($4, 'Synthetic decoy', $5, true)`,
    [attackerId, inviteEmail, ownerId, decoyId, decoyEmail],
  );
  await pg.query(
    `insert into daycares (id, name, slug, photos, province) values ($1, 'Synthetic Centre', 'synthetic-centre', '', 'ON')`,
    [daycareId],
  );
  await pg.query(
    `insert into children (
      id, user_id, name, birthdate, allergies, medications, emergency_name, emergency_phone,
      pickup_people, home_address
    ) values ($1, $2, $3, '2022-04-01', $4, $5, $6, '555-0100', $7, $8)`,
    [childId, ownerId, childName, allergy, medication, emergencyName, pickupPeople, homeAddress],
  );
  await pg.query(
    `insert into bookings (
      id, user_id, daycare_id, child_id, conversation_id, start_month, schedule, age_group,
      status, monthly_amount, parent_note, parent_name
    ) values ('booking-synthetic', $1, $2, $3, 'thread-synthetic', '2026-09', 'full', 'toddler', 'active', 900, 'synthetic parent note', 'Synthetic owner')`,
    [ownerId, daycareId, childId],
  );
  await pg.query(
    `insert into payments (id, user_id, daycare_id, booking_id, amount, method, status, reference)
     values ('pay-synthetic', $1, $2, 'booking-synthetic', $3, 'card', 'paid', 'synthetic-ref')`,
    [ownerId, daycareId, paymentAmount],
  );
  await pg.query(
    `insert into invoices (
      id, number, booking_id, parent_user_id, daycare_id, child_id, period, status, currency,
      subtotal, platform_fee, total, created_at
    ) values (
      'inv-bill', 'SYN-1', 'booking-synthetic', $1, $2, $3, '2026-09', 'sent', 'cad',
      $4, 0, $4, now()
    )`,
    [ownerId, daycareId, childId, paymentAmount],
  );
  await pg.query(
    `insert into conversations (id, daycare_id, user_id, last_at) values ('thread-synthetic', $1, $2, now())`,
    [daycareId, ownerId],
  );
  await pg.query(
    `insert into messages (id, conversation_id, body, sender, kind) values ('msg-synthetic', 'thread-synthetic', $1, 'parent', 'chat')`,
    [messageBody],
  );
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return runQuery(text, values);
  };
  sql.query = (text, values = []) => runQuery(text, values);
  globalThis[stateKey] = {
    userId: attackerId,
    swapBeforeAccept: false,
    demoteBeforeAccept: false,
    jar: new Map(),
    sql,
  };
});

async function insertInvite(access = "full") {
  await pg.query(
    `insert into coparent_links (
      id, owner_user_id, access, status, invite_token, invite_email, expires_at
    ) values ('link-synthetic', $1, $2, 'pending', $3, $4, now() + interval '7 days')`,
    [ownerId, access, placeholderInviteToken, inviteStored],
  );
}

async function linkRow() {
  const result = await pg.query(
    `select status, member_user_id from coparent_links where id = 'link-synthetic'`,
  );
  return result.rows[0];
}

async function childRow() {
  const result = await pg.query(
    `select allergies, medications, emergency_name, pickup_people, home_address from children where id = $1`,
    [childId],
  );
  return result.rows[0];
}

function contains(value, needle) {
  return JSON.stringify(value ?? null).includes(needle);
}

async function familyImpact() {
  const scope = await familyScopeFor(attackerId);
  let home = null;
  let bills = null;
  let inbox = null;
  let homeOk = false;
  let billsOk = false;
  let inboxOk = false;
  try {
    home = await getFamily();
    homeOk = true;
  } catch {
    home = null;
  }
  try {
    bills = await listParentBills();
    billsOk = true;
  } catch {
    bills = null;
  }
  try {
    inbox = await listInbox({ data: { view: "family" } });
    inboxOk = true;
  } catch {
    inbox = null;
  }
  const stored = await childRow();
  return {
    scopeUserId: scope.dataUserId,
    linked: scope.linked,
    canWrite: scope.canWrite,
    homeOk,
    billsOk,
    inboxOk,
    sawChildName: contains(home, childName),
    sawAllergy: contains(home, allergy),
    sawMedication: contains(home, medication),
    sawEmergency: contains(home, emergencyName),
    sawPickup: contains(home, pickupPeople),
    sawAddress: contains(home, homeAddress),
    sawPayment: contains(home, String(paymentAmount)) || contains(bills, String(paymentAmount)),
    sawMessage: contains(inbox, messageBody) || contains(home, messageBody),
    storedAllergy: stored.allergies,
  };
}

async function acceptInvite() {
  try {
    const result = await acceptCoparentInvite({ data: { token: placeholderInviteToken } });
    return result?.ok === true ? "accepted" : "refused";
  } catch {
    return "refused";
  }
}

test("email/password sign-up issues a session before the mailbox is verified", async () => {
  assert.equal(Object.hasOwn(emailAndPasswordConfig, "requireEmailVerification"), false);
  assert.notEqual(emailAndPasswordConfig.autoSignIn, false);
  assert.equal(emailVerificationConfig.sendOnSignUp, true);
  const memory = { user: [], session: [], account: [], verification: [] };
  const auth = betterAuth({
    secret: "placeholder-signup-secret",
    baseURL: "http://127.0.0.1:9",
    database: memoryAdapter(memory),
    emailAndPassword: { ...emailAndPasswordConfig },
    emailVerification: {
      sendOnSignUp: emailVerificationConfig.sendOnSignUp,
      autoSignInAfterVerification: emailVerificationConfig.autoSignInAfterVerification,
      expiresIn: emailVerificationConfig.expiresIn,
      sendVerificationEmail: async () => {},
      afterEmailVerification: emailVerificationConfig.afterEmailVerification,
    },
    logger: { disabled: true },
  });
  const signedUp = await auth.api.signUpEmail({
    body: { name: "Synthetic attacker", email: inviteEmail, password: placeholderPassword },
    headers: new Headers(),
  });
  assert.equal(signedUp.user.email, inviteEmail);
  assert.equal(signedUp.user.emailVerified, false);
  assert.equal(typeof signedUp.token, "string");
  assert.equal(signedUp.token.length > 0, true);
  assert.equal(memory.user[0].emailVerified, false);
  assert.equal(memory.session.length, 1);
  assert.equal(memory.session[0].userId, signedUp.user.id);
  assert.equal(memory.session[0].token, signedUp.token);
  const required = resolveRequiredUserId({
    authConfigured: true,
    databaseConfigured: true,
    sessionUserId: signedUp.user.id,
  });
  assert.equal(required.ok, true);
  if (required.ok) assert.equal(required.userId, signedUp.user.id);
});

describe("unverified mailbox must not accept a co-parent invite", { concurrency: false }, () => {
  test("an unverified account with the invited address does not join or read the family", async () => {
    await insertInvite("full");
    const accept = await acceptInvite();
    let wrote = false;
    try {
      await updateChild({
        data: {
          id: childId,
          name: childName,
          birthdate: "2022-04-01",
          allergies: "rewritten-allergy",
          medications: medication,
          emergencyName,
          pickupPeople,
          homeAddress,
        },
      });
      wrote = true;
    } catch {
      wrote = false;
    }
    const link = await linkRow();
    const impact = await familyImpact();
    assert.deepEqual(
      {
        accept,
        wrote,
        status: link.status,
        memberUserId: link.member_user_id,
        ...impact,
      },
      {
        accept: "refused",
        wrote: false,
        status: "pending",
        memberUserId: null,
        scopeUserId: attackerId,
        linked: false,
        canWrite: true,
        homeOk: true,
        billsOk: true,
        inboxOk: true,
        sawChildName: false,
        sawAllergy: false,
        sawMedication: false,
        sawEmergency: false,
        sawPickup: false,
        sawAddress: false,
        sawPayment: false,
        sawMessage: false,
        storedAllergy: allergy,
      },
    );
  });

  test("verification is checked again on the update that activates the link", async () => {
    await insertInvite("view");
    await pg.query(`update "user" set "emailVerified" = true where id = $1`, [attackerId]);
    state().demoteBeforeAccept = true;
    const accept = await acceptInvite();
    const link = await linkRow();
    const user = await pg.query(`select "emailVerified" from "user" where id = $1`, [attackerId]);
    const impact = await familyImpact();
    assert.equal(state().demoteBeforeAccept, false);
    assert.equal(user.rows[0].emailVerified, false);
    assert.deepEqual(
      {
        accept,
        status: link.status,
        memberUserId: link.member_user_id,
        scopeUserId: impact.scopeUserId,
        sawPayment: impact.sawPayment,
        sawMessage: impact.sawMessage,
        sawAllergy: impact.sawAllergy,
      },
      {
        accept: "refused",
        status: "pending",
        memberUserId: null,
        scopeUserId: attackerId,
        sawPayment: false,
        sawMessage: false,
        sawAllergy: false,
      },
    );
  });

  test("the activating update binds the same user whose mailbox was verified", async () => {
    await insertInvite("full");
    await pg.query(`update "user" set "emailVerified" = true where id = $1`, [attackerId]);
    state().swapBeforeAccept = true;
    const accept = await acceptInvite();
    const link = await linkRow();
    const users = await pg.query(`select id, email, "emailVerified" from "user" order by id`);
    const impact = await familyImpact();
    assert.equal(state().swapBeforeAccept, false);
    assert.deepEqual(
      users.rows.map((row) => ({ id: row.id, email: row.email, emailVerified: row.emailVerified })),
      [
        { id: attackerId, email: outsiderEmail, emailVerified: true },
        { id: decoyId, email: inviteEmail, emailVerified: true },
        { id: ownerId, email: "owner@example.test", emailVerified: true },
      ],
    );
    assert.deepEqual(
      {
        accept,
        status: link.status,
        memberUserId: link.member_user_id,
        scopeUserId: impact.scopeUserId,
        sawChildName: impact.sawChildName,
        sawPayment: impact.sawPayment,
        sawMessage: impact.sawMessage,
        sawAllergy: impact.sawAllergy,
      },
      {
        accept: "refused",
        status: "pending",
        memberUserId: null,
        scopeUserId: attackerId,
        sawChildName: false,
        sawPayment: false,
        sawMessage: false,
        sawAllergy: false,
      },
    );
  });

  test("changing the account email to the invited address does not make the invite acceptable", async () => {
    await insertInvite("full");
    await pg.query(`update "user" set email = $2, "emailVerified" = true where id = $1`, [
      attackerId,
      priorEmail,
    ]);
    const hash = await hashPassword(placeholderPassword);
    await pg.query(
      `insert into "account" (id, "accountId", "providerId", "userId", password) values ('acct-attacker', $1, 'credential', $1, $2)`,
      [attackerId, hash],
    );
    const savedAuthSecret = process.env.BETTER_AUTH_SECRET;
    process.env.BETTER_AUTH_SECRET = "placeholder-step-up-secret";
    let changed;
    try {
      changed = await changeAccountEmail({
        data: { newEmail: inviteEmail, currentPassword: placeholderPassword },
      });
    } finally {
      if (savedAuthSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
      else process.env.BETTER_AUTH_SECRET = savedAuthSecret;
    }
    assert.equal(changed.ok, true);
    const user = await pg.query(`select email, "emailVerified" from "user" where id = $1`, [attackerId]);
    assert.equal(user.rows[0].email, inviteEmail);
    assert.equal(user.rows[0].emailVerified, false);
    const accept = await acceptInvite();
    const link = await linkRow();
    const impact = await familyImpact();
    assert.deepEqual(
      {
        accept,
        status: link.status,
        memberUserId: link.member_user_id,
        scopeUserId: impact.scopeUserId,
        sawPayment: impact.sawPayment,
        sawMessage: impact.sawMessage,
        sawAllergy: impact.sawAllergy,
        storedAllergy: impact.storedAllergy,
      },
      {
        accept: "refused",
        status: "pending",
        memberUserId: null,
        scopeUserId: attackerId,
        sawPayment: false,
        sawMessage: false,
        sawAllergy: false,
        storedAllergy: allergy,
      },
    );
  });

  test("a verified account for a different mailbox cannot accept", async () => {
    await insertInvite("full");
    state().userId = decoyId;
    const accept = await acceptInvite();
    state().userId = attackerId;
    const link = await linkRow();
    assert.equal(accept, "refused");
    assert.deepEqual(link, { status: "pending", member_user_id: null });
  });

  test("a verified mailbox for the invited address can accept and then read the family bills and messages", async () => {
    await insertInvite("view");
    await pg.query(`update "user" set "emailVerified" = true where id = $1`, [attackerId]);
    const accept = await acceptInvite();
    const link = await linkRow();
    const impact = await familyImpact();
    assert.equal(accept, "accepted");
    assert.equal(link.status, "active");
    assert.equal(link.member_user_id, attackerId);
    assert.equal(impact.scopeUserId, ownerId);
    assert.equal(impact.linked, true);
    assert.equal(impact.canWrite, false);
    assert.equal(impact.homeOk, true);
    assert.equal(impact.billsOk, true);
    assert.equal(impact.inboxOk, true);
    assert.equal(impact.sawPayment, true);
    assert.equal(impact.sawMessage, true);
    assert.equal(impact.sawChildName, true);
    assert.equal(impact.storedAllergy, allergy);
  });
});
