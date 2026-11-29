import { z } from "zod";
import { napLogLine } from "./daily-care.ts";

export const SLEEP_POLICY_COPY = {
  en: "Your centre's written policy sets this.",
  fr: "La politique écrite de votre centre fixe ce délai.",
};
export const REPOSITION_COPY = { en: "Reposition to back", fr: "Remettez l’enfant sur le dos" };

const timestamp = z.iso.datetime({ offset: true });
const identifier = z.string().trim().min(1);
const policySchema = z.object({
  interval_minutes: z.number().int().min(5).max(30),
  confirmed_by: identifier,
  confirmed_at: timestamp,
  share_details_with_parents: z.boolean().default(false),
});

export function validateSleepPolicy(input: unknown) {
  return policySchema.safeParse(input);
}

type SleepPolicy = z.infer<typeof policySchema>;
type SleepSchedule = { session_id: string; started_at: string; interval_minutes: SleepPolicy["interval_minutes"] };
type FinishedNap = SleepSchedule & { ended_at: string };

export function startNapSchedule(sessionId: string, policy: unknown, serverNowMs: number): SleepSchedule | null {
  const validated = validateSleepPolicy(policy);
  if (!validated.success || Date.parse(validated.data.confirmed_at) > serverNowMs) return null;
  return {
    session_id: sessionId,
    started_at: new Date(serverNowMs).toISOString(),
    interval_minutes: validated.data.interval_minutes,
  };
}

export function sleepTimer(schedule: SleepSchedule, serverNowMs: number, lastCheckedAt = schedule.started_at) {
  const dueAtMs = Date.parse(lastCheckedAt) + schedule.interval_minutes * 60_000;
  const remainingMs = dueAtMs - serverNowMs;
  return {
    dueAtMs,
    state: remainingMs <= 0 ? "red" : remainingMs <= 60_000 ? "amber" : "ok",
    late_by_seconds: Math.max(0, Math.ceil(-remainingMs / 1_000)),
  } as const;
}

const staffCheckSchema = z.object({
  source: z.literal("staff"),
  session_id: identifier,
  client_ts: timestamp,
  offline_queued: z.boolean().default(false),
  breathing_ok: z.boolean(),
  position: z.enum(["back", "side", "stomach"]),
  observations: z.array(z.string().trim().min(1).max(200)).min(1).max(10),
  note: z.string().trim().max(500),
}).strict();

export type StaffSleepCheckInput = z.input<typeof staffCheckSchema>;
export type StaffSleepCheck = z.output<typeof staffCheckSchema> & {
  checked_at: string;
  checked_by: string;
  late_by_seconds: number;
};

/** Replay keeps the original tap time. Staff identity and receipt time come from the server. */
export function replaySleepCheck(input: StaffSleepCheckInput): StaffSleepCheckInput {
  return { ...input, offline_queued: true };
}

export function logSleepCheck(
  input: StaffSleepCheckInput,
  context: {
    schedule: SleepSchedule;
    access: { role: SleepRole; sameCentre: boolean; childrenEdit?: boolean };
    staffId: string;
    ageMonths: number;
    serverNowMs: number;
    lastCheckedAt?: string;
  },
): { check: StaffSleepCheck; prompt: typeof REPOSITION_COPY | null } | null {
  const { role, sameCentre, childrenEdit } = context.access;
  if (logSleepCheckAccess(role, sameCentre, childrenEdit) === 404) return null;
  const parsed = staffCheckSchema.safeParse(input);
  if (!parsed.success || parsed.data.session_id !== context.schedule.session_id) return null;
  const timer = sleepTimer(context.schedule, context.serverNowMs, context.lastCheckedAt);
  return {
    check: {
      ...parsed.data,
      checked_at: new Date(context.serverNowMs).toISOString(),
      checked_by: context.staffId,
      late_by_seconds: timer.late_by_seconds,
    },
    prompt: context.ageMonths < 12 && parsed.data.position === "stomach" ? REPOSITION_COPY : null,
  };
}

/** Only the recorded tap time of a queued check can help explain a coverage gap.
 * Server receipt time independently determines lateness. */
export function sleepCheckGaps(nap: FinishedNap, checks: readonly StaffSleepCheck[]) {
  const start = Date.parse(nap.started_at);
  const end = Date.parse(nap.ended_at);
  const intervalMs = nap.interval_minutes * 60_000;
  const times = checks
    .filter((check) => check.session_id === nap.session_id)
    .map((check) => {
      const received = Date.parse(check.checked_at);
      const tapped = check.offline_queued ? Date.parse(check.client_ts) : received;
      return tapped <= received ? tapped : received;
    })
    .filter((time) => time >= start && time <= end)
    .sort((a, b) => a - b);

  let previous = start;
  const gaps: { firstDueAtMs: number; missedIntervals: number }[] = [];
  for (const time of [...times, end]) {
    const missedIntervals = Math.ceil((time - previous) / intervalMs) - 1;
    if (missedIntervals > 0) gaps.push({ firstDueAtMs: previous + intervalMs, missedIntervals });
    previous = time;
  }
  return gaps;
}

export function endNapJournalLine(nap: FinishedNap, locale?: string): string {
  const minutes = Math.floor((Date.parse(nap.ended_at) - Date.parse(nap.started_at)) / 60_000);
  return napLogLine({ state: "rested", minutes: Math.max(0, Math.min(240, minutes)), locale });
}

type SleepRole = "guest" | "unenrolled" | "enrolled" | "staff" | "owner" | "manager" | "gov" | "admin";

/** Access inputs are derived from authenticated centre membership and booking records. */
export function logSleepCheckAccess(role: SleepRole, sameCentre: boolean, childrenEdit = false): 200 | 404 {
  return sameCentre && (role === "owner" || role === "staff" || (role === "manager" && childrenEdit)) ? 200 : 404;
}

export function parentNapSummaryAccess(role: SleepRole, ownChild: boolean): 200 | 404 {
  return role === "enrolled" && ownChild ? 200 : 404;
}

export function parentNapSummary(
  access: { role: SleepRole; ownChild: boolean },
  nap: FinishedNap,
  checks: readonly StaffSleepCheck[],
  shareDetails = false,
  locale: "en" | "fr" = "en",
) {
  if (parentNapSummaryAccess(access.role, access.ownChild) === 404) return null;
  const sessionChecks = checks.filter((check) => check.session_id === nap.session_id);
  const someLate = sessionChecks.some((check) => check.late_by_seconds > 0) || sleepCheckGaps(nap, sessionChecks).length > 0;
  const minutes = nap.interval_minutes;
  const status = locale === "fr"
    ? someLate ? "Certaines vérifications étaient en retard." : "Toutes les vérifications étaient à temps."
    : someLate ? "Some checks were late." : "All checks were on time.";
  const cadence = locale === "fr" ? `Vérifications prévues toutes les ${minutes} min.` : `Checks due every ${minutes} min.`;
  const checked = locale === "fr" ? `Vérifié toutes les ${minutes} min.` : `Checked every ${minutes} min.`;
  const summary = sessionChecks.length || someLate
    ? `${someLate ? cadence : checked} ${status}`
    : locale === "fr" ? "Aucune vérification consignée." : "No checks logged.";
  return {
    started_at: nap.started_at,
    ended_at: nap.ended_at,
    summary,
    ...(shareDetails && { details: sessionChecks.map(({ position, observations, note }) => ({ position, observations, note })) }),
  };
}

export const SLEEP_EXPORT_HEADERS = {
  en: ["Date", "Child", "Nap start", "Nap end", "Check time", "Staff name", "Observation", "Late"],
  fr: ["Date", "Enfant", "Début de la sieste", "Fin de la sieste", "Heure de vérification", "Nom du membre du personnel", "Observation", "En retard"],
} as const;

export function sleepExportRows(
  access: { role: SleepRole; sameCentre: boolean },
  nap: FinishedNap & { date: string; childName: string },
  checks: readonly (StaffSleepCheck & { staffName: string })[],
  locale: "en" | "fr" = "en",
): readonly (readonly string[])[] | null {
  if (access.role !== "owner" || !access.sameCentre) return null;
  const napCells = [nap.date, nap.childName, nap.started_at, nap.ended_at];
  const rows = checks.filter((check) => check.session_id === nap.session_id).map((check) => [
    ...napCells, check.checked_at, check.staffName,
    [...check.observations, check.note].filter(Boolean).join(" · "),
    check.late_by_seconds > 0 ? (locale === "fr" ? "Oui" : "Yes") : (locale === "fr" ? "Non" : "No"),
  ]);
  return [SLEEP_EXPORT_HEADERS[locale], ...(rows.length ? rows : [[...napCells, "", "", "", ""]])];
}
