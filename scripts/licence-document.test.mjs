/**
 * Licence document (Kyle, Dec 2 2026):
 *   - The centre uploads its licence. It does not type the expiry date.
 *   - KidEase reads the date from the file and shows it greyed out.
 *   - Only a KidEase admin's approval puts a date on the listing.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("the model's date is kept only when it is a real, plausible licence date", async () => {
  const { acceptLicenceRead, licenceReadSchema, reviewerLicenceDate, LICENCE_READ_SYSTEM, isImageMime } = await import("../src/lib/licence-document.ts");
  const now = new Date("2026-12-02T15:00:00Z");
  const ok = acceptLicenceRead({ isLicence: true, expiryDate: "2028-12-31", licenceNumber: " MB-100200 " }, now);
  assert.deepEqual(ok, { expiresOn: "2028-12-31", licenceNumber: "MB-100200", source: "model" });
  // A past date is what the paper says. It is kept, and the listing stays off the site.
  assert.equal(acceptLicenceRead({ isLicence: true, expiryDate: "2026-11-15", licenceNumber: null }, now).expiresOn, "2026-11-15");
  for (const model of [
    null,
    { isLicence: false, expiryDate: "2028-12-31", licenceNumber: null }, // not a licence
    { isLicence: true, expiryDate: null, licenceNumber: null },
    { isLicence: true, expiryDate: "12/31/2028", licenceNumber: null }, // not ISO
    { isLicence: true, expiryDate: "2028-02-30", licenceNumber: null }, // not a real day
    { isLicence: true, expiryDate: "2099-01-01", licenceNumber: null }, // absurdly far ahead
    { isLicence: true, expiryDate: "1999-12-31", licenceNumber: null },
  ]) {
    const result = acceptLicenceRead(model, now);
    assert.equal(result.expiresOn, null, JSON.stringify(model));
    assert.equal(result.source, "none");
  }
  // The schema is strict: an extra key from the model throws the answer away.
  assert.equal(licenceReadSchema.safeParse({ isLicence: true, expiryDate: "2028-12-31", licenceNumber: null }).success, true);
  assert.equal(licenceReadSchema.safeParse({ isLicence: true, expiryDate: "2028-12-31", licenceNumber: null, approve: true }).success, false);
  assert.equal(reviewerLicenceDate("2027-06-30"), "2027-06-30");
  assert.equal(reviewerLicenceDate("2027-06-31"), null);
  assert.equal(reviewerLicenceDate("next year"), null);
  assert.match(LICENCE_READ_SYSTEM, /Never guess\./);
  assert.match(LICENCE_READ_SYSTEM, /ambiguous/);
  assert.equal(isImageMime("image/jpeg"), true);
  assert.equal(isImageMime("application/pdf"), false);
});

test("the centre cannot type the expiry date: the field is greyed out and the server ignores a typed date", () => {
  const form = read("src/components/provider-trust.tsx");
  assert.match(form, /const licenceDoc = useLicenceDocument\(daycare\);\s*const dateLocked = licenceDoc\?\.uploadAvailable === true;/);
  assert.match(form, /disabled=\{dateLocked\}/);
  assert.match(form, /data-ke="provider-licence-expiry-locked"/);
  // Greying out a field is not a control. The save itself keeps the stored date.
  const save = read("src/lib/server/trust.ts");
  assert.match(save, /const dateLocked = licenceUploadAvailable\(\);/);
  const writes = save.match(/license_expiry = [^\n]+/g) || [];
  assert.ok(writes.length >= 3);
  for (const line of writes) {
    assert.match(line, /^license_expiry = case when \$\{dateLocked\} then license_expiry else \$\{expiry\}::date end,$/, line);
  }
  // The listing update is the other call that could carry a date: it drops it the same way.
  const listing = read("src/lib/server/claims.ts");
  assert.match(listing, /const licenseExpiry = licenceUploadAvailable\(\) \? null : \(data\.licenseExpiry \?\? ""\)\.trim\(\)\.slice\(0, 10\) \|\| null;/);
  assert.match(listing, /license_expiry = coalesce\(\$\{licenseExpiry\}, license_expiry\),/);
  // No other server code writes the listing's expiry date from a centre.
  const writers = [];
  for (const file of ["claims.ts", "trust.ts", "licence-document.server.ts", "approve-centre.ts", "provider.ts", "daycares.ts", "listing-details.ts"]) {
    let text = "";
    try { text = read(`src/lib/server/${file}`); } catch { continue; }
    if (/\blicense_expiry\s*=/.test(text)) writers.push(file);
  }
  assert.deepEqual(writers.sort(), ["claims.ts", "licence-document.server.ts", "trust.ts"]);
  // Under the upload, the read date sits in a disabled, read-only box. There is no editable date and no second upload.
  const status = read("src/components/licence-document-status.tsx");
  assert.match(status, /readOnly\s+disabled\s+aria-readonly="true"/);
  assert.doesNotMatch(status, /type="date"|type="file"/);
  assert.match(read("src/components/provider-listing-forms.tsx"), /<LicenceDocumentStatus daycare=\{daycare\} \/>/);
});

test("nobody is locked out: with no private storage in production the typed field stays", () => {
  const server = read("src/lib/server/licence-document.server.ts");
  assert.match(server, /if \(resolvePrivateR2Config\(env\)\.ok\) return true;\s*return \(env\.VERCEL_ENV \|\| ""\)\.trim\(\) !== "production";/);
  assert.match(read("src/components/licence-document-status.tsx"), /if \(!state\?\.uploadAvailable\) return null;/);
});

test("the existing licence upload queues the file for review, reads the date on the server, and changes nothing on the listing", () => {
  // One upload control: the route the Licence desk already used. No second upload path.
  const route = read("src/routes/api/license-docs.$daycareId.ts");
  assert.match(route, /await recordLicenceUpload\(\{ sql, userId, daycareId, storageRef: stored\.storageRef, body, mime: stored\.mime, filename: file\.name \}\);/);
  // The review step can never fail the upload itself.
  assert.match(route, /try \{\s*const \{ recordLicenceUpload \} = await import\("@\/lib\/server\/licence-document\.server"\);[\s\S]*?\} catch \(error\) \{/);
  const server = read("src/lib/server/licence-document.server.ts");
  const record = server.slice(server.indexOf("export async function recordLicenceUpload"), server.indexOf("export async function listLicenceDocumentsForReview"));
  assert.match(record, /\$\{input\.mime\}, \$\{input\.storageRef\}, \$\{read\.expiresOn\}, 'pending', now\(\)/);
  assert.doesNotMatch(record, /update daycares/);
  // The image the model sees is made on the server from the stored bytes, not sent by the browser.
  assert.match(server, /async function modelImage\(body: Buffer\)/);
  assert.match(server, /if \(!isImageMime\(input\.mime\)\) return none;/);
  assert.match(server, /return acceptLicenceRead\(result\.ok \? result\.data : null\);/);
  // An older upload that was never approved is replaced. Approved ones are kept.
  assert.match(record, /delete from centre_documents\s+where daycare_id = \$\{input\.daycareId\} and kind = \$\{LICENCE_DOC_KIND\} and review_status <> 'approved'/);
  // A licence file attached through the listing update is queued for review the same way.
  assert.match(read("src/lib/server/claims.ts"), /await recordLicenceUpload\(\{\s*sql,\s*userId: context\.userId,\s*daycareId: data\.daycareId,\s*storageRef: license,/);
  // No server function lets a centre send a date.
  const fns = read("src/lib/server/licence-document.ts");
  assert.doesNotMatch(fns, /uploadLicenceDocument/);
  const state = fns.slice(fns.indexOf("export const getLicenceDocument"), fns.indexOf("export const listLicenceDocumentsToReview"));
  assert.match(state, /await assertCentreCanMutateListing\(sql, context\.userId, daycareId\);/);
});

test("only a KidEase admin's approval writes the date, and a pending row is decided once", () => {
  const fns = read("src/lib/server/licence-document.ts");
  for (const name of ["listLicenceDocumentsToReview", "reviewLicenceDocument"]) {
    const body = fns.slice(fns.indexOf(`export const ${name}`));
    assert.match(body.slice(0, 700), /await requireAdmin\(context\.userId\);/, name);
  }
  const server = read("src/lib/server/licence-document.server.ts");
  const decide = server.slice(server.indexOf("export async function decideLicenceDocument"));
  assert.match(decide, /const date = reviewerLicenceDate\(input\.expiresOn\);\s*if \(!date\) throw new Error\("Enter the expiry date printed on the licence\."\);/);
  assert.equal((decide.match(/and review_status = 'pending'/g) || []).length, 2);
  assert.match(decide, /update daycares\s+set license_expiry = \$\{date\},/);
  // Approval clears a reviewer's "expired" mark. Suspended and revoked stay until a reviewer clears them.
  assert.match(decide, /case when lower\(btrim\(coalesce\(license_status, ''\)\)\) = 'expired' then 'unverified' else license_status end/);
  assert.match(decide, /if \(reason\.length < 3\) throw new Error\("Add a short reason\."\);/);
  const panel = read("src/components/admin-licence-documents.tsx");
  assert.match(panel, /data-ke="admin-licence-documents"/);
  assert.match(panel, /href=\{`\/api\/centre-documents\/\$\{row\.id\}`\}/);
  assert.match(panel, /The listing takes the date only when you approve\./);
  assert.match(read("src/components/admin-trust.tsx"), /<AdminLicenceDocuments \/>\s*<AdminLicenceCompliance \/>/);
});

const DOC_KEYS = [
  "licenceDocTitle", "licenceDocLead", "licenceDocReadDate", "licenceDocNoDate",
  "licenceDocPending", "licenceDocApproved", "licenceDocRejected", "licenceDocLocked",
];

function tsCopy(file, key) {
  const found = read(file).match(new RegExp(`\\n\\s+${key}: ("(?:[^"\\\\]|\\\\.)*"),\\n`));
  assert.ok(found, `${file} ${key}`);
  return JSON.parse(found[1]);
}

test("the upload wording is in English, French and the eight packs", () => {
  const all = { en: {}, fr: {} };
  for (const key of DOC_KEYS) {
    all.en[key] = tsCopy("src/lib/copy-en.ts", key);
    all.fr[key] = tsCopy("src/lib/copy-fr.ts", key);
  }
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) all[lang] = JSON.parse(read(`src/lib/i18n/${lang}.json`));
  for (const [lang, pack] of Object.entries(all)) {
    for (const key of DOC_KEYS) {
      assert.ok(String(pack[key] || "").trim().length > 3, `${lang} ${key}`);
      const blanks = String(pack[key]).match(/\{[a-z]+\}/g) || [];
      assert.deepEqual(blanks, key === "licenceDocRejected" ? ["{reason}"] : [], `${lang} ${key}`);
    }
  }
  assert.match(all.en.licenceDocLead, /The date cannot be typed in\./);
  assert.match(all.fr.licenceDocLead, /La date ne peut pas être saisie\./);
});

test("the capture tool can upload a file, and the sample licence is marked as a test fixture", () => {
  assert.match(read("scripts/desk-screens.mjs"), /else if \(step\.upload\) await page\.locator\(step\.upload\)\.first\(\)\.setInputFiles\(join\(root, String\(step\.file \|\| ""\)\)/);
  for (const name of ["licence-compliance", "licence-countdown", "licence-upload"]) {
    const spec = JSON.parse(read(`scripts/desk-screens-compare/${name}.json`));
    assert.equal(spec.prep[0].steps.find((step) => step.upload).file, "scripts/fixtures/licence-sample.jpg", name);
  }
});

test("a claim needs the licence document and an approved, current expiry date before it can be approved", async () => {
  const { planApproval, licenceFileFact, licenceExpiryFact, APPROVAL_CHECK_IDS } = await import("../src/lib/approve-live.ts");
  assert.ok(APPROVAL_CHECK_IDS.includes("licence_file") && APPROVAL_CHECK_IDS.includes("licence_expiry"));
  const now = new Date("2026-12-02T15:00:00Z");
  assert.equal(licenceFileFact({ licensePhoto: null }, []), false);
  assert.equal(licenceFileFact({ licensePhoto: " " }, [{ id: "c1", licensePhoto: "licenses/x.pdf" }]), true);
  assert.equal(licenceExpiryFact({ licenseExpiry: null }, now).ok, false);
  assert.equal(licenceExpiryFact({ licenseExpiry: "2026-12-01" }, now).ok, false);
  assert.equal(licenceExpiryFact({ licenseExpiry: "2026-12-10" }, now).ok, true); // inside the countdown still counts
  const centre = {
    id: "ab-kh2t", daycareId: "ab-kh2t", slug: "kids-world-daycare-kh2t", name: "Kids World Daycare", city: "Edmonton", province: "AB",
    lat: 53.5461, lng: -113.4938, licenseNumber: "70051797", licenseStatus: "unverified", screeningOnFile: false,
    staffScreeningAttested: true, claimStatus: "waiting", claimedAt: null, listingActive: true, ratingX10: 0, reviewCount: 0,
  };
  const claims = [{ id: "cl-1", status: "waiting", createdAt: "2026-09-01T00:00:00.000Z" }];
  assert.deepEqual(planApproval(centre, claims, [], now).health.failed.filter((id) => id.startsWith("licence")), ["licence_file", "licence_expiry"]);
  const ready = planApproval({ ...centre, licensePhoto: "licenses/ab-kh2t/lic.pdf", licenseExpiry: "2028-12-31" }, claims, [], now);
  assert.deepEqual(ready.health.failed.filter((id) => id.startsWith("licence")), []);
  // The approval query reads the date, and a claim's licence file is queued for the reviewer.
  const approve = read("src/lib/server/approve-centre.ts");
  assert.match(approve, /license_photo, license_expiry::text as license_expiry, license_status,/);
  assert.match(approve, /licenseExpiry: row\.license_expiry \? String\(row\.license_expiry\)\.slice\(0, 10\) : null,/);
  const claimsFile = read("src/lib/server/claims.ts");
  const hook = claimsFile.slice(claimsFile.indexOf('if (!moved[0]) throw new Error("No pending claim");'));
  assert.match(hook.slice(0, 1400), /select id from daycares where id = \$\{data\.daycareId\} and claimed_at is null limit 1[\s\S]{0,200}if \(unclaimed\[0\]\) \{[\s\S]{0,160}await recordLicenceUpload\(\{\s*sql,\s*userId: context\.userId,\s*daycareId: data\.daycareId,\s*storageRef: photo,/);
  // Claims that were already waiting get a review row from the file they sent. Claimed centres are left alone.
  const server = read("src/lib/server/licence-document.server.ts");
  const backfill = server.slice(server.indexOf("export async function queueWaitingClaimLicences"), server.indexOf("export async function listLicenceDocumentsForReview"));
  assert.match(backfill, /where lc\.status = 'waiting'/);
  assert.match(backfill, /and d\.license_expiry is null\s+and d\.claimed_at is null\s+and not exists \(/);
  assert.match(backfill, /limit \$\{CLAIM_LICENCE_BACKFILL_LIMIT\}/);
  assert.doesNotMatch(backfill, /update daycares|license_expiry =/);
  assert.match(read("src/lib/server/licence-document.ts"), /await requireAdmin\(context\.userId\);[\s\S]{0,220}listLicenceDocumentsForReview\(sql, context\.userId\)/);
  // The public enrol form is open to anyone, so its file never enters the listing's review list.
  const enrol = claimsFile.slice(claimsFile.indexOf("export const submitEnrollLicense"), claimsFile.indexOf("export const updateListing"));
  assert.doesNotMatch(enrol, /recordLicenceUpload/);
});

test("an approved licence document grants Licence verified only through the shared rule", () => {
  const server = read("src/lib/server/licence-document.server.ts");
  const decide = server.slice(server.indexOf("export async function decideLicenceDocument"));
  assert.match(decide, /select license_status, \(claimed_at is not null\) as claimed from daycares where id = \$\{daycareId\} limit 1/);
  assert.match(decide, /const badge = licenceApprovalGrantsBadge\(\{\s*licenseStatus: listing\[0\]\?\.license_status,\s*claimed: listing\[0\]\?\.claimed === true,\s*expiresOn: date,\s*\}\);/);
  assert.match(decide, /if \(badge\) \{[\s\S]{0,160}license_status = 'matched',\s*license_verification_source = 'admin',\s*license_verified_at = now\(\)\s*where id = \$\{daycareId\}\s*and lower\(btrim\(coalesce\(license_status, ''\)\)\) not in \('suspended', 'revoked'\)/);
  // Without the badge the old behaviour stands: the date, and an "expired" mark cleared.
  assert.match(decide, /\} else \{[\s\S]{0,260}case when lower\(btrim\(coalesce\(license_status, ''\)\)\) = 'expired' then 'unverified' else license_status end/);
  // A rejection never touches the listing.
  const reject = decide.slice(0, decide.indexOf("const date = reviewerLicenceDate"));
  assert.doesNotMatch(reject, /update daycares/);
  assert.match(reject, /badge: false/);
  const panel = read("src/components/admin-licence-documents.tsx");
  assert.match(panel, /result\.badge\s*\? `Approved\. Expiry date on the listing: \$\{result\.expiresOn\}\. Parents now see Licence verified\.`/);
});
