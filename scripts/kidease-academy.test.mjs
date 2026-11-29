import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import {
  ACADEMY_COPY,
  ACADEMY_PD_RULES,
  DEFAULT_ACADEMY_PASS_PCT,
  academyCatalogStatus,
  academyLearnStatus,
  academyPdSummary,
  canAssignAcademyCourses,
  gradeQuiz,
  mapLegacyPdEntries,
  serializePublicCourse,
  teamTrainingGridStatus,
  verifyCertificatePublic,
} from "../src/lib/kidease-academy.ts";
import { PROVINCE_CODES } from "../src/lib/curriculum/pack.ts";
import { kideaseAcademyEnabled } from "../src/lib/features.ts";
import { FLAG_DEFAULTS, FEATURE_FLAG_CATALOG } from "../src/lib/flags.ts";

const questions = Array.from({ length: 5 }, (_, index) => ({
  id: String(index),
  prompt: "Pick one option",
  options: [{ id: "x", label: "First", correct: false }, { id: "y", label: "Second", correct: true }],
  answerId: "y",
  feedback: { correct: "Private feedback" },
}));
const course = {
  slug: "example",
  titleEn: "Example",
  titleFr: "Exemple",
  languages: ["en", "fr"],
  minutes: 30,
  pdHours: 0.5,
  questions,
  answer: "private",
};
const responses = { 0: "y", 1: "y", 2: "y", 3: "y", 4: "x", extra: "y" };

function assertNoAnswerFields(value) {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    assert.doesNotMatch(key, /answer|correct/i);
    assertNoAnswerFields(child);
  }
}

test("quiz scores missing and wrong responses against the course pass mark", () => {
  assert.equal(DEFAULT_ACADEMY_PASS_PCT, 80);
  const result = gradeQuiz(course, responses);
  assert.deepEqual(result, { score: 80, passed: true });
  assertNoAnswerFields(result);
  assert.deepEqual(gradeQuiz({ ...course, passPct: 81 }, responses), { score: 80, passed: false });
  assert.deepEqual(gradeQuiz({ ...course, passPct: 20 }, { 0: "y" }), { score: 20, passed: true });
  assert.deepEqual(gradeQuiz({ questions: [], passPct: 0 }, {}), { score: 0, passed: false });
  assert.deepEqual(gradeQuiz(course, Object.create(responses)), { score: 0, passed: false });
});

test("the course projection includes prompts and options without nested answer fields", () => {
  const publicCourse = serializePublicCourse(course);
  assertNoAnswerFields(publicCourse);
  assert.equal(publicCourse.slug, course.slug);
  assert.deepEqual(publicCourse.questions[0], {
    id: "0",
    prompt: questions[0].prompt,
    options: [{ id: "x", label: "First" }, { id: "y", label: "Second" }],
  });
  assert.equal(publicCourse.questions.length, 5);
});

test("public verification returns the first-name initial, course and date only", () => {
  assert.deepEqual(verifyCertificatePublic({
    firstName: " E\u0301lodie ",
    lastName: "Example",
    email: "example@example.test",
    daycareId: "private",
    verifyCode: "private",
    course: "Exemple",
    date: "2026-11-28",
  }), { initial: "É", course: "Exemple", date: "2026-11-28" });
});

const legacy = { staffName: "Élodie", course: "Example", provider: "Example provider", hours: 1.25, date: "2024-02-29" };
const selection = { staffName: "Élodie", userId: "user-1", daycareId: "centre-1" };

test("legacy PD import maps selected records to their verified staff account and centre", () => {
  assert.deepEqual(mapLegacyPdEntries([legacy, { ...legacy, staffName: "Another name" }], selection), [{
    userId: "user-1",
    title: "Example",
    provider: "Example provider",
    hours: 1.25,
    completedOn: "2024-02-29",
    source: "import",
    daycareIdAtTime: "centre-1",
    evidenceR2Key: null,
    verifyCode: null,
  }]);
});

test("PD totals follow the user across centres and include both UTC window boundaries", () => {
  const [entry] = mapLegacyPdEntries([legacy], selection);
  const rows = [
    entry,
    { ...entry, completedOn: "2024-02-28" },
    { ...entry, completedOn: "2024-03-31", daycareIdAtTime: "centre-2" },
    { ...entry, completedOn: "2024-04-01" },
    { ...entry, userId: "user-2" },
  ];
  const rule = { ...ACADEMY_PD_RULES[0], cycleMonths: 1, requiredHours: 10, noteEn: "Stored note", sourceUrl: "https://example.test" };
  const asOf = new Date("2024-03-31T12:00:00Z");
  assert.deepEqual(academyPdSummary(rows, entry.userId, rule, "fr", asOf), {
    hours: 2.5,
    requiredHours: null,
    note: ACADEMY_COPY.fr.checkRegulator,
    sourceUrl: rule.sourceUrl,
  });
  assert.deepEqual(academyPdSummary(rows, entry.userId, { ...rule, status: "confirmed" }, "en", asOf), {
    hours: 2.5,
    requiredHours: 10,
    note: "Stored note",
    sourceUrl: rule.sourceUrl,
  });
  assert.equal(academyPdSummary(rows, entry.userId, ACADEMY_PD_RULES[0], "en", asOf).hours, 3.75);
});

test("all provinces and territories ship as placeholders with no hour target", () => {
  assert.deepEqual(ACADEMY_PD_RULES.map(({ province }) => province), PROVINCE_CODES);
  for (const rule of ACADEMY_PD_RULES) {
    assert.equal(rule.status, "placeholder");
    assert.equal(rule.requiredHours, null);
    assert.equal(rule.cycleMonths, null);
  }
});

test("Academy role gates follow the access matrix and use existing schedule grants for managers", () => {
  const matrix = [
    ["guest", 404, 404], ["unenrolled", 404, 404], ["enrolled", 404, 404],
    ["staff", 200, 403], ["owner", 200, 200], ["gov", 404, 404], ["admin", 200, 404],
    ["manager", 200, 403],
  ];
  for (const [role, learn, grid] of matrix) {
    assert.equal(academyCatalogStatus(role), 200, role);
    assert.equal(academyLearnStatus(role), learn, role);
    assert.equal(teamTrainingGridStatus(role), grid, role);
    assert.equal(canAssignAcademyCourses(role), role === "owner", role);
  }
  assert.equal(teamTrainingGridStatus("manager", "view"), 200);
  assert.equal(teamTrainingGridStatus("manager", "edit"), 200);
  assert.equal(canAssignAcademyCourses("manager", { schedule: "edit" }), false);
  assert.equal(canAssignAcademyCourses("manager", { schedule: "view", allowManagers: true }), false);
  assert.equal(canAssignAcademyCourses("manager", { schedule: "edit", allowManagers: true }), true);
  assert.equal(canAssignAcademyCourses("staff", { schedule: "edit", allowManagers: true }), false);
});

test("bilingual copy matches the certificate text and avoids claims about PD recognition", () => {
  assert.equal(ACADEMY_COPY.en.certificate, "Certificate of completion. KidEase Academy.");
  assert.equal(ACADEMY_COPY.fr.certificate, "Attestation de réussite. KidEase Academy.");
  assert.equal(ACADEMY_COPY.en.checkRegulator, "Your regulator decides what counts. Check with them.");
  for (const copy of Object.values(ACADEMY_COPY)) {
    for (const value of Object.values(copy)) {
      assert.doesNotMatch(value, /accredited|accrédité|\bCEU\b|approved by|counts toward/i);
    }
  }
});

test("the Academy flag defaults off and stays independent of legacy staff PD", () => {
  assert.equal(FLAG_DEFAULTS.FEATURE_KIDEASE_ACADEMY, false);
  assert.equal(kideaseAcademyEnabled({ FEATURE_STAFF_PD: "1" }), false);
  assert.equal(kideaseAcademyEnabled({ FEATURE_KIDEASE_ACADEMY: "1", FEATURE_STAFF_PD: "0" }), true);
  assert.equal(FEATURE_FLAG_CATALOG.find(({ key }) => key === "FEATURE_KIDEASE_ACADEMY")?.summary,
    "Off. /academy shows not found. The old PD log (FEATURE_STAFF_PD) is unchanged.");
});

test("Academy workflows have no mailer, SMS or push calls", async (t) => {
  const coreUrl = new URL("../src/lib/kidease-academy.ts", import.meta.url);
  const pureModules = new Set([coreUrl.pathname, ...[
    "../src/lib/curriculum/pack.ts", "../src/lib/gov/k-anonymity.ts",
  ].map((path) => new URL(path, import.meta.url).pathname)]);
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if (context.parentURL?.startsWith("file:") && pureModules.has(new URL(context.parentURL).pathname)) {
        assert.ok(result.url.startsWith("file:") && pureModules.has(new URL(result.url).pathname),
          `Unexpected Academy runtime dependency: ${specifier}`);
      }
      return result;
    },
  });
  t.after(() => hook.deregister());
  const send = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected outbound call"); });
  const core = await import(`${coreUrl.href}?no-sends`);
  const entries = core.mapLegacyPdEntries([legacy], selection);
  assert.equal(core.gradeQuiz(course, responses).passed, true);
  core.serializePublicCourse(course);
  core.verifyCertificatePublic({ firstName: "Élodie", course: "Exemple", date: legacy.date });
  core.academyPdSummary(entries, selection.userId, core.ACADEMY_PD_RULES[0], "en", new Date("2026-11-28"));
  core.teamTrainingGridStatus("owner");
  core.canAssignAcademyCourses("owner");
  assert.equal(send.mock.callCount(), 0);
});
