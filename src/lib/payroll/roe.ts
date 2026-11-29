import { roeDueDate } from "./deadlines.ts";
import { ROE_STEPS_EN, ROE_STEPS_FR } from "./employee-forms.ts";
import type { ApprovedStub } from "./stubs.ts";

export const roeSchemaValidated = false;
export const roeBanner = {
  en: "KidEase does not file. Upload to ROE Web.",
  fr: "KidEase ne soumet pas le relevé. Téléversez-le dans RE Web.",
};
export const roeSchemaBanner = {
  en: "Schema not validated. Check before filing.",
  fr: "Schéma non validé. Vérifiez avant de soumettre le relevé.",
};

type RoeStub = Pick<ApprovedStub, "periodId" | "periodStart" | "periodEnd" | "personId" | "payType" | "insurableCents">;

export function assembleRoe(input: {
  employeeId: string;
  reasonCode: string;
  lastDayPaid: string;
  finalPeriodEnd: string;
  locale: "en" | "fr";
  approvedStubs: readonly RoeStub[];
  paidDays: readonly { periodId: string; employeeId: string; workDate: string; minutes: number }[];
}) {
  const { employeeId, reasonCode, lastDayPaid, finalPeriodEnd, locale } = input;
  // Both inputs must already be scoped to the centre and employment history.
  const periods = input.approvedStubs
    .filter((stub) => stub.personId === employeeId && stub.payType !== "contractor" && stub.periodEnd <= finalPeriodEnd)
    .map((stub) => {
      const days = input.paidDays.filter((day) => day.employeeId === employeeId && day.periodId === stub.periodId
        && day.workDate >= stub.periodStart && day.workDate <= stub.periodEnd);
      return {
        periodId: stub.periodId,
        periodStart: stub.periodStart,
        periodEnd: stub.periodEnd,
        insurableHours: days.length ? days.reduce((total, day) => total + day.minutes, 0) / 60 : null,
        insurableEarningsCents: stub.insurableCents,
      };
    })
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  return {
    employeeId, reasonCode, lastDayPaid, finalPeriodEnd, periods,
    dueOn: roeDueDate(finalPeriodEnd),
    checklist: locale === "fr" ? ROE_STEPS_FR : ROE_STEPS_EN,
    banner: roeBanner[locale],
    schemaBanner: roeSchemaBanner[locale],
  };
}
