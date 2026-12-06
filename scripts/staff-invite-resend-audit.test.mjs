// Staff-invite resend limits and the shared security audit insert.
// These tests fail while security_events has no detail column and while a
// failed resend count is treated as zero. They pass once both are fixed.
// In-memory Postgres. Mail stops at the Resend HTTP call with a placeholder key.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import {
  CENTRE_INVITE_NOT_OWNER,
  CENTRE_INVITE_RATE_LIMITED,
  CENTRE_INVITE_RESEND_WAIT,
} from "../src/lib/centre-roles.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__staffInviteResendAuditTest";
const prefix = "staff-invite-resend-audit:";
const ownerId = "user-owner";
const managerId = "user-manager";
const staffId = "user-staff";
const daycareId = "daycare-synthetic";
const invitedEmail = "invited.person@example.test";
const placeholderKey = "placeholder";

const virtual = {
  serverFn: `
    export function createServerFn() {
      let validate = (value) => value;
      const builder = {
        middleware() { return builder; },
        validator(fn) { validate = fn; return builder; },
        handler(fn) {
          return async (input = {}) => fn({
            context: { userId: input.userId ?? globalThis.${stateKey}.userId },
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
  db: `export const getSql = async () => globalThis.${stateKey}.sql;`,
  request: `
    export function setCookie() {}
    export function getCookie() { return undefined; }
    export function setResponseHeader() {}
    export function getRequest() { return { headers: { get() { return null; } } }; }
  `,
};
const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/middleware.ts", "middleware"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);
function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find(existsSync) ?? null;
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

function migrationSlice(name, start, end) {
  const text = readFileSync(join(root, "migrations", name), "utf8");
  const from = text.indexOf(start);
  const to = end ? text.indexOf(end) : text.length;
  if (from < 0 || to < from) throw new Error(`missing ${start} in ${name}`);
  return text.slice(from, to);
}

const pg = new PGlite();
await pg.exec(`
  create table daycares (id text primary key, name text not null);
  create table provider_daycares (user_id text not null, daycare_id text not null, primary key (user_id, daycare_id));
  create table centre_members (
    id text primary key,
    daycare_id text not null,
    user_id text not null,
    role text not null,
    status text not null default 'active',
    invited_by text,
    created_at timestamptz not null default now()
  );
  create table centre_invites (
    id text primary key,
    daycare_id text not null,
    email text not null,
    name text,
    role text not null,
    token_hash text not null,
    status text not null,
    invited_by text not null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
  );
  create table outbound_controls (
    key text primary key,
    value text not null,
    updated_at timestamptz not null default now(),
    updated_by text
  );
  create table outbound_daily_usage (
    day date not null,
    channel text not null,
    used integer not null default 0,
    blocked integer not null default 0,
    alerted_at timestamptz,
    primary key (day, channel)
  );
`);
await pg.exec(
  migrationSlice(
    "0019_security_harden.sql",
    "create table if not exists security_events",
    "-- Better Auth rate-limit storage",
  ),
);
await pg.exec(readFileSync(join(root, "migrations/0096_anonymize_legal_links.sql"), "utf8"));
// Existing databases: security_events from 0019 and the insert-only trigger from 0096, then
// 0243 adds detail, keeps it insert-only, and adds centre_invite_resend_slot().
await pg.exec(readFileSync(join(root, "migrations/0243_security_events_detail.sql"), "utf8"));
await pg.query(`insert into daycares (id, name) values ($1, 'Synthetic Centre')`, [daycareId]);

let turn = Promise.resolve();
function state() {
  return globalThis[stateKey];
}
async function runQuery(text, values = []) {
  const box = state();
  if (
    box.failDetailReads &&
    /^\s*select\b/i.test(text) &&
    /security_events/i.test(text) &&
    /\bdetail\b/i.test(text)
  ) {
    throw new Error("security_events detail unavailable");
  }
  const exec = turn.then(() => pg.query(text, values));
  turn = exec.then(
    () => undefined,
    () => undefined,
  );
  return (await exec).rows;
}

const saved = {
  fetch: globalThis.fetch,
  resend: process.env.RESEND_API_KEY,
  sendgrid: process.env.SENDGRID_API_KEY,
  titan: process.env.TITAN_APP_PASSWORD,
};
process.env.RESEND_API_KEY = placeholderKey;
delete process.env.SENDGRID_API_KEY;
delete process.env.TITAN_APP_PASSWORD;
globalThis.fetch = async (url, init) => {
  const href = String(url);
  if (href !== "https://api.resend.com/emails")
    throw new Error(`blocked outbound request to ${href}`);
  const body = JSON.parse(String(init?.body || "{}"));
  const box = state();
  if (box.holdSends) {
    box.arrived += 1;
    const started = Date.now();
    while (box.arrived < box.holdExpect && Date.now() - started < 700) {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  }
  box.mails.push(body);
  return new Response(JSON.stringify({ id: "email_placeholder" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

function installSql() {
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return runQuery(text, values);
  };
  sql.query = (text, values = []) => runQuery(text, values);
  globalThis[stateKey] = {
    userId: ownerId,
    sql,
    failDetailReads: false,
    holdSends: false,
    holdExpect: 2,
    arrived: 0,
    mails: [],
  };
}
installSql();

const { resendCentreInvite } = await import("../src/lib/server/centre-members.ts");
const { logSecurityEvent } = await import("../src/lib/server/security-events.ts");
const { logPasskeyEvent } = await import("../src/lib/server/passkeys.ts");

const securityKinds = [
  "login",
  "2fa_ok",
  "2fa_fail",
  "2fa_required",
  "role_change",
  "session_revoke",
  "listing_claim",
  "contract",
  "payout",
  "webhook_accept",
  "webhook_reject",
  "digest_denied",
  "digest_run",
  "search_alerts_denied",
  "search_alerts_run",
  "tour_holds_denied",
  "tour_holds_run",
  "ranking_market_denied",
  "ranking_market_run",
  "provincial_vacancy_denied",
  "provincial_vacancy_run",
  "spot_offer_expiry_denied",
  "spot_offer_expiry_run",
  "seed_catalog_denied",
  "seed_catalog_run",
  "auto_bills_denied",
  "auto_bills_run",
  "employee_invite",
  "employee_accept",
  "employee_revoke",
  "employee_permissions",
  "open_spots_checkin_denied",
  "open_spots_checkin_run",
  "automation_denied",
  "automation_run",
  "view_as_start",
  "view_as_exit",
  "view_as_expired",
  "view_as_denied",
  "view_as_blocked",
  "ghl_lead_reconcile_denied",
  "ghl_lead_reconcile_run",
  "stripe_notice",
];

function tokenHash(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function inviteTokenFromMail(body) {
  const raw = `${body.text || ""}\n${body.html || ""}`;
  const match = raw.match(/\/invite\/([a-f0-9]{64})/i);
  assert.ok(match, "mailed invite link");
  return match[1];
}

async function insertInvite(id, createdSql) {
  await pg.query(
    `insert into centre_invites (
      id, daycare_id, email, name, role, token_hash, status, invited_by, created_at, expires_at
    ) values ($1, $2, $3, 'Invited Person', 'staff', $4, 'pending', $5, ${createdSql}, now() + interval '14 days')`,
    [id, daycareId, invitedEmail, tokenHash(`original-${id}`), ownerId],
  );
}

async function storedHash(id) {
  const rows = await pg.query(`select token_hash from centre_invites where id = $1`, [id]);
  return rows.rows[0]?.token_hash ?? null;
}

function resend(id, userId = ownerId) {
  return resendCentreInvite({ data: { id }, userId });
}

describe("staff invite resend audit", { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pg.exec(`
    truncate security_events, centre_invites, centre_members, provider_daycares, outbound_daily_usage;
  `);
    await pg.query(`insert into provider_daycares (user_id, daycare_id) values ($1, $2)`, [
      ownerId,
      daycareId,
    ]);
    const box = state();
    box.userId = ownerId;
    box.failDetailReads = false;
    box.holdSends = false;
    box.holdExpect = 2;
    box.arrived = 0;
    box.mails = [];
  });

  after(async () => {
    globalThis.fetch = saved.fetch;
    if (saved.resend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = saved.resend;
    if (saved.sendgrid === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = saved.sendgrid;
    if (saved.titan === undefined) delete process.env.TITAN_APP_PASSWORD;
    else process.env.TITAN_APP_PASSWORD = saved.titan;
    await pg.close();
    hooks.deregister();
    delete globalThis[stateKey];
  });

  test("owner resend after ten minutes keeps the ten-minute gap, one link, and one audit row", async () => {
    await insertInvite("inv-gap", "now() - interval '11 minutes'");
    const original = await storedHash("inv-gap");
    const first = await resend("inv-gap");
    assert.equal(first.mailed, true);
    assert.equal(state().mails.length, 1);
    assert.equal(state().mails[0].to[0], invitedEmail);
    const mailed = inviteTokenFromMail(state().mails[0]);
    const rotated = await storedHash("inv-gap");
    assert.equal(rotated, tokenHash(mailed));
    assert.notEqual(rotated, original);

    await assert.rejects(resend("inv-gap"), new RegExp(CENTRE_INVITE_RESEND_WAIT));
    assert.equal(state().mails.length, 1);
    assert.equal(await storedHash("inv-gap"), rotated);
    const audits = await pg.query(
      `select kind, actor_user_id, daycare_id, detail from security_events order by at`,
    );
    assert.deepEqual(
      audits.rows.map((row) => [row.kind, row.actor_user_id, row.daycare_id, row.detail]),
      [["employee_invite", ownerId, daycareId, "resent inv-gap"]],
    );
  });

  test("two overlapping resends of one invite mail one new link", async () => {
    await insertInvite("inv-race", "now() - interval '11 minutes'");
    const original = await storedHash("inv-race");
    state().holdSends = true;
    state().holdExpect = 2;
    const results = await Promise.allSettled([resend("inv-race"), resend("inv-race")]);
    const mailed = results.filter((row) => row.status === "fulfilled" && row.value.mailed);
    const refused = results.filter(
      (row) =>
        row.status === "rejected" &&
        row.reason instanceof Error &&
        row.reason.message === CENTRE_INVITE_RESEND_WAIT,
    );
    assert.equal(mailed.length, 1);
    assert.equal(refused.length, 1);
    assert.equal(state().mails.length, 1);
    assert.equal(await storedHash("inv-race"), tokenHash(inviteTokenFromMail(state().mails[0])));
    assert.notEqual(await storedHash("inv-race"), original);
    const audits = await pg.query(
      `select detail from security_events where kind = 'employee_invite'`,
    );
    assert.deepEqual(
      audits.rows.map((row) => row.detail),
      ["resent inv-race"],
    );
  });

  test("hourly cap counts resends, including two that overlap on the last slot", async () => {
    const ids = Array.from({ length: 9 }, (_, index) => `inv-hour-${index + 1}`);
    for (const id of ids) await insertInvite(id, "now() - interval '2 hours'");
    for (const id of ids.slice(0, 7)) {
      const sent = await resend(id);
      assert.equal(sent.mailed, true);
    }
    assert.equal(state().mails.length, 7);
    state().holdSends = true;
    state().holdExpect = 2;
    state().arrived = 0;
    const results = await Promise.allSettled([resend(ids[7]), resend(ids[8])]);
    const mailed = results.filter((row) => row.status === "fulfilled" && row.value.mailed);
    const refused = results.filter(
      (row) =>
        row.status === "rejected" &&
        row.reason instanceof Error &&
        row.reason.message === CENTRE_INVITE_RATE_LIMITED,
    );
    assert.equal(mailed.length, 1);
    assert.equal(refused.length, 1);
    assert.equal(state().mails.length, 8);
    const audits = await pg.query(
      `select count(*)::int as n from security_events where kind = 'employee_invite' and detail like 'resent %'`,
    );
    assert.equal(Number(audits.rows[0].n), 8);
  });

  test("daily cap counts resend audits from the last day", async () => {
    await insertInvite("inv-day", "now() - interval '3 hours'");
    for (let n = 0; n < 19; n += 1) {
      await pg.query(
        `insert into security_events (id, at, kind, actor_user_id, daycare_id, detail)
       values ($1, now() - interval '2 hours', 'employee_invite', $2, $3, $4)`,
        [`prior-${n}`, ownerId, daycareId, "resent inv-day"],
      );
    }
    await assert.rejects(resend("inv-day"), new RegExp(CENTRE_INVITE_RATE_LIMITED));
    assert.equal(state().mails.length, 0);
    assert.equal(await storedHash("inv-day"), tokenHash("original-inv-day"));
  });

  test("a failed resend count refuses the send instead of counting zero", async () => {
    await insertInvite("inv-fail", "now() - interval '11 minutes'");
    const original = await storedHash("inv-fail");
    state().failDetailReads = true;
    await assert.rejects(resend("inv-fail"));
    assert.equal(state().mails.length, 0);
    assert.equal(await storedHash("inv-fail"), original);
  });

  test("audit helper stores every security kind, and detail cannot be rewritten or deleted", async () => {
    for (const kind of securityKinds) {
      await logSecurityEvent({
        kind,
        actorUserId: "user-actor",
        targetUserId: "user-target",
        daycareId,
        ip: "203.0.113.10",
        detail: `audit ${kind}`,
      });
    }
    const rows = await pg.query(`select kind, detail from security_events order by kind, detail`);
    assert.deepEqual(
      rows.rows.map((row) => [row.kind, row.detail]),
      securityKinds
        .map((kind) => [kind, `audit ${kind}`])
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
    );
    await assert.rejects(
      pg.query(`update security_events set detail = 'rewritten' where kind = 'webhook_accept'`),
    );
    await assert.rejects(pg.query(`delete from security_events where kind = 'view_as_start'`));
    const kept = await pg.query(`select detail from security_events where kind = 'webhook_accept'`);
    assert.equal(kept.rows[0].detail, "audit webhook_accept");
  });

  test("a centre manager or staff member cannot resend a pending invite", async () => {
    await insertInvite("inv-role", "now() - interval '11 minutes'");
    await pg.query(
      `insert into centre_members (id, daycare_id, user_id, role, status) values
      ('cm-manager', $1, $2, 'manager', 'active'),
      ('cm-staff', $1, $3, 'staff', 'active')`,
      [daycareId, managerId, staffId],
    );
    const original = await storedHash("inv-role");
    await assert.rejects(resend("inv-role", managerId), new RegExp(CENTRE_INVITE_NOT_OWNER));
    await assert.rejects(resend("inv-role", staffId), new RegExp(CENTRE_INVITE_NOT_OWNER));
    assert.equal(state().mails.length, 0);
    assert.equal(await storedHash("inv-role"), original);
  });

  test("passkey sign-in still writes its own audit row through the meta columns", async () => {
    await logPasskeyEvent({
      kind: "passkey_login",
      userId: ownerId,
      ip: "203.0.113.10",
      userAgent: "synthetic-agent",
      meta: { step: "login" },
    });
    const rows = await pg.query(
      `select kind, actor_user_id, meta from security_events where kind = 'passkey_login'`,
    );
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0].actor_user_id, ownerId);
    const meta = rows.rows[0].meta;
    const step = typeof meta === "string" ? JSON.parse(meta).step : meta.step;
    assert.equal(step, "login");
  });
});
