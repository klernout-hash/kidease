import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { OBS_LEVELS } from "../src/lib/centre-tools.ts";
import { devAssessmentsEnabled, devAssessmentsLive } from "../src/lib/features.ts";
import { FLAG_DEFAULTS } from "../src/lib/flags.ts";
import { K_ANONYMITY } from "../src/lib/gov/k-anonymity.ts";

const coreUrl = new URL("../src/lib/curriculum/dev-assessments.ts", import.meta.url).href;
const pureDependencies = new Set([
  new URL("../src/lib/curriculum/pack.ts", import.meta.url).href,
  new URL("../src/lib/gov/k-anonymity.ts", import.meta.url).href,
  new URL("../src/lib/review-gate.ts", import.meta.url).href,
]);
const dependencies = new Set();
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    const result = nextResolve(specifier, context);
    if (context.parentURL === coreUrl || pureDependencies.has(context.parentURL)) {
      assert.ok(pureDependencies.has(result.url), `Unexpected assessment dependency: ${specifier}`);
      dependencies.add(result.url);
    }
    return result;
  },
});
const core = await import(coreUrl).finally(() => hook.deregister());
const { GOAL_THEMES, goalsFor } = await import("../src/lib/curriculum/pack.ts");
const {
  assembleProgressDraft,
  assessmentCurriculum,
  canTransitionProgress,
  childProgressAccess,
  cleanAssessmentObservation,
  governmentProgressCentreCount,
  parentProgressPayload,
} = core;

const family = { role: "parent", ownsChild: true, bookingStatus: "active" };
const owner = { role: "owner", ownCentre: true };
const tag = { goalId: "QC-play", level: "developing" };
const observation = {
  childId: "child-a",
  body: "Built a tower with a friend.",
  visibility: "family",
  tags: [tag],
  observedAt: "2026-09-01",
};
const period = { label: "Fall", startsAt: "2026-09-01", endsBefore: "2026-12-01" };

test("cleans a note with 1–3 distinct province goals and a level per goal", () => {
  const cleaned = cleanAssessmentObservation({
    ...observation, childId: " child-a ", body: " Built a tower with a friend. ", extra: "discard",
  }, "QC");
  assert.deepEqual(cleaned, observation);
  const tags = ["play", "talk", "care"].map((theme) => ({ goalId: `QC-${theme}`, level: "established" }));
  assert.deepEqual(cleanAssessmentObservation({ ...observation, tags }, "QC")?.tags, tags);
  assert.ok(cleanAssessmentObservation({ ...observation, body: "é".repeat(2000), observedAt: "2026-09-01T08:30:00-04:00" }, "QC"));
  assert.deepEqual(OBS_LEVELS, ["emerging", "developing", "consistent"]);
});

test("rejects malformed observations and invented, duplicate or out-of-province tags", () => {
  for (const invalid of [
    { childId: "" }, { childId: 42 }, { body: " " }, { body: "a".repeat(2001) },
    { tags: [] }, { tags: [tag, tag] }, { tags: [tag, tag, tag, tag] },
    { tags: [{ goalId: "QC-official-domain", level: "developing" }] },
    { tags: [{ ...tag, goalId: "MB-play" }] }, { tags: [{ goalId: tag.goalId }] },
    { tags: [{ ...tag, level: "constructor" }] }, { tags: [null] },
    { visibility: undefined }, { visibility: "public" },
    { observedAt: "2026-02-30" }, { observedAt: "yesterday" },
    { observedAt: "2026-09-01T10:00:00" },
  ]) {
    assert.equal(cleanAssessmentObservation({ ...observation, ...invalid }, "QC"), null, JSON.stringify(invalid));
  }
  assert.equal(cleanAssessmentObservation(null, "QC"), null);
});

test("groups by goal within a period, keeping private notes out of the family draft", () => {
  const notes = [
    observation,
    { ...observation, body: "Private play note", visibility: "staff" },
    { ...observation, tags: [{ ...tag, goalId: "QC-care" }], body: "Private care note", visibility: "staff" },
    { ...observation, observedAt: "2026-12-01" },
    { ...observation, observedAt: "2026-08-31" },
    { ...observation, childId: "child-b" },
  ];
  const draft = assembleProgressDraft("child-a", period, notes);
  assert.equal(draft.status, "draft");
  assert.deepEqual(draft.period, period);
  assert.deepEqual(draft.groups.map(({ goalId, notes }) => [goalId, notes.length]), [["QC-play", 2], ["QC-care", 1]]);
  assert.deepEqual(draft.familyGroups, [{
    goalId: "QC-play", notes: [{ body: observation.body, observedAt: observation.observedAt, level: tag.level }],
  }]);
  const winter = { label: "Winter", startsAt: "2026-12-01", endsBefore: "2027-03-01" };
  assert.equal(assembleProgressDraft("child-a", winter, notes).groups[0].notes[0].observedAt, "2026-12-01");
  assert.equal(assembleProgressDraft("child-a", { ...period, endsBefore: period.startsAt }, notes), null);
});

test("listChildProgress role matrix returns 404 outside the child's authorized scope", () => {
  for (const [viewer, status] of [
    [{ role: "guest" }, 404],
    [{ ...family, bookingStatus: null }, 404],
    [{ ...family, bookingStatus: "requested" }, 404],
    [{ ...family, ownsChild: false }, 404],
    [family, 200],
    [{ ...family, bookingStatus: "accepted" }, 200],
    [{ role: "staff", ownCentre: true }, 200],
    [{ role: "staff", ownCentre: false }, 404],
    [owner, 200],
    [{ ...owner, ownCentre: false }, 404],
    [{ role: "manager", ownCentre: true, childrenGrant: "edit" }, 200],
    [{ role: "gov" }, 404],
    [{ role: "admin" }, 404],
  ]) {
    assert.equal(childProgressAccess(viewer), status, JSON.stringify(viewer));
  }
});

test("approval and publishing require a centre owner or manager with children edit", () => {
  const manager = { role: "manager", ownCentre: true, childrenGrant: "edit" };
  const statuses = ["draft", "approved", "published"];
  for (const viewer of [owner, manager]) {
    for (const from of statuses) {
      for (const to of statuses) {
        assert.equal(canTransitionProgress(from, to, viewer), statuses.indexOf(to) === statuses.indexOf(from) + 1);
      }
    }
  }
  for (const viewer of [
    { ...owner, ownCentre: false }, { ...manager, ownCentre: false }, { ...manager, childrenGrant: "view" },
    { ...manager, childrenGrant: "none" }, { role: "staff", ownCentre: true }, family, { role: "admin" },
  ]) {
    assert.equal(canTransitionProgress("draft", "approved", viewer), false);
    assert.equal(canTransitionProgress("approved", "published", viewer), false);
  }
});

test("parent payload includes only published reports and family notes for the requested child", () => {
  const notes = [
    observation,
    { ...observation, body: "Private note", visibility: "staff" },
    { ...observation, body: "Other child", childId: "child-b" },
  ];
  const draft = assembleProgressDraft("child-a", period, notes);
  const input = {
    viewer: family, childId: "child-a", mode: "live",
    reports: [draft, { ...draft, status: "approved" }, { ...draft, status: "published" },
      { ...draft, status: "published", childId: "child-b" }],
    observations: notes,
  };
  const result = parentProgressPayload(input);
  assert.equal(result.reports.length, 1);
  assert.deepEqual(result.reports[0].groups, draft.familyGroups);
  assert.deepEqual(result.observations, [{ body: observation.body, observedAt: observation.observedAt, tags: [tag] }]);
  assert.equal(parentProgressPayload({ ...input, viewer: { ...family, ownsChild: false } }), null);
  assert.equal(parentProgressPayload({ ...input, viewer: { ...family, bookingStatus: null } }), null);
  for (const mode of ["off", "draft"]) assert.equal(parentProgressPayload({ ...input, mode }), null);
});

test("switching MB to QC loads Accueillir and uses French first with general KidEase themes", () => {
  const mb = assessmentCurriculum("MB", "en");
  const qc = assessmentCurriculum("QC", "en");
  assert.equal(mb.framework.province, "MB");
  assert.equal(mb.language, "en");
  assert.equal(qc.framework.name, "Accueillir la petite enfance");
  assert.equal(qc.language, "fr");
  assert.deepEqual(qc.goals, goalsFor("QC"));
  assert.deepEqual(qc.goals.map(({ theme }) => theme), GOAL_THEMES);
});

test("government counts distinct centres and suppresses small groups", () => {
  const centres = Array.from({ length: K_ANONYMITY }, (_, index) => `centre-${index}`);
  assert.equal(governmentProgressCentreCount(centres.slice(1).concat(centres[1])), null);
  assert.equal(governmentProgressCentreCount(centres.concat(centres[0])), K_ANONYMITY);
  assert.equal(governmentProgressCentreCount([]), 0);
});

test("reports carry the exact English and Canadian French footer", () => {
  assert.deepEqual(assembleProgressDraft("child-a", period, []).footer, {
    en: "Educator observations. Not a medical or developmental assessment.",
    fr: "Observations de l'éducatrice. Ce n'est pas une évaluation médicale ou du développement.",
  });
});

test("assessment flag defaults off and parent visibility also requires curriculum live", () => {
  assert.equal(FLAG_DEFAULTS.FEATURE_DEV_ASSESSMENTS, false);
  assert.equal(devAssessmentsEnabled({}), false);
  assert.equal(devAssessmentsEnabled({ FEATURE_DEV_ASSESSMENTS: "1" }), false);
  const env = { FEATURE_DEV_ASSESSMENTS: "1", FEATURE_CURRICULUM_PACK: "1" };
  assert.equal(devAssessmentsEnabled(env), true);
  assert.equal(devAssessmentsLive(env), false);
  assert.equal(devAssessmentsLive({ ...env, FEATURE_CURRICULUM_PACK_LIVE: "1" }), true);
  assert.equal(devAssessmentsLive({ ...env, FEATURE_DEV_ASSESSMENTS: "0", FEATURE_CURRICULUM_PACK_LIVE: "1" }), false);
});

test("draft, approval and publishing logic cannot load delivery modules or call fetch", (t) => {
  assert.deepEqual(dependencies, pureDependencies);
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("Assessment core attempted a network send"));
  const draft = assembleProgressDraft("child-a", period, [observation]);
  assert.equal(canTransitionProgress(draft.status, "approved", owner), true);
  assert.equal(canTransitionProgress("approved", "published", owner), true);
  assert.equal(fetch.mock.callCount(), 0);
});
