import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Government learning totals. The handler, the anonymity helper it calls,
// and the SQL/session stand-ins are the real product path. Story rows are
// the published rows that handler counts: one theme per story, which is
// the only shape saveCurriculumStory writes.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stateKey = "__kideaseLearningTotalsDisclosure";
const virtualPrefix = "kidease-learning-totals-test:";
const virtual = {
  transport: `
    export function createMiddleware() {
      return { client() { return this; }, server(run) { return { run }; } };
    }
    export function createServerFn() {
      let middlewares = [], validate = value => value;
      return {
        middleware(value) { middlewares = value; return this; },
        validator(value) { validate = value; return this; },
        handler(run) {
          return async (input = {}) => {
            const data = validate(input.data);
            const next = (index, context) => index === middlewares.length
              ? run({ data, context })
              : middlewares[index].run({ context, next: value => next(index + 1, { ...context, ...value?.context }) });
            return next(0, {});
          };
        }
      };
    }`,
  db: `export async function getSql() { return globalThis.${stateKey}.sql; }`,
  features: `
    export const curriculumPackEnabled = () => globalThis.${stateKey}.curriculumEnabled;
    export const curriculumPackLive = () => globalThis.${stateKey}.curriculumLive;
    export const storyCornerEnabled = () => false;`,
  verify: `export async function requireUserId() {
    const id = globalThis.${stateKey}.userId;
    if (!id) throw Object.assign(new Error("Not authenticated"), { status: 401 });
    return id;
  }`,
  isolation: `export function assertSameSiteRequest() {
    if (globalThis.${stateKey}.crossSite) throw Object.assign(new Error("Cross-site request"), { status: 403 });
  }`,
  twoFactor: `export function isCurrentUserTwoFactorVerified() { return true; }
    export function assertTwoFactorVerified() {}`,
  privateAuth: `export const authMiddleware = { run: () => { throw new Error("Wrong auth middleware"); } };`,
  centreAccess: `
    const unused = () => { throw new Error("Private centre lookup is not part of government reads"); };
    export { unused as listAccessibleDaycareIds, unused as listOwnerOrManagerDaycareIds, unused as daycareIdsForArea, unused as centreAreaGrantSql };
  `,
};
const mockFiles = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/features.ts", "features"],
    ["src/lib/auth/verify.server.ts", "verify"],
    ["src/lib/auth/isolation.server.ts", "isolation"],
    ["src/lib/server/two-factor.server.ts", "twoFactor"],
    ["src/lib/auth/middleware.ts", "privateAuth"],
    ["src/lib/server/centre-access.ts", "centreAccess"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);

function resolveSource(specifier, parentURL) {
  let candidate;
  if (specifier.startsWith("@/")) candidate = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:"))
    candidate = fileURLToPath(new URL(specifier, parentURL));
  if (!candidate) return null;
  return (
    [candidate, `${candidate}.ts`, `${candidate}.tsx`, `${candidate}.mjs`].find(existsSync) ?? null
  );
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start")
      return { url: `${virtualPrefix}transport`, shortCircuit: true };
    const source = resolveSource(specifier, context.parentURL);
    if (!source) return nextResolve(specifier, context);
    const url = pathToFileURL(source).href;
    const mock = mockFiles.get(url);
    return { url: mock ? `${virtualPrefix}${mock}` : url, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(virtualPrefix)) return nextLoad(url, context);
    return {
      format: "module",
      source: virtual[url.slice(virtualPrefix.length)],
      shortCircuit: true,
    };
  },
});

const { governmentCurriculumTotals } = await import("../src/lib/server/curriculum-pack.ts");
const { anonymiseCoverage, goalsFor } = await import("../src/lib/curriculum/pack.ts");
const { K_ANONYMITY } = await import("../src/lib/gov/k-anonymity.ts");

const PROVINCE = "PE";

function reset() {
  const state = {
    userId: "gov-user",
    actor: {
      role: "government",
      org_id: "org-pe",
      org_name: "Province desk",
      province: PROVINCE,
      demo: 0,
      read_only: 0,
      status: "active",
    },
    crossSite: false,
    curriculumEnabled: true,
    curriculumLive: true,
    stories: [],
  };
  async function query(text) {
    if (/from profiles p/i.test(text)) return state.actor ? [state.actor] : [];
    if (/^\s*create table/i.test(text)) return [];
    if (/from curriculum_story_meta/i.test(text)) return state.stories;
    throw new Error(`Unexpected mocked SQL: ${text.slice(0, 80)}`);
  }
  state.sql = (parts, ...values) =>
    query(
      parts.reduce((text, part, index) => text + (index ? `$${index}` : "") + part, ""),
      values,
    );
  state.sql.query = query;
  globalThis[stateKey] = state;
  return state;
}

beforeEach(reset);
after(() => {
  hooks.deregister();
  delete globalThis[stateKey];
});
const state = () => globalThis[stateKey];

function storiesFor(counts) {
  return Object.entries(counts).flatMap(([theme, n]) =>
    Array.from({ length: n }, () => ({ province: PROVINCE, goal_ids: [`${PROVINCE}-${theme}`] })),
  );
}

function coveredCounts(counts) {
  return Object.entries(counts).map(([theme, children]) => ({
    goalId: `${PROVINCE}-${theme}`,
    children,
  }));
}

function storyTotal(counts) {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

/**
 * Counts a reader of the learning totals can pin to one theme.
 * A null theme is a withheld positive count. A province theme missing
 * from the payload can be zero. The published total is the sum of the
 * theme counts when each story has one theme.
 */
function solvedSmallCounts(result) {
  const catalog = goalsFor(PROVINCE).map((goal) => goal.id);
  const solved = [];
  for (const goal of result.goals) {
    if (typeof goal.children === "number" && goal.children > 0 && goal.children < K_ANONYMITY) {
      solved.push({ goalId: goal.goalId, count: goal.children });
    }
  }
  if (typeof result.childCount !== "number") return solved;
  const visibleSum = result.goals.reduce(
    (sum, goal) => sum + (typeof goal.children === "number" ? goal.children : 0),
    0,
  );
  const remainder = result.childCount - visibleSum;
  const returned = new Set(result.goals.map((goal) => goal.goalId));
  const variables = [
    ...result.goals
      .filter((goal) => goal.children == null)
      .map((goal) => ({ id: goal.goalId, min: 1 })),
    ...catalog.filter((id) => !returned.has(id)).map((id) => ({ id, min: 0 })),
  ];
  if (remainder <= 0 || variables.length === 0) return solved;
  const minSum = variables.reduce((sum, variable) => sum + variable.min, 0);
  if (remainder < minSum) return solved;
  const slack = remainder - minSum;
  const fixed =
    variables.length === 1
      ? [{ id: variables[0].id, count: remainder }]
      : slack === 0
        ? variables.map((variable) => ({ id: variable.id, count: variable.min }))
        : [];
  for (const row of fixed) {
    if (row.count > 0 && row.count < K_ANONYMITY) solved.push({ goalId: row.id, count: row.count });
  }
  // One withheld theme, or one theme left out of the payload, is the remainder.
  // Absent zero-count themes do not absorb that remainder: the server omits them.
  if (
    remainder > 0 &&
    remainder < K_ANONYMITY &&
    (variables.length < 2 || variables.some((variable) => variable.min === 0))
  ) {
    const hidden = result.goals.filter((goal) => goal.children == null);
    const absent = catalog.filter((id) => !returned.has(id));
    if (hidden.length === 1) solved.push({ goalId: hidden[0].goalId, count: remainder });
    else if (hidden.length === 0 && absent.length === 1)
      solved.push({ goalId: absent[0], count: remainder });
  }
  const seen = new Set();
  return solved.filter((row) => {
    const key = `${row.goalId}:${row.count}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function assertHiddenStaysHidden(result) {
  const solved = solvedSmallCounts(result);
  assert.deepEqual(
    solved,
    [],
    `learning totals reveal a theme count under ${K_ANONYMITY}: ${JSON.stringify(solved)} from ${JSON.stringify(
      {
        childCount: result.childCount,
        goals: result.goals.map((goal) => [goal.goalId, goal.children]),
      },
    )}`,
  );
}

async function totalsFor(counts) {
  reset();
  state().actor.province = PROVINCE;
  state().stories = storiesFor(counts);
  const result = await governmentCurriculumTotals({ data: { province: "ON" } });
  assert.equal(result.enabled, true);
  assert.equal(result.province, PROVINCE);
  return result;
}

test("one hidden theme cannot be subtracted from the published story total", async () => {
  const leaks = [];
  for (const hidden of [1, 2, 3, 4]) {
    const counts = { belong: 6, well: 7, play: 8, talk: 9, care: hidden };
    assert.equal(storyTotal(counts), 30 + hidden);
    const releases = [
      await totalsFor(counts),
      anonymiseCoverage({
        province: PROVINCE,
        childCount: storyTotal(counts),
        coveredCounts: coveredCounts(counts),
      }),
    ];
    for (const result of releases) {
      const solved = solvedSmallCounts(result);
      if (solved.length > 0) leaks.push({ childCount: result.childCount, solved });
    }
  }
  assert.deepEqual(leaks, []);
});

test("two themes with one story each stay hidden when the total is published", async () => {
  const counts = { belong: 1, well: 1, play: 10, talk: 10, care: 10 };
  const result = await totalsFor(counts);
  assertHiddenStaysHidden(result);
  assertHiddenStaysHidden(
    anonymiseCoverage({
      province: PROVINCE,
      childCount: storyTotal(counts),
      coveredCounts: coveredCounts(counts),
    }),
  );
});

test("five themes with one story each are not solved by a published total of five", async () => {
  const counts = { belong: 1, well: 1, play: 1, talk: 1, care: 1 };
  const result = await totalsFor(counts);
  assertHiddenStaysHidden(result);
  assertHiddenStaysHidden(
    anonymiseCoverage({
      province: PROVINCE,
      childCount: storyTotal(counts),
      coveredCounts: coveredCounts(counts),
    }),
  );
});

test("a small theme next to one large theme is not identified by the total", async () => {
  const counts = { belong: 3, well: 10 };
  const result = await totalsFor(counts);
  assertHiddenStaysHidden(result);
  assertHiddenStaysHidden(
    anonymiseCoverage({
      province: PROVINCE,
      childCount: storyTotal(counts),
      coveredCounts: coveredCounts(counts),
    }),
  );
});

test("a total under five stays hidden for a single small theme", async () => {
  const counts = { belong: 3 };
  const result = await totalsFor(counts);
  assert.equal(result.childCount, null);
  assert.deepEqual(
    result.goals.map((goal) => goal.children),
    [null],
  );
  assertHiddenStaysHidden(result);
});

test("a parent session never receives learning totals", async () => {
  state().actor.role = "parent";
  state().stories = storiesFor({ belong: 6, care: 1 });
  await assert.rejects(
    governmentCurriculumTotals({ data: { province: PROVINCE } }),
    (error) => error.status === 403,
  );
});
