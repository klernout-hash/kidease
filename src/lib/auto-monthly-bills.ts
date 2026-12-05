/**
 * Pure rules for the monthly bills job. No database, no Stripe, no env reads
 * except through the arguments, so they run in tests and on any runtime.
 * The job itself is src/lib/server/auto-bills.ts.
 */
import { provinceTimeZone } from "@/lib/notification-routing";

export const AUTO_BILLS_FLAG = "FEATURE_AUTO_MONTHLY_BILLS";
export const AUTO_BILLS_LIVE_FLAG = "FEATURE_AUTO_MONTHLY_BILLS_LIVE";
export const AUTO_BILLS_ALLOWLIST_ENV = "AUTO_BILLS_ONLY_DAYCARE_IDS";
/** The only creator id the job writes, so staff can tell these bills apart. */
export const AUTO_BILLS_CREATED_BY = "system:auto-bills";
/** Every centre bills on the 1st (centre local time) until a per-centre day exists. */
export const AUTO_BILL_DAY = 1;
/** The bill's due date is the bill day plus this many days. */
export const AUTO_BILL_DUE_DAYS = 7;
/** Bills created in one run. The rest wait for the next daily run. */
export const AUTO_BILLS_MAX_PER_RUN = 200;

export type AutoBillsMode = "off" | "dry-run" | "live";

export function autoBillsMode(enabled: boolean, live: boolean): AutoBillsMode {
  if (!enabled) return "off";
  return live ? "live" : "dry-run";
}

/** null = nobody allowed. "all" = the explicit * token. Otherwise the exact centre ids. */
export type AutoBillsAllowlist = null | "all" | ReadonlySet<string>;

export function parseAutoBillsAllowlist(raw: string | null | undefined): AutoBillsAllowlist {
  const parts = String(raw ?? "")
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  if (parts.includes("*")) return "all";
  return new Set(parts);
}

export function allowlistLets(list: AutoBillsAllowlist, daycareId: string): boolean {
  if (!list) return false;
  if (list === "all") return true;
  return list.has(daycareId);
}

export type LocalDate = { year: number; month: number; day: number; ymd: string; period: string };

/** The calendar date in an IANA time zone. */
export function localDateIn(now: Date, timeZone: string): LocalDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const mm = String(month).padStart(2, "0");
  return {
    year,
    month,
    day,
    ymd: `${year}-${mm}-${String(day).padStart(2, "0")}`,
    period: `${year}-${mm}`,
  };
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d! + days));
  return date.toISOString().slice(0, 10);
}

export type BillingWindow = {
  timeZone: string;
  /** YYYY-MM in the centre's own time zone. */
  period: string;
  /** Today in the centre's own time zone. */
  today: string;
  /** True once the centre's local date has reached the bill day of this period. */
  due: boolean;
  /** Bill day plus AUTO_BILL_DUE_DAYS, as YYYY-MM-DD. */
  dueAt: string;
};

/** Which month a centre is billing right now, and whether its bill day has come. Uses the centre's province for the zone. */
export function billingWindow(
  now: Date,
  province: string | null | undefined,
  billDay = AUTO_BILL_DAY,
): BillingWindow {
  const timeZone = provinceTimeZone(province);
  const local = localDateIn(now, timeZone);
  const day = Math.min(28, Math.max(1, Math.round(billDay) || AUTO_BILL_DAY));
  const billDate = `${local.period}-${String(day).padStart(2, "0")}`;
  return {
    timeZone,
    period: local.period,
    today: local.ymd,
    due: local.day >= day,
    dueAt: addDaysYmd(billDate, AUTO_BILL_DUE_DAYS),
  };
}

export const MONTH_NAMES = {
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  fr: [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
  ],
} as const;

export function monthName(period: string, locale: "en" | "fr" = "en"): string {
  const month = Number(period.split("-")[1]);
  return MONTH_NAMES[locale][month - 1] ?? period;
}

export type SkipReason =
  "not_allowed" | "not_due" | "already_billed" | "open_withdrawal" | "duplicate" | "limit";

export type CentreRunSummary = {
  daycareId: string;
  daycareName: string;
  period: string;
  created: number;
  sent: number;
  skipped: number;
  failed: { bookingId: string; reason: string }[];
};

/** The one-line note a centre sees. Short, plain words, CA$ wording only where an amount appears. */
export function centreSummaryText(
  summary: Pick<CentreRunSummary, "period" | "sent" | "failed">,
  locale: "en" | "fr" = "en",
): string {
  const month = monthName(summary.period, locale);
  const failed = summary.failed.length;
  if (locale === "fr") {
    const base = `${summary.sent} facture${summary.sent === 1 ? "" : "s"} envoyée${summary.sent === 1 ? "" : "s"} pour ${month}`;
    return failed ? `${base}, ${failed} à vérifier` : base;
  }
  const base = `${summary.sent} bill${summary.sent === 1 ? "" : "s"} sent for ${month}`;
  return failed ? `${base}, ${failed} need${failed === 1 ? "s" : ""} a look` : base;
}
