import type { AcademyPdEntry } from "./kidease-academy.ts";

const enrolmentStatus = {
  passed: "passed",
  completed: "passed",
  failed: "failed",
  incomplete: "in_progress",
  browsed: "in_progress",
  "not attempted": "assigned",
} as const;

export function scormEnrolmentStatus(status: unknown) {
  if (typeof status !== "string" || !Object.hasOwn(enrolmentStatus, status)) return null;
  return enrolmentStatus[status as keyof typeof enrolmentStatus];
}

export function partnerPdCompletion(
  status: unknown,
  entry: Pick<AcademyPdEntry, "userId" | "title" | "provider" | "hours" | "completedOn" | "daycareIdAtTime">,
): AcademyPdEntry | null {
  if (scormEnrolmentStatus(status) !== "passed") return null;
  return {
    userId: entry.userId,
    title: entry.title,
    provider: entry.provider,
    hours: entry.hours,
    completedOn: entry.completedOn,
    daycareIdAtTime: entry.daycareIdAtTime,
    source: "partner",
    evidenceR2Key: null,
    verifyCode: null,
  };
}

const argumentCounts = {
  LMSInitialize: 1,
  LMSFinish: 1,
  LMSGetValue: 1,
  LMSSetValue: 2,
  LMSCommit: 1,
  LMSGetLastError: 0,
  LMSGetErrorString: 1,
  LMSGetDiagnostic: 1,
} as const;

type ScormMethod = keyof typeof argumentCounts;

export function validateScormMessage(
  event: Pick<MessageEvent<unknown>, "origin" | "source" | "data">,
  allowedOrigins: ReadonlySet<string>,
  expectedSource: WindowProxy,
): { method: ScormMethod; args: string[] } | null {
  // A sandboxed frame can have the opaque origin "null". Always pin the source.
  if (!event.source || event.source !== expectedSource || !allowedOrigins.has(event.origin)) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || !("method" in data) || !("args" in data) ||
      Object.keys(data).length !== 2 || !Object.hasOwn(data, "method") || !Object.hasOwn(data, "args")) return null;
  if (typeof data.method !== "string" || !Object.hasOwn(argumentCounts, data.method)) return null;
  const method = data.method as ScormMethod;
  if (!Array.isArray(data.args) || data.args.length !== argumentCounts[method]) return null;
  const args = Array.from(data.args);
  if (!args.every((arg): arg is string => typeof arg === "string")) return null;
  return { method, args };
}

export function canLaunchPartnerCourse(
  enabled: boolean,
  partner: { dpa_signed_on: string | null },
  consented: boolean,
): boolean {
  return enabled && Boolean(partner.dpa_signed_on?.trim()) && consented;
}
