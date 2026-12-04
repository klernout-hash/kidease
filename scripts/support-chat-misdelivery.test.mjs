/**
 * Spec for live-help SMS replies.
 *
 * A text from the configured support phone is written into a help thread.
 * These tests fail while a missing, unknown, or closed ticket code is attached
 * to some other open thread (including whichever thread was updated most
 * recently, and a thread that becomes the newest between the lookup and the
 * insert). They pass once:
 * - the reply is stored only on the open thread whose ticket code is in the
 *   text, and
 * - a missing, unknown, or not-open code stores nothing, and
 * - the text sent to the support phone does not say a reply without the code
 *   reaches the visitor.
 *
 * The database is the boundary. The stub records the queries the production
 * functions issue and applies a concurrent updated_at change after a lookup
 * returns, so a second lookup sees a different thread. Ticket parsing, the
 * Twilio signature, the support-desk handoff, and the chat writes are the
 * real functions.
 *
 * Run: node --experimental-strip-types --test scripts/support-chat-misdelivery.test.mjs
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { normalizeCaslPhone, parseInboundOptOut } from "../src/lib/casl.ts";
import { resetRemoteFlagsForTests, setFlagKillsForTests } from "../src/lib/flags.ts";
import { supportSmsReplyEnabled } from "../src/lib/features.ts";
import { inboundKeywordTwiml, inboundSmsChatDecision, twimlEmpty } from "../src/lib/sms-copy.ts";
import {
  handleSupportOwnerReply,
  isSupportOwnerSender,
  isSupportReplyAttempt,
  ownerReplyThreadId,
} from "../src/lib/support-desk.ts";
import { scrubHelpChatText } from "../src/lib/ai/help-bubble.ts";
import {
  LIVE_CHAT_AGENT_LABEL,
  agentReplyText,
  liveAgentSmsDecision,
  ticketCodeFromSms,
  liveChatAgentPhone,
  liveChatSmsBody,
  randomSessionToken,
  randomTicketCode,
} from "../src/lib/support-chat.ts";
import {
  TwilioSignatureError,
  parseTwilioForm,
  publicRequestUrl,
  smsDeliveryRecord,
  twilioSignatureMatches,
} from "../src/lib/server/sms-status.ts";
import { BASE36, secureRandomString } from "../src/lib/secure-random.ts";

const CALLBACK = "https://www.kidease.ca/api/sms/inbound";
const TOKEN = "test_auth_token_not_real";
const AGENT_PHONE = "+15555550199";
const OTHER_PHONE = "+15555550999";
const PRIVATE_REPLY = "Ava is enrolled on Tuesdays and the fee is 840 dollars";

const ENV_KEYS = [
  "FEATURE_SUPPORT_CHAT",
  "FEATURE_SUPPORT_SMS_REPLY",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_AUTH_TOKEN_NEXT",
  "TWILIO_INBOUND_CALLBACK_URL",
  "LIVE_CHAT_AGENT_PHONE",
  "ADMIN_SMS",
  "SUPPORT_ALERT_PHONE",
  "POSTHOG_FLAGS_KEY",
];

function productionDeclarations(relative, names, dependencies, internals = []) {
  const path = new URL(`../${relative}`, import.meta.url);
  const source = ts.createSourceFile(path.pathname, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  const wanted = new Set(names);
  const declarations = source.statements.filter((node) => {
    if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) return wanted.has(node.name?.text);
    return (
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some(
        (declaration) => ts.isIdentifier(declaration.name) && wanted.has(declaration.name.text),
      )
    );
  });
  assert.equal(declarations.length, names.length, `production declarations changed in ${relative}`);
  const selected = ts.createSourceFile(
    path.pathname,
    declarations.map((node) => node.getText(source)).join("\n"),
    ts.ScriptTarget.Latest,
    true,
  );
  const transformed = ts.transform(selected, [
    (context) => {
      const visit = (node) => {
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          return ts.factory.createCallExpression(ts.factory.createIdentifier("__import"), undefined, node.arguments);
        }
        return ts.visitEachChild(node, visit, context);
      };
      return (node) => ts.visitNode(node, visit);
    },
  ]);
  const javascript = ts.transpileModule(ts.createPrinter().printFile(transformed.transformed[0]), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  transformed.dispose();
  const context = vm.createContext({
    exports: {},
    Error,
    URL,
    Request,
    Response,
    Buffer,
    Uint8Array,
    Date,
    Promise,
    console,
    process,
    ...dependencies,
  });
  new vm.Script(`${javascript}\nglobalThis.__internal = { ${internals.join(",")} };`, { filename: path.pathname }).runInContext(
    context,
  );
  return { ...context.exports, ...context.__internal };
}

function signTwilio(url, params, token) {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", token).update(Buffer.from(data, "utf8")).digest("base64");
}

function createStore() {
  let clock = Date.parse("2026-12-01T15:00:00.000Z");
  const state = {
    threads: [],
    messages: [],
    agentInserts: [],
    latestIds: [],
    queries: [],
    errors: [],
    hooks: {
      afterCodeSelect: null,
      afterLatestSelect: null,
    },
  };

  function tick() {
    clock += 1000;
    return new Date(clock).toISOString();
  }

  function fail(text) {
    const error = `support chat issued an unexpected query: ${text}`;
    state.errors.push(error);
    throw new Error(error);
  }

  state.sql = {
    async query(text, params = []) {
      const sql = String(text).replace(/\s+/g, " ").trim();
      state.queries.push(sql);
      if (
        sql ===
        "insert into support_chat_threads (id, code, session_token, visitor_name, visitor_user_id, page) values ($1, $2, $3, $4, $5, $6)"
      ) {
        // Like the real table (code text not null unique): a repeated random code is
        // refused, and the code under test picks a new one. Without this, two visitors
        // could share a code by chance and the test would fail at random.
        if (state.threads.some((row) => row.code === params[1])) {
          throw new Error('duplicate key value violates unique constraint "support_chat_threads_code_key"');
        }
        const now = tick();
        state.threads.push({
          id: params[0],
          code: params[1],
          session_token: params[2],
          visitor_name: params[3],
          visitor_user_id: params[4],
          page: params[5],
          status: "open",
          created_at: now,
          updated_at: now,
        });
        return [];
      }
      if (sql === "insert into support_chat_messages (id, thread_id, sender, body) values ($1, $2, $3, $4)") {
        const row = {
          id: params[0],
          thread_id: params[1],
          sender: params[2],
          body: params[3],
          created_at: tick(),
        };
        state.messages.push(row);
        if (row.sender === "agent") state.agentInserts.push({ thread_id: row.thread_id, body: row.body });
        return [];
      }
      if (sql === "update support_chat_threads set updated_at = now() where id = $1") {
        const thread = state.threads.find((row) => row.id === params[0]);
        if (thread) thread.updated_at = tick();
        return [];
      }
      if (
        sql ===
        "select id, code, visitor_name, page from support_chat_threads where session_token = $1 and status = 'open' limit 1"
      ) {
        const thread = state.threads.find((row) => row.session_token === params[0] && row.status === "open");
        return thread
          ? [{ id: thread.id, code: thread.code, visitor_name: thread.visitor_name, page: thread.page }]
          : [];
      }
      if (
        sql ===
        "select m.id, m.sender, m.body, m.created_at from support_chat_messages m join support_chat_threads t on t.id = m.thread_id where t.session_token = $1 order by m.created_at asc limit 80"
      ) {
        const thread = state.threads.find((row) => row.session_token === params[0]);
        if (!thread) return [];
        return state.messages
          .filter((row) => row.thread_id === thread.id)
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .slice(0, 80)
          .map((row) => ({ id: row.id, sender: row.sender, body: row.body, created_at: row.created_at }));
      }
      if (sql === "select id from support_chat_threads where code = $1 and status = 'open' limit 1") {
        const found = state.threads.filter((row) => row.code === params[0] && row.status === "open").slice(0, 1);
        if (state.hooks.afterCodeSelect) await state.hooks.afterCodeSelect({ found });
        return found.map((row) => ({ id: row.id }));
      }
      if (sql === "select id from support_chat_threads where status = 'open' order by updated_at desc limit 1") {
        const chosen = state.threads
          .filter((row) => row.status === "open")
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
        state.latestIds.push(chosen ? chosen.id : "");
        if (state.hooks.afterLatestSelect) await state.hooks.afterLatestSelect({ chosen });
        return chosen ? [{ id: chosen.id }] : [];
      }
      fail(sql);
    },
  };
  return state;
}

let activeStore = null;
const sent = [];
const side = { routed: [], deliveries: [] };

const { nid } = productionDeclarations("src/lib/utils.ts", ["nid"], { BASE36, secureRandomString });

const chat = productionDeclarations(
  "src/lib/server/support-chat.ts",
  [
    "sqlClient",
    "rowString",
    "storedVisitorBody",
    "insertMessage",
    "textAgent",
    "openSupportChat",
    "postSupportChatMessage",
    "readSupportChat",
    "routeAgentSms",
  ],
  {
    nid,
    scrubHelpChatText,
    liveChatAgentPhone,
    liveChatSmsBody,
    randomSessionToken,
    randomTicketCode,
    agentReplyText,
    LIVE_CHAT_AGENT_LABEL,
    sendSms: async (input) => {
      sent.push({ to: input.to, body: input.body });
      return { ok: true, sid: "SM_TEST", status: "queued" };
    },
    __import: async (specifier) => {
      if (specifier === "@/lib/db") {
        return {
          getSql: async () => {
            if (!activeStore) throw new Error("no store");
            return activeStore.sql;
          },
        };
      }
      throw new Error(`unexpected import ${specifier}`);
    },
  },
);

const { requestIp } = productionDeclarations("src/lib/server/security-events.ts", ["requestIp"], {});

const desk = productionDeclarations(
  "src/lib/server/support-desk.ts",
  ["maybeRecordSupportOwnerReply", "supportOwnerReplyAttempt"],
  {
    supportSmsReplyEnabled,
    handleSupportOwnerReply,
    isSupportOwnerSender,
    isSupportReplyAttempt,
    ownerReplyThreadId,
    nid,
    getSql: async () => {
      throw new Error("live chat reply must not write a support-desk row");
    },
  },
);

const inbound = productionDeclarations(
  "src/routes/api/sms.inbound.ts",
  ["run"],
  {
    requestIp,
    parseTwilioForm,
    publicRequestUrl,
    twilioSignatureMatches,
    TwilioSignatureError,
    logSecurityEvent: async () => undefined,
    normalizeCaslPhone,
    parseInboundOptOut,
    applyInboundSms: async () => ({ ok: true }),
    inboundKeywordTwiml,
    inboundSmsChatDecision,
    twimlEmpty,
    liveAgentSmsDecision,
    liveChatAgentPhone,
    upsertSmsDelivery: async (row) => {
      side.deliveries.push(row);
    },
    smsDeliveryRecord,
    __import: async (specifier) => {
      if (specifier === "@/lib/features") return { supportSmsReplyEnabled };
      if (specifier === "@/lib/server/support-desk") return desk;
      if (specifier === "@/lib/server/support-chat") {
        return {
          routeAgentSms: async (input) => {
            const ok = await chat.routeAgentSms(input);
            side.routed.push({ code: input.code, ok });
            return ok;
          },
        };
      }
      throw new Error(`unexpected import ${specifier}`);
    },
  },
  ["run"],
);

function savedEnv() {
  return new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(saved) {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetRemoteFlagsForTests();
  setFlagKillsForTests(null);
}

function applyEnv(overrides) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, overrides);
  resetRemoteFlagsForTests();
  setFlagKillsForTests(null);
}

function baseEnv(extra = {}) {
  return {
    TWILIO_AUTH_TOKEN: TOKEN,
    TWILIO_INBOUND_CALLBACK_URL: CALLBACK,
    LIVE_CHAT_AGENT_PHONE: AGENT_PHONE,
    ...extra,
  };
}

function formRequest(fields, { signature } = {}) {
  const params = {
    MessageSid: "SM00000000000000000000000000000000",
    To: "+15555550123",
    ...fields,
  };
  const sig = signature === undefined ? signTwilio(CALLBACK, params, TOKEN) : signature;
  if (signature === undefined) {
    assert.equal(twilioSignatureMatches(sig, CALLBACK, params, { TWILIO_AUTH_TOKEN: TOKEN }), true);
  }
  return new Request(CALLBACK, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-twilio-signature": sig,
    },
    body: new URLSearchParams(params).toString(),
  });
}

function summary() {
  return JSON.stringify({
    agents: activeStore?.agentInserts ?? [],
    routed: side.routed,
    errors: activeStore?.errors ?? [],
    queries: activeStore?.queries ?? [],
  });
}

function bumpPasserby() {
  const passerby = activeStore.threads.find((row) => row.visitor_name === "Passerby");
  assert.ok(passerby, "passerby thread missing");
  passerby.updated_at = "2999-01-01T00:00:00.000Z";
}

async function begin(extraEnv = {}) {
  const saved = savedEnv();
  applyEnv(baseEnv(extraEnv));
  activeStore = createStore();
  sent.length = 0;
  side.routed.length = 0;
  side.deliveries.length = 0;
  activeStore.hooks.afterCodeSelect = async () => {
    bumpPasserby();
  };
  activeStore.hooks.afterLatestSelect = async () => {
    bumpPasserby();
  };
  return saved;
}

async function openNamed(name, message) {
  const opened = await chat.openSupportChat({ message, name, page: "/help" });
  assert.ok(opened?.sessionToken, summary());
  assert.match(opened.code, /^KE-\d{4}$/);
  return opened;
}

async function openThree() {
  const passerby = await openNamed("Passerby", "Just looking");
  const parent = await openNamed("Parent", "What time is pickup?");
  const guest = await openNamed("Guest", "Can I talk to a person?");
  const followed = await chat.postSupportChatMessage({
    sessionToken: parent.sessionToken,
    message: "We are still waiting",
    page: "/help",
  });
  assert.equal(followed.ok, true, summary());
  const guestAgain = await chat.postSupportChatMessage({
    sessionToken: guest.sessionToken,
    message: "Hello again",
    page: "/help",
  });
  assert.equal(guestAgain.ok, true, summary());
  const newest = [...activeStore.threads].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  assert.equal(newest.session_token, guest.sessionToken, "the guest follow-up must be the newest thread");
  return { passerby, parent, guest };
}

function invitesDirectReply(body) {
  return /reply directly/i.test(body) || /without (?:the |a )?(?:code|ticket)/i.test(body);
}

test("the text to the support phone does not say a direct reply reaches the visitor", async () => {
  const saved = await begin();
  try {
    const parent = await openNamed("Parent", "What time is pickup?");
    const again = await chat.postSupportChatMessage({
      sessionToken: parent.sessionToken,
      message: "We are still waiting",
      page: "/help",
    });
    assert.equal(again.ok, true, summary());
    assert.ok(sent.length >= 2, summary());
    for (const message of sent) {
      assert.equal(message.to, AGENT_PHONE);
      assert.match(message.body, new RegExp(`#${parent.code}`));
      assert.equal(invitesDirectReply(message.body), false, message.body);
    }
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("a codeless support reply is not written onto the newest help thread", async () => {
  const saved = await begin();
  try {
    const { guest, parent, passerby } = await openThree();
    const response = await inbound.run(formRequest({ From: AGENT_PHONE, Body: PRIVATE_REPLY }));
    assert.equal(response.status, 200, summary());
    assert.equal(await response.text(), twimlEmpty());
    assert.equal(activeStore.errors.length, 0, summary());
    assert.deepEqual(activeStore.agentInserts, [], summary());
    for (const who of [guest, parent, passerby]) {
      const seen = await chat.readSupportChat(who.sessionToken);
      assert.deepEqual(
        seen.filter((row) => row.sender === "agent").map((row) => row.body),
        [],
        summary(),
      );
    }
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("an unknown ticket code is not written onto a thread that becomes newest during the lookup", async () => {
  const saved = await begin();
  try {
    const { guest, parent, passerby } = await openThree();
    const body = `#KE-0001 ${PRIVATE_REPLY}`;
    assert.equal(ticketCodeFromSms(body), "KE-0001");
    const response = await inbound.run(formRequest({ From: AGENT_PHONE, Body: body }));
    assert.equal(response.status, 200, summary());
    assert.equal(side.routed.length, 1, summary());
    assert.equal(side.routed[0].code, "KE-0001");
    assert.equal(activeStore.errors.length, 0, summary());
    assert.deepEqual(activeStore.agentInserts, [], summary());
    for (const who of [guest, parent, passerby]) {
      const seen = await chat.readSupportChat(who.sessionToken);
      assert.equal(seen.some((row) => row.sender === "agent"), false, summary());
    }
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("a code for a closed thread is not written onto another visitor", async () => {
  const saved = await begin();
  try {
    const { guest, parent, passerby } = await openThree();
    const row = activeStore.threads.find((thread) => thread.session_token === parent.sessionToken);
    row.status = "closed";
    const body = `#${parent.code} ${PRIVATE_REPLY}`;
    const response = await inbound.run(formRequest({ From: AGENT_PHONE, Body: body }));
    assert.equal(response.status, 200, summary());
    assert.equal(activeStore.errors.length, 0, summary());
    for (const who of [guest, passerby]) {
      const seen = await chat.readSupportChat(who.sessionToken);
      assert.equal(seen.some((row) => row.sender === "agent"), false, summary());
    }
    const misplaced = activeStore.agentInserts.filter((item) => item.thread_id !== row.id);
    assert.deepEqual(misplaced, [], summary());
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("a reply that names an open ticket stays on that thread when a newer thread appears during the lookup", async () => {
  const saved = await begin();
  try {
    const { guest, parent, passerby } = await openThree();
    const body = `#${parent.code} ${PRIVATE_REPLY}`;
    const before = activeStore.latestIds.length;
    const response = await inbound.run(formRequest({ From: AGENT_PHONE, Body: body }));
    assert.equal(response.status, 200, summary());
    assert.equal(activeStore.errors.length, 0, summary());
    assert.equal(activeStore.agentInserts.length, 1, summary());
    const parentRow = activeStore.threads.find((thread) => thread.session_token === parent.sessionToken);
    assert.equal(activeStore.agentInserts[0].thread_id, parentRow.id, summary());
    assert.equal(activeStore.agentInserts[0].body, agentReplyText(body));
    assert.match(activeStore.agentInserts[0].body, /Ava/);
    const lookedUpLater = activeStore.latestIds.slice(before);
    for (const id of lookedUpLater) assert.notEqual(activeStore.agentInserts[0].thread_id, id);
    const seen = await chat.readSupportChat(parent.sessionToken);
    const agent = seen.filter((row) => row.sender === "agent");
    assert.equal(agent.length, 1);
    assert.equal(agent[0].body, agentReplyText(body));
    assert.equal(agent[0].label, LIVE_CHAT_AGENT_LABEL);
    for (const who of [guest, passerby]) {
      const other = await chat.readSupportChat(who.sessionToken);
      assert.equal(other.some((row) => row.sender === "agent"), false, summary());
    }
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("with support-desk SMS replies on, a plain text from the same phone is still not written onto the newest help thread", async () => {
  const saved = await begin({
    FEATURE_SUPPORT_CHAT: "1",
    FEATURE_SUPPORT_SMS_REPLY: "1",
    SUPPORT_ALERT_PHONE: AGENT_PHONE,
  });
  try {
    assert.equal(supportSmsReplyEnabled(), true);
    const { guest } = await openThree();
    const response = await inbound.run(formRequest({ From: AGENT_PHONE, Body: PRIVATE_REPLY }));
    assert.equal(response.status, 200, summary());
    assert.equal(activeStore.errors.length, 0, summary());
    assert.deepEqual(activeStore.agentInserts, [], summary());
    const seen = await chat.readSupportChat(guest.sessionToken);
    assert.equal(seen.some((row) => row.sender === "agent"), false, summary());
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("a signed text from another phone is not written into a help thread", async () => {
  const saved = await begin();
  try {
    await openThree();
    const response = await inbound.run(formRequest({ From: OTHER_PHONE, Body: PRIVATE_REPLY }));
    assert.equal(response.status, 200);
    assert.equal(side.routed.length, 0);
    assert.deepEqual(activeStore.agentInserts, []);
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});

test("a support reply with a bad signature is not written into a help thread", async () => {
  const saved = await begin();
  try {
    await openThree();
    const response = await inbound.run(
      formRequest({ From: AGENT_PHONE, Body: PRIVATE_REPLY }, { signature: "not-a-signature" }),
    );
    assert.equal(response.status, 401);
    assert.equal(side.routed.length, 0);
    assert.deepEqual(activeStore.agentInserts, []);
  } finally {
    restoreEnv(saved);
    activeStore = null;
  }
});
