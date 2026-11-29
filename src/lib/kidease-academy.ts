import type { PdEntry } from "./centre-tools.ts";
import { PROVINCE_CODES, type ProvinceCode, type RuleStatus } from "./curriculum/pack.ts";
import type { StaffLevel } from "./staff-permissions.ts";

export const DEFAULT_ACADEMY_PASS_PCT = 80;

export const ACADEMY_COPY = {
  en: {
    certificate: "Certificate of completion. KidEase Academy.",
    checkRegulator: "Your regulator decides what counts. Check with them.",
  },
  fr: {
    certificate: "Attestation de réussite. KidEase Academy.",
    checkRegulator: "Votre organisme de réglementation décide quelles activités sont reconnues. Consultez-le.",
  },
} as const;

type QuizQuestion = {
  id: string;
  prompt: string;
  options: readonly { id: string; label: string }[];
  answerId: string;
};

type AcademyQuiz = {
  passPct?: number | null;
  questions: readonly QuizQuestion[];
};

export function gradeQuiz(quiz: AcademyQuiz, responses: Readonly<Record<string, string>>) {
  const matches = quiz.questions.filter(
    ({ id, answerId }) => Object.hasOwn(responses, id) && responses[id] === answerId,
  ).length;
  const score = quiz.questions.length ? (100 * matches) / quiz.questions.length : 0;
  return {
    score,
    passed: quiz.questions.length > 0 && score >= (quiz.passPct ?? DEFAULT_ACADEMY_PASS_PCT),
  };
}

type AcademyCourse = AcademyQuiz & {
  slug: string;
  titleEn: string;
  titleFr: string;
  minutes: number;
  pdHours: number;
  languages: readonly string[];
};

/** Learner projection. Construct every object explicitly at the public boundary. */
export function serializePublicCourse(course: AcademyCourse) {
  return {
    slug: course.slug,
    titleEn: course.titleEn,
    titleFr: course.titleFr,
    minutes: course.minutes,
    pdHours: course.pdHours,
    languages: [...course.languages],
    questions: course.questions.map(({ id, prompt, options }) => ({
      id,
      prompt,
      options: options.map(({ id, label }) => ({ id, label })),
    })),
  };
}

export function verifyCertificatePublic({ firstName, course, date }: {
  firstName: string;
  course: string;
  date: string;
}): { initial: string; course: string; date: string } {
  const [initial = ""] = firstName.trim().normalize("NFC");
  return { initial, course, date };
}

export type PdRule = {
  province: ProvinceCode;
  status: RuleStatus;
  cycleMonths: number | null;
  requiredHours: number | null;
  noteEn: string | null;
  noteFr: string | null;
  sourceUrl: string | null;
};

export const ACADEMY_PD_RULES: readonly Readonly<PdRule>[] = PROVINCE_CODES.map((province) => ({
  province,
  status: "placeholder",
  cycleMonths: null,
  requiredHours: null,
  noteEn: null,
  noteFr: null,
  sourceUrl: null,
}));

export type AcademyPdEntry = {
  userId: string;
  title: string;
  provider: string;
  hours: number;
  completedOn: string;
  evidenceR2Key: string | null;
  source: "academy" | "partner" | "external" | "import";
  verifyCode: string | null;
  daycareIdAtTime: string | null;
};

export function academyPdSummary(
  rows: readonly AcademyPdEntry[],
  userId: string,
  rule: PdRule,
  locale: keyof typeof ACADEMY_COPY,
  asOf: Date,
) {
  const end = asOf.toISOString().slice(0, 10);
  let start: string | null = null;
  if (rule.cycleMonths != null && Number.isInteger(rule.cycleMonths) && rule.cycleMonths > 0) {
    const boundary = new Date(asOf);
    // Clamp to the last day of the target month when the current day does not exist there.
    const day = boundary.getUTCDate();
    boundary.setUTCMonth(boundary.getUTCMonth() - rule.cycleMonths + 1, 0);
    boundary.setUTCDate(Math.min(day, boundary.getUTCDate()));
    start = boundary.toISOString().slice(0, 10);
  }
  const hours = rows.reduce((total, row) => {
    if (row.userId !== userId || row.completedOn > end || (start && row.completedOn < start)) return total;
    return total + (Number.isFinite(row.hours) ? Math.max(0, row.hours) : 0);
  }, 0);
  const confirmed = rule.status === "confirmed";
  const note = locale === "fr" ? rule.noteFr : rule.noteEn;
  return {
    hours: Math.round(hours * 100) / 100,
    requiredHours: confirmed ? rule.requiredHours : null,
    note: (confirmed && note) || ACADEMY_COPY[locale].checkRegulator,
    sourceUrl: rule.sourceUrl,
  };
}

/** The caller supplies a verified staff selection within one centre. */
export function mapLegacyPdEntries(
  rows: readonly PdEntry[],
  { staffName, userId, daycareId }: { staffName: string; userId: string; daycareId: string },
): AcademyPdEntry[] {
  return rows.filter((row) => row.staffName === staffName).map((row) => ({
    userId,
    title: row.course,
    provider: row.provider,
    hours: row.hours,
    completedOn: row.date,
    source: "import",
    daycareIdAtTime: daycareId,
    evidenceR2Key: null,
    verifyCode: null,
  }));
}

type AcademyRole = "guest" | "unenrolled" | "enrolled" | "staff" | "owner" | "manager" | "gov" | "admin";

export function academyCatalogStatus(_role: AcademyRole): 200 {
  return 200;
}

export function academyLearnStatus(role: AcademyRole): 200 | 404 {
  return role === "staff" || role === "owner" || role === "manager" || role === "admin" ? 200 : 404;
}

export function teamTrainingGridStatus(role: AcademyRole, schedule: StaffLevel = "none"): 200 | 403 | 404 {
  if (role === "owner" || (role === "manager" && schedule !== "none")) return 200;
  return role === "staff" || role === "manager" ? 403 : 404;
}

export function canAssignAcademyCourses(
  role: AcademyRole,
  { schedule = "none", allowManagers = false }: { schedule?: StaffLevel; allowManagers?: boolean } = {},
): boolean {
  return role === "owner" || (role === "manager" && schedule === "edit" && allowManagers);
}
