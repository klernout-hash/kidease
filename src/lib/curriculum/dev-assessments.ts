import { suppressCount } from "../gov/k-anonymity.ts";
import { ENROLLED_BOOKING_STATUSES } from "../review-gate.ts";
import type { StaffLevel } from "../staff-permissions.ts";
import { frameworkFor, goalsFor, planLanguage, type ProvinceCode } from "./pack.ts";

// The final scale label is pending Kyle's decision. Legacy OBS_LEVELS stays independent.
export const ASSESSMENT_LEVEL_LABELS = {
  emerging: { en: "Emerging", fr: "Émergent" },
  developing: { en: "Developing", fr: "En développement" },
  established: { en: "Established", fr: "Établi" },
} as const;

export const PROGRESS_REPORT_FOOTER = {
  en: "Educator observations. Not a medical or developmental assessment.",
  fr: "Observations de l'éducatrice. Ce n'est pas une évaluation médicale ou du développement.",
} as const;

export function assessmentCurriculum(province: ProvinceCode, locale: string) {
  return {
    framework: frameworkFor(province),
    // The pack already uses GOAL_THEMES, with KidEase wording and an official source link.
    goals: goalsFor(province),
    language: planLanguage(province, locale),
  };
}

type GoalTag = { goalId: string; level: keyof typeof ASSESSMENT_LEVEL_LABELS };
type AssessmentObservation = {
  childId: string;
  body: string;
  tags: readonly GoalTag[];
  visibility: "staff" | "family";
  observedAt: string;
};

function observationTime(value: unknown): number {
  if (typeof value !== "string") return NaN;
  if (!/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return NaN;
  const date = value.slice(0, 10);
  const midnight = new Date(date);
  if (!Number.isFinite(+midnight) || midnight.toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(value);
}

export function cleanAssessmentObservation(input: unknown, province: ProvinceCode): AssessmentObservation | null {
  if (!input || typeof input !== "object") return null;
  const { childId, body, tags, visibility, observedAt } = input as Record<string, unknown>;
  if (typeof childId !== "string" || !childId.trim()) return null;
  const text = typeof body === "string" ? body.trim() : "";
  if (!text || [...text].length > 2000) return null;
  if (visibility !== "staff" && visibility !== "family") return null;
  if (typeof observedAt !== "string" || !Number.isFinite(observationTime(observedAt))) return null;
  if (!Array.isArray(tags) || tags.length < 1 || tags.length > 3) return null;

  const allowed = new Set(goalsFor(province).map((goal) => goal.id));
  const cleaned: GoalTag[] = [];
  for (const tag of tags) {
    if (!tag || typeof tag !== "object") return null;
    const { goalId, level } = tag as Record<string, unknown>;
    if (typeof goalId !== "string" || !allowed.delete(goalId)) return null;
    if (typeof level !== "string" || !Object.hasOwn(ASSESSMENT_LEVEL_LABELS, level)) return null;
    cleaned.push({ goalId, level: level as GoalTag["level"] });
  }
  return { childId: childId.trim(), body: text, tags: cleaned, visibility, observedAt };
}

export type ProgressPeriod = { label: string; startsAt: string; endsBefore: string };
type ProgressStatus = "draft" | "approved" | "published";
type ProgressNote = Pick<AssessmentObservation, "body" | "observedAt" | "visibility"> & Pick<GoalTag, "level">;
type ProgressGroup = { goalId: string; notes: readonly ProgressNote[] };

function familyProgressGroups(groups: readonly ProgressGroup[]) {
  return groups.flatMap(({ goalId, notes }) => {
    const shared = notes
      .filter(({ visibility }) => visibility === "family")
      .map(({ body, observedAt, level }) => ({ body, observedAt, level }));
    return shared.length ? [{ goalId, notes: shared }] : [];
  });
}

/** Observations must already be scoped to the centre. The period is start-inclusive, end-exclusive. */
export function assembleProgressDraft(childId: string, period: ProgressPeriod, observations: readonly AssessmentObservation[]) {
  const start = observationTime(period.startsAt);
  const end = observationTime(period.endsBefore);
  if (!(start < end) || !period.label.trim() || !childId.trim()) return null;

  const byGoal = new Map<string, ProgressNote[]>();
  for (const { childId: observedChild, observedAt, body, tags, visibility } of observations) {
    const time = observationTime(observedAt);
    if (observedChild !== childId || !(time >= start && time < end)) continue;
    for (const { goalId, level } of tags) {
      const notes = byGoal.get(goalId) ?? [];
      notes.push({ body, observedAt, level, visibility });
      byGoal.set(goalId, notes);
    }
  }

  const groups = Array.from(byGoal, ([goalId, notes]) => ({ goalId, notes }));
  return { childId, status: "draft" as const, period, groups, familyGroups: familyProgressGroups(groups), footer: PROGRESS_REPORT_FOOTER };
}

/** Facts supplied by the caller for the exact child and centre being requested. */
type ProgressViewer =
  | { role: "guest" | "gov" | "admin" }
  | { role: "parent"; ownsChild: boolean; bookingStatus: string | null }
  | { role: "staff" | "owner"; ownCentre: boolean }
  | { role: "manager"; ownCentre: boolean; childrenGrant: StaffLevel };

export function childProgressAccess(viewer: ProgressViewer): 200 | 404 {
  switch (viewer.role) {
    case "parent":
      return viewer.ownsChild && ENROLLED_BOOKING_STATUSES.some((status) => status === viewer.bookingStatus) ? 200 : 404;
    case "staff":
    case "owner":
    case "manager":
      return viewer.ownCentre ? 200 : 404;
    default:
      return 404;
  }
}

export function canTransitionProgress(from: ProgressStatus, to: ProgressStatus, viewer: ProgressViewer): boolean {
  if (childProgressAccess(viewer) !== 200) return false;
  if (viewer.role !== "owner" && !(viewer.role === "manager" && viewer.childrenGrant === "edit")) return false;
  return (from === "draft" && to === "approved") || (from === "approved" && to === "published");
}

/** The report and observations must already be scoped to the requested centre. */
export function parentProgressPayload(input: {
  viewer: ProgressViewer;
  childId: string;
  mode: "off" | "draft" | "live";
  reports: readonly { childId: string; status: ProgressStatus; period: ProgressPeriod; groups: readonly ProgressGroup[] }[];
  observations: readonly AssessmentObservation[];
}) {
  if (input.viewer.role !== "parent" || childProgressAccess(input.viewer) !== 200 || input.mode !== "live") return null;

  return {
    reports: input.reports
      .filter(({ childId, status }) => childId === input.childId && status === "published")
      .map(({ period: { label, startsAt, endsBefore }, groups }) => ({
        period: { label, startsAt, endsBefore },
        groups: familyProgressGroups(groups),
        footer: PROGRESS_REPORT_FOOTER,
      })),
    observations: input.observations
      .filter(({ childId, visibility }) => childId === input.childId && visibility === "family")
      .map(({ body, observedAt, tags }) => ({
        body,
        observedAt,
        tags: tags.map(({ goalId, level }) => ({ goalId, level })),
      })),
  };
}

export function governmentProgressCentreCount(centreIds: readonly string[]): number | null {
  return suppressCount(new Set(centreIds).size);
}
