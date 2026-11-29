import { z } from "zod";
import { childProgressAccess, PROGRESS_REPORT_FOOTER } from "./dev-assessments.ts";
import { goalsFor, PROVINCE_CODES } from "./pack.ts";

const areaCode = z.enum(["practical_life", "sensorial", "language", "mathematics", "culture"]);
const name = z.object({ en: z.string().trim().min(1), fr: z.string().trim().min(1) });
const id = z.string().trim().min(1);
const nonNegativeInteger = z.number().int().nonnegative();
const goalIds = new Set(PROVINCE_CODES.flatMap((province) => goalsFor(province).map((goal) => goal.id)));
const treeSchema = z.object({
  areas: z.array(z.object({
    code: areaCode,
    name,
    sort: nonNegativeInteger,
    status: z.enum(["placeholder", "confirmed"]),
  })),
  lessons: z.array(z.object({
    id,
    areaCode,
    parentLessonId: id.nullable(),
    name,
    kind: z.enum(["masterable", "ongoing"]),
    ageMinMonths: nonNegativeInteger,
    ageMaxMonths: nonNegativeInteger,
    goalIds: z.array(id).optional(),
    hidden: z.boolean().default(false),
    sort: nonNegativeInteger,
    sourceLessonId: id.optional(),
  })),
});

export type LessonTree = z.output<typeof treeSchema>;
export const EMPTY_MASTER_LESSON_TREE = { areas: [], lessons: [] } as const;

export function validateLessonTree(input: unknown): LessonTree | null {
  const parsed = treeSchema.safeParse(input);
  if (!parsed.success) return null;
  const { areas, lessons } = parsed.data;
  const areaCodes = new Set(areas.map(({ code }) => code));
  const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  const sources = lessons.flatMap(({ sourceLessonId }) => sourceLessonId ? [sourceLessonId] : []);
  if (areaCodes.size !== areas.length || byId.size !== lessons.length || new Set(sources).size !== sources.length) return null;

  for (const lesson of lessons) {
    const links = lesson.goalIds ?? [];
    if (!areaCodes.has(lesson.areaCode) || lesson.ageMinMonths > lesson.ageMaxMonths) return null;
    if (new Set(links).size !== links.length || links.some((goalId) => !goalIds.has(goalId))) return null;
    const visited = new Set([lesson.id]);
    for (let parentId = lesson.parentLessonId; parentId !== null;) {
      const parent = byId.get(parentId);
      if (!parent || parent.areaCode !== lesson.areaCode || visited.has(parentId)) return null;
      visited.add(parentId);
      parentId = parent.parentLessonId;
    }
  }
  return parsed.data;
}

/** Inputs are validated trees. Existing centre edits win over the master on repeat clones. */
export function cloneMasterTree(master: LessonTree, centre: LessonTree, centreId: string): LessonTree | null {
  const areaCodes = new Set(centre.areas.map(({ code }) => code));
  const bySource = new Map(centre.lessons.map(({ sourceLessonId, id }) => [sourceLessonId, id]));
  const cloneIds = new Map(master.lessons.map(({ id }) => [id, bySource.get(id) ?? JSON.stringify([centreId, id])]));
  return validateLessonTree({
    areas: [...centre.areas, ...master.areas.filter(({ code }) => !areaCodes.has(code))],
    lessons: [
      ...centre.lessons,
      ...master.lessons.filter(({ id }) => !bySource.has(id)).map((lesson) => ({
        ...lesson,
        id: cloneIds.get(lesson.id),
        parentLessonId: lesson.parentLessonId === null ? null : cloneIds.get(lesson.parentLessonId),
        sourceLessonId: lesson.id,
      })),
    ],
  });
}

type Viewer = Parameters<typeof childProgressAccess>[0];
type Access = {
  viewer: Viewer;
  /** Effective global flag from montessoriEnabled, including the curriculum dependency. */
  featureEnabled: boolean;
  centreEnabled: boolean;
  /** A current enrolment for the exact child at the requested centre. */
  enrolledAtCentre?: boolean;
};
type Action = "manage_master" | "enable_centre" | "manage_centre" | "read_child" | "record_progress" | "plan";

export function montessoriAccess(action: Action, access: Access): 200 | 404 {
  const { viewer, featureEnabled, centreEnabled, enrolledAtCentre } = access;
  if (!featureEnabled) return 404;
  if (action === "manage_master") return viewer.role === "admin" ? 200 : 404;
  if (childProgressAccess(viewer) !== 200) return 404;

  const canManage = viewer.role === "owner" || (viewer.role === "manager" && viewer.childrenGrant === "edit");
  if (action === "enable_centre") return canManage ? 200 : 404;
  if (!centreEnabled) return 404;
  if (action === "manage_centre") return canManage ? 200 : 404;
  if (!enrolledAtCentre) return 404;
  if (viewer.role === "parent") return action === "read_child" ? 200 : 404;
  return viewer.role === "staff" || canManage ? 200 : 404;
}

export const LESSON_STAGES = ["cleared", "presented", "practised", "mastered", "needs_more"] as const;
type LessonStage = (typeof LESSON_STAGES)[number];

export function nextLessonStage(current: LessonStage = "cleared"): LessonStage {
  return LESSON_STAGES[(LESSON_STAGES.indexOf(current) + 1) % LESSON_STAGES.length];
}

const progressSchema = z.object({
  centreId: id,
  childId: id,
  bookingId: id,
  lessonId: id,
  clientKey: id,
  stage: z.enum(LESSON_STAGES),
  recordedBy: id,
  recordedAt: z.iso.datetime({ offset: true }),
  sharedWithFamily: z.boolean().default(false),
  note: z.string().optional(),
  observationId: id.optional(),
});
export type LessonProgress = z.output<typeof progressSchema>;

/** Append only. Return null for an invalid batch or a key reused for different data. */
export function recordLessonBatch(history: readonly LessonProgress[], batch: unknown): LessonProgress[] | null {
  const parsed = z.array(progressSchema).safeParse(batch);
  if (!parsed.success) return null;

  const rows = [...history];
  const byKey = new Map(history.map((row) => [row.clientKey, row]));
  for (const row of parsed.data) {
    const previous = byKey.get(row.clientKey);
    if (!previous) {
      rows.push(row);
      byKey.set(row.clientKey, row);
    } else if (Object.keys(progressSchema.shape).some((key) => {
      const field = key as keyof LessonProgress;
      return row[field] !== previous[field];
    })) {
      return null;
    }
  }
  return rows;
}

/** Later append order breaks ties for identical recording times. */
export function latestLessonProgress(history: readonly LessonProgress[]): LessonProgress[] {
  const latest = new Map<string, LessonProgress>();
  for (const row of history) {
    const key = JSON.stringify([row.centreId, row.childId, row.lessonId]);
    const current = latest.get(key);
    if (!current || Date.parse(row.recordedAt) >= Date.parse(current.recordedAt)) latest.set(key, row);
  }
  return [...latest.values()];
}

const planSchema = z.object({
  centreId: id,
  childId: id,
  lessonId: id,
  plannedFor: z.iso.date(),
  createdBy: id,
});
type LessonPlan = z.output<typeof planSchema>;

/** Date is supplied by the caller so planning can use the centre's local calendar. */
export function planNextLesson(existing: readonly LessonPlan[], tree: LessonTree, input: unknown): LessonPlan[] | null {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return null;
  const plan = parsed.data;
  if (!tree.lessons.some(({ id, hidden }) => id === plan.lessonId && !hidden)) return null;
  const alreadyPlanned = existing.some((row) => row.centreId === plan.centreId && row.childId === plan.childId
    && row.lessonId === plan.lessonId && row.plannedFor === plan.plannedFor);
  return alreadyPlanned ? [...existing] : [...existing, plan];
}

export function familyLessonJourney(input: {
  access: Access;
  centreId: string;
  childId: string;
  tree: LessonTree;
  history: readonly LessonProgress[];
  locale: "en" | "fr";
}) {
  const { access, centreId, childId, tree, history, locale } = input;
  if (access.viewer.role !== "parent" || montessoriAccess("read_child", access) !== 200) return null;

  const lessons = new Map(tree.lessons.map((lesson) => [lesson.id, lesson]));
  const shared = history.filter((row) => row.centreId === centreId && row.childId === childId && row.sharedWithFamily);
  const mastered = latestLessonProgress(shared).filter(({ stage }) => stage === "mastered");
  return {
    heading: locale === "fr" ? "Les apprentissages de votre enfant" : "What your child has learned",
    areas: tree.areas.map(({ code, name }) => ({
      name: name[locale],
      masteredCount: mastered.filter(({ lessonId }) => lessons.get(lessonId)?.areaCode === code).length,
    })),
    moments: shared
      .filter(({ stage }) => stage === "mastered")
      .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))
      .flatMap(({ lessonId, recordedAt }) => {
        const lesson = lessons.get(lessonId);
        return lesson ? [{ lesson: lesson.name[locale], recordedAt }] : [];
      })
      .slice(0, 5),
    footer: PROGRESS_REPORT_FOOTER[locale],
  };
}
