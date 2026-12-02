/**
 * Licence compliance (Kyle, Dec 2 2026).
 *   - The centre is warned from 2 months before the licence date on its listing.
 *   - The last 14 days are a countdown: "you're at risk of losing your listing".
 *   - The day after the licence expires the listing is not live. No grace period.
 *   - Suspended or revoked: not live at once.
 *   - Admin and the government desk list these centres by name, including after they are off the site.
 *   - Parents are never shown an "expired" label. The listing is simply not there.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  LICENCE_COUNTDOWN_DAYS,
  LICENCE_OFF_LIVE_SQL,
  LICENCE_TIME_ZONE,
  LICENCE_WARN_MONTHS,
  addMonthsIso,
  countLicenceStates,
  fillLicenceNotice,
  licenceCompliance,
  licenceNotice,
  licenceOffLive,
  licenceStateLabel,
  licenceToday,
  sortLicenceRows,
} from "../src/lib/licence-compliance.ts";
import { govCopy } from "../src/lib/gov/copy.ts";
import {
  PUBLIC_LISTING_SQL,
  SUPPRESSED_CATALOG_SQL,
  hideListingFromPublicPage,
  isLicenceLapsedListing,
  isPublicListing,
  listingVisibilityInputFromDb,
} from "../src/lib/listing-visibility.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
// 15:00 UTC is the same calendar day in every Canadian zone, Pacific included.
const at = (iso) => new Date(`${iso}T15:00:00Z`);
const state = (input, today) => licenceCompliance(input, at(today)).state;

test("warning from 2 calendar months before, a 14-day countdown, and no grace period", () => {
  assert.equal(LICENCE_WARN_MONTHS, 2);
  assert.equal(LICENCE_COUNTDOWN_DAYS, 14);
  assert.equal(addMonthsIso("2026-10-15", -2), "2026-08-15");
  // Clamped to the end of a shorter month, the way Postgres adds an interval.
  assert.equal(addMonthsIso("2026-12-31", 2), "2027-02-28");
  assert.equal(addMonthsIso("2027-04-30", -2), "2027-02-28");
  assert.equal(addMonthsIso("2028-04-30", -2), "2028-02-29");
});

test("the states day by day: current, warned, countdown, then not live the day after expiry", () => {
  const licence = { licenseStatus: "matched", licenseExpiry: "2026-10-15" };
  assert.equal(state(licence, "2026-07-01"), "ok");
  assert.equal(state(licence, "2026-08-14"), "ok"); // the day before the warning starts
  assert.equal(state(licence, "2026-08-15"), "due_soon"); // exactly 2 months before
  assert.equal(state(licence, "2026-10-01"), "due_soon"); // 15 days left
  assert.equal(state(licence, "2026-10-02"), "final_days"); // 14 days left
  assert.equal(state(licence, "2026-10-15"), "final_days"); // the expiry day itself: still live
  assert.equal(state(licence, "2026-10-16"), "expired"); // the day after: not live
  assert.equal(state(licence, "2027-03-01"), "expired");

  const first = licenceCompliance(licence, at("2026-10-02"));
  assert.deepEqual([first.daysLeft, first.daysToExpiry, first.offLive, first.offLiveOn], [14, 13, false, "2026-10-16"]);
  const last = licenceCompliance(licence, at("2026-10-15"));
  assert.deepEqual([last.daysLeft, last.offLive], [1, false]);
  const gone = licenceCompliance(licence, at("2026-10-16"));
  assert.deepEqual([gone.state, gone.daysLeft, gone.offLive, gone.offLiveOn], ["expired", null, true, "2026-10-16"]);
  assert.equal(licenceCompliance(licence, at("2026-09-01")).offLive, false); // warned, still live
});

test("\"the day after\" is counted on the Pacific date, so no province loses its listing early", () => {
  assert.equal(LICENCE_TIME_ZONE, "America/Vancouver");
  const licence = { licenseExpiry: "2026-12-15" };
  // Late evening on Dec 15 in Vancouver is already Dec 16 in UTC and east of the Rockies: still live.
  // (Times are kept 30 minutes clear of midnight, so the test holds whether the zone data
  // has British Columbia on UTC-8 or on permanent UTC-7.)
  const lateEvening = new Date("2026-12-16T06:30:00Z");
  assert.equal(lateEvening.toISOString().slice(0, 10), "2026-12-16");
  assert.equal(licenceToday(lateEvening), "2026-12-15");
  assert.equal(licenceOffLive(licence, lateEvening), false);
  // After midnight Pacific, Dec 16 has started everywhere in Canada.
  const afterMidnight = new Date("2026-12-16T08:30:00Z");
  assert.equal(licenceToday(afterMidnight), "2026-12-16");
  assert.equal(licenceOffLive(licence, afterMidnight), true);
  // Summer is handled by the zone, not a fixed offset.
  assert.equal(licenceToday(new Date("2026-07-02T06:30:00Z")), "2026-07-01");
  assert.equal(licenceToday(new Date("2026-07-02T07:30:00Z")), "2026-07-02");
});

test("a reviewer's suspended or revoked mark takes the listing off at once, whatever the date", () => {
  assert.equal(state({ licenseStatus: "suspended", licenseExpiry: "2030-01-01" }, "2026-12-02"), "suspended");
  assert.equal(state({ licenseStatus: " Revoked ", licenseExpiry: "2030-01-01" }, "2026-12-02"), "revoked");
  assert.equal(licenceOffLive({ licenseStatus: "suspended", licenseExpiry: "2030-01-01" }, at("2026-12-02")), true);
  assert.equal(licenceOffLive({ licenseStatus: "revoked" }, at("2026-12-02")), true);
});

test("marked expired by a reviewer is not live, and a new date alone does not clear the mark", () => {
  const marked = licenceCompliance({ licenseStatus: "expired", licenseExpiry: null }, at("2026-12-02"));
  assert.deepEqual([marked.state, marked.offLive, marked.markedExpired], ["expired", true, true]);
  const retyped = licenceCompliance({ licenseStatus: "expired", licenseExpiry: "2027-12-01" }, at("2026-12-02"));
  assert.deepEqual([retyped.state, retyped.offLive], ["expired", true]);
});

test("no date, or a date the calendar does not have, is never treated as expired", () => {
  for (const expiry of [null, undefined, "", "soon", "2026-13-01", "2026-02-31"]) {
    const result = licenceCompliance({ licenseStatus: "matched", licenseExpiry: expiry }, at("2026-12-02"));
    assert.equal(result.state, "no_date", String(expiry));
    assert.equal(result.offLive, false);
  }
  assert.equal(licenceOffLive(null), false);
  assert.equal(licenceOffLive({}), false);
  assert.equal(licenceOffLive({ licenseStatus: "unverified", licenseExpiry: null }, at("2026-12-02")), false);
  // A timestamp from the database still reads as its day.
  assert.equal(state({ licenseExpiry: "2026-10-15T00:00:00.000Z" }, "2026-10-16"), "expired");
});

test("the public site drops a lapsed listing: search, counts, sitemap and the listing page", () => {
  const base = { id: "mb-1001", slug: "maple-daycare", name: "Maple Daycare", province: "MB", visibility: "public" };
  assert.equal(isPublicListing(base), true);
  assert.equal(isPublicListing({ ...base, licenseExpiry: "2099-01-01" }), true);
  for (const lapsed of [{ licenseExpiry: "2020-01-01" }, { licenseStatus: "expired" }, { licenseStatus: "suspended" }, { licenseStatus: "revoked" }]) {
    const row = { ...base, ...lapsed };
    assert.equal(isLicenceLapsedListing(row), true, JSON.stringify(lapsed));
    assert.equal(isPublicListing(row), false, JSON.stringify(lapsed));
    // The listing page is gone for parents and test accounts. An admin can still open it.
    assert.equal(hideListingFromPublicPage(row), true);
    assert.equal(hideListingFromPublicPage(row, { testAccount: true }), true);
    assert.equal(hideListingFromPublicPage(row, { admin: true }), false);
  }
  // Same rule in Postgres, in both catalogue predicates.
  assert.match(LICENCE_OFF_LIVE_SQL, /in \('expired', 'suspended', 'revoked'\)/);
  assert.match(LICENCE_OFF_LIVE_SQL, /license_expiry is not null\s+and nullif\(btrim\(license_expiry::text\), ''\)::date < \(now\(\) at time zone 'America\/Vancouver'\)::date/);
  assert.ok(PUBLIC_LISTING_SQL.includes(`and not ${LICENCE_OFF_LIVE_SQL}`));
  // A lapsed database row must not be served from the bundled catalogue either.
  assert.ok(SUPPRESSED_CATALOG_SQL.includes(`or ${LICENCE_OFF_LIVE_SQL}`));
  // The listing page reads one row from the database: that row must carry the date, or the page cannot hide it.
  const neon = read("src/lib/server/catalog-neon.ts");
  const detail = neon.slice(neon.indexOf("export const CATALOG_SELECT"), neon.indexOf("export const CATALOG_LIST_SELECT"));
  assert.match(detail, /license_status, license_expiry::text as license_expiry,/);
  assert.match(neon, /\.\.\.\(row\.license_expiry \? \{ licenseExpiry: String\(row\.license_expiry\)\.slice\(0, 10\) \} : \{\}\),/);
  const page = read("src/lib/server/daycares.ts");
  assert.ok((page.match(/if \(hideListingFromPublicPage\(found, \{ admin: adminView, testAccount \}\)\) return null;/g) || []).length >= 2);
  // The row mapper carries the two columns, including a Date from the driver.
  const mapped = listingVisibilityInputFromDb({ ...base, license_status: "matched", license_expiry: new Date("2020-01-01T00:00:00Z") });
  assert.deepEqual([mapped.licenseStatus, mapped.licenseExpiry], ["matched", "2020-01-01"]);
  assert.equal(isPublicListing(mapped), false);
});

test("the daycare notice: amber from 2 months, a red countdown for 14 days, red and not live after", () => {
  const notice = (input, today) => licenceNotice(licenceCompliance(input, at(today)));
  assert.equal(notice({ licenseExpiry: "2028-12-31" }, "2026-12-02"), null);
  assert.equal(notice({ licenseExpiry: null }, "2026-12-02"), null);

  const due = notice({ licenseExpiry: "2027-01-15" }, "2026-12-02");
  assert.deepEqual([due.tone, due.labelKey, due.sentenceKey, due.expiry, due.daysLeft], ["warning", "licenceNoticeDueLabel", "licenceNoticeDue", "2027-01-15", null]);

  const final = notice({ licenseExpiry: "2026-12-10" }, "2026-12-02");
  assert.deepEqual([final.tone, final.labelKey, final.sentenceKey, final.daysLeft], ["danger", "licenceNoticeFinalLabel", "licenceNoticeFinal", 9]);

  const expired = notice({ licenseExpiry: "2026-11-15" }, "2026-12-02");
  assert.deepEqual([expired.tone, expired.labelKey, expired.sentenceKey], ["danger", "licenceNoticeExpiredLabel", "licenceNoticeExpired"]);

  // A reviewer's mark is cleared by a reviewer: that sentence sends the centre to support.
  assert.equal(notice({ licenseStatus: "expired" }, "2026-12-02").sentenceKey, "licenceNoticeExpiredNoDate");
  assert.equal(notice({ licenseStatus: "expired", licenseExpiry: "2026-11-15" }, "2026-12-02").sentenceKey, "licenceNoticeExpiredNoDate");
  assert.equal(notice({ licenseStatus: "suspended" }, "2026-12-02").sentenceKey, "licenceNoticeSuspended");
  assert.equal(notice({ licenseStatus: "revoked" }, "2026-12-02").sentenceKey, "licenceNoticeRevoked");
});

const NOTICE_KEYS = [
  "licenceNoticeTitle",
  "licenceNoticeExpiredLabel",
  "licenceNoticeFinalLabel",
  "licenceNoticeSuspendedLabel",
  "licenceNoticeRevokedLabel",
  "licenceNoticeDueLabel",
  "licenceNoticeExpired",
  "licenceNoticeExpiredNoDate",
  "licenceNoticeFinal",
  "licenceNoticeSuspended",
  "licenceNoticeRevoked",
  "licenceNoticeDue",
  "licenceNoticeFix",
];
const PLACEHOLDERS = {
  licenceNoticeFinalLabel: ["{days}"],
  licenceNoticeExpired: ["{name}", "{date}"],
  licenceNoticeExpiredNoDate: ["{name}"],
  licenceNoticeFinal: ["{name}", "{date}"],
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
  // The filled sentences leave no braces behind.
  assert.equal(
    fillLicenceNotice(all.en.licenceNoticeFinal, { name: "Maple Daycare", date: "December 10, 2026" }),
    "Maple Daycare: you're at risk of losing your listing. The licence on file expires on December 10, 2026. Add your renewed licence on your Licence desk now. The day after it expires, this listing comes off KidEase.",
  );
  assert.equal(fillLicenceNotice(all.en.licenceNoticeFinalLabel, { name: "", days: 9 }), "Days left: 9");
  assert.equal(fillLicenceNotice(all.fr.licenceNoticeFinalLabel, { name: "", days: 1 }), "Jours restants : 1");
  assert.match(all.en.licenceNoticeExpired, /This listing is not live and parents cannot find it\./);
  // The centre cannot type a date, so the notice never asks for one.
  for (const key of ["licenceNoticeDue", "licenceNoticeFinal", "licenceNoticeExpired"]) assert.doesNotMatch(all.en[key], /expiry date (before|now|to)/);
  assert.match(all.en.licenceNoticeExpired, /The listing returns once the new licence is accepted\./);
  assert.match(all.en.licenceNoticeDue, /The day after it expires, this listing comes off KidEase\./);
  assert.match(all.fr.licenceNoticeFinal, /vous risquez de perdre votre fiche/);
  for (const pack of Object.values(all)) {
    // The old grace-period sentence is gone everywhere.
    assert.equal(pack.licenceNoticePastGrace, undefined);
    for (const key of NOTICE_KEYS) assert.doesNotMatch(fillLicenceNotice(pack[key], { name: "Centre Érable", date: "x", days: 3 }), /[{}]/);
  }
  assert.doesNotMatch(read("src/lib/copy-en.ts") + read("src/lib/copy-fr.ts"), /licenceNoticePastGrace|renewal period|période de renouvellement/);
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
  assert.match(read("src/styles.css"), /\[data-ke="licence-compliance-item"\] p,\s*\[data-ke="admin-licence-compliance"\] p,[\s\S]{0,400}?\{\s*-webkit-hyphens: manual;\s*hyphens: manual;/);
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
    { name: "E", state: "final_days", expiry: "2026-12-06" },
    { name: "F", state: "expired", expiry: "2026-10-20" },
    { name: "G", state: "revoked", expiry: null },
  ];
  assert.deepEqual(sortLicenceRows(rows).map((row) => row.name), ["G", "C", "F", "A", "E", "B", "D"]);
  assert.deepEqual(countLicenceStates(rows), { revoked: 1, suspended: 1, expired: 2, final_days: 1, due_soon: 1, no_date: 1 });
  assert.equal(licenceStateLabel("expired", "en"), "Expired, not live");
  assert.equal(licenceStateLabel("expired", "fr"), "Expiré, hors ligne");
  assert.equal(licenceStateLabel("final_days", "en"), "Expires within 14 days");
  assert.equal(licenceStateLabel("due_soon", "de"), "Expires within 2 months");
});

test("the list query: real centres only, read only, and a listing stays on it after it leaves the site", () => {
  const loader = read("src/lib/server/licence-compliance.server.ts");
  assert.match(loader, /merged_into is null\s+and import_fault is null\s+and coalesce\(is_test, 0\) = 0\s+and coalesce\(is_demo, 0\) = 0/);
  assert.match(loader, /in \('expired', 'suspended', 'revoked'\)/);
  // Rows hidden as closed, duplicate or not child care are not licence cases. A licence_* hide stays listed.
  assert.match(loader, /ls\.listing_id = daycares\.id and ls\.lifted_at is null and ls\.reason not like 'licence\\\\_%'/);
  // The 2-month warning window, on the same Pacific date as the rule.
  assert.match(loader, /license_expiry <= \(\(now\(\) at time zone '\$\{LICENCE_TIME_ZONE\}'\)::date \+ interval '\$\{LICENCE_WARN_MONTHS\} months'\)::date \+ 1/);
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
  assert.match(panel, /A listing comes off the public site the day after the licence date on file/);
  assert.match(panel, /Parents are never shown an expired label\./);
  assert.match(panel, /they are not removed/);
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

test("approving a licence document marks a claimed centre's licence verified, within limits", async () => {
  const { licenceApprovalGrantsBadge } = await import("../src/lib/licence-compliance.ts");
  const { showLicenceVerifiedBadge } = await import("../src/lib/license-status.ts");
  const now = new Date("2026-12-02T20:00:00Z");
  assert.equal(licenceApprovalGrantsBadge({ licenseStatus: "unverified", claimed: true, expiresOn: "2027-06-30" }, now), true);
  // A licence is good through its expiry day (Pacific date).
  assert.equal(licenceApprovalGrantsBadge({ licenseStatus: "expired", claimed: true, expiresOn: "2026-12-02" }, now), true);
  assert.equal(licenceApprovalGrantsBadge({ licenseStatus: "matched", claimed: true, expiresOn: "2026-12-01" }, now), false);
  // An unclaimed centre gets the badge when its claim is approved, not here.
  assert.equal(licenceApprovalGrantsBadge({ licenseStatus: "unverified", claimed: false, expiresOn: "2027-06-30" }, now), false);
  for (const status of ["suspended", "revoked", " Suspended "]) {
    assert.equal(licenceApprovalGrantsBadge({ licenseStatus: status, claimed: true, expiresOn: "2027-06-30" }, now), false);
  }
  for (const bad of [null, "", "2027-13-40", "June 2027"]) {
    assert.equal(licenceApprovalGrantsBadge({ licenseStatus: "unverified", claimed: true, expiresOn: bad }, now), false);
  }
  // What the approval writes is exactly what the parent badge needs.
  assert.equal(
    showLicenceVerifiedBadge({ licenseStatus: "matched", licenseVerificationSource: "admin", licenseVerifiedAt: "2026-12-02T20:00:00Z" }),
    true,
  );
});
