/**
 * Licence compliance, stage 1: visibility only (Kyle, Dec 2 2026).
 *   - The daycare is told when the licence on its listing is expired, suspended, revoked or due.
 *   - A centre has 2 months after the date on file to upload a renewed licence.
 *   - Admin and the government desk can list the non-compliant centres by name.
 *   - Nothing public: parents are never shown an "expired" label, and no listing is removed here.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  LICENCE_DUE_SOON_DAYS,
  LICENCE_GRACE_MONTHS,
  addMonthsIso,
  countLicenceStates,
  fillLicenceNotice,
  licenceCompliance,
  licenceNotice,
  licenceStateLabel,
  sortLicenceRows,
} from "../src/lib/licence-compliance.ts";
import { govCopy } from "../src/lib/gov/copy.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const at = (iso) => new Date(`${iso}T15:00:00Z`);
const state = (input, today) => licenceCompliance(input, at(today)).state;

test("the grace period is 2 calendar months and due-soon is 60 days", () => {
  assert.equal(LICENCE_GRACE_MONTHS, 2);
  assert.equal(LICENCE_DUE_SOON_DAYS, 60);
  assert.equal(addMonthsIso("2026-10-15", 2), "2026-12-15");
  // Clamped to the end of a shorter month, the way Postgres adds an interval.
  assert.equal(addMonthsIso("2026-12-31", 2), "2027-02-28");
  assert.equal(addMonthsIso("2027-12-31", 2), "2028-02-29");
  assert.equal(addMonthsIso("2026-11-30", 2), "2027-01-30");
});

test("a licence is good through its expiry day, then expired, then past the renewal period", () => {
  const licence = { licenseStatus: "matched", licenseExpiry: "2026-10-15" };
  assert.equal(state(licence, "2026-07-01"), "ok");
  assert.equal(state(licence, "2026-08-15"), "ok"); // 61 days out
  assert.equal(state(licence, "2026-08-16"), "due_soon"); // 60 days out
  assert.equal(state(licence, "2026-10-15"), "due_soon"); // the expiry day itself
  assert.equal(state(licence, "2026-10-16"), "expired");
  assert.equal(state(licence, "2026-12-15"), "expired"); // last day of the renewal period
  assert.equal(state(licence, "2026-12-16"), "past_grace");

  const inGrace = licenceCompliance(licence, at("2026-11-01"));
  assert.equal(inGrace.graceEndsOn, "2026-12-15");
  assert.equal(inGrace.daysToExpiry, -17);
  assert.equal(inGrace.daysToGraceEnd, 44);
  assert.equal(inGrace.nonCompliant, true);

  const fine = licenceCompliance(licence, at("2026-07-01"));
  assert.equal(fine.graceEndsOn, null);
  assert.equal(fine.nonCompliant, false);
  assert.equal(licenceCompliance(licence, at("2026-09-01")).nonCompliant, false); // due soon is a warning only
});

test("a reviewer's suspended or revoked mark wins over any date", () => {
  assert.equal(state({ licenseStatus: "suspended", licenseExpiry: "2030-01-01" }, "2026-12-02"), "suspended");
  assert.equal(state({ licenseStatus: " Revoked ", licenseExpiry: "2030-01-01" }, "2026-12-02"), "revoked");
  assert.equal(state({ licenseStatus: "suspended", licenseExpiry: "2020-01-01" }, "2026-12-02"), "suspended");
  assert.equal(licenceCompliance({ licenseStatus: "revoked" }, at("2026-12-02")).nonCompliant, true);
});

test("marked expired with no past date has no renewal deadline to quote", () => {
  const marked = licenceCompliance({ licenseStatus: "expired", licenseExpiry: null }, at("2026-12-02"));
  assert.equal(marked.state, "expired");
  assert.equal(marked.graceEndsOn, null);
  // The centre typed a new date but a reviewer has not cleared the mark: still expired.
  assert.equal(state({ licenseStatus: "expired", licenseExpiry: "2027-12-01" }, "2026-12-02"), "expired");
});

test("no date, or a date the calendar does not have, is 'no date on file' and never 'expired'", () => {
  for (const expiry of [null, undefined, "", "soon", "2026-13-01", "2026-02-31"]) {
    const result = licenceCompliance({ licenseStatus: "matched", licenseExpiry: expiry }, at("2026-12-02"));
    assert.equal(result.state, "no_date", String(expiry));
    assert.equal(result.nonCompliant, false);
  }
  // A timestamp from the database still reads as its day.
  assert.equal(state({ licenseExpiry: "2026-10-15T00:00:00.000Z" }, "2026-10-16"), "expired");
});

test("the daycare notice: red for expired, suspended and revoked; amber for due soon; nothing otherwise", () => {
  const notice = (input, today) => licenceNotice(licenceCompliance(input, at(today)));
  assert.equal(notice({ licenseExpiry: "2028-12-31" }, "2026-12-02"), null);
  assert.equal(notice({ licenseExpiry: null }, "2026-12-02"), null);

  const due = notice({ licenseExpiry: "2027-01-15" }, "2026-12-02");
  assert.deepEqual([due.tone, due.sentenceKey, due.expiry, due.deadline], ["warning", "licenceNoticeDue", "2027-01-15", null]);

  const expired = notice({ licenseExpiry: "2026-11-15" }, "2026-12-02");
  assert.deepEqual([expired.tone, expired.sentenceKey, expired.deadline], ["danger", "licenceNoticeExpired", "2027-01-15"]);

  const late = notice({ licenseExpiry: "2026-08-01" }, "2026-12-02");
  assert.deepEqual([late.tone, late.sentenceKey, late.deadline], ["danger", "licenceNoticePastGrace", "2026-10-01"]);

  assert.equal(notice({ licenseStatus: "expired" }, "2026-12-02").sentenceKey, "licenceNoticeExpiredNoDate");
  assert.equal(notice({ licenseStatus: "suspended" }, "2026-12-02").sentenceKey, "licenceNoticeSuspended");
  assert.equal(notice({ licenseStatus: "revoked" }, "2026-12-02").sentenceKey, "licenceNoticeRevoked");
  assert.equal(notice({ licenseStatus: "revoked" }, "2026-12-02").tone, "danger");
});

const NOTICE_KEYS = [
  "licenceNoticeTitle",
  "licenceNoticeExpiredLabel",
  "licenceNoticeSuspendedLabel",
  "licenceNoticeRevokedLabel",
  "licenceNoticeDueLabel",
  "licenceNoticeExpired",
  "licenceNoticeExpiredNoDate",
  "licenceNoticePastGrace",
  "licenceNoticeSuspended",
  "licenceNoticeRevoked",
  "licenceNoticeDue",
  "licenceNoticeFix",
];
const PLACEHOLDERS = {
  licenceNoticeExpired: ["{name}", "{date}", "{deadline}"],
  licenceNoticeExpiredNoDate: ["{name}"],
  licenceNoticePastGrace: ["{name}", "{date}", "{deadline}"],
  licenceNoticeSuspended: ["{name}"],
  licenceNoticeRevoked: ["{name}"],
  licenceNoticeDue: ["{name}", "{date}"],
};

function tsCopy(file, key) {
  const found = read(file).match(new RegExp(`\\n\\s+${key}: ("(?:[^"\\\\]|\\\\.)*"),\\n`));
  assert.ok(found, `${file} ${key}`);
  return JSON.parse(found[1]);
}

test("the notice is written in English, French and the eight packs, with the same blanks in each", () => {
  const all = { en: {}, fr: {} };
  for (const key of NOTICE_KEYS) {
    all.en[key] = tsCopy("src/lib/copy-en.ts", key);
    all.fr[key] = tsCopy("src/lib/copy-fr.ts", key);
  }
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    all[lang] = JSON.parse(read(`src/lib/i18n/${lang}.json`));
  }
  for (const [lang, pack] of Object.entries(all)) {
    for (const key of NOTICE_KEYS) {
      const text = pack[key];
      assert.equal(typeof text, "string", `${lang} ${key}`);
      assert.ok(text.trim().length > 3, `${lang} ${key}`);
      const blanks = (text.match(/\{[a-z]+\}/g) || []).sort();
      assert.deepEqual(blanks, [...(PLACEHOLDERS[key] || [])].sort(), `${lang} ${key}`);
    }
  }
  // The filled sentence leaves no braces behind.
  const filled = fillLicenceNotice(all.en.licenceNoticeExpired, { name: "Maple Daycare", date: "November 15, 2026", deadline: "January 15, 2027" });
  assert.equal(
    filled,
    "Maple Daycare: the licence on file expired on November 15, 2026. Upload the renewed licence and its new expiry date by January 15, 2027 to keep this listing on KidEase.",
  );
  assert.doesNotMatch(fillLicenceNotice(all.fr.licenceNoticePastGrace, { name: "Centre Érable" }), /[{}]/);
  assert.match(all.en.licenceNoticePastGrace, /2-month renewal period/);
  assert.match(all.fr.licenceNoticePastGrace, /2 mois/);
});

test("the daycare sees the notice on its desk; staff logins and parents do not", () => {
  const desk = read("src/routes/provider.tsx");
  assert.match(desk, /\{!staffDesk && deskSettled && deskListings\.length > 0 \? \(\s*<LicenceComplianceNotice listings=\{deskListings\} canFix=\{centreOwner\} \/>/);
  const notice = read("src/components/licence-compliance-notice.tsx");
  // "Today" comes from the device: rendered after mount only, so the server never prints it.
  assert.match(notice, /useEffect\(\(\) => setNow\(new Date\(\)\), \[\]\);\s*if \(!now\) return null;/);
  assert.match(notice, /search=\{\{ desk: "licence", focus: "license", centre: id \}\}/);
  assert.match(notice, /min-h-11/);
  // Sentences wrap between words. The global rule is unlayered, so this is a rule, not a utility class.
  assert.match(read("src/styles.css"), /\[data-ke="licence-compliance-item"\] p,\s*\[data-ke="admin-licence-compliance"\] p \{\s*-webkit-hyphens: manual;\s*hyphens: manual;/);
  assert.doesNotMatch(notice, /hyphens-none/);
  // An English centre name inside an Arabic sentence keeps the sentence right-to-left.
  assert.match(notice, /\{index > 0 \? <bdi>\{name\}<\/bdi> : null\}/);

  // Nothing public: only the daycare desk mounts it.
  const users = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(path) && readFileSync(path, "utf8").includes("<LicenceComplianceNotice")) users.push(path.slice(root.length + 1));
    }
  };
  walk(join(root, "src"));
  assert.deepEqual(users.sort(), ["src/routes/provider.tsx"]);
});

test("lists put the most serious first and count each state", () => {
  const rows = [
    { name: "B", state: "due_soon", expiry: "2027-01-10" },
    { name: "A", state: "expired", expiry: "2026-11-20" },
    { name: "D", state: "no_date", expiry: null },
    { name: "C", state: "suspended", expiry: null },
    { name: "E", state: "past_grace", expiry: "2026-06-01" },
    { name: "F", state: "expired", expiry: "2026-10-20" },
    { name: "G", state: "revoked", expiry: null },
  ];
  assert.deepEqual(sortLicenceRows(rows).map((row) => row.name), ["G", "C", "E", "F", "A", "B", "D"]);
  assert.deepEqual(countLicenceStates(rows), { revoked: 1, suspended: 1, past_grace: 1, expired: 2, due_soon: 1, no_date: 1 });
  assert.equal(licenceStateLabel("past_grace", "en"), "Expired, renewal period over");
  assert.equal(licenceStateLabel("past_grace", "fr"), "Expiré, période de renouvellement terminée");
  assert.equal(licenceStateLabel("due_soon", "de"), "Expires within 60 days");
});

test("the list query: real centres only, read only, and it survives a listing leaving search", () => {
  const loader = read("src/lib/server/licence-compliance.server.ts");
  assert.match(loader, /merged_into is null\s+and import_fault is null\s+and coalesce\(is_test, 0\) = 0\s+and coalesce\(is_demo, 0\) = 0/);
  assert.match(loader, /in \('expired', 'suspended', 'revoked'\)/);
  // Rows hidden as closed, duplicate or not child care are not licence cases. A licence_* hide stays listed.
  assert.match(loader, /ls\.listing_id = daycares\.id and ls\.lifted_at is null and ls\.reason not like 'licence\\\\_%'/);
  assert.match(loader, /license_expiry <= current_date \+ \$\{LICENCE_DUE_SOON_DAYS \+ 1\}/);
  // "In search" is a column, not a filter: a centre taken off search stays trackable.
  assert.match(loader, /\$\{PUBLIC_LISTING_SQL\} as live/);
  assert.doesNotMatch(loader, /where \$\{PUBLIC_LISTING_SQL\}/);
  // A missing date is listed only for claimed centres, and only when asked.
  assert.match(loader, /\$2::boolean and license_expiry is null and \$\{CLAIMED_SQL\}/);
  assert.match(loader, /isAdminOnlyListing\(/);
  // A failed read says so. It never reads as "zero non-compliant".
  assert.match(loader, /return emptyReport\(province, false\);/);
  assert.doesNotMatch(loader, /\b(update|insert into|delete from)\b/i);
  assert.doesNotMatch(loader, /sendTransactionalMail|user_notifications/);
});

test("Admin sees every province and the missing dates; the list is admin only", () => {
  const fn = read("src/lib/server/licence-compliance.ts");
  assert.match(fn, /\.middleware\(\[authMiddleware\]\)/);
  assert.match(fn, /await requireAdmin\(context\.userId\);\s*const \{ loadLicenceCompliance \} = await import\("@\/lib\/server\/licence-compliance\.server"\);/);
  assert.match(fn, /loadLicenceCompliance\(\{ province: "ALL", includeNoDate: true \}\)/);
  const panel = read("src/components/admin-licence-compliance.tsx");
  assert.match(panel, /data-ke="admin-licence-compliance"/);
  assert.match(panel, /This list does not remove any listing, and parents are never shown an expired label\./);
  assert.match(panel, /An expiry date is on file for/);
  assert.match(panel, /data-ke="admin-licence-compliance-failed"/);
  assert.match(read("src/components/admin-trust.tsx"), /<AdminLicenceCompliance \/>/);
});

test("the government desk lists its own province's centres by name, with the limits said plainly", () => {
  const portal = read("src/lib/server/gov-portal.ts");
  // Same scope as the rest of the dashboard: a province account cannot widen it.
  assert.match(portal, /licenceCompliance: await loadLicenceCompliance\(\{ province: scope\.province \}\)/);
  assert.doesNotMatch(portal, /includeNoDate/);
  const dash = read("src/components/gov/gov-dashboard.tsx");
  assert.match(dash, /data-ke="gov-licence-compliance"/);
  assert.match(dash, /<GovLicenceCompliance report=\{data\.licenceCompliance\} locale=\{data\.locale\} needle=\{needle\} \/>/);
  assert.match(dash, /data-ke="gov-compliance-unavailable"/);
  assert.match(dash, /copy\.complianceCoverage\.replace\("\{dated\}"/);
  for (const locale of ["en", "fr"]) {
    const copy = govCopy(locale);
    for (const key of [
      "complianceTitle", "complianceLead", "complianceSource", "complianceCoverage", "complianceEmpty", "complianceUnavailable",
      "complianceTruncated", "complianceNonCompliant", "complianceDueSoon", "complianceColCentre", "complianceColCity",
      "complianceColNumber", "complianceColStatus", "complianceColExpiry", "complianceColGrace", "complianceColLive",
      "complianceYes", "complianceNo", "complianceNone",
    ]) {
      assert.ok(String(copy[key] || "").trim(), `${locale} ${key}`);
    }
    assert.match(copy.complianceCoverage, /\{dated\}.*\{listings\}/);
  }
  assert.match(govCopy("en").complianceSource, /not a provincial record/);
  assert.match(govCopy("en").complianceEmpty, /not a clearance/);
  assert.match(govCopy("fr").complianceEmpty, /pas une attestation/);
});

test("parents still see no expired or suspended label on a listing", async () => {
  const { register } = await import("node:module");
  await register(new URL("./alias-loader.mjs", import.meta.url), import.meta.url);
  const { trustBadgesFor } = await import("../src/lib/trust.ts");
  for (const status of ["expired", "suspended"]) {
    const listing = {
      id: "mb-1001",
      province: "MB",
      licenseNumber: "MB-55501",
      licenseStatus: status,
      registryMatchState: "matched",
      licenseVerificationSource: "admin",
      licenseVerifiedAt: "2026-01-01T00:00:00Z",
      claimStatus: "approved",
      claimedAt: "2026-01-01T00:00:00Z",
      live: true,
    };
    for (const surface of ["card", "parent"]) {
      const labels = trustBadgesFor(listing, surface).map((badge) => badge.labelKey);
      assert.ok(!labels.includes("trustLicenseExpired") && !labels.includes("trustLicenseSuspended"), `${status} ${surface}: ${labels}`);
      assert.ok(!labels.includes("trustRegistryChecked") && !labels.includes("trustLicenseVerified"), `${status} ${surface}: ${labels}`);
    }
  }
});
