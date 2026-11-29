import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { isCanadaTimeZone } from "@/lib/time-zone";

export type MyTimeZone = {
  /** profiles.time_zone, or null when never set. */
  timeZone: string | null;
  /** Province of a daycare this person owns or works at, for the fallback. */
  province: string | null;
};

/** Saved zone plus the province we can fall back to. Never throws for a missing row. */
export const getMyTimeZone = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<MyTimeZone> => {
    const sql = await getSql();
    const [profile, centre] = await Promise.all([
      sql<{ time_zone: string | null }>`
        select time_zone from profiles where user_id = ${context.userId} limit 1
      `.catch(() => [] as Array<{ time_zone: string | null }>),
      sql<{ province: string | null }>`
        select d.province from daycares d
        where d.id in (
          select daycare_id from provider_daycares where user_id = ${context.userId}
          union
          select daycare_id from centre_members where user_id = ${context.userId} and status = 'active'
        )
        limit 1
      `.catch(() => [] as Array<{ province: string | null }>),
    ]);
    const zone = (profile[0]?.time_zone || "").trim();
    return { timeZone: zone || null, province: (centre[0]?.province || "").trim() || null };
  });

/**
 * Save the account's zone. Canadian zones only (the picker and the
 * province fallback never offer anything else). A no-op when unchanged.
 */
export const saveMyTimeZone = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { timeZone?: string }) => {
    const timeZone = String(input?.timeZone || "").trim();
    if (!isCanadaTimeZone(timeZone)) throw new Error("Choose a Canadian time zone.");
    return { timeZone };
  })
  .handler(async ({ context, data }): Promise<{ ok: true; timeZone: string }> => {
    const sql = await getSql();
    await sql`
      update profiles set time_zone = ${data.timeZone}
      where user_id = ${context.userId} and time_zone is distinct from ${data.timeZone}
    `;
    return { ok: true, timeZone: data.timeZone };
  });
