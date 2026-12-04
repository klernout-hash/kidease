import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  BADGE_AT_RISK_DAYS,
  BADGE_TIER_RULES,
  BADGE_TIERS,
  badgeGates,
  badgeTierBelow,
  badgeTierChecks,
  badgeTierGaps,
  nextBadgeTier,
  qualifiedBadgeTier,
  qualifiesForBadgeTier,
  settleBadgeTier,
  badgeUntrackedDocuments,
} from "../src/lib/badge-tiers.ts";
import { BADGE_UNTRACKED_FACTS, badgeInputFromRow, badgeLicenceValid, isMonthlyBadgeCheck } from "../src/lib/badge-facts.ts";
import { evaluateTopRated } from "../src/lib/top-rated.ts";

const NOW = Date.parse("2026-12-02T15:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

/** A centre that passes every tier. */
function centre(extra = {}) {
  return {
    now: NOW,
    rating12mo: 4.9,
    reviewCount12mo: 12,
    licencesValid: true,
    certificatesValid: true,
    screeningsValid: true,
    repliesWithin24hPct: 95,
    spotsConfirmedAt: NOW - 2 * DAY,
    upheldSafetyReports12mo: 0,
    ...extra,
  };
}

test("the numbers match the badge program of 2 Dec 2026", () => {
  assert.deepEqual(BADGE_TIERS, ["rising", "gold", "elite"]);
  assert.deepEqual(BADGE_TIER_RULES.rising, { minRating: 4.5, minReviews: 3, minReplyPct: 75, spotDays: 30, needsCertificates: false });
  assert.deepEqual(BADGE_TIER_RULES.gold, { minRating: 4.7, minReviews: 6, minReplyPct: 85, spotDays: 21, needsCertificates: true });
  assert.deepEqual(BADGE_TIER_RULES.elite, { minRating: 4.8, minReviews: 10, minReplyPct: 90, spotDays: 14, needsCertificates: true });
  assert.equal(BADGE_AT_RISK_DAYS, 14);
});

test("each tier turns on exactly at its own numbers", () => {
  const at = (tier) => {
    const rule = BADGE_TIER_RULES[tier];
    return centre({
      rating12mo: rule.minRating,
      reviewCount12mo: rule.minReviews,
      repliesWithin24hPct: rule.minReplyPct,
      spotsConfirmedAt: NOW - rule.spotDays * DAY,
    });
  };
  assert.equal(qualifiedBadgeTier(at("rising")), "rising");
  assert.equal(qualifiedBadgeTier(at("gold")), "gold");
  assert.equal(qualifiedBadgeTier(at("elite")), "elite");
  for (const tier of BADGE_TIERS) {
    const rule = BADGE_TIER_RULES[tier];
    const below = badgeTierBelow(tier);
    assert.equal(qualifiedBadgeTier({ ...at(tier), rating12mo: rule.minRating - 0.01 }), below, `${tier} rating`);
    assert.equal(qualifiedBadgeTier({ ...at(tier), reviewCount12mo: rule.minReviews - 1 }), below, `${tier} reviews`);
    assert.equal(qualifiedBadgeTier({ ...at(tier), repliesWithin24hPct: rule.minReplyPct - 1 }), below, `${tier} replies`);
    assert.equal(qualifiedBadgeTier({ ...at(tier), spotsConfirmedAt: NOW - (rule.spotDays + 1) * DAY }), below, `${tier} spots`);
  }
});

test("Rising Star does not need staff certificates; Gold Star and Elite do", () => {
  const noCertificates = centre({ certificatesValid: false });
  assert.equal(qualifiesForBadgeTier(noCertificates, "rising"), true);
  assert.equal(qualifiesForBadgeTier(noCertificates, "gold"), false);
  assert.equal(qualifiesForBadgeTier(noCertificates, "elite"), false);
  assert.equal(qualifiedBadgeTier(noCertificates), "rising");
  assert.equal(qualifiedBadgeTier(centre({ screeningsValid: false })), "none");
});

test("the two trust gates remove every badge, whatever the numbers", () => {
  assert.deepEqual(badgeGates(centre()), { licence: true, safety: true, pass: true });
  assert.equal(qualifiedBadgeTier(centre({ licencesValid: false })), "none");
  assert.equal(qualifiedBadgeTier(centre({ upheldSafetyReports12mo: 1 })), "none");
  assert.equal(badgeGates(centre({ upheldSafetyReports12mo: 1 })).pass, false);
});

test("missing facts fail closed", () => {
  assert.equal(qualifiedBadgeTier(centre({ rating12mo: null })), "none");
  assert.equal(qualifiedBadgeTier(centre({ repliesWithin24hPct: null })), "none");
  assert.equal(qualifiedBadgeTier(centre({ spotsConfirmedAt: null })), "none");
  assert.equal(qualifiedBadgeTier(centre({ spotsConfirmedAt: NOW + DAY })), "none", "a confirmation dated in the future does not count");
});

test("Gold Star Elite is the Top Rated rule, unchanged", () => {
  const ratings = [null, 4.4, 4.5, 4.7, 4.79, 4.8, 5];
  const reviews = [0, 3, 6, 9, 10];
  const replies = [null, 74, 85, 89, 90];
  const spots = [null, NOW - 14 * DAY, NOW - 15 * DAY];
  const flags = [true, false];
  let compared = 0;
  for (const rating12mo of ratings) for (const reviewCount12mo of reviews) for (const repliesWithin24hPct of replies) for (const spotsConfirmedAt of spots)
    for (const licencesValid of flags) for (const certificatesValid of flags) for (const upheldSafetyReports12mo of [0, 1]) {
      const input = centre({ rating12mo, reviewCount12mo, repliesWithin24hPct, spotsConfirmedAt, licencesValid, certificatesValid, upheldSafetyReports12mo });
      assert.equal(qualifiesForBadgeTier(input, "elite"), evaluateTopRated(input).pass);
      compared += 1;
    }
  assert.ok(compared > 2000);
});

test("the progress tracker names exactly what the next tier needs", () => {
  // The program's own example: "Gold Star: 1 more verified review · reply rate 82% (needs 85%)".
  const input = centre({ rating12mo: 4.8, reviewCount12mo: 5, repliesWithin24hPct: 82, spotsConfirmedAt: NOW - 9 * DAY });
  const held = qualifiedBadgeTier(input);
  assert.equal(held, "rising");
  const next = nextBadgeTier(held);
  assert.equal(next, "gold");
  assert.deepEqual(badgeTierGaps(input, next), [
    { id: "reviews", pass: false, current: 5, target: 6, tracked: true },
    { id: "replies", pass: false, current: 82, target: 85, tracked: true },
  ]);
  assert.equal(badgeTierChecks(input, next).find((check) => check.id === "spots").current, 9);
  assert.equal(nextBadgeTier("none"), "rising");
  assert.equal(nextBadgeTier("elite"), null);
});

test("a centre moves up the moment it qualifies, without waiting for the monthly check", () => {
  assert.deepEqual(settleBadgeTier({ held: "none", qualified: "rising", gatesPass: true, atRiskSince: null, now: NOW, monthlyCheck: false }), { tier: "rising", atRiskSince: null });
  assert.deepEqual(settleBadgeTier({ held: "rising", qualified: "elite", gatesPass: true, atRiskSince: NOW - 3 * DAY, now: NOW, monthlyCheck: false }), { tier: "elite", atRiskSince: null });
});

test("a slip is warned for 14 days, then the badge steps down one tier at a monthly check", () => {
  const base = { held: "elite", qualified: "rising", gatesPass: true, now: NOW };
  // First sight of the slip: keep the badge, start the warning.
  assert.deepEqual(settleBadgeTier({ ...base, atRiskSince: null, monthlyCheck: true }), { tier: "elite", atRiskSince: NOW });
  // Warned for 13 days: still no step down, even on the 1st.
  assert.deepEqual(settleBadgeTier({ ...base, atRiskSince: NOW - 13 * DAY, monthlyCheck: true }), { tier: "elite", atRiskSince: NOW - 13 * DAY });
  // Warned for 14 days but it is not the monthly check: still held.
  assert.deepEqual(settleBadgeTier({ ...base, atRiskSince: NOW - 14 * DAY, monthlyCheck: false }), { tier: "elite", atRiskSince: NOW - 14 * DAY });
  // Warned for 14 days on the monthly check: one tier down, and a fresh warning because Gold is still out of reach.
  assert.deepEqual(settleBadgeTier({ ...base, atRiskSince: NOW - 14 * DAY, monthlyCheck: true }), { tier: "gold", atRiskSince: NOW });
  // Stepping down onto the tier the numbers support clears the warning.
  assert.deepEqual(settleBadgeTier({ held: "gold", qualified: "rising", gatesPass: true, atRiskSince: NOW - 20 * DAY, now: NOW, monthlyCheck: true }), { tier: "rising", atRiskSince: null });
  assert.deepEqual(settleBadgeTier({ held: "rising", qualified: "none", gatesPass: true, atRiskSince: NOW - 20 * DAY, now: NOW, monthlyCheck: true }), { tier: "none", atRiskSince: null });
});

test("a failed trust gate removes the badge at once, with no warning period", () => {
  assert.deepEqual(settleBadgeTier({ held: "elite", qualified: "none", gatesPass: false, atRiskSince: null, now: NOW, monthlyCheck: false }), { tier: "none", atRiskSince: null });
});

test("a fact that is not tracked yet blocks the tiers that need it, and only those", () => {
  const input = centre({ untracked: ["certificates"] });
  assert.equal(qualifiedBadgeTier(input), "rising");
  const docs = badgeTierChecks(input, "gold").find((check) => check.id === "documents");
  assert.equal(docs.tracked, false);
  assert.equal(docs.pass, false);
  assert.equal(docs.current, 2);
  assert.equal(badgeTierChecks(input, "rising").every((check) => check.tracked && check.pass), true);
  assert.deepEqual(badgeUntrackedDocuments(input, "elite"), ["certificates"]);
  assert.deepEqual(badgeUntrackedDocuments(input, "rising"), []);
  // An untracked licence can never pass the trust gate.
  assert.equal(badgeGates(centre({ untracked: ["licence"] })).pass, false);
  // A held Gold Star with certificates untracked is warned, then steps down to Rising Star.
  const qualified = qualifiedBadgeTier(input);
  const warned = settleBadgeTier({ held: "gold", qualified, gatesPass: true, atRiskSince: null, now: NOW, monthlyCheck: false });
  assert.deepEqual(warned, { tier: "gold", atRiskSince: NOW });
  const later = NOW + (BADGE_AT_RISK_DAYS + 1) * DAY;
  assert.deepEqual(settleBadgeTier({ held: "gold", qualified, gatesPass: true, atRiskSince: NOW, now: later, monthlyCheck: true }), { tier: "rising", atRiskSince: null });
});

function row(extra = {}) {
  return {
    reviewCount: 4,
    ratingAvg: 4.666,
    repliesAsked: 20,
    repliesWithin24h: 16,
    spotsConfirmedAt: new Date(NOW - 10 * DAY).toISOString(),
    licenseStatus: "matched",
    licenseExpiry: "2027-08-31",
    screeningOnFile: true,
    upheldSafetyReports: 0,
    ...extra,
  };
}

test("stored rows become badge facts; certificates are not tracked yet", () => {
  assert.deepEqual(BADGE_UNTRACKED_FACTS, ["certificates"]);
  const input = badgeInputFromRow(row(), NOW);
  assert.equal(input.rating12mo, 4.67);
  assert.equal(input.reviewCount12mo, 4);
  assert.equal(input.repliesWithin24hPct, 80);
  assert.equal(input.spotsConfirmedAt, NOW - 10 * DAY);
  assert.equal(input.licencesValid, true);
  assert.equal(input.screeningsValid, true);
  assert.equal(input.certificatesValid, false);
  assert.equal(qualifiedBadgeTier(input), "rising");
  // Gold Star: rating, reviews, replies, and certificates (not tracked) are short.
  assert.deepEqual(badgeTierGaps(input, "gold").map((check) => check.id), ["rating", "reviews", "replies", "documents"]);
});

test("missing rows and missing data fail closed", () => {
  const none = badgeInputFromRow(null, NOW);
  assert.equal(none.licencesValid, false);
  assert.equal(none.upheldSafetyReports12mo, 1);
  assert.equal(qualifiedBadgeTier(none), "none");
  const quiet = badgeInputFromRow(row({ repliesAsked: 0, repliesWithin24h: 0, ratingAvg: null, spotsConfirmedAt: null }), NOW);
  assert.equal(quiet.repliesWithin24hPct, null);
  assert.equal(quiet.rating12mo, null);
  assert.equal(quiet.spotsConfirmedAt, null);
  assert.equal(qualifiedBadgeTier(quiet), "none");
  assert.equal(qualifiedBadgeTier(badgeInputFromRow(row({ upheldSafetyReports: 1 }), NOW)), "none");
  assert.equal(qualifiedBadgeTier(badgeInputFromRow(row({ screeningOnFile: null }), NOW)), "none");
});

test("the licence must be verified and in force", () => {
  assert.equal(badgeLicenceValid("matched", "2027-01-01", NOW), true);
  assert.equal(badgeLicenceValid("Matched ", null, NOW), true);
  assert.equal(badgeLicenceValid("unverified", "2027-01-01", NOW), false);
  assert.equal(badgeLicenceValid("matched", "2026-11-30", NOW), false);
  assert.equal(badgeLicenceValid("suspended", "2027-01-01", NOW), false);
  assert.equal(badgeLicenceValid(null, null, NOW), false);
});

test("the monthly step-down runs on the 1st in Winnipeg, not in UTC", () => {
  assert.equal(isMonthlyBadgeCheck(Date.parse("2026-12-01T07:15:00Z")), true);
  // 03:00 UTC on the 1st is still the 30th in Winnipeg.
  assert.equal(isMonthlyBadgeCheck(Date.parse("2026-12-01T03:00:00Z")), false);
  assert.equal(isMonthlyBadgeCheck(Date.parse("2026-12-02T07:15:00Z")), false);
});

test("badges ride an existing daily cron and never touch vercel.json", () => {
  const route = readFileSync(new URL("../src/routes/api/ranking-market.ts", import.meta.url), "utf8");
  assert.match(route, /runBadgeSweep\(\)/);
  const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
  assert.doesNotMatch(vercel, /badge/i);
});
