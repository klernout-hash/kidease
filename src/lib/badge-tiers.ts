/**
 * KidEase provider badge ladder: Rising Star, Gold Star, Gold Star Elite.
 * Our own marks. Not a government rating.
 *
 * Source: "KidEase Provider Badge Program — 3 Tiers" (Kyle, 2 Dec 2026). The numbers are his.
 * Gold Star Elite is the Top Rated rule, unchanged. Missing facts fail closed.
 *
 * Two trust gates are pass or fail at every tier and never soften:
 *   1. Licence valid.
 *   2. No upheld safety report in the last 12 months.
 * A failed gate removes the badge at once, whatever the tier.
 */

import {
  TOP_RATED_MIN_RATING,
  TOP_RATED_MIN_REPLY_PCT,
  TOP_RATED_MIN_REVIEWS,
  TOP_RATED_SPOT_DAYS,
  type TopRatedInput,
} from "./top-rated.ts";

export const BADGE_TIERS = ["rising", "gold", "elite"] as const;
export type BadgeTier = (typeof BADGE_TIERS)[number];
export type BadgeTierOrNone = BadgeTier | "none";

export type BadgeTierRule = {
  /** Average of verified parent reviews, last 12 months. */
  minRating: number;
  /** Verified parent reviews, last 12 months. */
  minReviews: number;
  /** Share of replies sent within 24 hours, 0 to 100. */
  minReplyPct: number;
  /** Open spots must have been confirmed within this many days. */
  spotDays: number;
  /** Rising Star needs licence and screening. Gold Star and up also need staff certificates. */
  needsCertificates: boolean;
};

export const BADGE_TIER_RULES: Record<BadgeTier, BadgeTierRule> = {
  rising: { minRating: 4.5, minReviews: 3, minReplyPct: 75, spotDays: 30, needsCertificates: false },
  gold: { minRating: 4.7, minReviews: 6, minReplyPct: 85, spotDays: 21, needsCertificates: true },
  elite: {
    minRating: TOP_RATED_MIN_RATING,
    minReviews: TOP_RATED_MIN_REVIEWS,
    minReplyPct: TOP_RATED_MIN_REPLY_PCT,
    spotDays: TOP_RATED_SPOT_DAYS,
    needsCertificates: true,
  },
};

/** A centre is warned this many days before its badge steps down. */
export const BADGE_AT_RISK_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A fact a check reads. */
export type BadgeFact = "rating" | "reviews" | "replies" | "spots" | "licence" | "certificates" | "screening";

/**
 * The same facts the Top Rated rule reads, plus the facts KidEase does not track yet.
 * A check that reads an untracked fact fails and says "Not tracked yet". It never guesses.
 */
export type BadgeInput = TopRatedInput & { untracked?: readonly BadgeFact[] };

export type BadgeCheckId = "rating" | "reviews" | "replies" | "spots" | "documents";

export type BadgeCheck = {
  id: BadgeCheckId;
  pass: boolean;
  /** Where the centre is now. For "spots" this is days since the last confirmation. */
  current: number;
  target: number;
  /** False when a fact this check reads is not tracked yet. The check then fails. */
  tracked: boolean;
};

const CHECK_FACTS: Record<Exclude<BadgeCheckId, "documents">, BadgeFact[]> = {
  rating: ["rating"],
  reviews: ["reviews"],
  replies: ["replies"],
  spots: ["spots"],
};

function isTracked(input: BadgeInput, facts: readonly BadgeFact[]): boolean {
  const untracked = input.untracked ?? [];
  return facts.every((fact) => !untracked.includes(fact));
}

export function badgeTierRank(tier: BadgeTierOrNone): number {
  return tier === "none" ? 0 : BADGE_TIERS.indexOf(tier) + 1;
}

/** The tier above, or null at the top. From "none" the next tier is Rising Star. */
export function nextBadgeTier(tier: BadgeTierOrNone): BadgeTier | null {
  return BADGE_TIERS[badgeTierRank(tier)] ?? null;
}

/** The tier below. Rising Star steps down to no badge. */
export function badgeTierBelow(tier: BadgeTierOrNone): BadgeTierOrNone {
  const rank = badgeTierRank(tier);
  return rank <= 1 ? "none" : BADGE_TIERS[rank - 2];
}

/** The two trust gates. They are the same at every tier. */
export function badgeGates(input: BadgeInput): { licence: boolean; safety: boolean; pass: boolean } {
  const licence = input.licencesValid === true && isTracked(input, ["licence"]);
  const safety = input.upheldSafetyReports12mo === 0;
  return { licence, safety, pass: licence && safety };
}

/** The five scaled checks for one tier. The trust gates are separate: see badgeGates. */
export function badgeTierChecks(input: BadgeInput, tier: BadgeTier): BadgeCheck[] {
  const rule = BADGE_TIER_RULES[tier];
  const rating = input.rating12mo;
  const replies = input.repliesWithin24hPct;
  const spotAge = input.spotsConfirmedAt == null ? null : input.now - input.spotsConfirmedAt;
  const documentFacts: BadgeFact[] = rule.needsCertificates ? ["licence", "certificates", "screening"] : ["licence", "screening"];
  const documents = rule.needsCertificates
    ? [input.licencesValid, input.certificatesValid, input.screeningsValid]
    : [input.licencesValid, input.screeningsValid];
  const raw: Array<Omit<BadgeCheck, "tracked">> = [
    { id: "rating", pass: rating != null && rating >= rule.minRating, current: rating ?? 0, target: rule.minRating },
    { id: "reviews", pass: input.reviewCount12mo >= rule.minReviews, current: input.reviewCount12mo, target: rule.minReviews },
    { id: "replies", pass: replies != null && replies >= rule.minReplyPct, current: replies ?? 0, target: rule.minReplyPct },
    {
      id: "spots",
      pass: spotAge != null && spotAge >= 0 && spotAge <= rule.spotDays * DAY_MS,
      current: spotAge == null ? rule.spotDays + 1 : Math.floor(spotAge / DAY_MS),
      target: rule.spotDays,
    },
    {
      id: "documents",
      pass: documents.every((valid) => valid === true),
      current: documents.filter((valid, i) => valid === true && isTracked(input, [documentFacts[i]])).length,
      target: documents.length,
    },
  ];
  return raw.map((check) => {
    const tracked = isTracked(input, check.id === "documents" ? documentFacts : CHECK_FACTS[check.id]);
    return { ...check, tracked, pass: tracked && check.pass };
  });
}

/** The documents a tier needs that KidEase does not track yet. Empty when all are tracked. */
export function badgeUntrackedDocuments(input: BadgeInput, tier: BadgeTier): BadgeFact[] {
  const facts: BadgeFact[] = BADGE_TIER_RULES[tier].needsCertificates ? ["licence", "certificates", "screening"] : ["licence", "screening"];
  return facts.filter((fact) => !isTracked(input, [fact]));
}

/** What a centre still has to fix to reach a tier. Empty when every scaled check passes. */
export function badgeTierGaps(input: BadgeInput, tier: BadgeTier): BadgeCheck[] {
  return badgeTierChecks(input, tier).filter((check) => !check.pass);
}

export function qualifiesForBadgeTier(input: BadgeInput, tier: BadgeTier): boolean {
  return badgeGates(input).pass && badgeTierGaps(input, tier).length === 0;
}

/** The highest tier the centre's numbers support today. */
export function qualifiedBadgeTier(input: BadgeInput): BadgeTierOrNone {
  let best: BadgeTierOrNone = "none";
  for (const tier of BADGE_TIERS) {
    if (!qualifiesForBadgeTier(input, tier)) break;
    best = tier;
  }
  return best;
}

export type BadgeStanding = {
  tier: BadgeTierOrNone;
  /** When the at-risk warning started. Null when the centre is not at risk. */
  atRiskSince: number | null;
};

/**
 * Settle the badge a centre holds.
 *
 * - A failed trust gate removes the badge at once.
 * - A centre moves up the moment it qualifies. No application.
 * - When the numbers slip, the centre keeps its badge and is marked at risk. The badge steps
 *   down one tier at a monthly check, and only after the warning has stood for 14 days.
 */
export function settleBadgeTier(input: {
  held: BadgeTierOrNone;
  qualified: BadgeTierOrNone;
  gatesPass: boolean;
  atRiskSince: number | null;
  now: number;
  /** True on the monthly evaluation (the 1st of the month). */
  monthlyCheck: boolean;
}): BadgeStanding {
  if (!input.gatesPass) return { tier: "none", atRiskSince: null };
  if (badgeTierRank(input.qualified) >= badgeTierRank(input.held)) return { tier: input.qualified, atRiskSince: null };
  const atRiskSince = input.atRiskSince ?? input.now;
  const warned = input.now - atRiskSince >= BADGE_AT_RISK_DAYS * DAY_MS;
  if (!input.monthlyCheck || !warned) return { tier: input.held, atRiskSince };
  const tier = badgeTierBelow(input.held);
  // Still below the new tier: a fresh warning starts, so the next step down is not a surprise either.
  return { tier, atRiskSince: badgeTierRank(input.qualified) < badgeTierRank(tier) ? input.now : null };
}
