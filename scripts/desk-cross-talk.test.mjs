import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import * as holds from "../src/lib/tour-hold.ts";
import * as threads from "../src/lib/threads.ts";
import * as calendar from "../src/lib/tour-calendar.ts";
import * as leads from "../src/lib/lead-requests.ts";
import * as parentNames from "../src/lib/parent-display-name.ts";
import * as runtimeSwitches from "../src/lib/runtime-switches.ts";
import * as messageCrypto from "../src/lib/message-crypto.ts";

const source = (path) =>
  readFileSync(new URL(`../src/lib/server/${path}.ts`, import.meta.url), "utf8");

function handlers(sql) {
  const chain = () => ({ middleware: chain, validator: chain, handler: (fn) => fn });
  const deps = {
    "@tanstack/react-start": { createServerFn: chain },
    "@/lib/db": { getSql: async () => sql },
    "@/lib/tour-hold": holds,
    "@/lib/threads": threads,
    "@/lib/tour-calendar": calendar,
    "@/lib/lead-requests": leads,
    "@/lib/parent-display-name": parentNames,
    "@/lib/runtime-switches": runtimeSwitches,
    "@/lib/server/safety": { omitHiddenParents: async (_sql, rows) => rows },
    "@/lib/server/coparent": { familyScopeFor: async (id) => ({ dataUserId: id }) },
    "@/lib/features": { tourCalendarEnabled: () => false, frCaEnabled: () => false },
    "@/lib/server/centre-access": {
      canCentreWriteLeadsFor: async () => true,
      daycareIdsForArea: async () => ["centre-a"],
      explainStaffArea: async () => ({ ok: true }),
      assertStaffArea: async () => {},
    },
    "@/lib/server/thread-access": {
      markConversationRead: async () => {},
      listCentreOwnerEmails: async () => [],
      requireConversationRead: async () => {},
    },
    "@/lib/server/tour-hold-notify": {
      syncLeadFromTour: async () => ({ ok: true, errors: [] }),
      notifyTourParties: async () => {},
    },
    "@/lib/customer-alert-policy": { customerAlertSummary: () => ({ preview: "Tour updated" }) },
    "@/lib/server/notify": {
      lookupUser: async () => ({ name: "Parent One", email: "parent@example.invalid" }),
      notifyPlatform: async () => {},
      notifyThreadParty: async () => {},
    },
    "@/lib/utils": { nid: () => "msg-cross" },
    "@/lib/message-crypto": messageCrypto,
  };
  const exports = {};
  const output = ts.transpileModule(source("tours"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const miss = (name) =>
    new Proxy(
      {},
      {
        get: () => () => {
          throw new Error(`Unexpected side effect: ${name}`);
        },
      },
    );
  new Function("require", "exports", output)((name) => deps[name] ?? miss(name), exports);
  return exports;
}

test("a parent visit request shows on the daycare desk, and the daycare answer is still on the parent desk after another read", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(`
    create table daycares (id text primary key, name text, slug text, contact_email text);
    create table "user" (id text primary key, name text, email text);
    create table provider_daycares (user_id text, daycare_id text);
    create table centre_members (user_id text, daycare_id text, status text);
    create table conversations (id text primary key, last_at timestamptz);
    create table messages (id text primary key, conversation_id text, sender text, body text, kind text);
    create table tour_requests (
      id text primary key, conversation_id text, daycare_id text, user_id text,
      child_id text, child_name text, preferred_times text default '[]', parent_note text,
      status text, centre_note text, created_at timestamptz default now(), responded_at timestamptz,
      window_id text, hold_expires_at timestamptz, parent_first_name text,
      parent_last_name text, parent_phone text, contact_email text, responded_by text
    );
    create table lead_requests (
      id text primary key, kind text, status text, user_id text, daycare_id text,
      source_kind text, source_id text, conversation_id text,
      created_at timestamptz default now(), updated_at timestamptz default now(), responded_at timestamptz
    );
    insert into daycares values ('centre-a', 'Centre A', 'centre-a', null);
    insert into "user" values ('parent-1', 'Parent One', 'parent@example.invalid'), ('owner-1', 'Owner', 'owner@example.invalid');
    insert into provider_daycares values ('owner-1', 'centre-a');
    insert into conversations values ('cv-1', now());
    insert into tour_requests (id, conversation_id, daycare_id, user_id, status, parent_note, hold_expires_at)
      values ('tour-1', 'cv-1', 'centre-a', 'parent-1', 'pending', 'Tuesday morning', now() + interval '2 days');
    insert into lead_requests (id, kind, status, user_id, daycare_id, source_kind, source_id, conversation_id)
      values ('lead-1', 'tour', 'requested', 'parent-1', 'centre-a', 'tour_request', 'tour-1', 'cv-1');
  `);
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return (await pg.query(text, values)).rows;
  };
  const first = handlers(sql);
  const parentBefore = await first.listTourRequests({
    context: { userId: "parent-1" },
    data: { desk: "parent" },
  });
  const daycareBefore = await first.listTourRequests({
    context: { userId: "owner-1" },
    data: { desk: "centre" },
  });
  assert.equal(parentBefore.find((row) => row.id === "tour-1").status, "pending");
  assert.equal(daycareBefore.find((row) => row.id === "tour-1").status, "pending");
  assert.equal(daycareBefore.find((row) => row.id === "tour-1").parentNote, "Tuesday morning");

  await first.respondTourRequest({
    context: { userId: "owner-1" },
    data: { tourId: "tour-1", status: "accepted", note: "See you Tuesday" },
  });

  const reloaded = handlers(sql);
  const parentAfter = await reloaded.listTourRequests({
    context: { userId: "parent-1" },
    data: { desk: "parent" },
  });
  const daycareAfter = await reloaded.listTourRequests({
    context: { userId: "owner-1" },
    data: { desk: "centre" },
  });
  assert.equal(parentAfter.find((row) => row.id === "tour-1").status, "accepted");
  assert.equal(parentAfter.find((row) => row.id === "tour-1").centreNote, "See you Tuesday");
  assert.equal(daycareAfter.find((row) => row.id === "tour-1").status, "accepted");
  const stored = (
    await pg.query("select status, centre_note from tour_requests where id = 'tour-1'")
  ).rows[0];
  assert.equal(stored.status, "accepted");
  assert.equal(stored.centre_note, "See you Tuesday");
});
