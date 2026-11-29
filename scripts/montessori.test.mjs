import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { montessoriEnabled } from "../src/lib/features.ts";
import { FEATURE_FLAG_CATALOG, FLAG_DEFAULTS, MONTESSORI_COPY } from "../src/lib/flags.ts";

const coreUrl = new URL("../src/lib/curriculum/montessori.ts", import.meta.url).href;
const localDependencies = new Set([
  coreUrl,
  ...[
    "curriculum/dev-assessments.ts",
    "curriculum/pack.ts",
    "gov/k-anonymity.ts",
    "review-gate.ts",
  ].map((file) => new URL(`../src/lib/${file}`, import.meta.url).href),
]);
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    const result = nextResolve(specifier, context);
    if (localDependencies.has(context.parentURL)) {
      assert.ok(specifier === "zod" || localDependencies.has(result.url), `Unexpected dependency: ${specifier}`);
    }
    return result;
  },
});
const {
  cloneMasterTree,
  EMPTY_MASTER_LESSON_TREE,
  familyLessonJourney,
  latestLessonProgress,
  LESSON_STAGES,
  montessoriAccess,
  nextLessonStage,
  planNextLesson,
  recordLessonBatch,
  validateLessonTree,
} = await import(coreUrl).finally(() => hook.deregister());

const area = { code: "practical_life", name: { en: "Practical Life", fr: "Vie pratique" }, sort: 0, status: "confirmed" };
const lesson = {
  id: "lesson-a",
  areaCode: area.code,
  name: { en: "Folding cloth", fr: "Plier un tissu" },
  sort: 0,
  kind: "masterable",
  parentLessonId: null,
  ageMinMonths: 36,
  ageMaxMonths: 48,
  goalIds: ["QC-play"],
};
const secondLesson = { ...lesson, id: "lesson-b", parentLessonId: lesson.id, kind: "ongoing" };
const tree = validateLessonTree({ areas: [area], lessons: [lesson, secondLesson] });
const open = { featureEnabled: true, centreEnabled: true, enrolledAtCentre: true };
const family = { role: "parent", ownsChild: true, bookingStatus: "active" };
const row = {
  centreId: "centre-a", childId: "child-a", bookingId: "booking-a", lessonId: lesson.id,
  clientKey: "key", stage: "mastered", recordedBy: "staff-a", recordedAt: "2026-11-28T09:00:00-05:00",
  sharedWithFamily: true, note: "Private note", observationId: "private-id",
};

test("lesson tracking has no mailer, SMS, push or server dependencies and makes no sends", (t) => {
  // The import hook above checks the core's entire first-party runtime dependency graph.
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("Lesson tracking attempted a network send"));
  assert.deepEqual(validateLessonTree(EMPTY_MASTER_LESSON_TREE), { areas: [], lessons: [] });
  const history = recordLessonBatch([], [row]);
  const access = { ...open, viewer: family };
  assert.equal(familyLessonJourney({ access, centreId: row.centreId, childId: row.childId, tree, history, locale: "en" }).moments.length, 1);
  assert.equal(fetch.mock.callCount(), 0);
});

test("validates bilingual names, supported kinds and areas, ages, goal links and the tree hierarchy", () => {
  assert.equal(tree.lessons.length, 2);
  assert.equal(tree.lessons[0].hidden, false);
  for (const bad of [
    { name: { en: "Example", fr: " " } }, { areaCode: "unknown" }, { ageMinMonths: 49 },
    { ageMaxMonths: 42.5 }, { ageMinMonths: -1 }, { goalIds: ["invented"] },
    { goalIds: ["QC-play", "QC-play"] }, { kind: "graded" }, { parentLessonId: "missing" },
    { parentLessonId: lesson.id }, { parentLessonId: secondLesson.id },
  ]) {
    assert.equal(validateLessonTree({ areas: [area], lessons: [{ ...lesson, ...bad }, secondLesson] }), null);
  }
  assert.equal(validateLessonTree({ areas: [area, area], lessons: [] }), null);
  assert.equal(validateLessonTree({ areas: [area], lessons: [lesson, lesson] }), null);
});

test("repeated clones preserve centre edits, map parents and keep centre IDs distinct", () => {
  const blank = validateLessonTree(EMPTY_MASTER_LESSON_TREE);
  const partial = validateLessonTree({ areas: [area], lessons: [lesson] });
  const first = cloneMasterTree(partial, blank, "centre-a");
  first.lessons[0].hidden = true;
  const complete = cloneMasterTree(tree, first, "centre-a");
  assert.equal(complete.lessons[0].hidden, true);
  assert.equal(complete.lessons[1].parentLessonId, complete.lessons[0].id);
  assert.equal(complete.lessons[1].sourceLessonId, secondLesson.id);
  assert.deepEqual(cloneMasterTree(tree, complete, "centre-a"), complete);
  assert.notEqual(cloneMasterTree(tree, blank, "centre-b").lessons[0].id, complete.lessons[0].id);
});

test("role matrix: guest, unenrolled, enrolled, staff, owner, manager, government and admin", () => {
  const actions = ["record_progress", "read_child", "plan", "manage_centre", "enable_centre", "manage_master"];
  const denied = [404, 404, 404, 404, 404, 404];
  const matrix = [
    [{ role: "guest" }, denied],
    [{ ...family, bookingStatus: "pending" }, denied],
    [{ ...family, ownsChild: false }, denied],
    [family, [404, 200, 404, 404, 404, 404]],
    [{ role: "staff", ownCentre: true }, [200, 200, 200, 404, 404, 404]],
    [{ role: "staff", ownCentre: false }, denied],
    [{ role: "owner", ownCentre: true }, [200, 200, 200, 200, 200, 404]],
    [{ role: "manager", ownCentre: true, childrenGrant: "edit" }, [200, 200, 200, 200, 200, 404]],
    [{ role: "manager", ownCentre: true, childrenGrant: "view" }, denied],
    [{ role: "gov" }, denied],
    [{ role: "admin" }, [404, 404, 404, 404, 404, 200]],
  ];
  for (const [viewer, expected] of matrix) {
    const access = { ...open, viewer };
    assert.deepEqual(actions.map((action) => montessoriAccess(action, access)), expected, viewer.role);
    assert.deepEqual(actions.map((action) => montessoriAccess(action, { ...access, featureEnabled: false })), denied);
    for (const action of actions.slice(0, 4)) {
      assert.equal(montessoriAccess(action, { ...access, centreEnabled: false }), 404);
    }
    for (const action of actions.slice(0, 3)) {
      assert.equal(montessoriAccess(action, { ...access, enrolledAtCentre: false }), 404);
    }
  }
  assert.equal(montessoriAccess("enable_centre", { ...open, centreEnabled: false, viewer: matrix[6][0] }), 200);
});

test("cycles through every stage and reduces append-only history by centre, child and lesson", () => {
  assert.equal(nextLessonStage(), "presented");
  assert.deepEqual(LESSON_STAGES.map(nextLessonStage), ["presented", "practised", "mastered", "needs_more", "cleared"]);
  const cleared = { ...row, stage: "cleared", recordedAt: "2026-11-28T14:01:00Z" };
  const otherCentre = { ...row, centreId: "centre-b" };
  const otherChild = { ...row, childId: "child-b" };
  const otherLesson = { ...row, lessonId: "lesson-b" };
  const tied = { ...cleared, stage: "needs_more", recordedAt: "2026-11-28T09:01:00-05:00" };
  assert.deepEqual(latestLessonProgress([cleared, row, otherCentre, otherChild, otherLesson, tied]), [
    tied, otherCentre, otherChild, otherLesson,
  ]);
});

test("applies a 40-row batch atomically and retries without inserting rows twice", () => {
  const batch = Array.from({ length: 40 }, (_, i) => ({ ...row, clientKey: `key-${i}`, childId: `child-${i}` }));
  const history = Object.freeze([]);
  const saved = recordLessonBatch(history, batch);
  assert.equal(saved.length, 40);
  assert.deepEqual(recordLessonBatch(saved, batch), saved);
  assert.deepEqual(recordLessonBatch(history, [batch[0], batch[0]]), [batch[0]]);
  assert.equal(recordLessonBatch(history, [...batch, { ...batch[0], stage: "cleared" }]), null);
  assert.equal(recordLessonBatch(history, [...batch, { ...row, recordedAt: "yesterday" }]), null);
  assert.equal(history.length, 0);
});

test("plans a visible lesson on a specific calendar date without duplicate plans", () => {
  const plan = { centreId: row.centreId, childId: row.childId, lessonId: lesson.id, plannedFor: "2026-12-02", createdBy: row.recordedBy };
  assert.deepEqual(planNextLesson([], tree, plan), [plan]);
  assert.deepEqual(planNextLesson([plan], tree, { ...plan, createdBy: "staff-b" }), [plan]);
  assert.equal(planNextLesson([], tree, { ...plan, plannedFor: "2026-02-30" }), null);
  assert.equal(planNextLesson([], tree, { ...plan, lessonId: "missing" }), null);
  const hidden = validateLessonTree({ areas: [area], lessons: [{ ...lesson, hidden: true }] });
  assert.equal(planNextLesson([], hidden, plan), null);
});

test("family summaries show only selected moments for the enrolled child and never staff fields", () => {
  const input = {
    access: { ...open, viewer: family },
    centreId: row.centreId,
    childId: row.childId,
    tree,
    history: [
      row,
      { ...row, lessonId: secondLesson.id, sharedWithFamily: false },
      { ...row, lessonId: secondLesson.id, childId: "child-b" },
      { ...row, lessonId: secondLesson.id, centreId: "centre-b" },
    ],
    locale: "en",
  };
  for (const locale of ["en", "fr"]) {
    const result = familyLessonJourney({ ...input, locale });
    assert.deepEqual(result.areas, [{ name: area.name[locale], masteredCount: 1 }]);
    assert.deepEqual(result.moments, [{ lesson: lesson.name[locale], recordedAt: row.recordedAt }]);
    assert.ok(result.heading && result.footer);
  }
  assert.equal(familyLessonJourney({ ...input, access: { ...input.access, featureEnabled: false } }), null);
  assert.equal(familyLessonJourney({ ...input, access: { ...input.access, viewer: { ...family, ownsChild: false } } }), null);
});

test("flag defaults off and requires the curriculum pack", () => {
  assert.equal(FLAG_DEFAULTS.FEATURE_MONTESSORI, false);
  assert.equal(montessoriEnabled({}), false);
  assert.equal(montessoriEnabled({ FEATURE_MONTESSORI: "1" }), false);
  assert.equal(montessoriEnabled({ FEATURE_CURRICULUM_PACK: "1" }), false);
  assert.equal(montessoriEnabled({ FEATURE_MONTESSORI: "1", FEATURE_CURRICULUM_PACK: "1" }), true);
  const entry = FEATURE_FLAG_CATALOG.find(({ key }) => key === "FEATURE_MONTESSORI");
  assert.equal(entry.summary, `Off. No ${MONTESSORI_COPY.program} menu or route. Nothing is shared with families.`);
});
