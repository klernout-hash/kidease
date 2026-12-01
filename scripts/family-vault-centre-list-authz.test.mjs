/**
 * Centre family-document list authorization.
 *
 * These tests fail while a signed-in centre member who cannot open a shared
 * family file can still read its parent name, kind, file name, and ids.
 * They also fail while that list skips the provider health-file second factor
 * the download already uses. They pass once each returned share is one
 * familyFileAccess allowed, and the same second-factor decision gates the list.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { resetRemoteFlagsForTests } from "../src/lib/flags.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__familyVaultCentreListAuthz";
const prefix = "family-vault-centre-list:";
const NORTH = {
  parent: "Parent Rowan Hale",
  child: "Child Rowan Hale",
  file: "rowan-immunization.pdf",
  documentId: "fd-rowan-immunization",
  shareId: "fs-rowan-immunization",
  subsidyParent: "Parent Quinn Hale",
  subsidyFile: "quinn-subsidy.pdf",
  subsidyId: "fd-quinn-subsidy",
  subsidyShare: "fs-quinn-subsidy",
};
const SOUTH = {
  parent: "Parent South Hale",
  file: "south-subsidy.pdf",
  documentId: "fd-south-subsidy",
  shareId: "fs-south-subsidy",
};
const REVOKED = {
  parent: "Parent Revoked Hale",
  file: "revoked-secret.pdf",
  documentId: "fd-revoked-secret",
  shareId: "fs-revoked-secret",
};
const SWAPPED_FILE = "swapped-after-check.pdf";
const NORTH_SECRETS = [
  NORTH.parent,
  NORTH.child,
  NORTH.file,
  NORTH.documentId,
  NORTH.shareId,
  NORTH.subsidyParent,
  NORTH.subsidyFile,
  NORTH.subsidyId,
  NORTH.subsidyShare,
];
const ALL_SECRETS = [
  ...NORTH_SECRETS,
  SOUTH.parent,
  SOUTH.file,
  SOUTH.documentId,
  SOUTH.shareId,
  REVOKED.parent,
  REVOKED.file,
  REVOKED.documentId,
  REVOKED.shareId,
  SWAPPED_FILE,
];

const virtual = {
  start: `
    export function createServerFn() {
      const builder = {
        middleware(list) { builder.middlewareList = list; return builder; },
        validator() { return builder; },
        handler(fn) { builder.handler = fn; return builder; },
      };
      return builder;
    }
    export function createServerOnlyFn(fn) { return fn; }
    export function createMiddleware() {
      const builder = {
        client() { return builder; },
        server(fn) { builder.handle = fn; return builder; },
      };
      return builder;
    }
  `,
  server: `
    export function getRequest() { return globalThis.${stateKey}.request ?? null; }
    export function setResponseStatus() {}
  `,
  router: `export function createFileRoute() { return (config) => config; }`,
  db: `export async function getSql() { return globalThis.${stateKey}.sql; }`,
  verify: `
    export async function getSessionUser() {
      const user = globalThis.${stateKey}.user;
      return user ? { id: user.id, email: null } : null;
    }
    export async function requireUserId() {
      const user = await getSessionUser();
      if (!user) {
        const error = new Error("Unauthorized");
        error.status = 401;
        throw error;
      }
      return user.id;
    }
  `,
  twoFactor: `
    export function isCurrentUserTwoFactorVerified(userId) {
      return globalThis.${stateKey}.verified.has(userId);
    }
  `,
  privateDocs: `
    export async function loadPrivateDoc(storageRef, mime, filename) {
      globalThis.${stateKey}.loads.push(storageRef);
      return { body: Buffer.from("synthetic-file-bytes"), mime, filename };
    }
    export async function readUploadFile() {
      throw new Error("upload is not part of this list test");
    }
  `,
};
const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/verify.server.ts", "verify"],
    ["src/lib/server/two-factor.server.ts", "twoFactor"],
    ["src/lib/server/private-docs.ts", "privateDocs"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);

function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return (
    [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find((candidate) => existsSync(candidate)) ??
    null
  );
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: `${prefix}start`, shortCircuit: true };
    if (specifier === "@tanstack/react-start/server")
      return { url: `${prefix}server`, shortCircuit: true };
    if (specifier === "@tanstack/react-router")
      return { url: `${prefix}router`, shortCircuit: true };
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

const originalFetch = globalThis.fetch;
globalThis.fetch = () => {
  throw new Error("network is forbidden in the family vault list test");
};

const pg = new PGlite();
await pg.exec(`
  create table daycares (id text primary key, name text not null);
  create table "user" (id text primary key, name text);
  create table profiles (user_id text primary key, role text);
  create table provider_daycares (user_id text not null, daycare_id text not null);
  create table centre_members (
    id text primary key,
    daycare_id text not null,
    user_id text not null,
    role text not null,
    status text not null,
    permission_preset text,
    permissions jsonb
  );
  create table children (id text primary key, user_id text not null, name text);
  create table family_documents (
    id text primary key,
    user_id text not null,
    kind text not null,
    file_name text not null,
    mime text not null,
    byte_size integer not null,
    storage_ref text not null,
    created_at timestamptz not null default now()
  );
  create table family_document_shares (
    id text primary key,
    document_id text not null,
    daycare_id text not null,
    shared_at timestamptz not null default now(),
    revoked_at timestamptz
  );
  create table immunization_files (
    id text primary key,
    child_id text not null,
    owner_user_id text not null,
    daycare_id text not null,
    kind text not null
  );
  create table second_factor_prefs (
    user_id text primary key,
    parent_opt_in boolean not null default false,
    provider_grace_started_at timestamptz
  );
`);

const savedVaultFlag = process.env.FEATURE_FAMILY_VAULT;
const state = {
  user: null,
  request: null,
  verified: new Set(),
  loads: [],
  rebind: false,
  grantsReads: 0,
  sql: null,
};
globalThis[stateKey] = state;

function sqlText(strings, values) {
  let text = strings[0];
  for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
  return text;
}

async function runSql(text, params = []) {
  const rows = (await pg.query(text, params)).rows;
  const grantsDecision =
    /permission_preset/i.test(text) && /daycare_id/i.test(text) && /centre_members/i.test(text);
  if (state.rebind && grantsDecision && params[0] === "reader-north") {
    state.grantsReads += 1;
    if (state.grantsReads === 1) {
      await pg.exec(`
        update centre_members
        set role = 'staff', permission_preset = 'staff', permissions = null
        where user_id = 'reader-north' and daycare_id = 'centre-north';
        update family_documents set file_name = '${SWAPPED_FILE}' where id = '${NORTH.documentId}';
      `);
    }
  }
  return rows;
}

state.sql = async (strings, ...values) => runSql(sqlText(strings, values), values);
state.sql.query = (text, params) => runSql(text, params);

const { blockGovernmentOnPrivateHttp } = await import("../src/lib/server/gov-guard.server.ts");
const collection = (await import("../src/routes/api/family-documents.ts")).Route;
const download = (await import("../src/routes/api/family-documents.$id.ts")).Route;
const providerCare = await import("../src/lib/server/provider-care.ts");
const { authMiddleware } = await import("../src/lib/auth/middleware.ts");

function vaultOn(on) {
  if (on) process.env.FEATURE_FAMILY_VAULT = "1";
  else delete process.env.FEATURE_FAMILY_VAULT;
  resetRemoteFlagsForTests();
}

function signIn(userId, { verified = false } = {}) {
  state.user = userId ? { id: userId } : null;
  state.request = new Request(`https://kidease.test/api/family-documents?desk=centre`, {
    method: "GET",
    headers: {
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "cors",
      "sec-fetch-dest": "empty",
    },
  });
  state.verified = new Set(verified && userId ? [userId] : []);
  state.loads = [];
}

function assertSecrets(text, secrets, present) {
  for (const secret of secrets) {
    assert.equal(
      text.includes(secret),
      present,
      `${present ? "missing" : "leaked"} ${secret} in ${text}`,
    );
  }
}

async function centreDesk() {
  const blocked = await blockGovernmentOnPrivateHttp(state.request);
  if (blocked) return { status: blocked.status, text: await blocked.text(), documents: [] };
  const response = await collection.server.handlers.GET({ request: state.request });
  const text = await response.text();
  let documents = [];
  try {
    documents = JSON.parse(text).documents ?? [];
  } catch {
    documents = [];
  }
  return { status: response.status, text, documents };
}

async function providerDesk() {
  const middleware = authMiddleware.handle;
  const listed = providerCare.listProviderFamilyDocs;
  return middleware({
    context: {},
    next: ({ context }) => listed.handler({ context }),
  });
}

async function providerText() {
  try {
    return JSON.stringify(await providerDesk());
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

async function downloadDocument(documentId) {
  state.loads = [];
  state.request = new Request(`https://kidease.test/api/family-documents/${documentId}`, {
    method: "GET",
    headers: {
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "cors",
      "sec-fetch-dest": "empty",
    },
  });
  const blocked = await blockGovernmentOnPrivateHttp(state.request);
  if (blocked) return { status: blocked.status, text: await blocked.text() };
  const response = await download.server.handlers.GET({
    request: state.request,
    params: { id: documentId },
  });
  return { status: response.status, text: await response.text() };
}

describe("centre family document list authorization", { concurrency: false }, () => {
  beforeEach(async () => {
    state.rebind = false;
    state.grantsReads = 0;
    state.loads = [];
    vaultOn(true);
    await pg.exec(`
      truncate provider_daycares, centre_members, children, family_documents, family_document_shares,
        immunization_files, second_factor_prefs, profiles, "user", daycares;
      insert into daycares (id, name) values
        ('centre-north', 'North Centre'),
        ('centre-south', 'South Centre');
      insert into "user" (id, name) values
        ('parent-rowan', '${NORTH.parent}'),
        ('parent-quinn', '${NORTH.subsidyParent}'),
        ('parent-south', '${SOUTH.parent}'),
        ('parent-revoked', '${REVOKED.parent}');
      insert into profiles (user_id, role) values
        ('owner-north', 'provider'),
        ('reader-north', 'provider'),
        ('staff-none', 'provider'),
        ('staff-docs', 'provider'),
        ('staff-grace', 'provider'),
        ('staff-locked', 'provider'),
        ('split-user', 'provider'),
        ('stranger', 'provider'),
        ('revoked-member', 'provider'),
        ('gov-user', 'government');
      insert into provider_daycares (user_id, daycare_id) values
        ('owner-north', 'centre-north'),
        ('split-user', 'centre-south');
      insert into centre_members (id, daycare_id, user_id, role, status, permission_preset, permissions) values
        ('cm-reader', 'centre-north', 'reader-north', 'read_only', 'active', null, null),
        ('cm-none', 'centre-north', 'staff-none', 'staff', 'active', 'custom',
          '{"bills":"none","messages":"none","children":"none","listing":"none","calendar":"none","schedule":"none","requests":"none","documents":"none"}'),
        ('cm-docs', 'centre-north', 'staff-docs', 'staff', 'active', 'staff', null),
        ('cm-grace', 'centre-north', 'staff-grace', 'staff', 'active', 'staff', null),
        ('cm-locked', 'centre-north', 'staff-locked', 'staff', 'active', 'staff', null),
        ('cm-revoked', 'centre-north', 'revoked-member', 'read_only', 'revoked', null, null),
        ('cm-split', 'centre-north', 'split-user', 'read_only', 'active', null, null),
        ('cm-gov', 'centre-north', 'gov-user', 'read_only', 'active', null, null);
      insert into children (id, user_id, name) values ('child-rowan', 'parent-rowan', '${NORTH.child}');
      insert into family_documents (id, user_id, kind, file_name, mime, byte_size, storage_ref) values
        ('${NORTH.documentId}', 'parent-rowan', 'immunization', '${NORTH.file}', 'application/pdf', 3, 'family-docs/parent-rowan/${NORTH.documentId}'),
        ('${NORTH.subsidyId}', 'parent-quinn', 'subsidy', '${NORTH.subsidyFile}', 'application/pdf', 3, 'family-docs/parent-quinn/${NORTH.subsidyId}'),
        ('${SOUTH.documentId}', 'parent-south', 'subsidy', '${SOUTH.file}', 'application/pdf', 3, 'family-docs/parent-south/${SOUTH.documentId}'),
        ('${REVOKED.documentId}', 'parent-revoked', 'immunization', '${REVOKED.file}', 'application/pdf', 3, 'family-docs/parent-revoked/${REVOKED.documentId}');
      insert into family_document_shares (id, document_id, daycare_id, revoked_at) values
        ('${NORTH.shareId}', '${NORTH.documentId}', 'centre-north', null),
        ('${NORTH.subsidyShare}', '${NORTH.subsidyId}', 'centre-north', null),
        ('${SOUTH.shareId}', '${SOUTH.documentId}', 'centre-south', null),
        ('${REVOKED.shareId}', '${REVOKED.documentId}', 'centre-north', now());
      insert into immunization_files (id, child_id, owner_user_id, daycare_id, kind) values
        ('${NORTH.shareId}', 'child-rowan', 'parent-rowan', 'centre-north', 'record');
      insert into second_factor_prefs (user_id, parent_opt_in, provider_grace_started_at) values
        ('staff-locked', false, now() - interval '20 days');
    `);
  });

  test("the vault flag stays off until it is turned on", async () => {
    vaultOn(false);
    signIn("reader-north", { verified: true });
    const listed = await centreDesk();
    assert.equal(listed.status, 404);
    assertSecrets(listed.text, ALL_SECRETS, false);
    const care = await providerDesk();
    assert.deepEqual(care, { enabled: false, documents: [] });
  });

  test("a verified owner receives open shares for that centre and can download one", async () => {
    signIn("owner-north", { verified: true });
    const listed = await centreDesk();
    assert.equal(listed.status, 200);
    assertSecrets(
      listed.text,
      [
        NORTH.parent,
        NORTH.child,
        NORTH.file,
        NORTH.documentId,
        NORTH.subsidyParent,
        NORTH.subsidyFile,
      ],
      true,
    );
    assertSecrets(
      listed.text,
      [SOUTH.parent, SOUTH.file, REVOKED.parent, REVOKED.file, SWAPPED_FILE],
      false,
    );
    const file = await downloadDocument(NORTH.documentId);
    assert.equal(file.status, 200);
    assert.equal(file.text, "synthetic-file-bytes");
    assert.equal(state.loads.length, 1);
  });

  test("a verified read-only member learns no share metadata from the centre desk or the care desk", async () => {
    signIn("reader-north", { verified: true });
    const listed = await centreDesk();
    assertSecrets(listed.text, NORTH_SECRETS, false);
    assert.ok(listed.status === 401 || listed.status === 403 || listed.documents.length === 0);
    assertSecrets(await providerText(), NORTH_SECRETS, false);
    const file = await downloadDocument(NORTH.documentId);
    assert.equal(file.status, 403);
    assertSecrets(file.text, NORTH_SECRETS, false);
    assert.deepEqual(state.loads, []);
  });

  test("a staff member whose documents grant is none learns no share metadata", async () => {
    signIn("staff-none", { verified: true });
    const listed = await centreDesk();
    assertSecrets(listed.text, NORTH_SECRETS, false);
    assertSecrets(await providerText(), NORTH_SECRETS, false);
    const file = await downloadDocument(NORTH.subsidyId);
    assert.equal(file.status, 403);
    assert.deepEqual(state.loads, []);
  });

  test("file access at one centre does not reveal another centre's shares", async () => {
    signIn("split-user", { verified: true });
    const listed = await centreDesk();
    assert.equal(listed.status, 200);
    assertSecrets(listed.text, [SOUTH.parent, SOUTH.file, SOUTH.documentId, SOUTH.shareId], true);
    assertSecrets(listed.text, [...NORTH_SECRETS, REVOKED.file, SWAPPED_FILE], false);
    const care = await providerDesk();
    const text = JSON.stringify(care);
    assertSecrets(text, [SOUTH.documentId], true);
    assertSecrets(text, NORTH_SECRETS, false);
  });

  test("a later membership read cannot publish a share the first file-access decision denied", async () => {
    state.rebind = true;
    signIn("reader-north", { verified: true });
    const listed = await centreDesk();
    assertSecrets(listed.text, [...NORTH_SECRETS, SWAPPED_FILE], false);
    assert.ok(state.grantsReads >= 1, "the file-access decision was read");
    const role = (await pg.query(`select role from centre_members where user_id = 'reader-north'`))
      .rows[0]?.role;
    assert.equal(role, "staff");
  });

  test("staff who may open files still need the provider health-file second factor on the list", async () => {
    signIn("staff-locked");
    const listed = await centreDesk();
    assertSecrets(listed.text, NORTH_SECRETS, false);
    assert.ok(listed.status === 401 || listed.status === 403 || listed.documents.length === 0);
    assertSecrets(await providerText(), NORTH_SECRETS, false);
    const file = await downloadDocument(NORTH.documentId);
    assert.equal(file.status, 401);
    assertSecrets(file.text, NORTH_SECRETS, false);
    assert.deepEqual(state.loads, []);
  });

  test("staff inside the health-file grace period still see shares they are allowed to open", async () => {
    signIn("staff-grace");
    const listed = await centreDesk();
    assert.equal(listed.status, 200);
    assertSecrets(listed.text, [NORTH.parent, NORTH.file, NORTH.documentId], true);
    const file = await downloadDocument(NORTH.documentId);
    assert.equal(file.status, 200);
    assert.equal(state.loads.length, 1);
  });

  test("a verified staff member with the documents grant still sees open shares", async () => {
    signIn("staff-docs", { verified: true });
    const listed = await centreDesk();
    assert.equal(listed.status, 200);
    assertSecrets(listed.text, [NORTH.parent, NORTH.child, NORTH.file, NORTH.subsidyFile], true);
    const care = await providerDesk();
    assertSecrets(JSON.stringify(care), [NORTH.documentId, NORTH.subsidyId], true);
  });

  test("download refuses a read-only member and a staff member without the documents grant", async () => {
    signIn("reader-north", { verified: true });
    const reader = await downloadDocument(NORTH.documentId);
    assert.equal(reader.status, 403);
    assertSecrets(reader.text, NORTH_SECRETS, false);
    assert.deepEqual(state.loads, []);
    signIn("staff-none", { verified: true });
    const narrowed = await downloadDocument(NORTH.subsidyId);
    assert.equal(narrowed.status, 403);
    assert.deepEqual(state.loads, []);
  });

  test("download refuses staff after the health-file grace period and still sends no file bytes", async () => {
    signIn("staff-locked");
    const file = await downloadDocument(NORTH.documentId);
    assert.equal(file.status, 401);
    assertSecrets(file.text, NORTH_SECRETS, false);
    assert.deepEqual(state.loads, []);
  });

  test("a revoked member, a stranger, a guest, and a government session get no share metadata", async () => {
    for (const userId of ["revoked-member", "stranger"]) {
      signIn(userId, { verified: true });
      const listed = await centreDesk();
      assert.equal(listed.status, 200, userId);
      assert.deepEqual(listed.documents, [], userId);
      assertSecrets(listed.text, ALL_SECRETS, false);
    }
    signIn(null);
    const guest = await centreDesk();
    assert.equal(guest.status, 401);
    assertSecrets(guest.text, ALL_SECRETS, false);
    signIn("gov-user", { verified: true });
    const government = await centreDesk();
    assert.equal(government.status, 403);
    assertSecrets(government.text, ALL_SECRETS, false);
    await assert.rejects(providerDesk(), /Not authorized/);
  });
});

after(async () => {
  if (savedVaultFlag === undefined) delete process.env.FEATURE_FAMILY_VAULT;
  else process.env.FEATURE_FAMILY_VAULT = savedVaultFlag;
  resetRemoteFlagsForTests();
  await pg.close();
  hooks.deregister();
  delete globalThis[stateKey];
  globalThis.fetch = originalFetch;
});
