import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { MOST_SAVED_DAYS, mostSavedIds, type SaverCount } from "@/lib/most-saved";

/**
 * Read-only: which centres in a city parents saved most in the last 90 days. Returns ids
 * only, never counts or who saved. Demo accounts, demo and test centres are left out.
 */
export const getMostSavedIds = createServerFn({ method: "GET" })
  .validator((city: string) => String(city || "").trim().slice(0, 80))
  .handler(async ({ data: city }) => {
    if (city.length < 2) return [] as string[];
    try {
      const sql = await getSql();
      const rows = await sql<SaverCount>`
        select s.daycare_id as "daycareId", count(distinct s.user_id)::int as savers
        from saved_daycares s
        join daycares d on d.id = s.daycare_id
        left join "user" u on u.id = s.user_id
        where s.created_at >= now() - (${MOST_SAVED_DAYS} || ' days')::interval
          and lower(trim(d.city)) = lower(${city})
          and coalesce(d.is_demo, 0) = 0
          and coalesce(u.is_demo, 0) = 0
        group by s.daycare_id
      `;
      return mostSavedIds(rows);
    } catch {
      return [] as string[];
    }
  });
