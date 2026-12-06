// Staff and read-only members must not receive another family's enrolment
// agreement: child name, start date, or the private fee text.
// Runs the real centre-access and parent-agreement handlers against in-memory
// Postgres. Fails while an active membership is enough to return those fields,
// and while a centre authorized in an earlier lookup is not the centre that
// still holds when the agreement row is read.
//
// A manager preset, and a custom preset that already has both the children
// view grant and the bills view grant, are left untested: either the owner
// check or those two grants is an acceptable way to allow a row.
// sendParentAgreement, openInAppAgreement, and downloadInAppAgreement are left
// untested: each calls assertCentreAction(..., "contracts") before it reads a
// child name or a fee. voidParentAgreement and saveCentreAgreementTerms cover
// that same gate below.
// projectFromPipeline and the centre lead roster read agreement rows but do
// not select the child name or the fee text, so they are not part of this leak.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import * as centreRoles from "../src/lib/centre-roles.ts";
import * as features from "../src/lib/features.ts";
import {
  resetRemoteFlagsForTests,
  setFlagKillsForTests,
  setRemoteFlagCacheForTests,
} from "../src/lib/flags.ts";
import * as parentAgreement from "../src/lib/parent-agreement.ts";
import * as staffPermissions from "../src/lib/staff-permissions.ts";

const nodeRequire = createRequire(import.meta.url);

const CENTRE_A = "centre-a";
const CENTRE_B = "centre-b";
const CHILD_ALDER = "child-alder";
const CHILD_BIRCH = "child-birch";
const PARENT_ALDER = "parent-alder";
const PARENT_BIRCH = "parent-birch";
const COPARENT_BIRCH = "coparent-birch";
const OWNER = "user-owner";
const STAFF = "user-staff";
const LEAD = "user-lead";
const READ_ONLY = "user-read-only";
const CUSTOM_CHILDREN = "user-custom-children";
const CUSTOM_BILLS = "user-custom-bills";
const CUSTOM_BOTH = "user-custom-both";
const STRANGER = "user-stranger";
const REVOKED = "user-revoked";

const ALDER_NAME = "Child Alder";
const BIRCH_NAME = "Child Birch";
const ALDER_FEE_EN = "private-fee-alder-en-1840";
const ALDER_FEE_FR = "private-fee-alder-fr-1840";
const BIRCH_FEE_EN = "private-fee-birch-en-2210";
const BIRCH_FEE_FR = "private-fee-birch-fr-2210";
const ALDER_START = "2026-09-01";
const BIRCH_START = "2026-10-15";
const ALDER_AGREEMENT = "agr-alder";
const BIRCH_AGREEMENT = "agr-birch";
const ALDER_CONTRACT = "ct-alder";
const BIRCH_CONTRACT = "ct-birch";

const CHILDREN_ONLY = {
  bills: "none",
  messages: "none",
  children: "view",
  listing: "none",
  calendar: "none",
  schedule: "none",
  requests: "none",
  documents: "none",
};
const BILLS_ONLY = { ...CHILDREN_ONLY, children: "none", bills: "view" };
const BOTH_VIEW = { ...CHILDREN_ONLY, bills: "view" };

const hook = { beforeAgreement: null };
const flagged = ["FEATURE_ENROLMENT_ESIGN", "FEATURE_PARENT_AGREEMENT", "FEATURE_COPARENT_LINK"];

let pg;
let listCentreAgreementChips;
let loadCentreAgreementEditor;
let listChildAgreements;
let parentAgreementReadable;
let saveCentreAgreementTerms;
let voidParentAgreement;
let sql;

function transpile(source) {
  return ts
    .transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    })
    .outputText.replace(/import\((['"])([^'"]+)\1\)/g, "Promise.resolve(require($1$2$1))");
}

function load(file, modules) {
  const source = readFileSync(new URL(`../src/lib/server/${file}.ts`, import.meta.url), "utf8");
  const exports = {};
  const requireMod = (name) => {
    if (Object.hasOwn(modules, name)) return modules[name];
    if (name.startsWith("node:")) return nodeRequire(name);
    throw new Error(`Unexpected import ${name} from ${file}`);
  };
  new Function("require", "exports", transpile(source))(requireMod, exports);
  return exports;
}

function createServerFn() {
  let validate = (input) => input;
  const builder = {
    middleware() {
      return builder;
    },
    validator(fn) {
      validate = fn;
      return builder;
    },
    handler(fn) {
      return ({ context, data }) => fn({ context, data: validate(data) });
    },
  };
  return builder;
}

function bindSql() {
  const run = async (text, values = []) => {
    const compact = text.replace(/\s+/g, " ").trim().toLowerCase();
    if (hook.beforeAgreement && compact.includes("from parent_enrolment_agreements")) {
      const fn = hook.beforeAgreement;
      hook.beforeAgreement = null;
      await fn();
    }
    return (await pg.query(text, values)).rows;
  };
  const bound = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  bound.query = (text, values) => run(text, values ?? []);
  return bound;
}

function useFlags({ agreement = false, coparent = false } = {}) {
  resetRemoteFlagsForTests();
  setFlagKillsForTests(null);
  for (const name of flagged) delete process.env[name];
  if (agreement) {
    process.env.FEATURE_ENROLMENT_ESIGN = "1";
    process.env.FEATURE_PARENT_AGREEMENT = "1";
  }
  if (coparent) process.env.FEATURE_COPARENT_LINK = "1";
  setRemoteFlagCacheForTests({
    FEATURE_ENROLMENT_ESIGN: agreement,
    FEATURE_PARENT_AGREEMENT: agreement,
    FEATURE_COPARENT_LINK: coparent,
  });
}

function feeTerms(feeEn, feeFr) {
  return {
    hoursEn: "Monday to Friday",
    hoursFr: "Du lundi au vendredi",
    daysEn: "Monday to Friday",
    daysFr: "Du lundi au vendredi",
    startDate: "",
    feePeriod: "month",
    feeEn,
    feeFr,
    depositEn: "No deposit.",
    depositFr: "Aucun dépôt.",
    noticeEn: "30 days",
    noticeFr: "30 jours",
    lateEn: "Late pickup follows the agreement.",
    lateFr: "Le retard suit l'entente.",
    sickEn: "A sick child stays home.",
    sickFr: "Un enfant malade reste à la maison.",
    holidaysEn: "Closed on statutory holidays.",
    holidaysFr: "Fermé les jours fériés.",
    clauses: [],
  };
}

function packed(value) {
  return JSON.stringify(value ?? null);
}

function assertHidden(outcome, ...secrets) {
  const text = `${packed(outcome.result)}\n${outcome.error ? `${outcome.error.name}: ${outcome.error.message}` : ""}`;
  for (const secret of secrets) assert.equal(text.includes(secret), false, secret);
}

function assertShown(outcome, ...secrets) {
  assert.equal(outcome.refused, false, outcome.error && outcome.error.message);
  const text = packed(outcome.result);
  for (const secret of secrets) assert.equal(text.includes(secret), true, secret);
}

const BIRCH = [BIRCH_NAME, BIRCH_FEE_EN, BIRCH_FEE_FR, BIRCH_START, BIRCH_AGREEMENT];
const ALDER = [ALDER_NAME, ALDER_FEE_EN, ALDER_FEE_FR, ALDER_START, ALDER_AGREEMENT];

async function call(fn, userId, data) {
  try {
    return { refused: false, result: await fn({ context: { userId }, data }) };
  } catch (error) {
    return { refused: true, error, result: null };
  }
}

async function member(userId, daycareId, role, preset, permissions) {
  await pg.query(
    `insert into centre_members (daycare_id, user_id, status, role, permission_preset, permissions)
     values ($1, $2, 'active', $3, $4, $5::jsonb)`,
    [daycareId, userId, role, preset, permissions ? JSON.stringify(permissions) : null],
  );
}

async function reseed() {
  hook.beforeAgreement = null;
  await pg.exec(`
    truncate provider_daycares, centre_members, daycare_contracts, parent_enrolment_agreements,
      centre_agreement_terms, child_coparent_links;
  `);
  await pg.query(
    `insert into daycares (id, name) values ($1, 'Centre Alder'), ($2, 'Centre Birch')
     on conflict (id) do update set name = excluded.name`,
    [CENTRE_A, CENTRE_B],
  );
  await pg.query(`insert into provider_daycares (daycare_id, user_id) values ($1, $2)`, [
    CENTRE_A,
    OWNER,
  ]);
  await member(STAFF, CENTRE_B, "staff", "staff", null);
  await member(LEAD, CENTRE_B, "staff", "lead", null);
  await member(READ_ONLY, CENTRE_B, "read_only", null, null);
  await member(CUSTOM_CHILDREN, CENTRE_B, "staff", "custom", CHILDREN_ONLY);
  await member(CUSTOM_BILLS, CENTRE_B, "staff", "custom", BILLS_ONLY);
  await member(CUSTOM_BOTH, CENTRE_B, "staff", "custom", BOTH_VIEW);
  await member(REVOKED, CENTRE_B, "staff", "staff", null);
  await pg.query(`update centre_members set status = 'revoked' where user_id = $1`, [REVOKED]);
  await member(OWNER, CENTRE_B, "staff", "staff", null);
  await pg.query(
    `insert into daycare_contracts (id, signed_pdf_key, envelope_id) values
      ($1, null, null), ($2, null, null)`,
    [ALDER_CONTRACT, BIRCH_CONTRACT],
  );
  const rows = [
    [
      ALDER_AGREEMENT,
      ALDER_CONTRACT,
      CENTRE_A,
      "book-alder",
      CHILD_ALDER,
      PARENT_ALDER,
      ALDER_NAME,
      "sent",
      ALDER_START,
      feeTerms(ALDER_FEE_EN, ALDER_FEE_FR),
    ],
    [
      BIRCH_AGREEMENT,
      BIRCH_CONTRACT,
      CENTRE_B,
      "book-birch",
      CHILD_BIRCH,
      PARENT_BIRCH,
      BIRCH_NAME,
      "sent",
      BIRCH_START,
      feeTerms(BIRCH_FEE_EN, BIRCH_FEE_FR),
    ],
  ];
  for (const row of rows) {
    await pg.query(
      `insert into parent_enrolment_agreements (
         id, contract_id, daycare_id, booking_id, child_id, parent_user_id, child_name, status, start_date, terms, updated_at
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb, now())`,
      row,
    );
  }
  await pg.query(
    `insert into child_coparent_links (child_id, linked_user_id, status) values ($1, $2, 'linked')`,
    [CHILD_BIRCH, COPARENT_BIRCH],
  );
}

before(async () => {
  pg = new PGlite();
  await pg.exec(`
    create table daycares (id text primary key, name text);
    create table provider_daycares (daycare_id text, user_id text);
    create table centre_members (
      daycare_id text,
      user_id text,
      status text,
      role text,
      permission_preset text,
      permissions jsonb
    );
    create table daycare_contracts (
      id text primary key,
      signed_pdf_key text,
      envelope_id text
    );
    create table parent_enrolment_agreements (
      id text primary key,
      contract_id text,
      daycare_id text,
      booking_id text,
      child_id text,
      parent_user_id text,
      child_name text,
      status text,
      start_date text,
      terms jsonb,
      updated_at timestamptz not null default now()
    );
    create table centre_agreement_terms (
      daycare_id text primary key,
      terms jsonb,
      updated_at timestamptz
    );
    create table child_coparent_links (
      child_id text,
      linked_user_id text,
      status text
    );
  `);
  sql = bindSql();
  const shared = {
    "@tanstack/react-start": { createServerFn },
    "@/lib/db": { getSql: async () => sql },
    "@/lib/auth/middleware": { authMiddleware: {} },
    "@/lib/utils": { nid: () => "id_test" },
    "@/lib/features": features,
    "@/lib/centre-roles": centreRoles,
    "@/lib/parent-agreement": parentAgreement,
    "@/lib/server/docusign": {
      appOrigin: () => "https://example.invalid",
      createCentreEnvelope: async () => {
        throw new Error("docusign must not be called");
      },
      docusignConfig: () => null,
      voidCentreEnvelope: async () => {
        throw new Error("docusign must not be called");
      },
    },
    "../parent-agreement-v2.ts": {},
    "../home-address-privacy.ts": {},
  };
  const centre = load("centre-access", {
    ...shared,
    "@/lib/access-control": { LISTING_NOT_YOURS: "Not your listing" },
    "@/lib/centre-roles": centreRoles,
    "@/lib/staff-permissions": staffPermissions,
    "@/lib/server/roles": { resolveAdminAccess: async () => ({ ok: false, role: "provider" }) },
    "@/lib/server/second-factor": { healthAccessDecision: async () => ({ redact: true }) },
  });
  shared["@/lib/server/centre-access"] = centre;
  const agreements = load("parent-agreement", shared);
  listCentreAgreementChips = agreements.listCentreAgreementChips;
  loadCentreAgreementEditor = agreements.loadCentreAgreementEditor;
  listChildAgreements = agreements.listChildAgreements;
  parentAgreementReadable = agreements.parentAgreementReadable;
  saveCentreAgreementTerms = agreements.saveCentreAgreementTerms;
  voidParentAgreement = agreements.voidParentAgreement;
  await reseed();
});

beforeEach(async () => {
  useFlags({ agreement: true });
  await reseed();
});

after(async () => {
  useFlags();
  if (pg) await pg.close();
});

test("agreement flags default off, and a staff login then receives no agreement rows", async () => {
  useFlags();
  assert.equal(features.enrolmentEsignEnabled(), false);
  assert.equal(features.parentAgreementEnabled(), false);
  const chips = await call(listCentreAgreementChips, STAFF);
  assert.equal(chips.result.enabled, false);
  assert.deepEqual(chips.result.rows, []);
  assertHidden(chips, ...BIRCH, ...ALDER);
});

test("the centre owner still receives the agreement for the centre they own", async () => {
  const chips = await call(listCentreAgreementChips, OWNER);
  assert.equal(chips.result.enabled, true);
  assertShown(chips, ...ALDER);
  const editor = await call(loadCentreAgreementEditor, OWNER);
  assert.equal(editor.result.enabled, true);
  assert.deepEqual(
    editor.result.centres.map((centre) => centre.id),
    [CENTRE_A],
  );
  assertShown(editor, ...ALDER);
  assertHidden(editor, ...BIRCH);
});

test("a staff login receives no child name, start date, or fee from the chip list, while the owner editor stays empty", async () => {
  const editor = await call(loadCentreAgreementEditor, STAFF);
  assert.equal(editor.result.enabled, true);
  assert.deepEqual(editor.result.centres, []);
  assertHidden(editor, ...BIRCH, ...ALDER);
  const chips = await call(listCentreAgreementChips, STAFF);
  assert.equal(chips.result?.enabled, true);
  assertHidden(chips, ...BIRCH, ...ALDER);
});

test("a read-only login receives no child name, start date, or fee from the chip list or a child lookup", async () => {
  const chips = await call(listCentreAgreementChips, READ_ONLY);
  assertHidden(chips, ...BIRCH, ...ALDER);
  const byChild = await call(listChildAgreements, READ_ONLY, { childId: CHILD_BIRCH });
  assertHidden(byChild, ...BIRCH, ...ALDER);
  assert.equal(await parentAgreementReadable(sql, READ_ONLY, BIRCH_CONTRACT), false);
});

test("a lead login, who can view children but not bills, receives no agreement fees or child name", async () => {
  const chips = await call(listCentreAgreementChips, LEAD);
  assertHidden(chips, ...BIRCH, ...ALDER);
  const byChild = await call(listChildAgreements, LEAD, { childId: CHILD_BIRCH });
  assertHidden(byChild, ...BIRCH);
});

test("a custom grant for only children, or only bills, does not return the agreement", async () => {
  for (const userId of [CUSTOM_CHILDREN, CUSTOM_BILLS]) {
    const chips = await call(listCentreAgreementChips, userId);
    assertHidden(chips, ...BIRCH, ...ALDER);
    const byChild = await call(listChildAgreements, userId, { childId: CHILD_BIRCH });
    assertHidden(byChild, ...BIRCH);
  }
});

test("owning centre A does not authorize centre B agreements for the same login", async () => {
  const chips = await call(listCentreAgreementChips, OWNER);
  assertShown(chips, ...ALDER);
  assertHidden(chips, ...BIRCH);
  const birch = await call(listChildAgreements, OWNER, { childId: CHILD_BIRCH });
  assertHidden(birch, ...BIRCH);
  const alder = await call(listChildAgreements, OWNER, { childId: CHILD_ALDER });
  assertShown(alder, ...ALDER);
  assert.equal(await parentAgreementReadable(sql, OWNER, BIRCH_CONTRACT), false);
  assert.equal(await parentAgreementReadable(sql, OWNER, ALDER_CONTRACT), true);
});

test("a staff login cannot read the agreement by child id or contract id", async () => {
  const byChild = await call(listChildAgreements, STAFF, { childId: CHILD_BIRCH });
  assertHidden(byChild, ...BIRCH, ...ALDER);
  const other = await call(listChildAgreements, STAFF, { childId: CHILD_ALDER });
  assertHidden(other, ...ALDER, ...BIRCH);
  assert.equal(await parentAgreementReadable(sql, STAFF, BIRCH_CONTRACT), false);
  assert.equal(await parentAgreementReadable(sql, STAFF, ALDER_CONTRACT), false);
});

test("a stranger and a revoked member receive no agreement rows", async () => {
  for (const userId of [STRANGER, REVOKED]) {
    const chips = await call(listCentreAgreementChips, userId);
    assert.deepEqual(chips.result.rows, []);
    assertHidden(chips, ...BIRCH, ...ALDER);
    const byChild = await call(listChildAgreements, userId, { childId: CHILD_BIRCH });
    assertHidden(byChild, ...BIRCH);
    assert.equal(await parentAgreementReadable(sql, userId, BIRCH_CONTRACT), false);
  }
});

test("the parent and a linked co-parent can still read that child's agreement", async () => {
  const parent = await call(listChildAgreements, PARENT_BIRCH, { childId: CHILD_BIRCH });
  assertShown(parent, ...BIRCH);
  assertHidden(parent, ...ALDER);
  assert.equal(await parentAgreementReadable(sql, PARENT_BIRCH, BIRCH_CONTRACT), true);
  useFlags({ agreement: true, coparent: false });
  const coparentOff = await call(listChildAgreements, COPARENT_BIRCH, { childId: CHILD_BIRCH });
  assertHidden(coparentOff, ...BIRCH);
  useFlags({ agreement: true, coparent: true });
  const coparent = await call(listChildAgreements, COPARENT_BIRCH, { childId: CHILD_BIRCH });
  assertShown(coparent, ...BIRCH);
  assertHidden(coparent, ...ALDER);
  assert.equal(await parentAgreementReadable(sql, COPARENT_BIRCH, BIRCH_CONTRACT), true);
  const chips = await call(listCentreAgreementChips, PARENT_BIRCH);
  assertHidden(chips, ...BIRCH, ...ALDER);
});

test("dropping ownership before the agreement read hides that centre's child and fees", async () => {
  await pg.query(`delete from centre_members where user_id = $1`, [OWNER]);
  hook.beforeAgreement = async () => {
    await pg.query(`delete from provider_daycares where user_id = $1`, [OWNER]);
  };
  const chips = await call(listCentreAgreementChips, OWNER);
  assertHidden(chips, ...ALDER, ...BIRCH);
  const stillThere = await pg.query(`select id from parent_enrolment_agreements where id = $1`, [
    ALDER_AGREEMENT,
  ]);
  assert.equal(stillThere.rows.length, 1);
});

test("dropping the bills grant before the agreement read hides that centre's child and fees", async () => {
  hook.beforeAgreement = async () => {
    await pg.query(
      `update centre_members set permissions = $3::jsonb where user_id = $1 and daycare_id = $2`,
      [CUSTOM_BOTH, CENTRE_B, JSON.stringify(CHILDREN_ONLY)],
    );
  };
  const chips = await call(listCentreAgreementChips, CUSTOM_BOTH);
  assertHidden(chips, ...BIRCH, ...ALDER);
  const byChild = await call(listChildAgreements, CUSTOM_BOTH, { childId: CHILD_BIRCH });
  assertHidden(byChild, ...BIRCH);
});

test("staff cannot save agreement terms or void an agreement", async () => {
  const save = await call(saveCentreAgreementTerms, STAFF, {
    daycareId: CENTRE_B,
    terms: feeTerms(BIRCH_FEE_EN, BIRCH_FEE_FR),
  });
  assert.equal(save.refused, true);
  assert.equal(save.error.message, centreRoles.CENTRE_STAFF_FORBIDDEN);
  const stored = await pg.query(`select daycare_id from centre_agreement_terms`);
  assert.deepEqual(stored.rows, []);
  const voided = await call(voidParentAgreement, STAFF, { agreementId: BIRCH_AGREEMENT });
  assert.equal(voided.refused, true);
  assert.equal(voided.error.message, centreRoles.CENTRE_STAFF_FORBIDDEN);
  const status = await pg.query(`select status from parent_enrolment_agreements where id = $1`, [
    BIRCH_AGREEMENT,
  ]);
  assert.equal(status.rows[0].status, "sent");
});
