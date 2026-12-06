import { sealMessageBody } from "@/lib/message-crypto";
import type { Sql } from "@/lib/db";

/** Called only by the loopback-only e2e seed route. */
export async function seedQuickActions(
  sql: Sql,
  {
    userId,
    role,
    state,
    ownSlug,
  }: {
    userId: string;
    role: "parent" | "provider";
    state: string;
    ownSlug: string;
  },
) {
  const provider = role === "provider";
  const prefix = `qa-${provider ? "d" : "p"}-${userId.slice(0, 20)}`;
  const slug = provider ? ownSlug : prefix;
  if (!provider) {
    await sql`
      insert into daycares (
        id, slug, name, name_fr, tagline, tagline_fr, description, description_fr,
        address, city, province, postal_code, lat, lng, hours, hours_fr,
        age_min_months, age_max_months, photos
      ) values (
        ${prefix}, ${slug}, 'E2E Maple Centre', 'Centre Érable E2E', '', '', '', '',
        '1 Main St', 'Winnipeg', 'MB', 'R3C 0A1', 49.8951, -97.1384,
        '', '', 6, 72, ''
      ) on conflict (slug) do nothing
    `;
  }
  const [centre] = await sql<{ id: string }>`select id from daycares where slug = ${slug}`;
  if (!centre) throw new Error("Quick actions fixture centre is missing");
  const daycareId = centre.id;
  await sql`
    update daycares set name = 'E2E Maple Centre', claim_status = 'approved',
      claimed_at = now(), listing_active = 1, is_test = 0
    where id = ${daycareId}
  `;
  if (state === "new") return;

  const parentId = provider ? `${prefix}-guest` : userId;
  const threadId = `${prefix}-thread`;
  await sql`
    insert into conversations (id, user_id, daycare_id) values (${threadId}, ${parentId}, ${daycareId})
    on conflict (id) do update set last_at = now()
  `;
  if (state === "existing" || state === "message" || state === "all") {
    const sender = state === "existing" || provider ? "parent" : "provider";
    const messageId = `${prefix}-chat`;
    await sql`
      insert into messages (id, conversation_id, sender, body, kind)
      values (${messageId}, ${threadId}, ${sender}, ${sealMessageBody("Thursday morning works for us.")}, 'chat')
      on conflict (id) do update set created_at = now()
    `;
  }
  if (state === "tour" || state === "all") {
    const windowId = `${prefix}-window`;
    const childId = `${prefix}-child`;
    await sql`
      insert into tour_windows (id, daycare_id, window_date, start_time, end_time, timezone, start_at, end_at)
      values (
        ${windowId}, ${daycareId}, timezone('America/Winnipeg', now())::date, '20:00', '23:59',
        'America/Winnipeg', least(now() + interval '35 minutes',
          (timezone('America/Winnipeg', now())::date + time '23:59') at time zone 'America/Winnipeg'),
        now() + interval '2 hours'
      ) on conflict (id) do update set window_date = excluded.window_date, start_at = excluded.start_at, end_at = excluded.end_at
    `;
    await sql`
      insert into children (id, user_id, name, birthdate)
      values (${childId}, ${parentId}, 'E2E Ava', (current_date - interval '2 years')::date::text)
      on conflict (id) do nothing
    `;
    await sql`
      insert into tour_requests (id, conversation_id, user_id, daycare_id, child_id, child_name,
        preferred_times, status, window_id, parent_first_name, parent_last_name)
      values (${`${prefix}-tour`}, ${threadId}, ${parentId}, ${daycareId}, ${childId}, 'E2E Ava',
        '[]', 'accepted', ${windowId}, 'Sarah', 'Thompson')
      on conflict (id) do update set status = 'accepted'
    `;
    await sql`
      insert into lead_requests (id, kind, status, user_id, daycare_id, conversation_id)
      values (${`${prefix}-lead`}, 'tour', 'received', ${parentId}, ${daycareId}, ${threadId})
      on conflict (id) do nothing
    `;
  }
  if (state === "offer" || state === "all") {
    const waitlistId = `${prefix}-wait`;
    await sql`
      insert into daycare_waitlist (id, daycare_id, user_id, age_group, child_label, status, start_date)
      values (${waitlistId}, ${daycareId}, ${parentId}, 'toddler', 'E2E Ava', 'offered', current_date + 14)
      on conflict (id) do update set status = 'offered'
    `;
    await sql`
      insert into spot_offers (id, waitlist_id, daycare_id, user_id, age_group, status, offered_at, expires_at)
      values (${`${prefix}-offer`}, ${waitlistId}, ${daycareId}, ${parentId}, 'toddler', 'open', now(), now() + interval '48 hours')
      on conflict (id) do update set status = 'open', expires_at = excluded.expires_at
    `;
  }
}
