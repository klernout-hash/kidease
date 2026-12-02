/**
 * Approve → Live → trust.
 *
 * One decision: licence number on file (not a private PDF), screening or a
 * valid attestation, a single canonical claim, Approved + Live, duplicate
 * claims suppressed, and a map point inside the centre's city so Live search
 * can see it. Admin health is this result: never a green check that skips
 * a failed downstream step.
 */

import { geocode, haversineKm, type LatLng } from "./geo.ts";
import { licenceCompliance } from "./licence-compliance.ts";
import { isOperatorLicenseSource, normalizeLicenseStatus } from "./license-status.ts";
import { normalizeCentreName, normalizeLicenseNumber } from "./listing-identity.ts";
import { listingStatusFromClaim } from "./listing-status.ts";
import { isAdminOnlyListing } from "./listing-visibility.ts";
import { listingMatchesLocationLock, resolveLocationLock } from "./location-lock.ts";
import { isPlatformLive } from "./live.ts";

/** Same rule as officialLicenceNumber in licensing.ts. Inlined so Node tests avoid the @/ alias. */
function officialLicenceNumber(raw?: string | null, id?: string | null): string | null {
  const n = (raw || "").trim();
  if (!n || n === "—" || n.toLowerCase() === "unknown") return null;
  if (n.includes("|")) return null;
  if (id && n.toLowerCase() === id.toLowerCase()) return null;
  const tail = (id || "").split("-").pop() || "";
  if (/^\d{1,3}$/.test(n) && (!id || n === tail)) return null;
  return n;
}

/** Same metro window Explore uses when it locks a city. */
export const VERIFIED_CITY_KM = 40;

export const APPROVAL_CHECK_IDS = [
  "licence",
  "licence_file",
  "licence_expiry",
  "screening",
  "canonical_claim",
  "approved_live",
  "duplicates",
  "trust",
  "search_location",
  "search_memo",
] as const;

export type ApprovalCheckId = (typeof APPROVAL_CHECK_IDS)[number];

export type ApprovalCheck = {
  id: ApprovalCheckId;
  ok: boolean;
  detail: string;
};

export type ApprovalHealth = {
  ok: boolean;
  checks: ApprovalCheck[];
  failed: ApprovalCheckId[];
};

export type ApprovalCentre = {
  id?: string | null;
  daycareId?: string | null;
  slug?: string | null;
  name?: string | null;
  city?: string | null;
  province?: string | null;
  lat?: number | null;
  lng?: number | null;
  licenseNumber?: string | null;
  licensePhoto?: string | null;
  /** YYYY-MM-DD on the listing. Only a KidEase review of the licence document sets it. */
  licenseExpiry?: string | null;
  licenseStatus?: string | null;
  licenseVerificationSource?: string | null;
  screeningOnFile?: boolean | null;
  staffScreeningAttested?: boolean | null;
  visibility?: string | null;
  isTest?: boolean | number | null;
  claimStatus?: string | null;
  claimedAt?: string | null;
  listingActive?: boolean | null;
  live?: boolean | null;
  ratingX10?: number | null;
  reviewCount?: number | null;
  submittedAt?: string | null;
};

export type ApprovalClaim = {
  id: string;
  status?: string | null;
  createdAt?: string | null;
  licensePhoto?: string | null;
};

const APPROVED_CLAIM = new Set(["approved", "live", "active", "published"]);

/**
 * An owner claim, not the public Live flag.
 * Admin-only and test centres stay off the public catalogue, and they can still be claimed.
 */
export function listingHasOwnerClaim(centre: {
  claimed?: boolean | null;
  claimStatus?: string | null;
  claimedAt?: string | null;
}): boolean {
  if (centre.claimed) return true;
  if ((centre.claimedAt || "").trim()) return true;
  return APPROVED_CLAIM.has((centre.claimStatus || "").trim().toLowerCase());
}

export type VerifiedSearchPoint = LatLng & {
  source: "listing" | "city";
  eligible: boolean;
};

function centreId(centre: ApprovalCentre) {
  return (centre.daycareId || centre.id || "").trim();
}

function finitePin(lat?: number | null, lng?: number | null): LatLng | null {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (la === 0 && ln === 0) return null;
  return { lat: la, lng: ln };
}

export function hasApprovalLicence(
  centre: Pick<ApprovalCentre, "id" | "daycareId" | "licenseNumber" | "licenseStatus">,
): boolean {
  const status = normalizeLicenseStatus(centre.licenseStatus);
  if (status === "expired" || status === "suspended") return false;
  return Boolean(officialLicenceNumber(centre.licenseNumber, centreId(centre)));
}

/**
 * Licence evidence Admin and the public page share.
 * A bare number, or Missing / unverified, is not enough for Live trust badges.
 * Alberta needs an operator source. Manitoba may match the local catalogue.
 */
export function hasLicenceEvidence(
  centre: Pick<ApprovalCentre, "id" | "daycareId" | "licenseNumber" | "licenseStatus" | "licenseVerificationSource" | "province">,
): boolean {
  if (!hasApprovalLicence(centre)) return false;
  if (normalizeLicenseStatus(centre.licenseStatus) !== "matched") return false;
  if (isOperatorLicenseSource(centre.licenseVerificationSource)) return true;
  return (centre.province || "").trim().toUpperCase() === "MB";
}

export function hasApprovalScreening(
  centre: Pick<ApprovalCentre, "screeningOnFile" | "staffScreeningAttested">,
): boolean {
  return Boolean(centre.screeningOnFile || centre.staffScreeningAttested);
}

/** Same screening words Admin, the public strip, and the daycare desk share. */
export function approvalScreeningFact(
  centre: Pick<ApprovalCentre, "screeningOnFile" | "staffScreeningAttested">,
): { id: "on_file" | "attested" | "missing"; status: string; tone: "ready" | "missing" } {
  if (centre.screeningOnFile) return { id: "on_file", status: "On file", tone: "ready" };
  if (centre.staffScreeningAttested) return { id: "attested", status: "Attested", tone: "ready" };
  return { id: "missing", status: "Not attested", tone: "missing" };
}

/** Live centres are already on KidEase. Guests and parents must not see a claim prompt. */
export function showPublicClaimPrompt(centre: {
  claimed?: boolean | null;
  live?: boolean | null;
  claimStatus?: string | null;
  claimedAt?: string | null;
}): boolean {
  if (centre.live) return false;
  if (centre.claimed) return false;
  const raw = (centre.claimStatus || "").trim().toLowerCase();
  if (APPROVED_CLAIM.has(raw)) return false;
  const status = listingStatusFromClaim(centre.claimStatus, {
    live: false,
    claimedAt: centre.claimedAt,
  });
  return status !== "live";
}

/**
 * Claim button on a public browse card.
 * Live, already claimed, and approved centres stay off it.
 * A licensed catalogue row is not Live, and open spots are not Live.
 * Government browsing does not grant a claim. An unpublished row is not eligible.
 */
export function publicBrowseClaim(input: {
  role?: string | null;
  listingActive?: boolean | null;
  claimed?: boolean | null;
  live?: boolean | null;
  claimStatus?: string | null;
  claimedAt?: string | null;
}): boolean {
  if (input.role === "government") return false;
  if (input.listingActive === false) return false;
  return showPublicClaimPrompt(input);
}

export function approvalLicenseSource(current?: string | null): string {
  if (isOperatorLicenseSource(current)) return (current || "").trim().toLowerCase();
  return "admin";
}

/**
 * Map point Live search should use. A pin already inside the centre's city
 * stays. A missing or out-of-city pin (Winnipeg coords on an Edmonton listing)
 * uses the verified city so Edmonton Live search can include the centre.
 */
export function verifiedSearchPoint(
  centre: Pick<ApprovalCentre, "city" | "province" | "lat" | "lng">,
): VerifiedSearchPoint {
  const pin = finitePin(centre.lat, centre.lng);
  const cityName = (centre.city || "").trim();
  const city = cityName ? geocode(cityName) || geocode([cityName, centre.province].filter(Boolean).join(", ")) : null;
  if (city && pin && haversineKm(pin, city) <= VERIFIED_CITY_KM) {
    return { ...pin, source: "listing", eligible: true };
  }
  if (city) return { lat: city.lat, lng: city.lng, source: "city", eligible: true };
  if (pin) return { ...pin, source: "listing", eligible: true };
  return { lat: 0, lng: 0, source: "listing", eligible: false };
}

/**
 * Centres that belong in this Live search. Licence evidence, an approved
 * claim, and a verified pin or city point inside the radius. Waiting and
 * unlicensed rows stay out. Name filtering stays with the caller.
 */
export function centresInLiveSearch<T extends ApprovalCentre>(
  centres: readonly T[],
  input: {
    origin: LatLng;
    radiusKm: number;
    label?: string | null;
  },
): T[] {
  return centres.filter((centre) => {
    if (isAdminOnlyListing(centre)) return false;
    return liveSearchHit({
      origin: input.origin,
      radiusKm: input.radiusKm,
      label: input.label,
      centre,
    });
  });
}

export function liveSearchHit(input: {
  origin: LatLng;
  radiusKm: number;
  label?: string | null;
  centre: ApprovalCentre;
}): boolean {
  if (!hasLicenceEvidence(input.centre)) return false;
  const point = verifiedSearchPoint(input.centre);
  if (!point.eligible) return false;
  if (haversineKm(input.origin, point) > input.radiusKm) return false;
  const id = centreId(input.centre) || "centre";
  const live = isPlatformLive(id, Boolean(input.centre.claimedAt), {
    listingActive: input.centre.listingActive !== false,
    ratingX10: input.centre.ratingX10 ?? 0,
    reviewCount: input.centre.reviewCount ?? 0,
    claimStatus: input.centre.claimStatus,
    claimedAt: input.centre.claimedAt,
  });
  if (!live) return false;
  const lock = resolveLocationLock({
    lat: input.origin.lat,
    lng: input.origin.lng,
    label: input.label || [input.centre.city, input.centre.province].filter(Boolean).join(", "),
  });
  return listingMatchesLocationLock(
    { city: input.centre.city, province: input.centre.province },
    lock,
  );
}

/** Strong public treatment. Statuses only: callers must not pass document refs. */
export function publicApprovalEligible(centre: ApprovalCentre): boolean {
  const status = (centre.claimStatus || "").trim().toLowerCase();
  if (!APPROVED_CLAIM.has(status)) return false;
  if (centre.live === false) return false;
  if (centre.listingActive === false) return false;
  if (!hasLicenceEvidence(centre)) return false;
  if (!hasApprovalScreening(centre)) return false;
  if (!verifiedSearchPoint(centre).eligible) return false;
  const id = centreId(centre) || "centre";
  return isPlatformLive(id, Boolean(centre.claimedAt) || status === "approved", {
    listingActive: true,
    ratingX10: centre.ratingX10 ?? 0,
    reviewCount: centre.reviewCount ?? 0,
    claimStatus: status,
    claimedAt: centre.claimedAt,
  });
}

/**
 * Admin summary for the licence *number*. A stored PDF is a separate fact
 * (FILES / license_photo). "Licence number on file" must not read as a file.
 */
export function adminLicenceFact(input: {
  licensePhoto?: string | null;
  licenseNumber?: string | null;
  licenseStatus?: string | null;
  id?: string | null;
  daycareId?: string | null;
}): { status: string; tone: "ready" | "missing" | "attention" } {
  const licenseStatus = normalizeLicenseStatus(input.licenseStatus);
  const number = officialLicenceNumber(input.licenseNumber, input.daycareId || input.id);
  const hasPhoto = Boolean((input.licensePhoto || "").trim());
  if (licenseStatus === "expired") {
    if (number && !hasPhoto) return { status: `Licence number on file · ${number} · expired`, tone: "attention" };
    return { status: number ? `Submitted · ${number} · expired` : "Submitted · expired", tone: "attention" };
  }
  if (licenseStatus === "suspended") {
    if (number && !hasPhoto) return { status: `Licence number on file · ${number} · suspended`, tone: "attention" };
    return { status: number ? `Submitted · ${number} · suspended` : "Submitted · suspended", tone: "attention" };
  }
  if (!hasPhoto && !number) return { status: "Missing", tone: "missing" };
  if (number && !hasPhoto) return { status: `Licence number on file · ${number}`, tone: "ready" };
  if (licenseStatus === "matched") return { status: "Submitted · matched", tone: "ready" };
  return { status: "Submitted", tone: "ready" };
}

/** FILES empty state. Names the saved number so it is not mistaken for a PDF. */
export function licenceFileMissingCopy(input: {
  licenseNumber?: string | null;
  daycareId?: string | null;
  id?: string | null;
  storefrontPresent?: boolean;
}): string {
  const number = officialLicenceNumber(input.licenseNumber, input.daycareId || input.id);
  if (input.storefrontPresent) {
    return number
      ? `Licence number ${number} is saved. No licence file uploaded yet.`
      : "No licence file uploaded yet.";
  }
  return number
    ? `Licence number ${number} is saved. No licence or storefront file on this claim yet.`
    : "No licence or storefront file on this claim yet.";
}

export function selectCanonicalClaim(claims: ApprovalClaim[]): {
  canonicalId: string | null;
  suppressIds: string[];
} {
  const open = claims.filter((claim) => (claim.status || "").trim().toLowerCase() !== "superseded");
  if (!open.length) return { canonicalId: null, suppressIds: [] };
  const ranked = [...open].sort((a, b) => claimRank(b) - claimRank(a) || timeDesc(a.createdAt, b.createdAt));
  const canonicalId = ranked[0]?.id ?? null;
  return {
    canonicalId,
    suppressIds: open.map((claim) => claim.id).filter((id) => id !== canonicalId),
  };
}

function claimRank(claim: ApprovalClaim) {
  const status = (claim.status || "").trim().toLowerCase();
  if (status === "approved") return 4;
  if (status === "verified" || status === "waiting") return 3;
  if ((claim.licensePhoto || "").trim()) return 2;
  if (status === "pending") return 1;
  return 0;
}

function timeDesc(a?: string | null, b?: string | null) {
  const at = Date.parse(a || "") || 0;
  const bt = Date.parse(b || "") || 0;
  return bt - at;
}

function placeKey(centre: Pick<ApprovalCentre, "name" | "city" | "province">) {
  const name = normalizeCentreName(centre.name || "");
  const city = (centre.city || "").trim().toLowerCase();
  const province = (centre.province || "").trim().toLowerCase();
  if (!name || !city) return "";
  return `${name}|${city}|${province}`;
}

/** Same centre when the licence matches, or the name and city match and they do not carry two different licences. */
export function sameReviewCentre(
  a: Pick<ApprovalCentre, "id" | "daycareId" | "name" | "city" | "province" | "licenseNumber">,
  b: Pick<ApprovalCentre, "id" | "daycareId" | "name" | "city" | "province" | "licenseNumber">,
): boolean {
  const left = officialLicenceNumber(a.licenseNumber, centreId(a));
  const right = officialLicenceNumber(b.licenseNumber, centreId(b));
  if (left && right) return normalizeLicenseNumber(left) === normalizeLicenseNumber(right);
  const placeA = placeKey(a);
  const placeB = placeKey(b);
  return Boolean(placeA && placeA === placeB);
}

function cardScore(centre: ApprovalCentre) {
  const status = (centre.claimStatus || "").trim().toLowerCase();
  let score = 0;
  if (centre.live || APPROVED_CLAIM.has(status)) score += 100;
  if (officialLicenceNumber(centre.licenseNumber, centreId(centre))) score += 20;
  if (hasApprovalScreening(centre)) score += 5;
  return score;
}

function clusterReviewCards<T extends ApprovalCentre>(rows: T[]): T[][] {
  const licensed = new Map<string, T[]>();
  const open: T[][] = [];
  for (const row of rows) {
    const licence = officialLicenceNumber(row.licenseNumber, centreId(row));
    if (licence) {
      const key = normalizeLicenseNumber(licence);
      const list = licensed.get(key) ?? [];
      list.push(row);
      licensed.set(key, list);
      continue;
    }
    const place = placeKey(row);
    const existing = place ? open.find((group) => placeKey(group[0]!) === place) : undefined;
    if (existing) existing.push(row);
    else open.push([row]);
  }
  const groups = [...licensed.values()];
  for (const group of open) {
    const hits = groups.filter((licensedGroup) => sameReviewCentre(licensedGroup[0]!, group[0]!));
    if (hits.length === 1) hits[0]!.push(...group);
    else groups.push(group);
  }
  return groups;
}

/** One card per centre. Live / licensed row wins; the rest leave the review queue. */
export function collapseDuplicateReviewCards<T extends ApprovalCentre>(rows: T[]): T[] {
  const kept: T[] = [];
  for (const list of clusterReviewCards(rows)) {
    const winner = [...list].sort(
      (a, b) => cardScore(b) - cardScore(a) || timeDesc(a.submittedAt, b.submittedAt) || centreId(a).localeCompare(centreId(b)),
    )[0];
    if (winner && (winner.claimStatus || "").trim().toLowerCase() !== "superseded") kept.push(winner);
  }
  return kept;
}

export function duplicateDaycareIds(canonical: ApprovalCentre, others: ApprovalCentre[]): string[] {
  const clustered = clusterReviewCards([canonical, ...others.filter((row) => centreId(row) !== centreId(canonical))]);
  const group = clustered.find((list) => list.some((row) => centreId(row) === centreId(canonical))) ?? [];
  return group
    .map((row) => centreId(row))
    .filter((id) => id && id !== centreId(canonical) && id);
}

export function canOfferApprove(listingStatus: string) {
  return listingStatus !== "live";
}

function failedIds(checks: ApprovalCheck[]): ApprovalCheckId[] {
  return checks.filter((check) => !check.ok).map((check) => check.id);
}

/** The licence document itself: on the listing, or on any claim for it. */
export function licenceFileFact(centre: Pick<ApprovalCentre, "licensePhoto">, claims: readonly ApprovalClaim[] = []): boolean {
  if ((centre.licensePhoto || "").trim()) return true;
  return claims.some((claim) => (claim.licensePhoto || "").trim());
}

/**
 * The expiry date a reviewer approved from the licence document. It has to be on the
 * listing and not passed. "Due soon" still passes: the centre is warned on its desk.
 */
export function licenceExpiryFact(
  centre: Pick<ApprovalCentre, "licenseExpiry">,
  now: Date = new Date(),
): { ok: boolean; detail: string } {
  const result = licenceCompliance({ licenseExpiry: centre.licenseExpiry }, now);
  if (!result.expiry) {
    return { ok: false, detail: "No approved licence expiry date: review the licence document under Trust first" };
  }
  if (result.state === "expired") {
    return { ok: false, detail: `Licence expired on ${result.expiry}: the centre needs to upload its renewed licence` };
  }
  return { ok: true, detail: `Licence expiry date ${result.expiry} approved from the document` };
}

export function planApproval(
  centre: ApprovalCentre,
  claims: ApprovalClaim[],
  duplicates: ApprovalCentre[] = [],
  now: Date = new Date(),
): {
  ok: boolean;
  health: ApprovalHealth;
  canonicalClaimId: string | null;
  suppressClaimIds: string[];
  suppressDaycareIds: string[];
  next: ApprovalCentre | null;
  /** Screening or trust was not required because this row is a QA fixture. */
  qaGateBypass: boolean;
} {
  const number = officialLicenceNumber(centre.licenseNumber, centreId(centre));
  const licenceOk = hasApprovalLicence(centre);
  const qaFixture = isAdminOnlyListing(centre);
  const screeningRecorded = hasApprovalScreening(centre);
  const screeningBypass = qaFixture && !screeningRecorded;
  const screeningOk = screeningRecorded || screeningBypass;
  const chosen = selectCanonicalClaim(claims);
  // Kyle, Dec 2 2026: a claim is approved only with the licence document on file and an expiry
  // date a reviewer approved from it. A QA fixture is exempt, like screening, and stays off search.
  const licenceFile = licenceFileFact(centre, claims);
  const licenceFileBypass = qaFixture && !licenceFile;
  const licenceFileOk = licenceFile || licenceFileBypass;
  const expiry = licenceExpiryFact(centre, now);
  const licenceExpiryBypass = qaFixture && !expiry.ok;
  const licenceExpiryOk = expiry.ok || licenceExpiryBypass;
  const point = verifiedSearchPoint(centre);
  const next: ApprovalCentre = {
    ...centre,
    id: centreId(centre),
    claimStatus: "approved",
    claimedAt: centre.claimedAt || new Date(0).toISOString(),
    live: true,
    listingActive: centre.listingActive !== false,
    lat: point.lat,
    lng: point.lng,
    licenseNumber: number,
    licenseStatus: "matched",
    licenseVerificationSource: approvalLicenseSource(centre.licenseVerificationSource),
  };
  const city = geocode((centre.city || "").trim());
  const origin = city ?? (point.eligible ? point : null);
  const searchOk = Boolean(
    origin &&
      liveSearchHit({
        origin,
        radiusKm: 25,
        label: [centre.city, centre.province].filter(Boolean).join(", "),
        centre: next,
      }),
  );
  const trustRecorded = publicApprovalEligible(next);
  const trustBypass = qaFixture && !trustRecorded;
  const trustOk = trustRecorded || trustBypass;
  const qaGateBypass = screeningBypass || trustBypass || licenceFileBypass || licenceExpiryBypass;
  const blockers: ApprovalCheck[] = [
    {
      id: "licence",
      ok: licenceOk,
      detail: licenceOk ? `Licence number ${number} is on file` : "Licence number is missing",
    },
    {
      id: "licence_file",
      ok: licenceFileOk,
      detail: licenceFileBypass
        ? "QA fixture: a licence document was not required. This centre stays off public search."
        : licenceFileOk
          ? "Licence document is on file"
          : "Licence document is missing: ask the centre to upload its licence",
    },
    {
      id: "licence_expiry",
      ok: licenceExpiryOk,
      detail: licenceExpiryBypass ? "QA fixture: an approved expiry date was not required. This centre stays off public search." : expiry.detail,
    },
    {
      id: "screening",
      ok: screeningOk,
      detail: screeningBypass
        ? "QA fixture: screening attestation was not required. A missing storefront photo does not block this approval. This centre stays off public search."
        : screeningOk
          ? "Screening requirement met"
          : "Screening is not attested",
    },
    {
      id: "canonical_claim",
      ok: true,
      detail: chosen.canonicalId ? "Canonical claim selected" : "No separate claim row: listing approval stands",
    },
    {
      id: "search_location",
      ok: searchOk,
      detail: qaFixture
        ? searchOk
          ? "QA fixture stays out of public Live search"
          : "Verified location is outside Live search"
        : searchOk
          ? "Live search includes the verified location"
          : "Verified location is outside Live search",
    },
    {
      id: "trust",
      ok: trustOk,
      detail: trustBypass
        ? "QA fixture: trust eligibility was not required. This centre stays off public search."
        : trustOk
          ? "Public trust fields match"
          : "Trust fields are not eligible",
    },
  ];
  const suppressDaycareIds = duplicateDaycareIds(centre, duplicates);
  if (blockers.some((check) => !check.ok)) {
    return {
      ok: false,
      health: { ok: false, checks: blockers, failed: failedIds(blockers) },
      canonicalClaimId: chosen.canonicalId,
      suppressClaimIds: [],
      suppressDaycareIds: [],
      next: null,
      qaGateBypass: false,
    };
  }
  const checks: ApprovalCheck[] = [
    ...blockers,
    { id: "approved_live", ok: true, detail: "Approved and Live" },
    {
      id: "duplicates",
      ok: true,
      detail:
        chosen.suppressIds.length || suppressDaycareIds.length
          ? "Duplicate claims suppressed"
          : "No duplicate claims",
    },
    { id: "search_memo", ok: true, detail: "Search memo cleared" },
  ];
  return {
    ok: true,
    health: { ok: true, checks, failed: [] },
    canonicalClaimId: chosen.canonicalId,
    suppressClaimIds: chosen.suppressIds,
    suppressDaycareIds,
    next,
    qaGateBypass,
  };
}

export function approvalHealthSummary(health: ApprovalHealth): { title: string; body: string } {
  if (health.ok) {
    const qaHidden = health.checks.some(
      (check) => check.id === "search_location" && check.detail.includes("QA fixture"),
    );
    if (qaHidden) {
      return {
        title: "Approval checks passed",
        body: "Approved for daycare desk testing. This QA fixture stays out of public Live search.",
      };
    }
    return {
      title: "Approval checks passed",
      body: "Live, search, and trust succeeded. Parents can find this centre in Live search.",
    };
  }
  const failed = health.checks.filter((check) => !check.ok).map((check) => check.detail);
  return {
    title: "Approval did not complete",
    body: failed.length
      ? `${failed.join(". ")}. The centre was not marked Live.`
      : "A downstream check failed. The centre was not marked Live.",
  };
}

/** What the Approve click should say. A failed check is not a saved Live listing. */
export function approvalClickFeedback(
  result: { ok?: boolean; health?: ApprovalHealth | null } | null | undefined,
): { saved: boolean; title: string; body: string } {
  if (result?.ok && result.health?.ok) {
    const summary = approvalHealthSummary(result.health);
    return { saved: true, title: summary.title, body: summary.body };
  }
  if (result?.health) {
    const summary = approvalHealthSummary(result.health);
    return { saved: false, title: summary.title, body: summary.body };
  }
  return {
    saved: false,
    title: "Approval did not complete",
    body: "The centre was not marked Live.",
  };
}
