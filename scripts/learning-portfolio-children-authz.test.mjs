// Staff with children set to none must not read or write private learning stories.
// Runs the real centre and curriculum handlers against in-memory Postgres.
// Fails while those handlers treat an active membership as enough and skip the
// children grant, and while a grant or enrolment seen earlier is not the one
// that still holds when the story row is read or written.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import * as centreRoles from "../src/lib/centre-roles.ts";
import * as curriculumPack from "../src/lib/curriculum/pack.ts";
import * as dailyCare from "../src/lib/daily-care.ts";
import * as features from "../src/lib/features.ts";
import { resetRemoteFlagsForTests, setFlagKillsForTests } from "../src/lib/flags.ts";
import * as learningStoriesLib from "../src/lib/learning-stories.ts";
import * as privateMedia from "../src/lib/private-media.ts";
import * as provinceChoice from "../src/lib/gov/province-choice.ts";
import * as reviewGate from "../src/lib/review-gate.ts";
import * as staffPermissions from "../src/lib/staff-permissions.ts";
import * as storyCorner from "../src/lib/story-corner/open-books.ts";

const nodeRequire = createRequire(import.meta.url);

const CENTRE_A = "centre-a";
const CENTRE_B = "centre-b";
const CHILD_MAPLE = "child-maple";
const CHILD_BIRCH = "child-birch";
const CHILD_WAIT = "child-wait";
const PARENT_MAPLE = "parent-maple";
const PARENT_BIRCH = "parent-birch";
const PARENT_WAIT = "parent-wait";
const PARENT_LEFT = "parent-left";

const STAFF = "user-staff";
const STAFF_LEGACY = "user-staff-legacy";
const STAFF_FORGED = "user-staff-forged";
const STAFF_CUSTOM_NONE = "user-staff-custom-none";
const STAFF_CUSTOM_VIEW = "user-staff-custom-view";
const STAFF_CUSTOM_EDIT = "user-staff-custom-edit";
const STAFF_SPLIT = "user-staff-split";
const LEAD = "user-lead";
const READ_ONLY = "user-read-only";
const MANAGER = "user-manager";
const MANAGER_SPLIT = "user-manager-split";
const OWNER = "user-owner";
const STRANGER = "user-stranger";
const REVOKED = "user-revoked";

const NOTE_A = "private-note-a-maple";
const NOTE_B_MAPLE = "private-note-b-maple";
const NOTE_B_BIRCH = "private-note-b-birch";
const NAME_MAPLE = "Child Maple";
const NAME_BIRCH = "Child Birch";
const NAME_WAIT = "Child Waitlist";
const PHOTO_KEY = "family-docs/curriculum/centre-a/child-maple/book-maple-a/story-a/note.jpg";

const NONE = {
  bills: "none",
  messages: "none",
  children: "none",
  listing: "none",
  calendar: "none",
  schedule: "none",
  requests: "none",
  documents: "none",
};
const VIEW = { ...NONE, children: "view" };
const EDIT = { ...NONE, children: "edit" };
const OTHER_EDIT = { ...NONE, messages: "edit", calendar: "edit", documents: "edit" };

const hook = {
  beforeDisclosure: null,
  beforeInsert: null,
  beforePhoto: null,
};

const storage = {
  puts: [],
  signs: [],
  removals: [],
  async putR2Object(input) {
    storage.puts.push({ key: input.key, contentType: input.contentType });
    return { key: input.key };
  },
  async deleteFamilyDocObject(key) {
    storage.removals.push(key);
  },
  presignR2Get(key) {
    storage.signs.push(key);
    return { url: "https://files.example.invalid/object?synthetic=1", key };
  },
};

let pg;
let seq = 0;
let listCentreStories;
let saveLearningStory;
let listParentStories;
let listLearningStories;
let loadCurriculumDesk;
let saveCurriculumStory;
let curriculumCoverage;
let viewCurriculumPhoto;
let attachCurriculumPhoto;
let listCurriculumTimeline;
const goalId = curriculumPack.goalsFor("ON")[0].id;

function nid(prefix = "id") {
  seq += 1;
  return `${prefix}_test_${seq}`;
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

function isDisclosure(compact) {
  if (!compact.startsWith("select")) return false;
  if (compact.includes("learning_stories") && compact.includes("body")) return true;
  return compact.includes("c.name") && compact.includes("children");
}

function isInsert(compact) {
  return compact.startsWith("insert into learning_stories");
}

function isPhoto(compact) {
  return compact.startsWith("select") && compact.includes("photo_consent_at");
}

function bindSql() {
  const run = async (text, values = []) => {
    const compact = text.replace(/\s+/g, " ").trim().toLowerCase();
    if (hook.beforeDisclosure && isDisclosure(compact)) {
      const fn = hook.beforeDisclosure;
      hook.beforeDisclosure = null;
      await fn();
    }
    if (hook.beforeInsert && isInsert(compact)) {
      const fn = hook.beforeInsert;
      hook.beforeInsert = null;
      await fn();
    }
    if (hook.beforePhoto && isPhoto(compact)) {
      const fn = hook.beforePhoto;
      hook.beforePhoto = null;
      await fn();
    }
    return (await pg.query(text, values)).rows;
  };
  const sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  sql.query = (text, values) => run(text, values ?? []);
  return sql;
}

function setFlag(name, on) {
  if (on) process.env[name] = "1";
  else delete process.env[name];
}

function useFlags({ portfolios = false, pack = false, live = false, media = false } = {}) {
  resetRemoteFlagsForTests();
  setFlagKillsForTests(null);
  setFlag("FEATURE_LEARNING_PORTFOLIOS", portfolios);
  setFlag("FEATURE_CURRICULUM_PACK", pack);
  setFlag("FEATURE_CURRICULUM_PACK_LIVE", live);
  setFlag("FEATURE_PRIVATE_MEDIA", media);
}

function clearHook() {
  hook.beforeDisclosure = null;
  hook.beforeInsert = null;
  hook.beforePhoto = null;
}

async function storyRows() {
  return (
    await pg.query("select id, daycare_id, child_id, title, body from learning_stories order by id")
  ).rows;
}

async function setChildrenGrant(userId, daycareId, grants) {
  await pg.query(
    `update centre_members
     set permission_preset = 'custom', permissions = $3::jsonb, status = 'active'
     where user_id = $1 and daycare_id = $2`,
    [userId, daycareId, JSON.stringify(grants)],
  );
}

async function withdraw(childId, daycareId) {
  await pg.query(
    "update bookings set status = 'withdrawn' where child_id = $1 and daycare_id = $2",
    [childId, daycareId],
  );
}

function storyInput(
  daycareId,
  childId,
  body = "She stacked three blocks and asked a friend to try.",
) {
  return {
    daycareId,
    childId,
    title: "Block tower",
    body,
    framework: "hdlh",
    domain: "engagement",
    observedOn: "2026-10-31",
  };
}

function curriculumInput(daycareId, childId) {
  return {
    daycareId,
    childId,
    title: "Block tower",
    body: "She stacked three blocks and asked a friend to try.",
    observedOn: "2026-10-31",
    goalId,
    whatNext: "Offer one more block.",
    ageBand: "preschool",
  };
}

function packed(value) {
  return JSON.stringify(value);
}

function expectHidden(outcome, ...secrets) {
  const text = packed(outcome.result);
  for (const secret of secrets) assert.equal(text.includes(secret), false, secret);
}

function expectShown(outcome, ...secrets) {
  assert.equal(outcome.refused, false);
  const text = packed(outcome.result);
  for (const secret of secrets) assert.equal(text.includes(secret), true, secret);
}

async function call(fn, userId, data) {
  const before = await storyRows();
  try {
    const result = await fn({ context: { userId }, data });
    return { refused: false, result, before, after: await storyRows() };
  } catch (error) {
    return { refused: true, error, result: emptyDesk(), before, after: await storyRows() };
  }
}

function emptyDesk() {
  return { enabled: false, centres: [], children: [], stories: [], items: [], report: null };
}

function expectUnchanged(outcome) {
  assert.deepEqual(
    outcome.after.map((row) => row.id),
    outcome.before.map((row) => row.id),
  );
}

function newRows(outcome) {
  const before = new Set(outcome.before.map((row) => row.id));
  return outcome.after.filter((row) => !before.has(row.id));
}

async function reseed() {
  clearHook();
  storage.puts = [];
  storage.signs = [];
  storage.removals = [];
  await pg.exec(`
    truncate provider_daycares, centre_members, children, bookings, learning_stories, curriculum_story_meta,
      curriculum_plans, curriculum_replies, curriculum_reminder_log;
  `);
  await pg.query(
    `insert into daycares (id, name, province) values
      ($1, 'Centre A', 'ON'), ($2, 'Centre B', 'ON')
     on conflict (id) do update set name = excluded.name, province = excluded.province`,
    [CENTRE_A, CENTRE_B],
  );
  await pg.query(
    `insert into children (id, user_id, name) values
      ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)`,
    [
      CHILD_MAPLE,
      PARENT_MAPLE,
      NAME_MAPLE,
      CHILD_BIRCH,
      PARENT_BIRCH,
      NAME_BIRCH,
      CHILD_WAIT,
      PARENT_WAIT,
      NAME_WAIT,
    ],
  );
  await pg.query(
    `insert into bookings (id, child_id, daycare_id, user_id, status, photo_consent_at) values
      ('book-maple-a', $1, $2, $3, 'accepted', '2026-11-01T00:00:00Z'),
      ('book-maple-b', $1, $4, $3, 'active', '2026-11-01T00:00:00Z'),
      ('book-birch-b', $5, $4, $6, 'accepted', null),
      ('book-wait-a', $7, $2, $8, 'waitlist', null)`,
    [
      CHILD_MAPLE,
      CENTRE_A,
      PARENT_MAPLE,
      CENTRE_B,
      CHILD_BIRCH,
      PARENT_BIRCH,
      CHILD_WAIT,
      PARENT_WAIT,
    ],
  );
  await pg.query(
    `insert into learning_stories (
      id, daycare_id, child_id, title, body, framework, domain, observed_on, is_private, author_id, parent_user_id
    ) values
      ('story-a', $1, $2, 'Maple at A', $3, 'hdlh', 'engagement', '2026-10-01', 1, $4, $5),
      ('story-b-maple', $6, $2, 'Maple at B', $7, 'hdlh', 'engagement', '2026-10-02', 1, $4, $5),
      ('story-b-birch', $6, $8, 'Birch at B', $9, 'hdlh', 'engagement', '2026-10-03', 1, $4, $10)`,
    [
      CENTRE_A,
      CHILD_MAPLE,
      NOTE_A,
      OWNER,
      PARENT_MAPLE,
      CENTRE_B,
      NOTE_B_MAPLE,
      CHILD_BIRCH,
      NOTE_B_BIRCH,
      PARENT_BIRCH,
    ],
  );
  await pg.query(
    `insert into curriculum_story_meta (story_id, daycare_id, province, status, published_at, photo_keys) values
      ('story-a', $1, 'ON', 'published', now(), $2::jsonb)`,
    [CENTRE_A, JSON.stringify([PHOTO_KEY])],
  );
  await pg.query("insert into provider_daycares (user_id, daycare_id) values ($1, $2)", [
    OWNER,
    CENTRE_A,
  ]);
  const member = async (id, daycareId, userId, role, status, preset, permissions) => {
    await pg.query(
      `insert into centre_members (id, daycare_id, user_id, role, status, permission_preset, permissions)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        id,
        daycareId,
        userId,
        role,
        status,
        preset,
        permissions == null ? null : JSON.stringify(permissions),
      ],
    );
  };
  await member("m-staff", CENTRE_A, STAFF, "staff", "active", "staff", null);
  await member("m-legacy", CENTRE_A, STAFF_LEGACY, "staff", "active", null, null);
  await member("m-forged", CENTRE_A, STAFF_FORGED, "staff", "active", "staff", EDIT);
  await member(
    "m-custom-none",
    CENTRE_A,
    STAFF_CUSTOM_NONE,
    "staff",
    "active",
    "custom",
    OTHER_EDIT,
  );
  await member("m-custom-view", CENTRE_A, STAFF_CUSTOM_VIEW, "staff", "active", "custom", VIEW);
  await member("m-custom-edit", CENTRE_A, STAFF_CUSTOM_EDIT, "staff", "active", "custom", EDIT);
  await member("m-split-a", CENTRE_A, STAFF_SPLIT, "staff", "active", "staff", null);
  await member("m-split-b", CENTRE_B, STAFF_SPLIT, "staff", "active", "lead", null);
  await member("m-lead", CENTRE_A, LEAD, "staff", "active", "lead", null);
  await member("m-read", CENTRE_A, READ_ONLY, "read_only", "active", null, null);
  await member("m-manager", CENTRE_A, MANAGER, "manager", "active", null, null);
  await member("m-manager-a", CENTRE_A, MANAGER_SPLIT, "manager", "active", null, null);
  await member("m-manager-b", CENTRE_B, MANAGER_SPLIT, "staff", "active", "staff", null);
  await member("m-revoked", CENTRE_A, REVOKED, "staff", "revoked", "lead", null);
}

describe("learning portfolio children permission", { concurrency: false }, () => {
  before(async () => {
    delete process.env.POSTHOG_FLAGS_KEY;
    useFlags();
    pg = new PGlite();
    await pg.exec(`
      create table daycares (id text primary key, name text, province text);
      create table provider_daycares (user_id text, daycare_id text);
      create table centre_members (
        id text primary key,
        daycare_id text not null,
        user_id text not null,
        role text not null,
        status text not null,
        permission_preset text,
        permissions jsonb
      );
      create table children (id text primary key, user_id text not null, name text not null);
      create table bookings (
        id text primary key,
        child_id text,
        daycare_id text,
        user_id text,
        status text,
        photo_consent_at timestamptz,
        created_at timestamptz not null default now()
      );
      create table learning_stories (
        id text primary key,
        daycare_id text not null,
        child_id text not null,
        title text not null,
        body text not null,
        framework text not null,
        domain text not null,
        observed_on date not null,
        is_private int not null default 1,
        author_id text not null,
        created_at timestamptz not null default now(),
        parent_user_id text,
        author_user_id text,
        photos jsonb
      );
      create table curriculum_story_meta (
        story_id text primary key,
        daycare_id text not null,
        province text not null default '',
        goal_ids jsonb not null default '[]'::jsonb,
        what_next text not null default '',
        age_band text not null default 'preschool',
        status text not null default 'draft',
        published_at timestamptz,
        photo_keys jsonb not null default '[]'::jsonb,
        home_activity_ids jsonb not null default '[]'::jsonb,
        updated_at timestamptz not null default now()
      );
      create table curriculum_plans (
        id text primary key,
        daycare_id text not null,
        province text not null,
        kind text not null,
        period_start date not null,
        room_label text not null default '',
        body text not null,
        goal_ids jsonb not null default '[]'::jsonb,
        author_user_id text not null,
        review_due_on date,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create unique index curriculum_plans_once on curriculum_plans (daycare_id, kind, period_start, room_label);
      create table curriculum_replies (
        id text primary key,
        story_id text not null,
        parent_user_id text not null,
        body text not null,
        created_at timestamptz not null default now()
      );
      create table curriculum_reminder_log (
        id text primary key,
        daycare_id text not null,
        plan_id text not null default '',
        kind text not null,
        due_on date not null,
        note text not null,
        created_at timestamptz not null default now()
      );
      create unique index curriculum_reminder_once on curriculum_reminder_log (daycare_id, plan_id, kind, due_on);
      create table care_child_room_assignments (booking_id text, daycare_id text, room_id text);
      create table care_rooms (id text primary key, name text);
    `);
    const sql = bindSql();
    const shared = {
      "@tanstack/react-start": { createServerFn },
      "@/lib/db": { getSql: async () => sql },
      "@/lib/auth/middleware": { authMiddleware: {} },
      "@/lib/utils": { nid },
      "@/lib/features": features,
      "@/lib/review-gate": reviewGate,
      "@/lib/learning-stories": learningStoriesLib,
      "@/lib/server/r2.server": storage,
      "@/lib/server/roles": { resolveAdminAccess: async () => ({ ok: false, role: "provider" }) },
      "@/lib/server/second-factor": { healthAccessDecision: async () => ({ redact: true }) },
    };
    const centre = load("centre-access", {
      ...shared,
      "@/lib/access-control": { LISTING_NOT_YOURS: "Not your listing" },
      "@/lib/centre-roles": centreRoles,
      "@/lib/staff-permissions": staffPermissions,
    });
    shared["@/lib/server/centre-access"] = centre;
    const stories = load("learning-stories", {
      ...shared,
      "@/lib/daily-care": dailyCare,
      "@/lib/private-media": privateMedia,
      // listLearningStories imports the signer with a relative path.
      "./r2.server": storage,
    });
    const curriculum = load("curriculum-pack", {
      ...shared,
      "@/lib/auth/gov-middleware": { govAuthMiddleware: {} },
      "@/lib/gov/province-choice": provinceChoice,
      "@/lib/curriculum/pack": curriculumPack,
      "@/lib/story-corner/open-books": storyCorner,
      "node:fs/promises": nodeRequire("node:fs/promises"),
      "node:path": nodeRequire("node:path"),
    });
    listCentreStories = stories.listCentreStories;
    saveLearningStory = stories.saveLearningStory;
    listParentStories = stories.listParentStories;
    listLearningStories = stories.listLearningStories;
    loadCurriculumDesk = curriculum.loadCurriculumDesk;
    saveCurriculumStory = curriculum.saveCurriculumStory;
    curriculumCoverage = curriculum.curriculumCoverage;
    viewCurriculumPhoto = curriculum.viewCurriculumPhoto;
    attachCurriculumPhoto = curriculum.attachCurriculumPhoto;
    listCurriculumTimeline = curriculum.listCurriculumTimeline;
    await reseed();
  });

  after(async () => {
    useFlags();
    if (pg) await pg.close();
  });

  beforeEach(async () => {
    useFlags();
    await reseed();
  });

  test("the portfolio flag stays off until an operator turns it on, and a staff login then sees nothing", async () => {
    assert.equal(features.learningPortfoliosEnabled(), false);
    const listed = await call(listCentreStories, STAFF, { daycareId: CENTRE_A });
    expectHidden(listed, NOTE_A, NAME_MAPLE, NOTE_B_MAPLE, NAME_BIRCH);
    expectUnchanged(listed);
    const saved = await call(saveLearningStory, STAFF, storyInput(CENTRE_A, CHILD_MAPLE));
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("a staff preset cannot list enrolled names or private story text", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, STAFF, { daycareId: CENTRE_A });
    expectHidden(listed, NOTE_A, NAME_MAPLE, NAME_WAIT);
    expectUnchanged(listed);
  });

  test("a staff preset ignores a permissions blob that says children edit", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, STAFF_FORGED, { daycareId: CENTRE_A });
    expectHidden(listed, NOTE_A, NAME_MAPLE);
  });

  test("a staff role with no preset keeps children at none", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, STAFF_LEGACY, { daycareId: CENTRE_A });
    expectHidden(listed, NOTE_A, NAME_MAPLE);
    const saved = await call(saveLearningStory, STAFF_LEGACY, storyInput(CENTRE_A, CHILD_MAPLE));
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("other grants do not open child stories when children is none", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, STAFF_CUSTOM_NONE, { daycareId: CENTRE_A });
    expectHidden(listed, NOTE_A, NAME_MAPLE);
    const saved = await call(
      saveLearningStory,
      STAFF_CUSTOM_NONE,
      storyInput(CENTRE_A, CHILD_MAPLE),
    );
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("children view at one centre does not reveal a centre where children is none", async () => {
    useFlags({ portfolios: true });
    const denied = await call(listCentreStories, STAFF_SPLIT, { daycareId: CENTRE_A });
    expectHidden(denied, NOTE_A, NAME_MAPLE);
    const allowed = await call(listCentreStories, STAFF_SPLIT, { daycareId: CENTRE_B });
    expectShown(allowed, NOTE_B_BIRCH, NAME_BIRCH);
    expectHidden(allowed, NOTE_A);
  });

  test("an empty centre id does not fall back to a centre where children is none", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, STAFF_SPLIT, {});
    expectHidden(listed, NOTE_A, NAME_MAPLE);
  });

  test("a lead with children view can list that centre and cannot save a story", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, LEAD, { daycareId: CENTRE_A });
    expectShown(listed, NOTE_A, NAME_MAPLE);
    expectHidden(listed, NAME_WAIT, NOTE_B_BIRCH);
    const saved = await call(saveLearningStory, LEAD, storyInput(CENTRE_A, CHILD_MAPLE));
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("a read-only login can list and cannot save", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, READ_ONLY, { daycareId: CENTRE_A });
    expectShown(listed, NOTE_A, NAME_MAPLE);
    const saved = await call(saveLearningStory, READ_ONLY, storyInput(CENTRE_A, CHILD_MAPLE));
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("custom children view can list and cannot save", async () => {
    useFlags({ portfolios: true });
    const listed = await call(listCentreStories, STAFF_CUSTOM_VIEW, { daycareId: CENTRE_A });
    expectShown(listed, NOTE_A, NAME_MAPLE);
    const saved = await call(
      saveLearningStory,
      STAFF_CUSTOM_VIEW,
      storyInput(CENTRE_A, CHILD_MAPLE),
    );
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("a manager and an owner can list and save for an enrolled child at that centre", async () => {
    useFlags({ portfolios: true });
    for (const userId of [MANAGER, OWNER, STAFF_CUSTOM_EDIT]) {
      const listed = await call(listCentreStories, userId, { daycareId: CENTRE_A });
      expectShown(listed, NOTE_A, NAME_MAPLE);
      expectHidden(listed, NOTE_B_BIRCH, NAME_WAIT);
      const saved = await call(
        saveLearningStory,
        userId,
        storyInput(CENTRE_A, CHILD_MAPLE, `Saved by ${userId}`),
      );
      assert.equal(saved.refused, false);
      const added = newRows(saved);
      assert.equal(added.length, 1);
      assert.equal(added[0].daycare_id, CENTRE_A);
      assert.equal(added[0].child_id, CHILD_MAPLE);
      assert.equal(added[0].body, `Saved by ${userId}`);
    }
  });

  test("children edit at one centre does not save a story at a centre where children is none", async () => {
    useFlags({ portfolios: true });
    const saved = await call(
      saveLearningStory,
      MANAGER_SPLIT,
      storyInput(CENTRE_B, CHILD_MAPLE, "Should not store"),
    );
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
    const listed = await call(listCentreStories, MANAGER_SPLIT, { daycareId: CENTRE_B });
    expectHidden(listed, NOTE_B_MAPLE, NOTE_B_BIRCH, NAME_BIRCH);
    const allowed = await call(
      saveLearningStory,
      MANAGER_SPLIT,
      storyInput(CENTRE_A, CHILD_MAPLE, "Stored at A"),
    );
    assert.equal(allowed.refused, false);
    assert.equal(newRows(allowed)[0].daycare_id, CENTRE_A);
  });

  test("a story is not stored for a child who is not enrolled at the centre being saved", async () => {
    useFlags({ portfolios: true });
    const saved = await call(
      saveLearningStory,
      MANAGER,
      storyInput(CENTRE_A, CHILD_BIRCH, "Wrong centre"),
    );
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
    const waiting = await call(
      saveLearningStory,
      MANAGER,
      storyInput(CENTRE_A, CHILD_WAIT, "Waitlist"),
    );
    assert.equal(waiting.refused, true);
    expectUnchanged(waiting);
  });

  test("a stranger and a revoked member cannot list or save", async () => {
    useFlags({ portfolios: true });
    for (const userId of [STRANGER, REVOKED]) {
      const listed = await call(listCentreStories, userId, { daycareId: CENTRE_A });
      expectHidden(listed, NOTE_A, NAME_MAPLE);
      const saved = await call(saveLearningStory, userId, storyInput(CENTRE_A, CHILD_MAPLE));
      assert.equal(saved.refused, true);
      expectUnchanged(saved);
    }
  });

  test("dropping children view after the centre lookup still hides the story text", async () => {
    useFlags({ portfolios: true });
    hook.beforeDisclosure = () => setChildrenGrant(LEAD, CENTRE_A, NONE);
    const listed = await call(listCentreStories, LEAD, { daycareId: CENTRE_A });
    expectHidden(listed, NOTE_A, NAME_MAPLE);
    expectUnchanged(listed);
  });

  test("dropping children edit before the insert does not store the story", async () => {
    useFlags({ portfolios: true });
    hook.beforeInsert = () => setChildrenGrant(MANAGER, CENTRE_A, NONE);
    const saved = await call(
      saveLearningStory,
      MANAGER,
      storyInput(CENTRE_A, CHILD_MAPLE, "Too late"),
    );
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("withdrawing the enrolment before the insert does not store the story", async () => {
    useFlags({ portfolios: true });
    hook.beforeInsert = () => withdraw(CHILD_MAPLE, CENTRE_A);
    const saved = await call(
      saveLearningStory,
      MANAGER,
      storyInput(CENTRE_A, CHILD_MAPLE, "After withdrawal"),
    );
    assert.equal(saved.refused, true);
    expectUnchanged(saved);
  });

  test("a parent list stays on that parent's enrolled child", async () => {
    useFlags({ portfolios: true });
    const parent = await call(listParentStories, PARENT_MAPLE, undefined);
    expectShown(parent, NOTE_A, NAME_MAPLE);
    expectHidden(parent, NOTE_B_BIRCH, NAME_BIRCH);
    const staff = await call(listParentStories, STAFF, undefined);
    expectHidden(staff, NOTE_A, NAME_MAPLE, NOTE_B_BIRCH);
    await pg.query("update bookings set status = 'withdrawn' where user_id = $1", [PARENT_MAPLE]);
    const left = await call(listParentStories, PARENT_MAPLE, undefined);
    expectHidden(left, NOTE_A, NAME_MAPLE);
    const other = await call(listParentStories, PARENT_LEFT, undefined);
    expectHidden(other, NOTE_A, NOTE_B_MAPLE, NOTE_B_BIRCH);
  });

  test("the private media list does not treat centre membership as ownership", async () => {
    useFlags({ media: true });
    const staff = await call(listLearningStories, STAFF, { daycareId: CENTRE_A });
    assert.equal(staff.refused, false);
    expectHidden(staff, NOTE_A, NOTE_B_MAPLE);
    const owner = await call(listLearningStories, OWNER, { daycareId: CENTRE_A });
    expectShown(owner, NOTE_A);
    expectHidden(owner, NOTE_B_MAPLE, NOTE_B_BIRCH);
  });

  test("the learning pack desk hides names and story text when children is none", async () => {
    useFlags({ pack: true });
    const staff = await call(loadCurriculumDesk, STAFF, { daycareId: CENTRE_A });
    expectHidden(staff, NOTE_A, NAME_MAPLE, NAME_WAIT);
    const split = await call(loadCurriculumDesk, MANAGER_SPLIT, { daycareId: CENTRE_B });
    expectHidden(split, NOTE_B_MAPLE, NOTE_B_BIRCH, NAME_BIRCH);
    const lead = await call(loadCurriculumDesk, LEAD, { daycareId: CENTRE_A });
    expectShown(lead, NOTE_A, NAME_MAPLE);
    expectHidden(lead, NAME_WAIT, NOTE_B_BIRCH);
  });

  test("saving a curriculum story follows children edit and the enrolled child", async () => {
    useFlags({ pack: true });
    const staff = await call(saveCurriculumStory, STAFF, curriculumInput(CENTRE_A, CHILD_MAPLE));
    assert.equal(staff.refused, true);
    expectUnchanged(staff);
    const lead = await call(saveCurriculumStory, LEAD, curriculumInput(CENTRE_A, CHILD_MAPLE));
    assert.equal(lead.refused, true);
    expectUnchanged(lead);
    const otherCentre = await call(
      saveCurriculumStory,
      MANAGER_SPLIT,
      curriculumInput(CENTRE_B, CHILD_MAPLE),
    );
    assert.equal(otherCentre.refused, true);
    expectUnchanged(otherCentre);
    const wrongChild = await call(
      saveCurriculumStory,
      MANAGER,
      curriculumInput(CENTRE_A, CHILD_BIRCH),
    );
    assert.equal(wrongChild.refused, true);
    expectUnchanged(wrongChild);
    const manager = await call(
      saveCurriculumStory,
      MANAGER,
      curriculumInput(CENTRE_A, CHILD_MAPLE),
    );
    assert.equal(manager.refused, false);
    const added = newRows(manager);
    assert.equal(added.length, 1);
    assert.equal(added[0].daycare_id, CENTRE_A);
    assert.equal(added[0].child_id, CHILD_MAPLE);
  });

  test("a curriculum story is not stored when the grant or enrolment changes before the insert", async () => {
    useFlags({ pack: true });
    hook.beforeInsert = () => setChildrenGrant(MANAGER, CENTRE_A, VIEW);
    const dropped = await call(
      saveCurriculumStory,
      MANAGER,
      curriculumInput(CENTRE_A, CHILD_MAPLE),
    );
    assert.equal(dropped.refused, true);
    expectUnchanged(dropped);
    hook.beforeInsert = () => withdraw(CHILD_MAPLE, CENTRE_A);
    const withdrawn = await call(
      saveCurriculumStory,
      OWNER,
      curriculumInput(CENTRE_A, CHILD_MAPLE),
    );
    assert.equal(withdrawn.refused, true);
    expectUnchanged(withdrawn);
  });

  test("coverage names follow children view for that centre", async () => {
    useFlags({ pack: true });
    const staff = await call(curriculumCoverage, STAFF, { daycareId: CENTRE_A });
    expectHidden(staff, NAME_MAPLE, NAME_WAIT, NAME_BIRCH);
    const lead = await call(curriculumCoverage, LEAD, { daycareId: CENTRE_A });
    expectShown(lead, NAME_MAPLE);
    expectHidden(lead, NAME_WAIT, NAME_BIRCH);
    const split = await call(curriculumCoverage, STAFF_SPLIT, { daycareId: CENTRE_A });
    expectHidden(split, NAME_MAPLE);
  });

  test("a curriculum photo is not signed or stored without the matching children grant", async () => {
    useFlags({ pack: true, live: true });
    const managerView = await call(viewCurriculumPhoto, MANAGER, {
      storyId: "story-a",
      key: PHOTO_KEY,
    });
    assert.equal(managerView.refused, false);
    assert.equal(typeof managerView.result.url, "string");
    assert.equal(storage.signs.length, 1);
    storage.signs = [];
    const leadView = await call(viewCurriculumPhoto, LEAD, { storyId: "story-a", key: PHOTO_KEY });
    assert.equal(typeof leadView.result.url, "string");
    storage.signs = [];
    const staffView = await call(viewCurriculumPhoto, STAFF, {
      storyId: "story-a",
      key: PHOTO_KEY,
    });
    assert.equal(staffView.result.url, undefined);
    assert.equal(storage.signs.length, 0);
    hook.beforePhoto = () => setChildrenGrant(LEAD, CENTRE_A, NONE);
    storage.signs = [];
    const dropped = await call(viewCurriculumPhoto, LEAD, { storyId: "story-a", key: PHOTO_KEY });
    assert.equal(dropped.result.url, undefined);
    assert.equal(storage.signs.length, 0);

    storage.puts = [];
    const managerAttach = await call(attachCurriculumPhoto, MANAGER, {
      daycareId: CENTRE_A,
      storyId: "story-a",
      bookingId: "book-maple-a",
      contentType: "image/jpeg",
      bodyBase64: "c3ludGhldGlj",
    });
    assert.equal(managerAttach.refused, false);
    assert.equal(storage.puts.length, 1);
    storage.puts = [];
    const leadAttach = await call(attachCurriculumPhoto, LEAD, {
      daycareId: CENTRE_A,
      storyId: "story-a",
      bookingId: "book-maple-a",
      contentType: "image/jpeg",
      bodyBase64: "c3ludGhldGlj",
    });
    assert.equal(leadAttach.refused, true);
    assert.equal(storage.puts.length, 0);
    const staffAttach = await call(attachCurriculumPhoto, STAFF, {
      daycareId: CENTRE_A,
      storyId: "story-a",
      bookingId: "book-maple-a",
      contentType: "image/jpeg",
      bodyBase64: "c3ludGhldGlj",
    });
    assert.equal(staffAttach.refused, true);
    assert.equal(storage.puts.length, 0);
    hook.beforePhoto = () => setChildrenGrant(MANAGER, CENTRE_A, VIEW);
    const late = await call(attachCurriculumPhoto, MANAGER, {
      daycareId: CENTRE_A,
      storyId: "story-a",
      bookingId: "book-maple-a",
      contentType: "image/jpeg",
      bodyBase64: "c3ludGhldGlj",
    });
    assert.equal(late.refused, true);
    assert.equal(storage.puts.length, 0);
  });

  test("a parent timeline does not open another family's curriculum story to staff", async () => {
    useFlags({ pack: true, live: true });
    const parent = await call(listCurriculumTimeline, PARENT_MAPLE, undefined);
    expectShown(parent, NOTE_A, NAME_MAPLE);
    expectHidden(parent, NOTE_B_BIRCH);
    const staff = await call(listCurriculumTimeline, STAFF, undefined);
    expectHidden(staff, NOTE_A, NAME_MAPLE, NOTE_B_BIRCH);
  });
});
