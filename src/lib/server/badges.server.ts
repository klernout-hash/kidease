/**
 * Badges: read the facts, settle the tier, store it.
 *
 * The provider_badges table comes from its own migration. Until that migration is applied
 * every read here returns "no table" and nothing is shown or written: no centre gets a
 * badge it did not earn from stored data.
 */

import type { Sql } from "@/lib/db";
import { badgeInputFromRow, isMonthlyBadgeCheck, type BadgeFactRow } from "@/lib/badge-facts";
import {
  BADGE_TIERS,
  badgeGates,
  qualifiedBadgeTier,
  settleBadgeTier,
  type BadgeInput,
  type BadgeTier,
  type BadgeTierOrNone,
} from "@/lib/badge-tiers";

export type HeldBadge = { tier: BadgeTierOrNone; atRiskSince: number | null; earnedAt: number | null };

const MISSING_TABLE = "42P01";

function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  if (code === MISSING_TABLE) return true;
  return /provider_badges/.test(String((error as Error | null)?.message ?? "")) && /does not exist/.test(String((error as Error).message));
}

function toTime(value: unknown): number | null {
  if (value == null) return null;
  const at = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isNaN(at) ? null : at;
}

export function isBadgeTier(value: unknown): value is BadgeTier {
  return typeof value === "string" && (BADGE_TIERS as readonly string[]).includes(value);
}

/** The facts for each centre, from rows we already store. */
export async function loadBadgeInputs(sql: Sql, ids: readonly string[], now: number): Promise<Map<string, BadgeInput>> {
  const out = new Map<string, BadgeInput>();
  if (!ids.length) return out;
  const since = new Date(now - 365 * 24 * 60 * 60 * 1000).toISOString();
  const answerable = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const rows = await sql.query<BadgeFactRow & { id: string }>(
    `with ids as (select unnest($1::text[]) as id),
     rv as (
       select daycare_id, count(*)::int as n, avg(rating)::float8 as avg
       from reviews
       where daycare_id = any($1::text[])
         and status in ('published', 'approved')
         and coalesce(user_id, '') <> ''
         and created_at >= $2::timestamptz
       group by daycare_id
     ),
     turns as (
       select c.daycare_id, m.created_at, m.sender,
              lag(m.sender) over (partition by m.conversation_id order by m.created_at) as prev_sender,
              (select min(r.created_at) from messages r
                where r.conversation_id = m.conversation_id and r.sender = 'provider' and r.created_at > m.created_at) as reply_at
       from messages m
       join conversations c on c.id = m.conversation_id
       where c.daycare_id = any($1::text[]) and m.created_at >= $2::timestamptz
     ),
     rp as (
       select daycare_id,
              count(*) filter (where reply_at is not null or created_at <= $3::timestamptz)::int as asked,
              count(*) filter (where reply_at is not null and reply_at <= created_at + interval '24 hours')::int as fast
       from turns
       where sender = 'parent' and (prev_sender is null or prev_sender <> 'parent')
       group by daycare_id
     ),
     sf as (
       select daycare_id, count(*)::int as n
       from safety_reports
       where daycare_id = any($1::text[])
         and status = 'reviewed'
         and coalesce(target_kind, '') <> 'review'
         and coalesce(reviewed_at, created_at) >= $2::timestamptz
       group by daycare_id
     )
     select d.id,
            coalesce(rv.n, 0) as "reviewCount",
            rv.avg as "ratingAvg",
            coalesce(rp.asked, 0) as "repliesAsked",
            coalesce(rp.fast, 0) as "repliesWithin24h",
            greatest(d.last_vacancy_updated_at, d.spots_updated_at) as "spotsConfirmedAt",
            d.license_status as "licenseStatus",
            d.license_expiry::text as "licenseExpiry",
            d.screening_on_file as "screeningOnFile",
            coalesce(sf.n, 0) as "upheldSafetyReports"
     from ids
     join daycares d on d.id = ids.id
     left join rv on rv.daycare_id = d.id
     left join rp on rp.daycare_id = d.id
     left join sf on sf.daycare_id = d.id`,
    [ids, since, answerable],
  );
  for (const row of rows) out.set(row.id, badgeInputFromRow(row, now));
  return out;
}

/** Stored tiers. Null when the provider_badges table is not there yet. */
export async function loadHeldBadges(sql: Sql, ids: readonly string[]): Promise<Map<string, HeldBadge> | null> {
  const out = new Map<string, HeldBadge>();
  if (!ids.length) return out;
  try {
    const rows = await sql.query<{ daycare_id: string; tier: string; at_risk_since: unknown; earned_at: unknown }>(
      `select daycare_id, tier, at_risk_since, earned_at from provider_badges where daycare_id = any($1::text[])`,
      [ids],
    );
    for (const row of rows) {
      out.set(row.daycare_id, {
        tier: isBadgeTier(row.tier) ? row.tier : "none",
        atRiskSince: toTime(row.at_risk_since),
        earnedAt: toTime(row.earned_at),
      });
    }
    return out;
  } catch (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
}

export type BadgeSweepResult = { skipped: boolean; reason: string; checked: number; changed: number };

/**
 * Daily: move up at once, start or clear at-risk warnings, drop a badge at once on a failed
 * trust gate. On the 1st: step down one tier where the 14-day warning has run.
 */
export async function runBadgeSweep(input: { now?: number; batch?: number } = {}): Promise<BadgeSweepResult> {
  const now = input.now ?? Date.now();
  const batch = Math.max(1, Math.min(input.batch ?? 400, 1000));
  const monthlyCheck = isMonthlyBadgeCheck(now);
  let sql: Sql;
  try {
    const { getSql } = await import("@/lib/db");
    sql = await getSql();
  } catch {
    return { skipped: true, reason: "db", checked: 0, changed: 0 };
  }
  const probe = await loadHeldBadges(sql, ["__probe__"]).catch(() => null);
  if (probe == null) return { skipped: true, reason: "no_table", checked: 0, changed: 0 };

  // Claimed centres only: an unclaimed listing has nobody to reply or confirm spots.
  const claimed = await sql.query<{ id: string }>(
    `select distinct pd.daycare_id as id from provider_daycares pd join daycares d on d.id = pd.daycare_id order by 1`,
    [],
  );
  const ids = claimed.map((row) => row.id);
  let changed = 0;
  for (let start = 0; start < ids.length; start += batch) {
    const slice = ids.slice(start, start + batch);
    const [facts, held] = await Promise.all([loadBadgeInputs(sql, slice, now), loadHeldBadges(sql, slice)]);
    for (const id of slice) {
      const fact = facts.get(id);
      if (!fact) continue;
      const before = held?.get(id) ?? { tier: "none" as const, atRiskSince: null, earnedAt: null };
      const next = settleBadgeTier({
        held: before.tier,
        qualified: qualifiedBadgeTier(fact),
        gatesPass: badgeGates(fact).pass,
        atRiskSince: before.atRiskSince,
        now,
        monthlyCheck,
      });
      const same = next.tier === before.tier && next.atRiskSince === before.atRiskSince;
      if (same && held?.has(id)) {
        await sql.query(`update provider_badges set evaluated_at = $2::timestamptz where daycare_id = $1`, [id, new Date(now).toISOString()]);
        continue;
      }
      const earnedAt = next.tier !== before.tier ? now : (before.earnedAt ?? now);
      await sql.query(
        `insert into provider_badges (daycare_id, tier, at_risk_since, earned_at, evaluated_at, updated_at)
         values ($1, $2, $3::timestamptz, $4::timestamptz, $5::timestamptz, $5::timestamptz)
         on conflict (daycare_id) do update set
           tier = excluded.tier,
           at_risk_since = excluded.at_risk_since,
           earned_at = excluded.earned_at,
           evaluated_at = excluded.evaluated_at,
           updated_at = excluded.updated_at`,
        [
          id,
          next.tier,
          next.atRiskSince == null ? null : new Date(next.atRiskSince).toISOString(),
          new Date(earnedAt).toISOString(),
          new Date(now).toISOString(),
        ],
      );
      if (next.tier !== before.tier || next.atRiskSince !== before.atRiskSince) changed += 1;
    }
  }
  return { skipped: false, reason: monthlyCheck ? "monthly" : "daily", checked: ids.length, changed };
}

/** After a "no table" answer, do not ask again for this long. */
const MISSING_RECHECK_MS = 10 * 60 * 1000;
let badgeTableMissingUntil = 0;

function isCardRecord(node: Record<string, unknown>): boolean {
  return typeof node.id === "string" && typeof node.name === "string" && "reviewCount" in node && "city" in node;
}

function collectCards(node: unknown, out: Array<Record<string, unknown>>, depth = 0): void {
  if (!node || typeof node !== "object" || depth > 6 || out.length >= 600) return;
  if (Array.isArray(node)) {
    for (const item of node) collectCards(item, out, depth + 1);
    return;
  }
  const record = node as Record<string, unknown>;
  if (isCardRecord(record)) out.push(record);
  for (const value of Object.values(record)) if (value && typeof value === "object") collectCards(value, out, depth + 1);
}

/**
 * Put the earned badge tier on every listing record in a public payload. Mutates the value
 * it is given (call it on the sealed clone). Only stored, earned tiers are stamped; a record
 * with no stored badge gets badgeTier null so a stale client value is never trusted.
 */
export async function stampBadgeTiers<T>(value: T): Promise<T> {
  const cards: Array<Record<string, unknown>> = [];
  collectCards(value, cards);
  if (!cards.length) return value;
  for (const card of cards) card.badgeTier = null;
  if (Date.now() < badgeTableMissingUntil) return value;
  try {
    const { getSqlWithin } = await import("@/lib/db");
    const sql = await getSqlWithin(2000);
    const ids = [...new Set(cards.map((card) => card.id as string))];
    const held = await loadHeldBadges(sql, ids);
    if (held == null) {
      badgeTableMissingUntil = Date.now() + MISSING_RECHECK_MS;
      return value;
    }
    for (const card of cards) {
      const tier = held.get(card.id as string)?.tier;
      card.badgeTier = isBadgeTier(tier) ? tier : null;
    }
  } catch {
    // A badge is a bonus. A failed read never breaks a listing.
  }
  return value;
}
