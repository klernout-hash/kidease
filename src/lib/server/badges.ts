import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import {
  BADGE_TIERS,
  badgeGates,
  badgeTierChecks,
  qualifiedBadgeTier,
  type BadgeCheck,
  type BadgeTier,
  type BadgeTierOrNone,
} from "@/lib/badge-tiers";
import { listOwnerOrManagerDaycareIds } from "@/lib/server/centre-access";
import { loadBadgeInputs, loadHeldBadges } from "@/lib/server/badges.server";

export type BadgeCentreStatus = {
  id: string;
  name: string;
  /** The badge the centre holds today (stored by the daily check). */
  held: BadgeTierOrNone;
  /** The highest tier the numbers support right now. */
  qualified: BadgeTierOrNone;
  atRiskSince: number | null;
  gates: { licence: boolean; safety: boolean };
  /** True where there is no data yet, so the desk can say so instead of showing a zero. */
  empty: { rating: boolean; replies: boolean; spots: boolean };
  checks: Record<BadgeTier, BadgeCheck[]>;
};

export type BadgeDeskResult =
  | { ok: true; tableReady: boolean; centres: BadgeCentreStatus[] }
  | { ok: false; error: "not_yours" | "load" };

/** The Badges desk. Owner and manager only: a staff login gets not_yours (B05). */
export const loadMyBadges = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<BadgeDeskResult> => {
    try {
      const sql = await getSql();
      const ids = await listOwnerOrManagerDaycareIds(sql, context.userId);
      if (!ids.length) return { ok: false, error: "not_yours" };
      const now = Date.now();
      const [names, facts, held] = await Promise.all([
        sql.query<{ id: string; name: string }>(`select id, name from daycares where id = any($1::text[]) order by name`, [ids]),
        loadBadgeInputs(sql, ids, now),
        loadHeldBadges(sql, ids),
      ]);
      const centres: BadgeCentreStatus[] = [];
      for (const row of names) {
        const input = facts.get(row.id);
        if (!input) continue;
        const gates = badgeGates(input);
        const stored = held?.get(row.id);
        centres.push({
          id: row.id,
          name: row.name,
          held: stored?.tier ?? "none",
          qualified: qualifiedBadgeTier(input),
          atRiskSince: stored?.atRiskSince ?? null,
          gates: { licence: gates.licence, safety: gates.safety },
          empty: { rating: input.rating12mo == null, replies: input.repliesWithin24hPct == null, spots: input.spotsConfirmedAt == null },
          checks: Object.fromEntries(BADGE_TIERS.map((tier) => [tier, badgeTierChecks(input, tier)])) as Record<BadgeTier, BadgeCheck[]>,
        });
      }
      return { ok: true, tableReady: held != null, centres };
    } catch {
      return { ok: false, error: "load" };
    }
  });
