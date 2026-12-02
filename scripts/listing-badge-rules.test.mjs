/**
 * What a parent sees on a listing, badge by badge (Kyle, Dec 2: "the centre has to
 * be verified with proper documents on file for badges to show to parents").
 *
 * The four names from "What our badges mean":
 *   Catalogue-matched  the licence number is in KidEase's bundled provincial snapshot. No document was reviewed.
 *   Registry-checked   a person (admin or the operator) reviewed the licence against the registry.
 *   Claim verified     the operator proved they run the centre; KidEase approved the claim.
 *   Screening on file  required screening documents were reviewed and cleared.
 */
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";

await register(new URL("./alias-loader.mjs", import.meta.url), import.meta.url);
const { trustBadgesFor } = await import("../src/lib/trust.ts");

const labels = (item, surface) => trustBadgesFor(item, surface).map((badge) => badge.labelKey);
const PARENT_SURFACES = ["card", "parent"];

// A Manitoba centre whose licence number is in the bundled catalogue. Nothing reviewed by a person.
const catalogueOnly = {
  id: "mb-1001",
  province: "MB",
  licenseNumber: "MB-55501",
  licenseStatus: "matched",
  registryMatchState: "matched",
  licenseVerificationSource: "local_catalog",
};
// The same centre after an admin reviewed its licence.
const reviewed = { ...catalogueOnly, licenseVerificationSource: "admin" };
const reviewedDated = { ...reviewed, licenseVerifiedAt: "2026-11-20T15:00:00.000Z" };
// A centre outside Manitoba with no reviewed licence.
const noEvidence = { id: "on-2002", province: "ON", licenseNumber: "123456", licenseStatus: "unverified", registryMatchState: "unmatched" };

test("Catalogue-matched alone shows nothing to a parent; the daycare and admin still see it", () => {
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(catalogueOnly, surface), [], surface);
  assert.ok(labels(catalogueOnly, "provider").includes("trustCatalogueMatched"));
  assert.ok(labels(catalogueOnly, "admin").includes("trustCatalogueMatched"));
});

test("Registry-checked shows once a person has reviewed the licence", () => {
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(reviewed, surface), ["trustLicensedMatched"], surface);
  // With the review date on record it reads "Licence verified" and carries the date.
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(reviewedDated, surface), ["trustLicenceVerified"], surface);
});

test("Claim verified shows when the claim is approved and the licence is on record", () => {
  const approved = { ...reviewed, claimStatus: "approved", claimed: true, claimedAt: "2026-11-21T15:00:00.000Z", live: true };
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(approved, surface), ["trustLicensedMatched", "trustClaimVerified"], surface);
  // Still in review, or declined: no claim badge for parents.
  for (const claimStatus of ["pending", "waiting", "declined"]) {
    for (const surface of PARENT_SURFACES) {
      assert.ok(!labels({ ...reviewed, claimStatus, claimed: true }, surface).includes("trustClaimVerified"), `${claimStatus} ${surface}`);
    }
  }
  // Approved but held back from Live: not verified yet.
  for (const surface of PARENT_SURFACES) {
    assert.ok(!labels({ ...reviewed, claimStatus: "approved", live: false }, surface).includes("trustClaimVerified"), surface);
  }
});

test("Screening on file shows when the documents were cleared and the licence is on record", () => {
  const screened = { ...reviewed, screeningOnFile: true, screeningOnFileAt: "2026-11-22T15:00:00.000Z" };
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(screened, surface), ["trustLicensedMatched", "trustScreeningOnFile"], surface);
  // Nothing cleared and nothing attested: no screening badge.
  for (const surface of PARENT_SURFACES) assert.ok(!labels(reviewed, surface).some((key) => /Screening|Staff/.test(key)), surface);
});

test("a fully completed centre shows all three parent badges, in one order everywhere", () => {
  const complete = {
    ...reviewedDated,
    claimStatus: "approved",
    claimed: true,
    claimedAt: "2026-11-21T15:00:00.000Z",
    live: true,
    screeningOnFile: true,
    screeningOnFileAt: "2026-11-22T15:00:00.000Z",
  };
  for (const surface of PARENT_SURFACES) {
    assert.deepEqual(labels(complete, surface), ["trustLicenceVerified", "trustClaimVerified", "trustScreeningOnFile"], surface);
  }
});

test("without licence evidence a parent sees no badge at all, whatever else is set", () => {
  const claimedAndScreened = { ...noEvidence, claimStatus: "approved", claimed: true, live: true, screeningOnFile: true };
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(claimedAndScreened, surface), [], surface);
  // A catalogue key or a source row id is not a licence number.
  for (const licenseNumber of ["", "MB|home-123", "mb-1001"]) {
    for (const surface of PARENT_SURFACES) assert.deepEqual(labels({ ...reviewed, licenseNumber, claimStatus: "approved", live: true }, surface), [], `${licenseNumber} ${surface}`);
  }
});

test("an expired or suspended licence never shows as checked", () => {
  for (const licenseStatus of ["expired", "suspended"]) {
    for (const surface of PARENT_SURFACES) {
      const shown = labels({ ...reviewedDated, licenseStatus, claimStatus: "approved", live: true, screeningOnFile: true }, surface);
      assert.deepEqual(shown, [], `${licenseStatus} ${surface}`);
    }
  }
});

test("a stub province only counts after a person's review", () => {
  const ontarioCatalogue = { id: "on-3003", province: "ON", licenseNumber: "654321", licenseStatus: "matched", registryMatchState: "matched", licenseVerificationSource: "local_catalog" };
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels(ontarioCatalogue, surface), [], surface);
  for (const surface of PARENT_SURFACES) assert.deepEqual(labels({ ...ontarioCatalogue, licenseVerificationSource: "provider" }, surface), ["trustLicensedMatched"], surface);
});
