import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import {
  isCertificateSharedWithCentre,
  ownCertificateStatus,
  planCertificateReminders,
  suggestedTrainingItems,
  trainingExpiries,
  vaultItemStatus,
} from "../src/lib/cert-vault.ts";
import { pdPartnerCoursesEnabled } from "../src/lib/features.ts";
import { FEATURE_FLAG_CATALOG } from "../src/lib/flags.ts";
import {
  canLaunchPartnerCourse,
  partnerPdCompletion,
  scormEnrolmentStatus,
  validateScormMessage,
} from "../src/lib/pd-partner-courses.ts";
import { CERT_DUE_DAYS } from "../src/lib/staff-certs.ts";
import { presetGrants } from "../src/lib/staff-permissions.ts";

const now = new Date("2026-11-28T23:59:59Z");
const certificate = {
  id: "cert-1", userId: "staff-a", kind: "first_aid_cpr", provider: "Example",
  issuedOn: "2026-01-01", expiresOn: null, fileR2Key: "private/cert-1",
  verifiedBy: "owner", verifiedAt: "2026-01-02",
};

test("the vault uses the ECE expiry window and requires a file and verification for Done", () => {
  const at = (days) => new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  for (const [expiresOn, status] of [
    [null, "done"], [at(CERT_DUE_DAYS + 1), "done"], [at(CERT_DUE_DAYS), "expiring"],
    [at(0), "expiring"], [at(-1), "expired"],
  ]) {
    assert.equal(vaultItemStatus({ certificate: { ...certificate, expiresOn }, locale: "en", now }).status, status);
  }
  assert.equal(vaultItemStatus({ locale: "en", now }).status, "missing");
  for (const [locale, noFile] of [["en", "Recorded, no file"], ["fr", "Enregistré, sans fichier"]]) {
    const metadata = vaultItemStatus({ certificate: { ...certificate, fileR2Key: null }, locale, now });
    assert.deepEqual(metadata, { status: "missing", label: noFile, certified: false });
    const expiredMetadata = vaultItemStatus({
      certificate: { ...certificate, fileR2Key: null, expiresOn: at(-1) }, locale, now,
    });
    assert.equal(expiredMetadata.label, noFile);
    for (const field of ["verifiedBy", "verifiedAt"]) {
      const pending = vaultItemStatus({ certificate: { ...certificate, [field]: null }, locale, now });
      assert.equal(pending.certified, false);
      assert.doesNotMatch(pending.label, /certified|certifié/i);
    }
    assert.doesNotMatch(metadata.label, /certified|certifié/i);
    assert.equal(vaultItemStatus({ certificate, locale, now }).certified, true);
  }
});

test("owners get fresh, editable suggestions without provincial mandates", () => {
  const suggestions = suggestedTrainingItems();
  assert.equal(suggestions.length, 8);
  assert.equal(new Set(suggestions.map(({ kind }) => kind)).size, 8);
  for (const item of suggestions) {
    assert.equal(item.status, "suggestion");
    assert.ok(item.labelEn && item.labelFr);
    assert.doesNotMatch(`${item.labelEn} ${item.labelFr}`, /required by law|exigé par la loi/i);
  }
  suggestions[0].labelEn = "Centre training";
  assert.notEqual(suggestedTrainingItems()[0].labelEn, "Centre training");
});

test("staff can only open their own certificates and centres need an active share", () => {
  assert.equal(ownCertificateStatus(true, "staff-a", certificate), 200);
  assert.equal(ownCertificateStatus(true, "staff-b", certificate), 404);
  assert.equal(ownCertificateStatus(false, "staff-a", certificate), 404);
  const share = { certificateId: certificate.id, daycareId: "centre-a", sharedAt: "2026-02-01", revokedAt: null };
  assert.equal(isCertificateSharedWithCentre(true, certificate.id, "centre-a", []), false);
  assert.equal(isCertificateSharedWithCentre(true, certificate.id, "centre-a", [share]), true);
  assert.equal(isCertificateSharedWithCentre(true, certificate.id, "centre-b", [share]), false);
  assert.equal(isCertificateSharedWithCentre(true, "cert-2", "centre-a", [share]), false);
  assert.equal(isCertificateSharedWithCentre(false, certificate.id, "centre-a", [share]), false);
  assert.equal(isCertificateSharedWithCentre(true, certificate.id, "centre-a", [
    { ...share, revokedAt: "2026-03-01" },
  ]), false);
});

test("expiry board uses the centre-scoped role and documents grant", () => {
  assert.equal(trainingExpiries({ enabled: true, role: "owner" }), 200);
  assert.equal(trainingExpiries({ enabled: true, role: "staff", grants: presetGrants("manager") }), 403);
  for (const [documents, status] of [["view", 200], ["edit", 200], ["none", 403]]) {
    assert.equal(trainingExpiries({
      enabled: true, role: "manager", grants: { ...presetGrants("manager"), documents },
    }), status);
  }
  assert.equal(trainingExpiries({ enabled: true, role: "manager" }), 403);
  for (const role of ["gov", "parent", "guest", "enrolled", "unenrolled", "admin"]) {
    assert.equal(trainingExpiries({ enabled: true, role }), 404);
  }
  assert.equal(trainingExpiries({ enabled: false, role: "owner" }), 404);
});

test("reminder rows are deterministic, in-app only, and keyed by certificate and slot", () => {
  const expiring = { ...certificate, expiresOn: "2028-03-01" };
  const rows = planCertificateReminders(true, expiring);
  assert.deepEqual(planCertificateReminders(true, expiring), rows);
  assert.deepEqual(rows.map(({ slot, plannedAt }) => [slot, plannedAt]), [
    ["d60", "2028-01-01T00:00:00.000Z"],
    ["d30", "2028-01-31T00:00:00.000Z"],
    ["d7", "2028-02-23T00:00:00.000Z"],
  ]);
  assert.ok(rows.every((row) => row.certificateId === certificate.id && row.channel === "in_app" && row.email === "off"));
  assert.deepEqual(planCertificateReminders(false, expiring), []);
  for (const expiresOn of [null, "yesterday", "2027-02-29"]) {
    assert.deepEqual(planCertificateReminders(true, { ...certificate, expiresOn }), []);
  }
});

test("SCORM 1.2 statuses map to Academy enrolments and only completions project to the PD log", () => {
  const entry = {
    userId: "staff-a", title: "Example course", provider: "Example", hours: 1,
    completedOn: "2026-11-28", daycareIdAtTime: null,
  };
  for (const [lesson, expected] of [
    ["passed", "passed"], ["completed", "passed"], ["failed", "failed"],
    ["incomplete", "in_progress"], ["browsed", "in_progress"], ["not attempted", "assigned"],
    ["constructor", null], [null, null],
  ]) {
    assert.equal(scormEnrolmentStatus(lesson), expected);
    assert.deepEqual(partnerPdCompletion(lesson, entry), expected === "passed"
      ? { ...entry, source: "partner", evidenceR2Key: null, verifyCode: null }
      : null);
  }
});

test("the bridge requires an allowed origin, the expected frame and an allowed SCORM call", () => {
  const frame = {};
  const origin = "https://courses.example";
  const allowed = new Set([origin]);
  const data = { method: "LMSSetValue", args: ["cmi.core.lesson_status", "passed"] };
  const event = { origin, source: frame, data };
  assert.deepEqual(validateScormMessage(event, allowed, frame), data);
  assert.equal(validateScormMessage({ ...event, origin: origin + ".invalid" }, allowed, frame), null);
  assert.equal(validateScormMessage({ ...event, origin: "null" }, allowed, frame), null);
  assert.deepEqual(validateScormMessage({ ...event, origin: "null" }, new Set(["null"]), frame), data);
  assert.equal(validateScormMessage({ ...event, origin: "null", source: {} }, new Set(["null"]), frame), null);
  for (const bad of [
    null, "LMSCommit", { method: "constructor", args: [] }, { method: "fetch", args: [] },
    { method: "LMSCommit", args: [{}] }, { method: "LMSCommit", args: [] },
    { method: "LMSCommit", args: Array(1) }, { ...data, extra: true },
  ]) {
    assert.equal(validateScormMessage({ ...event, data: bad }, allowed, frame), null);
  }
});

test("partner flag defaults off and launch needs both a DPA and consent", () => {
  assert.equal(pdPartnerCoursesEnabled({}), false);
  assert.equal(pdPartnerCoursesEnabled({ FEATURE_PD_PARTNER_COURSES: "1" }), true);
  assert.equal(FEATURE_FLAG_CATALOG.find(({ key }) => key === "FEATURE_PD_PARTNER_COURSES").summary,
    "Off. No partner courses. No data goes to any partner.");
  const partner = { dpa_signed_on: "2026-11-28" };
  assert.equal(canLaunchPartnerCourse(true, partner, true), true);
  assert.equal(canLaunchPartnerCourse(false, partner, true), false);
  assert.equal(canLaunchPartnerCourse(true, partner, false), false);
  assert.equal(canLaunchPartnerCourse(true, { dpa_signed_on: null }, true), false);
});

test("the vault and partner core have no mailer, SMS, or push dependencies or sends", async (t) => {
  const modules = new Set([
    "cert-vault", "cert-expiry", "staff-certs", "customer-alert-policy",
    "staff-permissions", "centre-roles", "pd-partner-courses",
  ].map((name) => new URL(`../src/lib/${name}.ts`, import.meta.url).pathname));
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);
      if (context.parentURL?.startsWith("file:") && modules.has(new URL(context.parentURL).pathname)) {
        assert.ok(result.url.startsWith("file:") && modules.has(new URL(result.url).pathname),
          `Unexpected HR-11 runtime dependency: ${specifier}`);
      }
      return result;
    },
  });
  t.after(() => hook.deregister());
  const send = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected outbound call"); });
  const vault = await import(new URL("../src/lib/cert-vault.ts?no-sends", import.meta.url).href);
  const partner = await import(new URL("../src/lib/pd-partner-courses.ts?no-sends", import.meta.url).href);
  assert.equal(vault.planCertificateReminders(true, { ...certificate, expiresOn: "2027-03-01" }).length, 3);
  assert.equal(partner.canLaunchPartnerCourse(true, { dpa_signed_on: "2026-11-28" }, true), true);
  assert.equal(send.mock.callCount(), 0);
});
