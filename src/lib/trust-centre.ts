import { z } from "zod";

type Locale = "en" | "fr";

export const CERTIFICATION_EMPTY_COPY = {
  en: "KidEase does not hold a security certification yet.",
  fr: "KidEase ne détient pas encore de certification de sécurité.",
} as const;

type AuditReport = {
  framework: "SOC2_T1" | "SOC2_T2" | "ISO27001";
  auditor_firm: string;
  period_end: string;
  report_r2_key: string | null;
  verified_by_admin_at: string | null;
};

const calendarDate = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });

function utcDateYearsEarlier(now: Date, years: number) {
  const cutoff = new Date(now);
  const month = cutoff.getUTCMonth();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  if (cutoff.getUTCMonth() !== month) cutoff.setUTCDate(0);
  return cutoff.toISOString().slice(0, 10);
}

export function certificationClaims(rows: readonly AuditReport[], now: Date) {
  if (!Number.isFinite(now.getTime())) return [];
  const today = now.toISOString().slice(0, 10);
  const cutoff = utcDateYearsEarlier(now, 1);

  return rows.flatMap(
    ({ framework, auditor_firm, period_end, report_r2_key, verified_by_admin_at }) => {
      if (!report_r2_key?.trim() || !timestamp.safeParse(verified_by_admin_at).success) return [];
      if (!calendarDate.safeParse(period_end).success || period_end < cutoff || period_end > today)
        return [];
      return [{ framework, auditor_firm, period_end }];
    },
  );
}

type PublicRegion = { public: boolean; region: string };

const REGION_COPY = {
  en: { outside: "Some services run outside Canada. See the list.", unknown: "Not yet confirmed" },
  fr: {
    outside: "Certains services fonctionnent hors du Canada. Voir la liste.",
    unknown: "Pas encore confirmé",
  },
} as const;

export function publicTrustRows<T extends { public: boolean }>(rows: readonly T[]) {
  return rows.filter((row) => row.public === true);
}

export function regionSummary(rows: readonly PublicRegion[], locale: Locale) {
  const published = publicTrustRows(rows);
  return published.length > 0 && published.every((row) => row.region === "CA")
    ? "Canada"
    : REGION_COPY[locale].outside;
}

export function regionLabel(region: string, locale: Locale) {
  return region === "unknown" ? REGION_COPY[locale].unknown : region;
}

export const CONTROL_STATUS_LABELS = {
  in_place: { en: "In place", fr: "En place" },
  in_progress: { en: "In progress", fr: "En cours" },
  planned: { en: "Planned", fr: "Prévu" },
} as const;

export function canRequestSecurityPack(input: {
  signedIn: boolean;
  role?: string | null;
  ndaAccepted: boolean;
}) {
  return (
    input.signedIn === true &&
    input.ndaAccepted === true &&
    (input.role === "owner" || input.role === "government")
  );
}

export const SECURITY_PACK_EXPIRY_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type SecurityPackState =
  | { status: "pending" | "denied"; expires_at: null }
  | { status: "approved" | "expired"; expires_at: string };

export function transitionSecurityPack(
  current: SecurityPackState,
  next: "approved" | "denied" | "expired",
  now: Date,
): SecurityPackState | null {
  if (!Number.isFinite(now.getTime())) return null;
  if (current.status === "pending" && next === "approved") {
    return {
      status: next,
      expires_at: new Date(now.getTime() + SECURITY_PACK_EXPIRY_DAYS * DAY_MS).toISOString(),
    };
  }
  if (current.status === "pending" && next === "denied") return { status: next, expires_at: null };
  if (
    current.status === "approved" &&
    next === "expired" &&
    Date.parse(current.expires_at) <= now.getTime()
  ) {
    return { status: next, expires_at: current.expires_at };
  }
  return null;
}

/** Accepts the effective role from the existing server auth policy. */
export function adminSecurityTrackerStatus(effectiveRole: string | null | undefined): 200 | 404 {
  return effectiveRole === "admin" ? 200 : 404;
}

export function securityReadiness(items: readonly { status: string }[], locale: Locale) {
  const done = items.filter((item) => item.status === "done").length;
  const total = items.length;
  return {
    label: locale === "fr" ? "Préparation" : "Readiness",
    done,
    total,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

export const QUEBEC_INCIDENT_RETENTION_DEFAULT = { years: 5, status: "placeholder" } as const;

/** The caller supplies an Admin-confirmed override when available. */
export function suggestedIncidentRetainUntil(
  discoveredAt: string,
  years: number = QUEBEC_INCIDENT_RETENTION_DEFAULT.years,
) {
  if (!calendarDate.safeParse(discoveredAt).success || !Number.isInteger(years) || years < 1)
    return null;
  const found = new Date(discoveredAt);
  if (found.getUTCFullYear() + years > 9999) return null;
  return utcDateYearsEarlier(found, -years);
}

const incidentText = z.string().trim().min(1);
const incidentNotice = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("notified"), date: calendarDate }),
  z.object({ status: z.literal("not_required"), reason: incidentText }),
]);

export const incidentRegisterRowSchema = z
  .object({
    discovered_at: calendarDate,
    nature: incidentText,
    personal_information_involved: z.array(incidentText).min(1),
    people_affected: z.union([z.number().int().nonnegative(), incidentText, z.null()]),
    serious_injury_risk: z.boolean().nullable(),
    cai_notice: incidentNotice,
    opc_notice: incidentNotice,
    measures: incidentText,
    retain_until: calendarDate,
  })
  .refine((row) => row.retain_until >= row.discovered_at, {
    path: ["retain_until"],
    message: "Retention date must be on or after the date found.",
  });
