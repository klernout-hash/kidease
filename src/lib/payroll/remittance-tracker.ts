import {
  deadlineTone,
  deliverPayrollNotice,
  nextWeekday,
  planDeadlineNotices,
  type Deadline,
} from "./deadlines.ts";
import { formatCad } from "./money.ts";
import { buildMonth, type BucketCode } from "./remittance.ts";

export const remittanceHolidayNote = {
  en: "Check CRA's date if it falls on a holiday",
  fr: "Vérifiez la date auprès de l’ARC si elle tombe un jour férié",
};

const rqBuckets = new Set<BucketCode>(["qpp", "qpip", "provincial"]);
const salesTaxBuckets = new Set<BucketCode>(["gst", "pst"]);

export type RemittanceTrackerRow = {
  daycareId: string;
  agency: "CRA" | "RQ";
  periodKey: string;
  dueOn: string | null;
  buckets: ReturnType<typeof buildMonth>["buckets"];
  amountCents: number;
  amountLabel: string;
  dateNote: string;
  status: "unpaid" | "paid";
  paidOn: string | null;
  confirmation: string | null;
};

type TrackerInput = Parameters<typeof buildMonth>[0] & {
  daycareId: string;
  province: string;
  locale: "en" | "fr";
};

/** The caller supplies amounts for the complete remittance window. */
export function buildRemittanceRows(input: TrackerInput): RemittanceTrackerRow[] {
  const { due, buckets } = buildMonth(input);
  const month = input.periodEnd.slice(0, 7);
  const quarter = Math.ceil(Number(month.slice(5)) / 3);
  const periodKey = input.remitter === "quarterly"
    ? `${month.slice(0, 4)}-Q${quarter}`
    : input.remitter === "accelerated1" || input.remitter === "accelerated2"
      ? input.periodEnd
      : month;
  const quebec = input.province === "QC";
  const agencies = quebec ? (["CRA", "RQ"] as const) : (["CRA"] as const);
  return agencies.map((agency) => {
    const items = buckets.filter(({ code }) =>
      !salesTaxBuckets.has(code) && ((quebec && rqBuckets.has(code)) === (agency === "RQ")),
    );
    const amountCents = items.reduce((total, bucket) => total + bucket.owedCents, 0);
    return {
      daycareId: input.daycareId,
      agency,
      periodKey,
      dueOn: agency === "CRA" && due.date ? nextWeekday(due.date) : null,
      buckets: items,
      amountCents,
      amountLabel: formatCad(amountCents, input.locale),
      dateNote: agency === "CRA" ? remittanceHolidayNote[input.locale] : input.locale === "fr"
        ? "Vérifiez la date auprès de Revenu Québec."
        : "Check the due date with Revenu Québec.",
      status: "unpaid",
      paidOn: null,
      confirmation: null,
    };
  });
}

/** A retry preserves the original payment record. */
export function markRemittancePaid(
  row: RemittanceTrackerRow,
  payment: { paidOn: string; confirmation: string },
): RemittanceTrackerRow {
  if (row.status === "paid") return row;
  const date = new Date(`${payment.paidOn}T00:00:00Z`);
  const confirmation = payment.confirmation.trim();
  if (!confirmation || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== payment.paidOn) {
    return row;
  }
  return { ...row, status: "paid", paidOn: payment.paidOn, confirmation };
}

type NoticeInput = Omit<Parameters<typeof planDeadlineNotices>[0],
  "deadlines" | "live" | "pushArmed" | "smsArmed" | "isPlatformAdmin">;

export function planRemittanceNotices(rows: readonly RemittanceTrackerRow[], input: NoticeInput) {
  const deadlines = rows.filter((row) => row.amountCents > 0 && row.dueOn).map((row): Deadline => {
    const done = row.status === "paid";
    return {
      id: `${row.daycareId}:remittance:${row.agency}:${row.periodKey}`,
      daycareId: row.daycareId,
      kind: "remittance",
      due: row.dueOn,
      done,
      tone: deadlineTone({ due: row.dueOn, today: input.today, done }),
      titleEn: `Payroll remittance due to ${row.agency === "CRA" ? "the CRA" : "Revenu Québec"}`,
      titleFr: `Versement des retenues à ${row.agency === "CRA" ? "l’ARC" : "Revenu Québec"}`,
      citation: row.dateNote,
      verified: Boolean(row.dueOn),
    };
  });
  return planDeadlineNotices({ ...input, deadlines, live: false, pushArmed: false, smsArmed: false })
    .filter((plan) => plan.channels.includes("in_app"))
    .map((plan) => ({
      plan,
      delivery: deliverPayrollNotice(plan, { alerts: input.payrollAlerts, live: false }),
    }));
}
