import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { openMessageBody } from "@/lib/message-crypto";
import { isCanadaTimeZone } from "@/lib/time-zone";
import { listOwnedDaycareIds } from "@/lib/server/centre-access";
import { viewAsActive } from "@/lib/view-as-active";
import { parsePreferredTimes } from "@/lib/threads";
import { resolveListingTourTimezone, zonedLocalToUtc } from "@/lib/tour-calendar";
import { selectLiveStatus } from "@/lib/quick-actions";

export const loadQuickActions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: { role: "parent" | "provider"; zone: string | null }) => ({
    provider: input.role === "provider",
    zone: isCanadaTimeZone(input.zone) ? input.zone : "America/Winnipeg",
  }))
  .handler(async ({ context: { userId }, data: { provider, zone } }) => {
    if (viewAsActive()) return null;
    const sql = await getSql();
    // Centre cards are shown on the owner's menu and use the same ownership
    // boundary as the owner tools linked from the cards.
    const centres = provider ? await listOwnedDaycareIds(sql, userId) : [];
    const [history, tours, offers, messages, identity] = await Promise.all([
      provider
        ? []
        : sql<{ seen: boolean; verified: boolean }>`
        select
          (exists (select 1 from tour_requests where user_id = ${userId})
           or exists (select 1 from daycare_waitlist where user_id = ${userId})
           or exists (select 1 from saved_searches where user_id = ${userId} and kind = 'area_waitlist')
           or exists (select 1 from lead_requests where user_id = ${userId} and kind in ('tour', 'waitlist'))
           or exists (
             select 1 from conversations c join messages m on m.conversation_id = c.id
             where c.user_id = ${userId} and m.sender <> 'system' and coalesce(m.kind, 'chat') = 'chat'
           )) as seen,
          coalesce((select "emailVerified" from "user" where id = ${userId}), false) as verified
      `,
      sql<{
        conversation_id: string;
        centre: string;
        start_at: string | Date | null;
        preferred_times: string;
        timezone: string | null;
        province: string | null;
        centre_note: string | null;
        parent_first_name: string | null;
        parent_last_name: string | null;
        child_age: number | null;
      }>`
        select t.conversation_id, d.name as centre, w.start_at, t.parent_first_name, t.parent_last_name,
               t.preferred_times, d.timezone, d.province, t.centre_note,
               extract(year from age(coalesce(w.window_date, current_date), ch.birthdate))::int as child_age
        from tour_requests t
        left join tour_windows w on w.id = t.window_id
        join daycares d on d.id = t.daycare_id
        left join children ch on ch.id = t.child_id and ch.user_id = t.user_id
        where (case when ${provider} then t.daycare_id = any(${centres}::text[]) else t.user_id = ${userId} end)
          and t.status in ('accepted', 'confirmed')
          and ((w.end_at > now() and timezone(${zone}, w.start_at)::date = timezone(${zone}, now())::date)
               or (w.id is null and t.preferred_times like '%' || (timezone(${zone}, now())::date)::text || '%'))
        order by w.start_at nulls last, t.created_at desc
      `,
      sql<{
        daycare_id: string;
        centre: string;
        child_label: string | null;
        start_date: string | null;
        expires_at: string | Date;
        families: number;
        age_group: string;
      }>`
        select o.daycare_id, d.name as centre, w.child_label, w.start_date::text, o.expires_at, w.age_group,
               (select count(distinct wl.user_id)::int from daycare_waitlist wl
                where wl.daycare_id = o.daycare_id and wl.age_group = w.age_group
                  and wl.status in ('waiting', 'offered')) as families
        from spot_offers o
        join daycare_waitlist w on w.id = o.waitlist_id
        join daycares d on d.id = o.daycare_id
        where (case when ${provider} then o.daycare_id = any(${centres}::text[]) else o.user_id = ${userId} end)
          and o.status = 'open' and o.expires_at > now()
        order by o.expires_at limit 1
      `,
      sql<{ id: string; centre: string; parent_name: string | null; body: string }>`
        select c.id, d.name as centre, u.name as parent_name, m.body
        from conversations c
        join daycares d on d.id = c.daycare_id
        left join "user" u on u.id = c.user_id
        left join conversation_reads r on r.conversation_id = c.id and r.user_id = ${userId}
        join messages m on m.conversation_id = c.id
        where (case when ${provider} then c.daycare_id = any(${centres}::text[]) and c.user_id <> ${userId}
                    else c.user_id = ${userId} end)
          and m.sender = (case when ${provider} then 'parent' else 'provider' end)
          and coalesce(m.kind, 'chat') = 'chat'
          and m.created_at > coalesce(r.last_read_at, '1970-01-01'::timestamptz)
          and not exists (
            select 1 from safety_blocks b
            where b.blocker_user_id = ${userId}
              and (b.daycare_id = c.daycare_id or b.blocked_user_id = c.user_id)
          )
        order by m.created_at desc limit 1
      `,
      centres.length
        ? sql<{ name: string; verified: boolean; rating: number; count: number }>`
        select d.name, (d.claim_status = 'approved' and d.claimed_at is not null) as verified,
               round(avg(r.rating), 1)::float as rating, count(r.id)::int as count
        from daycares d
        left join reviews r on r.daycare_id = d.id and r.status in ('published', 'approved') and r.rating between 1 and 5
        where d.id = any(${centres}::text[])
        group by d.id order by d.name, d.id limit 2
      `
        : [],
    ]);
    const now = new Date();
    const dayFormat = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: zone });
    const tour = tours
      .flatMap((row) => {
        const { start_at, timezone, province, preferred_times, ...details } = row;
        if (start_at) return [{ ...details, start_at: new Date(start_at).toISOString() }];
        // A request can propose several times. Without a booked window, only a
        // single accepted time can be presented as a confirmed visit.
        const [slot, alternative] = parsePreferredTimes(preferred_times);
        const date =
          slot && !alternative
            ? zonedLocalToUtc(slot.date, slot.time, resolveListingTourTimezone(timezone, province))
            : null;
        if (!date || date < now || dayFormat.format(date) !== dayFormat.format(now)) return [];
        return [{ ...details, start_at: date.toISOString() }];
      })
      .sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
    const offer = offers[0];
    const message = messages[0];
    const centre = identity.length === 1 ? identity[0] : null;
    return {
      centre,
      hasActivity: history[0]?.seen,
      emailVerified: history[0]?.verified ?? false,
      status: selectLiveStatus(
        tour ?? null,
        offer ? { ...offer, expires_at: new Date(offer.expires_at).toISOString() } : null,
        message
          ? {
              ...message,
              body: openMessageBody(message.body).replace(/\s+/g, " ").trim().slice(0, 120),
            }
          : null,
      ),
    };
  });
