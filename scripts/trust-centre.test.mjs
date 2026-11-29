import assert from "node:assert/strict";
import { test } from "node:test";
import { trustCentreEnabled } from "../src/lib/features.ts";
import {
  CERTIFICATION_EMPTY_COPY,
  CONTROL_STATUS_LABELS,
  QUEBEC_INCIDENT_RETENTION_DEFAULT,
  SECURITY_PACK_EXPIRY_DAYS,
  adminSecurityTrackerStatus,
  canRequestSecurityPack,
  certificationClaims,
  incidentRegisterRowSchema,
  publicTrustRows,
  regionLabel,
  regionSummary,
  securityReadiness,
  suggestedIncidentRetainUntil,
  transitionSecurityPack,
} from "../src/lib/trust-centre.ts";

test("certification claims require a verified report with a key and a current period", () => {
  const now = new Date("2024-02-29T12:00:00Z");
  const report = {
    framework: "SOC2_T2",
    auditor_firm: "Example Auditor",
    period_end: "2023-02-28",
    verified_by_admin_at: "2023-03-01T15:00:00Z",
    report_r2_key: "private/report",
  };
  assert.deepEqual(certificationClaims([], now), []);
  for (const rejected of [
    { verified_by_admin_at: null },
    { verified_by_admin_at: "invalid" },
    { report_r2_key: null },
    { report_r2_key: " " },
    { period_end: "2023-02-27" },
    { period_end: "2024-02-30" },
    { period_end: "2024-03-01" },
  ]) {
    assert.deepEqual(certificationClaims([{ ...report, ...rejected }], now), []);
  }
  assert.deepEqual(certificationClaims([report], now), [
    { framework: "SOC2_T2", auditor_firm: "Example Auditor", period_end: "2023-02-28" },
  ]);
  assert.deepEqual(CERTIFICATION_EMPTY_COPY, {
    en: "KidEase does not hold a security certification yet.",
    fr: "KidEase ne détient pas encore de certification de sécurité.",
  });
});

test("region summary counts only public rows and requires confirmed Canadian regions", () => {
  const ca = { region: "CA", public: true };
  const privateDraft = { region: "unknown", public: false };
  assert.equal(regionSummary([ca, privateDraft], "en"), "Canada");
  assert.equal(regionSummary([ca, privateDraft], "fr"), "Canada");
  assert.equal(
    regionSummary([privateDraft], "en"),
    "Some services run outside Canada. See the list.",
  );
  for (const region of ["US", "EU", "unknown"]) {
    const rows = [ca, { region, public: true }];
    assert.equal(regionSummary(rows, "en"), "Some services run outside Canada. See the list.");
    assert.equal(
      regionSummary(rows, "fr"),
      "Certains services fonctionnent hors du Canada. Voir la liste.",
    );
  }
  assert.equal(regionLabel("unknown", "en"), "Not yet confirmed");
  assert.equal(regionLabel("unknown", "fr"), "Pas encore confirmé");
  assert.equal(regionLabel("EU", "fr"), "EU");
});

test("control rows require publication and all statuses have bilingual labels", () => {
  const visible = { status: "in_place", public: true };
  assert.deepEqual(publicTrustRows([{ status: "planned", public: false }, visible]), [visible]);
  assert.deepEqual(CONTROL_STATUS_LABELS, {
    in_place: { en: "In place", fr: "En place" },
    in_progress: { en: "In progress", fr: "En cours" },
    planned: { en: "Planned", fr: "Prévu" },
  });
});

test("pack requests and the private tracker enforce their role gates", () => {
  for (const role of [
    null,
    "guest",
    "parent",
    "staff",
    "support",
    "support_lead",
    "admin",
    "owner",
    "government",
  ]) {
    const input = { role, signedIn: true, ndaAccepted: true };
    assert.equal(
      canRequestSecurityPack(input),
      role === "owner" || role === "government",
      String(role),
    );
    assert.equal(canRequestSecurityPack({ ...input, signedIn: false }), false);
    assert.equal(canRequestSecurityPack({ ...input, ndaAccepted: false }), false);
    assert.equal(adminSecurityTrackerStatus(role), role === "admin" ? 200 : 404, String(role));
  }
  assert.equal(adminSecurityTrackerStatus(undefined), 404);
});

test("pack decisions expire after 30 days and never call a mailer", (t) => {
  const mailer = t.mock.fn();
  const now = new Date("2026-11-28T00:00:00Z");
  const pending = { status: "pending", expires_at: null, mailer };
  const approved = transitionSecurityPack(pending, "approved", now);
  const denied = transitionSecurityPack(pending, "denied", now);
  assert.equal(SECURITY_PACK_EXPIRY_DAYS, 30);
  assert.deepEqual(approved, { status: "approved", expires_at: "2026-12-28T00:00:00.000Z" });
  assert.deepEqual(denied, { status: "denied", expires_at: null });
  assert.equal(transitionSecurityPack(pending, "expired", now), null);
  assert.equal(transitionSecurityPack(denied, "approved", now), null);
  assert.equal(transitionSecurityPack(approved, "denied", now), null);
  assert.equal(transitionSecurityPack(approved, "approved", now), null);
  const before = new Date("2026-12-27T23:59:59.999Z");
  assert.equal(transitionSecurityPack(approved, "expired", before), null);
  const expired = transitionSecurityPack(
    { ...approved, mailer },
    "expired",
    new Date(approved.expires_at),
  );
  assert.deepEqual(expired, { ...approved, status: "expired" });
  assert.equal(transitionSecurityPack(expired, "approved", now), null);
  assert.equal(mailer.mock.callCount(), 0);
});

test("readiness reports done versus total with bilingual labels", () => {
  const items = [{ status: "done" }, { status: "in_progress" }, { status: "planned" }];
  assert.deepEqual(securityReadiness(items, "en"), {
    label: "Readiness",
    done: 1,
    total: 3,
    percent: 33,
  });
  assert.deepEqual(securityReadiness([], "fr"), {
    label: "Préparation",
    done: 0,
    total: 0,
    percent: 0,
  });
});

test("incident register validates the register columns and explicit retention date", () => {
  const incident = {
    discovered_at: "2024-02-29",
    nature: "Wrong recipient",
    personal_information_involved: ["Parent email"],
    people_affected: null,
    serious_injury_risk: null,
    cai_notice: { status: "pending" },
    opc_notice: { status: "not_required", reason: "Risk assessment completed" },
    measures: "Asked the recipient to delete the message",
    retain_until: "2029-02-28",
  };
  assert.equal(incidentRegisterRowSchema.safeParse(incident).success, true);
  assert.equal(
    incidentRegisterRowSchema.safeParse({
      ...incident,
      people_affected: 0,
      serious_injury_risk: true,
      cai_notice: { status: "notified", date: "2024-02-29" },
    }).success,
    true,
  );
  for (const invalid of [
    { discovered_at: "2024-02-30" },
    { nature: " " },
    { personal_information_involved: [] },
    { people_affected: -1 },
    { serious_injury_risk: "yes" },
    { cai_notice: { status: "notified" } },
    { opc_notice: { status: "not_required" } },
    { measures: "" },
    { retain_until: undefined },
    { retain_until: "2024-02-28" },
  ]) {
    assert.equal(incidentRegisterRowSchema.safeParse({ ...incident, ...invalid }).success, false);
  }
  assert.deepEqual(QUEBEC_INCIDENT_RETENTION_DEFAULT, { years: 5, status: "placeholder" });
  assert.equal(suggestedIncidentRetainUntil(incident.discovered_at), incident.retain_until);
  assert.equal(suggestedIncidentRetainUntil(incident.discovered_at, 4), "2028-02-29");
  assert.equal(suggestedIncidentRetainUntil(incident.discovered_at, 0), null);
});

test("Trust Centre flag is off by default and independent of the security page flag", () => {
  assert.equal(trustCentreEnabled({}), false);
  assert.equal(trustCentreEnabled({ FEATURE_SECURITY_PAGE: "1" }), false);
  assert.equal(trustCentreEnabled({ FEATURE_TRUST_CENTRE: "0" }), false);
  assert.equal(trustCentreEnabled({ FEATURE_TRUST_CENTRE: "1" }), true);
});
