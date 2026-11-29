import assert from "node:assert/strict";
import { test } from "node:test";
import { payrollEftFileEnabled, payrollRemittanceEnabled, payrollRoeEnabled } from "../src/lib/features.ts";
import { decideMyPayDocuments } from "../src/lib/payroll/access.ts";
import { hasNeutralPayrollFields, packJson } from "../src/lib/payroll/accountant-pack.ts";
import { buildEftFile } from "../src/lib/payroll/eft.ts";
import { buildRemittanceRows, markRemittancePaid, planRemittanceNotices } from "../src/lib/payroll/remittance-tracker.ts";
import { emptyAmounts } from "../src/lib/payroll/remittance.ts";
import { assembleRoe, roeSchemaValidated } from "../src/lib/payroll/roe.ts";
import { parseStub } from "../src/lib/payroll/stubs.ts";
import { defaultUnifiedSettings } from "../src/lib/unified-alerts.ts";

const remittance = {
  daycareId: "centre",
  province: "QC",
  locale: "en",
  month: "2026-07",
  periodEnd: "2026-07-31",
  remitter: "regular",
  today: "2026-08-16",
  owed: { ...emptyAmounts(), federalCents: 1100, eiCents: 100, qppCents: 200, qpipCents: 50, provincialCents: 300, gstCents: 10 },
  setAside: emptyAmounts(),
  sent: emptyAmounts(),
};

test("remittance dates roll weekends only, with separate Québec amounts and stable quarter keys", () => {
  const [cra, rq] = buildRemittanceRows(remittance);
  assert.deepEqual([cra.agency, cra.periodKey, cra.dueOn, cra.amountCents], ["CRA", "2026-07", "2026-08-17", 1200]);
  assert.deepEqual([rq.agency, rq.dueOn, rq.amountCents], ["RQ", null, 550]);
  assert.deepEqual(rq.buckets.map(({ code }) => code), ["qpp", "qpip", "provincial"]);
  const [holiday] = buildRemittanceRows({ ...remittance, remitter: "accelerated1", periodEnd: "2026-12-15" });
  assert.equal(holiday.dueOn, "2026-12-25");
  assert.equal(holiday.dateNote, "Check CRA's date if it falls on a holiday");
  const [quarter] = buildRemittanceRows({ ...remittance, remitter: "quarterly", province: "ON", locale: "fr", owed: { ...remittance.owed, qppCents: 0, qpipCents: 0 } });
  assert.equal(quarter.periodKey, "2026-Q3");
  assert.equal(quarter.amountCents, 1500);
  assert.match(quarter.dateNote, /jour férié/);
});

test("marking paid validates both fields, and retries preserve the first payment", () => {
  const [row] = buildRemittanceRows(remittance);
  assert.equal(markRemittancePaid(row, { paidOn: "2026-02-30", confirmation: "receipt" }), row);
  assert.equal(markRemittancePaid(row, { paidOn: "2026-08-17", confirmation: " " }), row);
  const paid = markRemittancePaid(row, { paidOn: "2026-08-17", confirmation: " receipt " });
  assert.deepEqual([paid.status, paid.paidOn, paid.confirmation], ["paid", "2026-08-17", "receipt"]);
  assert.equal(markRemittancePaid(paid, { paidOn: "2026-08-18", confirmation: "replacement" }), paid);
});

const stub = {
  id: "stub", personId: "employee", periodId: "period", payType: "hourly",
  periodStart: "2026-07-20", periodEnd: "2026-07-31", insurableCents: 40000, netCents: 35000,
};

test("ROE uses approved earnings and paid minutes for the employee and period", () => {
  const roe = assembleRoe({
    employeeId: "employee", lastDayPaid: "2026-07-29", finalPeriodEnd: "2026-07-31", reasonCode: "A", locale: "fr",
    approvedStubs: [
      stub,
      { ...stub, personId: "other" },
      { ...stub, periodEnd: "2026-08-10" },
      { ...stub, payType: "contractor" },
      { ...stub, periodId: "earlier", periodStart: "2026-07-06", periodEnd: "2026-07-17" },
    ],
    paidDays: [
      { periodId: "period", employeeId: "employee", workDate: "2026-07-29", minutes: 450 },
      { periodId: "period", employeeId: "employee", workDate: "2026-07-28", minutes: 480 },
      { periodId: "period", employeeId: "other", workDate: "2026-07-29", minutes: 480 },
      { periodId: "period", employeeId: "employee", workDate: "2026-08-01", minutes: 480 },
    ],
  });
  assert.equal(roe.dueOn, "2026-08-05");
  assert.deepEqual(roe.periods.map((p) => [p.periodId, p.insurableHours, p.insurableEarningsCents]), [
    ["period", 15.5, 40000], ["earlier", null, 40000],
  ]);
  assert.equal(roeSchemaValidated, false);
  assert.match(roe.schemaBanner, /Schéma non validé/);
  assert.match(roe.checklist[0], /Service Canada/);
});

const eft = {
  role: "owner", period: { id: "period", status: "approved" }, stubs: [stub], locale: "en",
  hasDepositDetails: new Set(["employee"]),
};

test("EFT validates the trailer against every approved net amount and surfaces paper cheques", () => {
  assert.equal(buildEftFile(eft).trailerTotalCents, 35000);
  assert.equal(buildEftFile({ ...eft, stubs: [stub, stub] }).status, 409);
  assert.equal(buildEftFile({ ...eft, period: { ...eft.period, status: "draft" } }).status, 409);
  assert.deepEqual(buildEftFile({ ...eft, hasDepositDetails: new Set() }), {
    status: 409, reason: "trailer_mismatch", paperCheques: [{ employeeId: "employee", label: "Paper cheque" }],
  });
});

test("EFT and own pay documents follow the role matrix", () => {
  for (const role of [null, "guest", "unenrolled", "enrolled", "staff", "gov", "government", "admin", "payroll_editor", "manager"]) {
    assert.equal(buildEftFile({ ...eft, role }).status, 404);
    assert.equal(decideMyPayDocuments(role, true), role === "staff" ? 200 : 404);
    assert.equal(decideMyPayDocuments(role, false), 404);
  }
  assert.equal(buildEftFile(eft).status, 200);
  assert.equal(decideMyPayDocuments("owner", true), 200);
  assert.equal(decideMyPayDocuments("owner", false), 404);
});

test("neutral partner JSON already contains employee, period, gross, all statutory deductions and net", () => {
  const approved = parseStub({ ...stub, name: "Test Employee", province: "ON", payDate: "2026-07-31" });
  const pack = packJson({ daycareId: "centre", from: "2026-07-01", to: "2026-07-31", stubs: [approved], year: 2026, remitter: "regular" });
  assert.equal(hasNeutralPayrollFields(pack.stubs[0]), true);
  for (const field of ["personId", "periodId", "grossCents", "qpp2Cents", "qpipCents", "netCents"]) {
    assert.equal(hasNeutralPayrollFields({ ...pack.stubs[0], [field]: undefined }), false);
  }
});

test("notices stay in-app with no mailer, SMS, push, network, or sensitive diagnostics", (t) => {
  const network = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected network call"));
  const log = t.mock.method(console, "log", () => {});
  const error = t.mock.method(console, "error", () => {});
  const warn = t.mock.method(console, "warn", () => {});
  const [row] = buildRemittanceRows(remittance);
  const input = {
    today: remittance.today, now: new Date("2026-08-16T12:00:00Z"), ownerUserId: "owner",
    role: "owner", isOwner: true, locale: "en", sentKeys: [], payrollAlerts: true,
    settings: { ...defaultUnifiedSettings("daycare"), inApp: true, email: true, push: true },
  };
  const [notice] = planRemittanceNotices([row], input);
  assert.deepEqual(notice.plan.channels, ["in_app"]);
  assert.equal(notice.plan.sms, "skip");
  assert.equal(notice.plan.outbound, "none");
  assert.equal(notice.delivery.delivered, false);
  assert.deepEqual(planRemittanceNotices([row], { ...input, sentKeys: [notice.plan.dedupeKey] }), []);
  assert.deepEqual(planRemittanceNotices([markRemittancePaid(row, { paidOn: "2026-08-16", confirmation: "receipt" })], input), []);
  const result = buildEftFile({ ...eft, stubs: [{ ...stub, account: "1234567890", sin: "123-456-789" }] });
  assert.doesNotMatch(JSON.stringify([result, notice]), /\d{7,}|\d{3}[- ]\d{3}[- ]\d{3}/);
  for (const spy of [network, log, error, warn]) assert.equal(spy.mock.callCount(), 0);
});

test("payroll core flags default off and require provider payroll", () => {
  for (const [name, enabled] of [
    ["FEATURE_PAYROLL_REMITTANCE", payrollRemittanceEnabled],
    ["FEATURE_PAYROLL_ROE", payrollRoeEnabled],
    ["FEATURE_PAYROLL_EFT_FILE", payrollEftFileEnabled],
  ]) {
    assert.equal(enabled({}), false);
    assert.equal(enabled({ FEATURE_PROVIDER_PAYROLL: "true" }), false);
    assert.equal(enabled({ [name]: "true" }), false);
    assert.equal(enabled({ FEATURE_PROVIDER_PAYROLL: "true", [name]: "true" }), true);
  }
});
