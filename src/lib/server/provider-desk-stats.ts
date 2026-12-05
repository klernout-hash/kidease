import type { Sql } from "@/lib/db";

export type ProviderStatRow = { views: number; inquiries: number; requests: number; weekViews: number; weekRequests: number };

/**
 * The desk's stat tiles for every centre in three grouped queries (views,
 * threads, requests). Same counts and date rules as the old five queries per
 * centre: `since` follows the plan's analytics window, `weekSince` is 7 days.
 */
export async function loadProviderStatRows(
  sql: Sql,
  daycareIds: string[],
  since: string,
  weekSince: string,
): Promise<Map<string, ProviderStatRow>> {
  const out = new Map<string, ProviderStatRow>();
  if (!daycareIds.length) return out;
  const [views, inquiries, requests] = await Promise.all([
    sql.query<{ daycare_id: string; views: number; week_views: number }>(
      `select daycare_id,
              coalesce(sum(count) filter (where viewed_on >= $2), 0)::int as views,
              coalesce(sum(count) filter (where viewed_on >= $3), 0)::int as week_views
       from daycare_views
       where daycare_id = any($1::text[]) and (viewed_on >= $2 or viewed_on >= $3)
       group by daycare_id`,
      [daycareIds, since, weekSince],
    ),
    sql.query<{ daycare_id: string; n: number }>(
      `select daycare_id, count(*)::int as n
       from conversations
       where daycare_id = any($1::text[]) and last_at >= $2::timestamptz
       group by daycare_id`,
      [daycareIds, since],
    ),
    sql.query<{ daycare_id: string; n: number; week_n: number }>(
      `select daycare_id,
              count(*) filter (where created_at >= $2::timestamptz)::int as n,
              count(*) filter (where created_at >= $3::timestamptz)::int as week_n
       from bookings
       where daycare_id = any($1::text[]) and (created_at >= $2::timestamptz or created_at >= $3::timestamptz)
       group by daycare_id`,
      [daycareIds, since, weekSince],
    ),
  ]);
  const row = (id: string) => {
    const found = out.get(id);
    if (found) return found;
    const next = { views: 0, inquiries: 0, requests: 0, weekViews: 0, weekRequests: 0 };
    out.set(id, next);
    return next;
  };
  for (const r of views) Object.assign(row(r.daycare_id), { views: Number(r.views) || 0, weekViews: Number(r.week_views) || 0 });
  for (const r of inquiries) row(r.daycare_id).inquiries = Number(r.n) || 0;
  for (const r of requests) Object.assign(row(r.daycare_id), { requests: Number(r.n) || 0, weekRequests: Number(r.week_n) || 0 });
  return out;
}
