// Children permission on the curriculum desk and the older learning-story desk.
// These tests fail while an active centre membership is enough to read enrolled
// children and private notes, or to save a story, a plan, or a photo.
// They pass once view is required to read and edit is required to write, including
// when children edit is removed after the photo upload starts and before the
// metadata write. Run:
//   node --experimental-strip-types --test scripts/curriculum-children-permission.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { goalsFor } from "../src/lib/curriculum/pack.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__curriculumChildrenPermissionTest";
const prefix = "curriculum-children-permission:";
const goalId = goalsFor("BC")[0]?.id;
assert.equal(typeof goalId, "string");

const virtual = {
  serverFn: `
    export function createServerFn() {
      let validate = (value) => value;
      const builder = {
        middleware() { return builder; },
        validator(fn) { validate = fn; return builder; },
        handler(fn) { return ({ context, data }) => fn({ context, data: validate(data) }); },
      };
      return builder;
    }
  `,
  db: `export const getSql = async () => globalThis.${stateKey}.sql;`,
  auth: "export const authMiddleware = {}; export const govAuthMiddleware = {};",
  // Same gate the handlers call. Flags default off in src/lib/flags.ts; these
  // tests turn the pack on so the handlers reach the membership check.
  features: `
    export const curriculumPackEnabled = () => globalThis.${stateKey}.pack;
    export const curriculumPackLive = () => globalThis.${stateKey}.live;
    export const storyCornerEnabled = () => false;
    export const learningPortfoliosEnabled = () => globalThis.${stateKey}.portfolios;
    export const privateMediaEnabled = () => false;
  `,
  // Non-operator fixture ids take the ok:false branch of resolveAdminAccess
  // (src/lib/server/roles.ts). Avoid pulling that module's mail and billing graph.
  roles: `
    export async function resolveAdminAccess() {
      return { ok: false, role: "parent", bootstrapped: false };
    }
  `,
  storage: `
    export const putR2Object = (input) => globalThis.${stateKey}.put(input);
    export const deleteFamilyDocObject = (key) => globalThis.${stateKey}.remove(key);
    export const presignR2Get = (key, ttl) => globalThis.${stateKey}.sign(key, ttl);
  `,
};
const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/middleware.ts", "auth"],
    ["src/lib/auth/gov-middleware.ts", "auth"],
    ["src/lib/features.ts", "features"],
    ["src/lib/server/roles.ts", "roles"],
    ["src/lib/server/r2.server.ts", "storage"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);
function resolveSource(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:")) file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.mjs`].find(existsSync) ?? null;
}
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: `${prefix}serverFn`, shortCircuit: true };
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
  throw new Error("Network is forbidden in curriculum permission fixtures");
};

const pack = await import("../src/lib/server/curriculum-pack.ts");
const stories = await import("../src/lib/server/learning-stories.ts");
const pg = new PGlite();
await pg.exec(`
  create table daycares (id text primary key, name text, province text);
  create table provider_daycares (user_id text, daycare_id text);
  create table centre_members (
    user_id text, daycare_id text, status text, role text,
    permission_preset text, permissions jsonb
  );
  create table children (id text primary key, user_id text, name text);
  create table bookings (
    id text primary key, child_id text, daycare_id text, user_id text,
    status text, photo_consent_at timestamptz
  );
  create table care_child_room_assignments (booking_id text, daycare_id text, room_id text);
  create table care_rooms (id text primary key, name text);
  create table learning_stories (
    id text primary key, daycare_id text, child_id text, title text, body text,
    framework text, domain text, observed_on date, is_private int, author_id text,
    created_at timestamptz not null default now()
  );
  create table curriculum_story_meta (
    story_id text primary key, daycare_id text, province text, goal_ids jsonb,
    what_next text, age_band text, status text, published_at timestamptz,
    photo_keys jsonb not null default '[]'::jsonb,
    home_activity_ids jsonb, updated_at timestamptz not null default now()
  );
  create table curriculum_plans (
    id text primary key, daycare_id text, province text, kind text, period_start date,
    room_label text, body text, goal_ids jsonb, author_user_id text,
    review_due_on date, created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create unique index curriculum_plans_once on curriculum_plans (daycare_id, kind, period_start, room_label);
  create table curriculum_reminder_log (
    id text primary key, daycare_id text, plan_id text, kind text, due_on date, note text,
    created_at timestamptz not null default now()
  );
  create unique index curriculum_reminder_once on curriculum_reminder_log (daycare_id, plan_id, kind, due_on);
  create table curriculum_replies (
    id text primary key, story_id text, parent_user_id text, body text,
    created_at timestamptz not null default now()
  );
`);

const keyAda = "family-docs/curriculum/centre-a/child-ada/book-ada/story-ada/existing.jpg";
const keyBea = "family-docs/curriculum/centre-b/child-bea/book-bea/story-bea/existing.jpg";
const ADA = ["Ada Private", "book-ada", "Ada story title", "seed-ada-body", "seed-ada-plan"];
const BEA = ["Bea Private", "book-bea", "Bea story title", "seed-bea-body", "seed-bea-plan"];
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
const grants = (children) => JSON.stringify({ ...NONE, children });

after(async () => {
  await pg.close();
  hooks.deregister();
  delete globalThis[stateKey];
  globalThis.fetch = originalFetch;
});

function state() {
  return globalThis[stateKey];
}
async function call(run) {
  try {
    return { ok: true, value: await run(), error: null };
  } catch (error) {
    return { ok: false, value: null, error };
  }
}
function hiddenHits(result, forbidden) {
  const text = `${JSON.stringify(result.value)} ${result.error instanceof Error ? result.error.message : ""}`;
  return forbidden.filter((item) => text.includes(item));
}
function assertHidden(result, forbidden) {
  const hit = hiddenHits(result, forbidden);
  assert.deepEqual(hit, [], `private curriculum data was returned: ${hit.join(", ")}`);
}
function assertSees(result, marker) {
  assert.equal(result.ok, true, result.error instanceof Error ? result.error.message : "read failed");
  assert.equal(JSON.stringify(result.value).includes(marker), true);
}
async function bodies(daycareId) {
  return (await pg.query("select body from learning_stories where daycare_id = $1 order by body", [daycareId])).rows.map((row) => row.body);
}
async function planBodies(daycareId) {
  return (await pg.query("select body from curriculum_plans where daycare_id = $1 order by body", [daycareId])).rows.map((row) => row.body);
}
async function photoKeys(storyId) {
  return (await pg.query("select photo_keys from curriculum_story_meta where story_id = $1", [storyId])).rows[0]?.photo_keys;
}
function storyInput(daycareId, childId, body) {
  return {
    daycareId,
    childId,
    title: body.slice(0, 40),
    body,
    observedOn: "2026-11-02",
    goalId,
    whatNext: "Try the same blocks again.",
    ageBand: "preschool",
    publish: true,
  };
}
function planInput(daycareId) {
  return { daycareId, kind: "week", periodStart: "2026-11-02", answers: ["blocks"], room: "" };
}
function uploadInput(overrides = {}) {
  return {
    daycareId: "centre-a",
    storyId: "story-ada",
    bookingId: "book-ada",
    contentType: "image/jpeg",
    bodyBase64: "c3ludGhldGljLW5vdC1hLXJlYWwtcGhvdG8=",
    ...overrides,
  };
}
const desk = (userId, daycareId) => pack.loadCurriculumDesk({ context: { userId }, data: { daycareId } });
const coverage = (userId, daycareId) => pack.curriculumCoverage({ context: { userId }, data: { daycareId } });
const saveStory = (userId, input) => pack.saveCurriculumStory({ context: { userId }, data: input });
const savePlan = (userId, input) => pack.saveCurriculumPlan({ context: { userId }, data: input });
const attach = (userId, input = uploadInput()) => pack.attachCurriculumPhoto({ context: { userId }, data: input });
const view = (userId, storyId, key) => pack.viewCurriculumPhoto({ context: { userId }, data: { storyId, key } });
const centreStories = (userId, daycareId) => stories.listCentreStories({ context: { userId }, data: { daycareId } });
const savePortfolio = (userId, input) => stories.saveLearningStory({ context: { userId }, data: input });

beforeEach(async () => {
  await pg.exec(`
    truncate provider_daycares, centre_members, children, bookings, care_child_room_assignments,
      care_rooms, learning_stories, curriculum_story_meta, curriculum_plans, curriculum_reminder_log, curriculum_replies, daycares;
  `);
  await pg.query(
    `insert into daycares (id, name, province) values
      ('centre-a', 'Harbour', 'BC'), ('centre-b', 'River', 'BC')`,
  );
  await pg.query(
    `insert into provider_daycares (user_id, daycare_id) values ('owner-a', 'centre-a'), ('owner-b', 'centre-b')`,
  );
  const members = [
    ["staff-a", "centre-a", "active", "staff", "staff", null],
    ["staff-legacy", "centre-a", "active", "staff", null, null],
    ["staff-none", "centre-a", "active", "staff", "custom", grants("none")],
    ["manager-staff-preset", "centre-a", "active", "manager", "staff", null],
    ["lead-a", "centre-a", "active", "staff", "lead", null],
    ["reader-a", "centre-a", "active", "read_only", null, null],
    ["reader-edit", "centre-a", "active", "read_only", "custom", grants("edit")],
    ["editor-a", "centre-a", "active", "staff", "custom", grants("edit")],
    ["editor-split", "centre-a", "active", "staff", "custom", grants("edit")],
    ["editor-split", "centre-b", "active", "staff", "staff", null],
    ["revoked-a", "centre-a", "revoked", "manager", "manager", null],
    ["staff-b", "centre-b", "active", "staff", "staff", null],
  ];
  for (const row of members) {
    await pg.query(
      `insert into centre_members (user_id, daycare_id, status, role, permission_preset, permissions)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      row,
    );
  }
  await pg.query(
    `insert into children (id, user_id, name) values
      ('child-ada', 'parent-a', 'Ada Private'), ('child-bea', 'parent-b', 'Bea Private')`,
  );
  await pg.query(
    `insert into bookings (id, child_id, daycare_id, user_id, status, photo_consent_at) values
      ('book-ada', 'child-ada', 'centre-a', 'parent-a', 'active', '2026-11-01T00:00:00Z'),
      ('book-bea', 'child-bea', 'centre-b', 'parent-b', 'active', '2026-11-01T00:00:00Z')`,
  );
  await pg.query(
    `insert into learning_stories
      (id, daycare_id, child_id, title, body, framework, domain, observed_on, is_private, author_id)
     values
      ('story-ada', 'centre-a', 'child-ada', 'Ada story title', 'seed-ada-body', 'elf', 'belonging', '2026-11-01', 1, 'owner-a'),
      ('story-bea', 'centre-b', 'child-bea', 'Bea story title', 'seed-bea-body', 'elf', 'belonging', '2026-11-01', 1, 'owner-b')`,
  );
  await pg.query(
    `insert into curriculum_story_meta
      (story_id, daycare_id, province, goal_ids, what_next, age_band, status, published_at, photo_keys)
     values
      ('story-ada', 'centre-a', 'BC', '["${goalId}"]'::jsonb, 'next', 'preschool', 'published', now(), $1::jsonb),
      ('story-bea', 'centre-b', 'BC', '["${goalId}"]'::jsonb, 'next', 'preschool', 'published', now(), $2::jsonb)`,
    [JSON.stringify([keyAda]), JSON.stringify([keyBea])],
  );
  await pg.query(
    `insert into curriculum_plans
      (id, daycare_id, province, kind, period_start, room_label, body, goal_ids, author_user_id)
     values
      ('plan-ada', 'centre-a', 'BC', 'week', '2026-11-02', '', 'seed-ada-plan', '[]'::jsonb, 'owner-a'),
      ('plan-bea', 'centre-b', 'BC', 'week', '2026-11-02', '', 'seed-bea-plan', '[]'::jsonb, 'owner-b')`,
  );
  const s = {
    pack: true,
    live: true,
    portfolios: true,
    puts: [],
    removals: [],
    signs: [],
    async put(input) {
      s.puts.push(input);
      if (s.afterPut) await s.afterPut();
      return { key: input.key, bytes: 29, contentType: input.contentType, etag: "synthetic" };
    },
    async remove(key) {
      s.removals.push(key);
    },
    sign(key, ttl) {
      s.signs.push({ key, ttl });
      return { url: `https://files.example.invalid/${key}?X-Amz-Signature=synthetic`, key };
    },
  };
  const run = async (text, values = []) => (await pg.query(text, values)).rows;
  s.sql = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  s.sql.query = run;
  globalThis[stateKey] = s;
});

test("owner and children-edit can read the curriculum desk; children-none cannot", async () => {
  assertSees(await call(() => desk("owner-a", "centre-a")), "Ada Private");
  assertSees(await call(() => desk("editor-a", "centre-a")), "seed-ada-body");
  assertSees(await call(() => desk("lead-a", "centre-a")), "book-ada");
  assertSees(await call(() => desk("reader-a", "centre-a")), "seed-ada-plan");
  const leaked = [];
  for (const userId of ["staff-a", "staff-legacy", "staff-none", "manager-staff-preset"]) {
    const hit = hiddenHits(await call(() => desk(userId, "centre-a")), ADA);
    if (hit.length) leaked.push({ userId, hit });
  }
  assert.deepEqual(leaked, []);
  assertHidden(await call(() => desk("revoked-a", "centre-a")), ADA);
  assertHidden(await call(() => desk("stranger", "centre-a")), ADA);
  assertHidden(await call(() => desk("staff-b", "centre-a")), ADA);
});

test("children view can read coverage; children none cannot", async () => {
  assertSees(await call(() => coverage("lead-a", "centre-a")), "Ada Private");
  assertSees(await call(() => coverage("editor-a", "centre-a")), "Ada Private");
  const leaked = [];
  for (const userId of ["staff-a", "staff-legacy", "staff-none", "manager-staff-preset"]) {
    const hit = hiddenHits(await call(() => coverage(userId, "centre-a")), ADA);
    if (hit.length) leaked.push({ userId, hit });
  }
  assert.deepEqual(leaked, []);
});

test("children edit at one centre does not open another centre where children is none", async () => {
  assertSees(await call(() => desk("editor-split", "centre-a")), "Ada Private");
  assertHidden(await call(() => desk("editor-split", "centre-b")), BEA);
  assertHidden(await call(() => coverage("editor-split", "centre-b")), BEA);
});

test("children edit at one centre does not write a story, plan, or photo at the centre where children is none", async () => {
  const beforeStories = await bodies("centre-b");
  const beforePlans = await planBodies("centre-b");
  const beforeKeys = await photoKeys("story-bea");
  const saved = await call(() => saveStory("editor-split", storyInput("centre-b", "child-bea", "split-wrote-bea-body")));
  const planned = await call(() => savePlan("editor-split", planInput("centre-b")));
  state().puts = [];
  const uploaded = await call(() =>
    attach("editor-split", uploadInput({ daycareId: "centre-b", storyId: "story-bea", bookingId: "book-bea" })),
  );
  assert.deepEqual(
    {
      storySaved: saved.ok,
      storyStored: (await bodies("centre-b")).join("|") !== beforeStories.join("|"),
      planSaved: planned.ok,
      planStored: (await planBodies("centre-b")).join("|") !== beforePlans.join("|"),
      photoSaved: uploaded.ok,
      photoStored: JSON.stringify(await photoKeys("story-bea")) !== JSON.stringify(beforeKeys),
      photoPut: state().puts.length,
    },
    { storySaved: false, storyStored: false, planSaved: false, planStored: false, photoSaved: false, photoStored: false, photoPut: 0 },
  );
});

test("children view cannot save a story", async () => {
  const leaked = [];
  for (const userId of ["lead-a", "reader-a"]) {
    const body = `${userId}-wrote-ada-body`;
    const saved = await call(() => saveStory(userId, storyInput("centre-a", "child-ada", body)));
    if (saved.ok || (await bodies("centre-a")).includes(body)) leaked.push(userId);
  }
  assert.deepEqual(leaked, []);
});

test("children view cannot save a plan", async () => {
  const leaked = [];
  for (const userId of ["lead-a", "reader-a"]) {
    const before = await planBodies("centre-a");
    const planned = await call(() => savePlan(userId, planInput("centre-a")));
    if (planned.ok || (await planBodies("centre-a")).join("|") !== before.join("|")) leaked.push(userId);
  }
  assert.deepEqual(leaked, []);
});

test("children view cannot attach a photo", async () => {
  const leaked = [];
  for (const userId of ["lead-a", "reader-a"]) {
    const keys = await photoKeys("story-ada");
    state().puts = [];
    const uploaded = await call(() => attach(userId));
    if (uploaded.ok || JSON.stringify(await photoKeys("story-ada")) !== JSON.stringify(keys) || state().puts.length) leaked.push(userId);
  }
  assert.deepEqual(leaked, []);
});

test("children none cannot save a story or a plan, and a parent is not shown that story", async () => {
  const ownerSaved = await call(() => saveStory("owner-a", storyInput("centre-a", "child-ada", "owner-published-ada-body")));
  assert.equal(ownerSaved.ok, true, ownerSaved.error instanceof Error ? ownerSaved.error.message : "owner save failed");
  const outcomes = [];
  for (const userId of ["staff-a", "staff-legacy", "staff-none", "manager-staff-preset"]) {
    const body = `${userId}-published-ada-body`;
    const saved = await call(() => saveStory(userId, storyInput("centre-a", "child-ada", body)));
    const plansBefore = await planBodies("centre-a");
    const planned = await call(() => savePlan(userId, planInput("centre-a")));
    outcomes.push({
      userId,
      saved: saved.ok,
      stored: (await bodies("centre-a")).includes(body),
      planSaved: planned.ok,
      planStored: (await planBodies("centre-a")).join("|") !== plansBefore.join("|"),
    });
  }
  const timeline = await call(() => pack.listCurriculumTimeline({ context: { userId: "parent-a" } }));
  assert.equal(timeline.ok, true, timeline.error instanceof Error ? timeline.error.message : "timeline failed");
  const shown = JSON.stringify(timeline.value);
  assert.equal(shown.includes("owner-published-ada-body"), true);
  for (const row of outcomes) row.shownToParent = shown.includes(`${row.userId}-published-ada-body`);
  const leaked = outcomes.filter((row) => row.saved || row.stored || row.planSaved || row.planStored || row.shownToParent);
  assert.deepEqual(leaked, []);
});

test("children edit can save a story for the enrolled child at the authorized centre only", async () => {
  const saved = await call(() => saveStory("editor-a", storyInput("centre-a", "child-ada", "editor-published-ada-body")));
  assert.equal(saved.ok, true, saved.error instanceof Error ? saved.error.message : "editor save failed");
  assert.equal((await bodies("centre-a")).includes("editor-published-ada-body"), true);
  const wrongCentre = await call(() => saveStory("editor-a", storyInput("centre-b", "child-bea", "editor-wrote-bea-body")));
  assert.equal(wrongCentre.ok, false);
  assert.equal((await bodies("centre-b")).includes("editor-wrote-bea-body"), false);
  const wrongChild = await call(() => saveStory("editor-a", storyInput("centre-a", "child-bea", "editor-mixed-child-body")));
  assert.equal(wrongChild.ok, false);
  assert.equal((await bodies("centre-a")).includes("editor-mixed-child-body"), false);
  const planned = await call(() => savePlan("reader-edit", planInput("centre-a")));
  assert.equal(planned.ok, true, planned.error instanceof Error ? planned.error.message : "custom edit plan failed");
});

test("children view can open a consented story photo; children none cannot", async () => {
  const parent = await view("parent-a", "story-ada", keyAda);
  assert.equal(typeof parent.url, "string");
  const lead = await view("lead-a", "story-ada", keyAda);
  assert.equal(typeof lead.url, "string");
  const opened = [];
  for (const userId of ["staff-a", "staff-legacy", "staff-none", "manager-staff-preset", "staff-b"]) {
    state().signs = [];
    const seen = await view(userId, "story-ada", keyAda);
    if (seen.blocked !== true || "url" in seen || state().signs.length) opened.push(userId);
  }
  assert.deepEqual(opened, []);
});

test("children none cannot attach a consented story photo", async () => {
  const leaked = [];
  for (const userId of ["staff-a", "staff-legacy", "staff-none", "manager-staff-preset"]) {
    const keys = await photoKeys("story-ada");
    state().puts = [];
    state().removals = [];
    const uploaded = await call(() => attach(userId));
    if (uploaded.ok || JSON.stringify(await photoKeys("story-ada")) !== JSON.stringify(keys) || state().puts.length) leaked.push(userId);
  }
  assert.deepEqual(leaked, []);
});

test("dropping children edit during the photo upload still refuses the metadata write and deletes the object", async () => {
  const before = await photoKeys("story-ada");
  state().afterPut = async () => {
    state().afterPut = null;
    await pg.query(
      `update centre_members set permission_preset = 'custom', permissions = $1::jsonb
       where user_id = 'editor-a' and daycare_id = 'centre-a' and status = 'active'`,
      [grants("none")],
    );
  };
  const uploaded = await call(() => attach("editor-a"));
  const member = (
    await pg.query("select status, permissions from centre_members where user_id = 'editor-a' and daycare_id = 'centre-a'", [])
  ).rows[0];
  assert.equal(member.status, "active");
  assert.equal(member.permissions.children, "none");
  assert.equal(uploaded.ok, false);
  assert.deepEqual(await photoKeys("story-ada"), before);
  assert.equal(state().puts.length > 0, true);
  for (const put of state().puts) assert.equal(state().removals.includes(put.key), true);
});

test("children edit can attach a photo only for the authorized enrolment", async () => {
  const uploaded = await call(() => attach("editor-a"));
  assert.equal(uploaded.ok, true, uploaded.error instanceof Error ? uploaded.error.message : "editor attach failed");
  assert.equal((await photoKeys("story-ada")).length, 2);
  const keys = await photoKeys("story-bea");
  state().puts = [];
  const other = await call(() => attach("editor-a", uploadInput({ daycareId: "centre-a", storyId: "story-bea", bookingId: "book-bea" })));
  assert.equal(other.ok, false);
  assert.deepEqual(await photoKeys("story-bea"), keys);
  assert.deepEqual(state().puts, []);
});

test("the learning-story desk read uses the same children permission", async () => {
  assertSees(await call(() => centreStories("owner-a", "centre-a")), "seed-ada-body");
  assertSees(await call(() => centreStories("lead-a", "centre-a")), "Ada Private");
  const leaked = [];
  for (const userId of ["staff-a", "staff-legacy", "staff-none", "manager-staff-preset"]) {
    const hit = hiddenHits(await call(() => centreStories(userId, "centre-a")), ADA);
    if (hit.length) leaked.push({ userId, hit });
  }
  assert.deepEqual(leaked, []);
  assertHidden(await call(() => centreStories("editor-split", "centre-b")), BEA);
});

test("the learning-story save uses the same children permission", async () => {
  const ownerSaved = await call(() =>
    savePortfolio("owner-a", {
      daycareId: "centre-a",
      childId: "child-ada",
      title: "Owner portfolio",
      body: "owner-portfolio-ada-body",
      framework: "elf",
      domain: "belonging",
      observedOn: "2026-11-03",
    }),
  );
  assert.equal(ownerSaved.ok, true, ownerSaved.error instanceof Error ? ownerSaved.error.message : "owner portfolio failed");
  const outcomes = [];
  for (const userId of ["staff-a", "lead-a", "reader-a"]) {
    const body = `${userId}-portfolio-ada-body`;
    const saved = await call(() =>
      savePortfolio(userId, {
        daycareId: "centre-a",
        childId: "child-ada",
        title: "Staff portfolio",
        body,
        framework: "elf",
        domain: "belonging",
        observedOn: "2026-11-03",
      }),
    );
    outcomes.push({ userId, saved: saved.ok, stored: (await bodies("centre-a")).includes(body) });
  }
  const parent = await call(() => stories.listParentStories({ context: { userId: "parent-a" } }));
  assert.equal(parent.ok, true, parent.error instanceof Error ? parent.error.message : "parent stories failed");
  const shown = JSON.stringify(parent.value);
  assert.equal(shown.includes("owner-portfolio-ada-body"), true);
  for (const row of outcomes) row.shownToParent = shown.includes(`${row.userId}-portfolio-ada-body`);
  const leaked = outcomes.filter((row) => row.saved || row.stored || row.shownToParent);
  assert.deepEqual(leaked, []);
});
