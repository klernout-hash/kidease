/**
 * Reply SLA (approved blueprint): a parent message with no centre reply.
 *  - 24 h: nudge the owner (bell row + push, email if the push does not land).
 *  - 48 h: flag it to the admin queue (admin bell + one admin email).
 * Only messages from the last 7 days are looked at, so turning this on never
 * replays an old backlog. Every step is deduped per conversation and parent
 * message, so a thread is nudged once and flagged once.
 * No message text leaves the thread: alerts name the centre only.
 */

import { createServerOnlyFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { replySlaStage } from "@/lib/notification-routing";

type Row = {
  conversation_id: string;
  daycare_id: string;
  name: string;
  slug: string | null;
  last_parent_at: string | Date;
  last_reply_at: string | Date | null;
};

function stamp(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

/** Server-only: the cron route's job map must never carry this into the browser bundle. */
export const runReplySlaJob = createServerOnlyFn((opts?: { dryRun?: boolean; force?: boolean; now?: Date }) =>
  replySlaScan(opts),
);

async function replySlaScan(opts?: { dryRun?: boolean; force?: boolean; now?: Date }) {
  const now = opts?.now ?? new Date();
  const dryRun = Boolean(opts?.dryRun);
  const sql = await getSql();
  const rows = await sql<Row>`
    select c.id as conversation_id, c.daycare_id, d.name, d.slug, lp.last_parent_at, lr.last_reply_at
    from conversations c
    join daycares d on d.id = c.daycare_id
    join lateral (
      select max(m.created_at) as last_parent_at from messages m
      where m.conversation_id = c.id and m.sender = 'parent' and m.kind = 'chat'
    ) lp on lp.last_parent_at is not null
    left join lateral (
      select max(m.created_at) as last_reply_at from messages m
      where m.conversation_id = c.id and m.sender = 'provider' and m.kind = 'chat'
    ) lr on true
    where lp.last_parent_at < ${new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()}
      and lp.last_parent_at > ${new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()}
      and (lr.last_reply_at is null or lr.last_reply_at < lp.last_parent_at)
    order by lp.last_parent_at asc
    limit 200
  `.catch(() => [] as Row[]);
  let nudged = 0;
  let flagged = 0;
  for (const row of rows) {
    const stage = replySlaStage({ parentMessageAt: row.last_parent_at, centreReplyAt: row.last_reply_at, now });
    if (stage === "none") continue;
    const key = `${row.conversation_id}:${stamp(row.last_parent_at)}`;
    if (dryRun) {
      if (stage === "flag_admin") flagged += 1;
      else nudged += 1;
      continue;
    }
    // The 24 h nudge always goes first, even when the job first sees the thread after 48 h.
    if (await nudgeOwner(sql, row, key)) nudged += 1;
    if (stage === "flag_admin" && (await flagAdmin(sql, row, key))) flagged += 1;
  }
  return { ok: true as const, dryRun, scanned: rows.length, nudged, flagged };
}

async function nudgeOwner(sql: Awaited<ReturnType<typeof getSql>>, row: Row, key: string): Promise<boolean> {
  const { listCentreRecipients } = await import("@/lib/server/thread-access");
  const { saveParentInAppNotice } = await import("@/lib/server/parent-notice");
  const { dispatchCustomerAlert } = await import("@/lib/server/alert-dispatch");
  const owners = (await listCentreRecipients(sql, row.daycare_id, { area: "messages" })).filter(
    (person) => person.role === "owner" && person.userId,
  );
  const href = `/inbox/${row.conversation_id}?view=centre&detail=1`;
  let sent = false;
  for (const owner of owners) {
    await saveParentInAppNotice(sql, {
      userId: owner.userId as string,
      kind: "inbox",
      titleKey: "notifReplyNudge",
      href,
      sourceKey: `reply-sla:${key}:nudge`,
      daycareName: row.name,
      status: "waiting",
    });
    const result = await dispatchCustomerAlert({
      userId: owner.userId as string,
      category: "enquiry",
      tier: 2,
      locale: owner.locale,
      vars: { name: row.name, status: "reply_nudge" },
      href,
      dedupeKey: `reply-sla:${key}:nudge`.slice(0, 180),
      emailFallback: true,
    }).catch(() => null);
    if (result && result.reason !== "duplicate") sent = true;
  }
  return sent;
}

async function flagAdmin(sql: Awaited<ReturnType<typeof getSql>>, row: Row, key: string): Promise<boolean> {
  const origin = (process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://www.kidease.ca").replace(/\/$/, "");
  // A real admin link that also works as the dedupe marker for this thread and parent message.
  const marker = `${origin}/admin?queue=reply-sla&thread=${encodeURIComponent(key)}`;
  const seen = await sql<{ id: string }>`
    select id from platform_events where kind = 'reply_sla' and listing_url = ${marker} limit 1
  `.catch(() => [] as { id: string }[]);
  if (seen[0]) return false;
  const { notifyPlatform } = await import("@/lib/server/notify");
  await notifyPlatform({
    kind: "reply_sla",
    title: `No reply in 48 hours: ${row.name}`,
    daycareName: row.name,
    slug: row.slug ?? undefined,
    listingUrl: marker,
    detail: "A parent has waited 48 hours for a reply. The message stays in the thread.",
  });
  return true;
}
