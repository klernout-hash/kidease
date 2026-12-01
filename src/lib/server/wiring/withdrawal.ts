import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { explainCentreMoneySetting, listAccessibleDaycareIds } from "@/lib/server/centre-access";
import { parentChargeQuote } from "@/lib/connect-payments";
import { currentPeriod } from "@/lib/stripe-methods";
import { storedFeeCents } from "@/lib/wiring/common";
import { checkNoticeDates, withdrawalCloseout, withdrawalEnabled, withdrawalMode } from "@/lib/wiring/withdrawal";
import { daycareUserIds, deliverNotice, newId } from "@/lib/server/wiring/runtime";
import { cleanReason, withdrawalCancelable } from "@/lib/pipeline-features";
import type { Sql } from "@/lib/db";
import { withdrawalCancelledEmail, withdrawalNoticeEmail, withdrawalNoticeSms } from "@/lib/notification-templates";

/** Names for the centre's notice: parent, the enrolled child at this centre, and the centre. */
async function withdrawalPeople(sql: Sql, parentUserId: string, daycareId: string) {
  const rows = await sql<{ parent_name: string | null; child_name: string | null; centre_name: string | null }>`
    select u.name as parent_name, d.name as centre_name,
           (select ch.name from bookings b left join children ch on ch.id = b.child_id
             where b.user_id = ${parentUserId} and b.daycare_id = ${daycareId}
               and b.status in ('accepted', 'active')
             order by b.created_at desc limit 1) as child_name
    from "user" u cross join daycares d
    where u.id = ${parentUserId} and d.id = ${daycareId}
    limit 1
  `.catch(() => [] as { parent_name: string | null; child_name: string | null; centre_name: string | null }[]);
  return {
    parentName: rows[0]?.parent_name ?? null,
    childName: rows[0]?.child_name ?? null,
    centreName: rows[0]?.centre_name ?? "",
  };
}

const WITHDRAWAL_REASON_FEATURE = "withdrawal_reason";

const NOTICE_ID_PREFIX = "wd_";

/** One notice per enrolled booking: the notice id is the booking id, so a second notice cannot be stored. */
function noticeIdFor(bookingId: string): string {
  return `${NOTICE_ID_PREFIX}${bookingId}`;
}

function bookingIdOf(noticeId: string): string {
  return noticeId.startsWith(NOTICE_ID_PREFIX) ? noticeId.slice(NOTICE_ID_PREFIX.length) : "";
}

function spotAgeGroup(value: string | null | undefined): "infant" | "toddler" | "preschool" | null {
  return value === "infant" || value === "toddler" || value === "preschool" ? value : null;
}

type EnrolledCentre = { daycareId: string; daycareName: string; childName: string };
type EnrolledBooking = EnrolledCentre & { bookingId: string; ageGroup: string | null };

/** Centres where this family has an accepted or enrolled child, with that child's booking. */
async function enrolledCentresFor(sql: Sql, userId: string): Promise<EnrolledBooking[]> {
  let homeId = userId;
  try {
    const { familyScopeFor } = await import("@/lib/server/coparent");
    homeId = (await familyScopeFor(userId)).dataUserId;
  } catch {
    homeId = userId;
  }
  const rows = await sql<{ id: string; daycare_id: string; name: string; age_group: string | null; child_name: string | null }>`
    select distinct on (b.daycare_id) b.id, b.daycare_id, d.name, b.age_group, ch.name as child_name
      from bookings b
      join daycares d on d.id = b.daycare_id
      left join children ch on ch.id = b.child_id
     where b.user_id in (${userId}, ${homeId})
       and b.status in ('accepted', 'active')
     order by b.daycare_id, b.created_at desc
  `.catch(() => []);
  return rows.map((row) => ({
    bookingId: row.id,
    daycareId: row.daycare_id,
    daycareName: row.name,
    ageGroup: spotAgeGroup(row.age_group),
    childName: row.child_name || "",
  }));
}

async function reasonsFor(sql: Sql, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const rows = await sql<{ body: string }>`
    select body from wiring_notices where feature = ${WITHDRAWAL_REASON_FEATURE} order by created_at desc limit 500
  `.catch(() => []);
  const wanted = new Set(ids);
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.body) as { withdrawalId?: string; reason?: string };
      const id = String(parsed.withdrawalId || "");
      if (wanted.has(id) && !out.has(id)) out.set(id, cleanReason(parsed.reason));
    } catch {
      /* skip */
    }
  }
  return out;
}

function today(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Winnipeg" });
}

function isoDay(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value || "").slice(0, 10);
}

export const listMyWithdrawalOptions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!withdrawalEnabled()) return { enabled: false as const, centres: [] as EnrolledCentre[], notices: [] };
    const sql = await getSql();
    const centres: EnrolledCentre[] = (await enrolledCentresFor(sql, context.userId)).map((row) => ({
      daycareId: row.daycareId,
      daycareName: row.daycareName,
      childName: row.childName,
    }));
    const rows = await sql<{
      id: string;
      daycare_id: string;
      name: string;
      last_day: string | Date;
      requested_on: string | Date;
      closed: boolean;
    }>`
      select w.id, w.daycare_id, d.name, w.last_day, w.requested_on,
             (b.id is not null and b.status not in ('accepted', 'active')) as closed
        from withdrawals w
        join daycares d on d.id = w.daycare_id
        left join bookings b on b.id = substr(w.id, ${NOTICE_ID_PREFIX.length + 1}::int)
       where w.parent_user_id = ${context.userId}
       order by w.created_at desc
       limit 20
    `.catch(() => []);
    const reasons = await reasonsFor(sql, rows.map((row) => row.id));
    const day = today();
    return {
      enabled: true as const,
      centres,
      notices: rows.map((row) => ({
        id: row.id,
        daycareId: row.daycare_id,
        daycareName: row.name,
        lastDay: isoDay(row.last_day),
        requestedOn: isoDay(row.requested_on),
        reason: reasons.get(row.id) || "",
        cancelable: !row.closed && withdrawalCancelable(isoDay(row.last_day), day),
      })),
    };
  });

/** Parent changes their mind: remove the notice and undo the freed space and draft final bill. */
export const cancelWithdrawal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id?: string }) => ({ id: String(input?.id || "").slice(0, 80) }))
  .handler(async ({ context, data }) => {
    if (!withdrawalEnabled()) return { ok: false as const, error: "off" };
    const sql = await getSql();
    const found = await sql<{ parent_user_id: string; last_day: string | Date }>`
      select parent_user_id, last_day from withdrawals where id = ${data.id} limit 1
    `;
    if (!found[0] || found[0].parent_user_id !== context.userId) return { ok: false as const, error: "not_found" };
    if (!withdrawalCancelable(isoDay(found[0].last_day), today())) return { ok: false as const, error: "past" };
    // One statement claims the notice, so two cancels cannot both undo it. Once the centre
    // has ended the enrolment, the notice stays.
    const rows = await sql<{
      id: string;
      daycare_id: string;
      age_group: string | null;
      last_day: string | Date;
      invoice_id: string | null;
      space_freed: number;
    }>`
      delete from withdrawals w
       where w.id = ${data.id} and w.parent_user_id = ${context.userId}
         and not exists (
           select 1 from bookings b
            where b.id = ${bookingIdOf(data.id)} and b.status not in ('accepted', 'active')
         )
      returning w.id, w.daycare_id, w.age_group, w.last_day, w.invoice_id, w.space_freed
    `;
    const row = rows[0];
    if (!row) return { ok: false as const, error: "closed" };
    if (Number(row.space_freed) === 1) {
      if (row.age_group === "infant") {
        await sql`update daycares set spots_infant = spots_infant - 1, spots_updated_at = now() where id = ${row.daycare_id} and spots_infant > 0`;
      } else if (row.age_group === "toddler") {
        await sql`update daycares set spots_toddler = spots_toddler - 1, spots_updated_at = now() where id = ${row.daycare_id} and spots_toddler > 0`;
      } else if (row.age_group === "preschool") {
        await sql`update daycares set spots_preschool = spots_preschool - 1, spots_updated_at = now() where id = ${row.daycare_id} and spots_preschool > 0`;
      }
    }
    if (row.invoice_id) {
      await sql`delete from invoices where id = ${row.invoice_id} and status = 'draft'`.catch(() => undefined);
    }
    // The notice id is reused if the family gives notice again, so drop the old reason.
    const reasonKey = JSON.stringify({ withdrawalId: row.id }).slice(0, -1);
    await sql`
      delete from wiring_notices
       where feature = ${WITHDRAWAL_REASON_FEATURE} and user_id = ${context.userId}
         and left(body, ${reasonKey.length}::int) = ${reasonKey}
    `.catch(() => undefined);
    const centre = await sql<{ province: string | null }>`select province from daycares where id = ${row.daycare_id} limit 1`.catch(() => []);
    const mode = withdrawalMode();
    const people = await withdrawalPeople(sql, context.userId, row.daycare_id);
    const lastDay = isoDay(row.last_day);
    for (const userId of await daycareUserIds(row.daycare_id, "financial")) {
      await deliverNotice({
        feature: "withdrawal",
        flag: "FEATURE_WITHDRAWAL",
        mode,
        userId,
        role: "provider",
        title: "Withdrawal notice cancelled",
        body: `A family cancelled their notice. Last day was ${isoDay(row.last_day)}.`,
        href: "/provider/withdrawal",
        senderUserId: context.userId,
        province: centre[0]?.province ?? null,
        compose: (locale) => ({ email: withdrawalCancelledEmail({ locale, ...people, lastDay }) }),
      });
    }
    return { ok: true as const };
  });

export const listCentreWithdrawals = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!withdrawalEnabled()) return { enabled: false as const, rows: [] };
    const sql = await getSql();
    const ids = await listAccessibleDaycareIds(sql, context.userId);
    if (!ids.length) return { enabled: true as const, rows: [] };
    const rows = await sql.query<{
      id: string;
      daycare_id: string;
      name: string;
      parent_name: string | null;
      age_group: string | null;
      last_day: string | Date;
      requested_on: string | Date;
      enrolled: boolean;
    }>(
      `select w.id, w.daycare_id, d.name, u.name as parent_name, w.age_group, w.last_day, w.requested_on,
              (b.status in ('accepted', 'active')) is true as enrolled
         from withdrawals w
         join daycares d on d.id = w.daycare_id
         left join "user" u on u.id = w.parent_user_id
         left join bookings b on b.id = substr(w.id, $2::int) and b.daycare_id = w.daycare_id
        where w.daycare_id = any($1::text[])
        order by w.last_day asc
        limit 50`,
      [ids, NOTICE_ID_PREFIX.length + 1],
    ).catch(() => []);
    const reasons = await reasonsFor(sql, rows.map((row) => row.id));
    const financial = new Set<string>();
    for (const daycareId of new Set(rows.map((row) => row.daycare_id))) {
      if ((await daycareUserIds(daycareId, "financial")).includes(context.userId)) financial.add(daycareId);
    }
    const live = withdrawalMode() === "live";
    return {
      enabled: true as const,
      rows: rows.map((row) => ({
        id: row.id,
        daycareName: row.name,
        parentName: (row.parent_name || "").trim() || "Parent",
        ageGroup: row.age_group || "",
        lastDay: isoDay(row.last_day),
        requestedOn: isoDay(row.requested_on),
        reason: reasons.get(row.id) || "",
        endable: live && row.enrolled === true && financial.has(row.daycare_id),
      })),
    };
  });

function dollars(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 20000) return null;
  return n;
}

export const saveNoticePeriod = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { daycareId?: string; noticeDays?: number }) => ({
    daycareId: String(input?.daycareId || "").slice(0, 80),
    noticeDays: Number(input?.noticeDays),
  }))
  .handler(async ({ context, data }) => {
    if (!withdrawalEnabled()) return { ok: false as const, error: "off" };
    if (!Number.isInteger(data.noticeDays) || data.noticeDays < 1 || data.noticeDays > 90) {
      return { ok: false as const, error: "notice" };
    }
    const daycareId = data.daycareId;
    if (!daycareId) return { ok: false as const, error: "centre" };
    const sql = await getSql();
    const access = await explainCentreMoneySetting(sql, context.userId, daycareId);
    if (!access.ok) return { ok: false as const, error: "centre" };
    const saved = await sql<{ daycare_id: string }>`
      insert into daycare_notice_terms (daycare_id, notice_days)
      select id, ${data.noticeDays} from daycares where id = ${daycareId}
      on conflict (daycare_id) do update set notice_days = excluded.notice_days, updated_at = now()
      returning daycare_id
    `;
    if (!saved[0]) return { ok: false as const, error: "centre" };
    return { ok: true as const };
  });

export const requestWithdrawal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (input: { daycareId?: string; lastDay?: string; reason?: string }) => ({
      daycareId: String(input?.daycareId || "").slice(0, 80),
      lastDay: String(input?.lastDay || "").slice(0, 10),
      reason: cleanReason(input?.reason),
    }),
  )
  .handler(async ({ context, data }) => {
    if (!withdrawalEnabled()) return { ok: false as const, error: "off" };
    const sql = await getSql();
    // Only a family with a child enrolled (or accepted) at this centre can give notice, and the
    // notice belongs to that child's booking and its age group.
    const booking = (await enrolledCentresFor(sql, context.userId)).find((row) => row.daycareId === data.daycareId);
    if (!booking) return { ok: false as const, error: "not_enrolled" };
    const centre = await sql<{ province: string }>`
      select province from daycares where id = ${data.daycareId} limit 1
    `;
    if (!centre[0]) return { ok: false as const, error: "centre" };
    const terms = await sql<{ notice_days: number }>`
      select notice_days from daycare_notice_terms where daycare_id = ${data.daycareId} limit 1
    `.catch(() => []);
    const plan = checkNoticeDates({
      noticeDays: terms[0]?.notice_days ?? null,
      requestedOn: today(),
      lastDay: data.lastDay,
    });
    if (!plan.ok) return { ok: false as const, error: plan.error };
    const mode = withdrawalMode();
    // The space and the final bill wait until the centre ends this enrolment (closeWithdrawal).
    const withdrawalId = noticeIdFor(booking.bookingId);
    const inserted = await sql<{ id: string }>`
      insert into withdrawals (id, daycare_id, parent_user_id, age_group, requested_on, last_day, invoice_id, space_freed)
      select ${withdrawalId}::text, b.daycare_id, ${context.userId}::text, ${booking.ageGroup}::text, ${today()}::date,
             ${plan.lastDay}::date, null, 0
        from bookings b
       where b.id = ${booking.bookingId} and b.daycare_id = ${data.daycareId}
         and b.status in ('accepted', 'active')
      on conflict (id) do nothing
      returning id
    `;
    if (!inserted[0]) return { ok: false as const, error: "open" };
    if (data.reason) {
      // The reason lives beside the notice (no new column). Only the family and the centre read it.
      await sql`
        insert into wiring_notices (id, feature, user_id, channel, mode, body)
        values (${newId("wn")}, ${WITHDRAWAL_REASON_FEATURE}, ${context.userId}, ${"record"}, ${"record"},
                ${JSON.stringify({ withdrawalId, reason: data.reason })})
      `.catch(() => undefined);
    }
    const people = await withdrawalPeople(sql, context.userId, data.daycareId);
    for (const userId of await daycareUserIds(data.daycareId, "financial")) {
      await deliverNotice({
        feature: "withdrawal",
        flag: "FEATURE_WITHDRAWAL",
        mode,
        userId,
        role: "provider",
        title: "Withdrawal notice",
        body: `Last day requested: ${plan.lastDay}.${data.reason ? ` Reason: ${data.reason}` : ""}`,
        href: "/provider/withdrawal",
        senderUserId: context.userId,
        province: centre[0].province,
        wantSms: true,
        compose: (locale) => {
          const facts = { locale, ...people, lastDay: plan.lastDay, reason: data.reason || null };
          return { email: withdrawalNoticeEmail(facts), sms: withdrawalNoticeSms(facts) };
        },
      });
    }
    return { ok: true as const, lastDay: plan.lastDay, mode };
  });

/**
 * Owner or manager ends the enrolment named by the notice. Ending the booking is the one-time
 * claim: only then is the space opened, the area waitlist alerted and the final bill drafted.
 */
export const closeWithdrawal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id?: string }) => ({ id: String(input?.id || "").slice(0, 120) }))
  .handler(async ({ context, data }) => {
    if (!withdrawalEnabled() || withdrawalMode() !== "live") return { ok: false as const, error: "off" };
    const sql = await getSql();
    const rows = await sql<{ id: string; daycare_id: string; parent_user_id: string }>`
      select id, daycare_id, parent_user_id from withdrawals where id = ${data.id} limit 1
    `;
    const row = rows[0];
    const bookingId = row ? bookingIdOf(row.id) : "";
    if (!row || !bookingId) return { ok: false as const, error: "not_found" };
    if (!(await daycareUserIds(row.daycare_id, "financial")).includes(context.userId)) {
      return { ok: false as const, error: "not_found" };
    }
    const ended = await sql<{ age_group: string | null }>`
      update bookings set status = 'cancelled', status_updated_at = now()
       where id = ${bookingId} and daycare_id = ${row.daycare_id}
         and status in ('accepted', 'active')
         and exists (select 1 from withdrawals w where w.id = ${row.id})
      returning age_group
    `;
    if (!ended[0]) return { ok: false as const, error: "closed" };
    const ageGroup = spotAgeGroup(ended[0].age_group);
    const centre = await sql<{
      spots_updated_at: string | null;
      infant_monthly: number | null;
      toddler_monthly: number | null;
      preschool_monthly: number | null;
    }>`
      select spots_updated_at, infant_monthly, toddler_monthly, preschool_monthly
      from daycares where id = ${row.daycare_id} limit 1
    `;
    const fee = storedFeeCents({
      ageGroup: ageGroup ?? "",
      infantMonthly: dollars(centre[0]?.infant_monthly),
      toddlerMonthly: dollars(centre[0]?.toddler_monthly),
      preschoolMonthly: dollars(centre[0]?.preschool_monthly),
    });
    const closeout = withdrawalCloseout({
      feeCents: "cents" in fee ? fee.cents : null,
      spotsTracked: Boolean(centre[0]?.spots_updated_at) && ageGroup != null,
    });
    let invoiceId: string | null = null;
    if (closeout.invoiceCents != null) {
      const amountCad = Math.round(closeout.invoiceCents / 100);
      const quote = parentChargeQuote({ invoiceCents: closeout.invoiceCents, daycareId: row.daycare_id });
      invoiceId = newId("bl");
      await sql`
        insert into invoices (
          id, number, booking_id, parent_user_id, daycare_id, period, status, currency,
          subtotal, platform_fee, total, amount_cents, platform_fee_cents, net_cents,
          issued_by, memo, created_by
        ) values (
          ${invoiceId}, ${`KE-${invoiceId.slice(-8).toUpperCase()}`}, ${bookingId}, ${row.parent_user_id}, ${row.daycare_id},
          ${currentPeriod()}, ${"draft"}, ${"cad"}, ${amountCad}, ${Math.round(quote.kidEaseFeeCents / 100)}, ${amountCad},
          ${closeout.invoiceCents}, ${quote.kidEaseFeeCents}, ${quote.centreReceivesCents}, ${"provider"}, ${"Final invoice"}, ${context.userId}
        )
      `;
    }
    if (closeout.freeSpace) {
      if (ageGroup === "infant") {
        await sql`update daycares set spots_infant = spots_infant + 1, spots_updated_at = now() where id = ${row.daycare_id}`;
      } else if (ageGroup === "toddler") {
        await sql`update daycares set spots_toddler = spots_toddler + 1, spots_updated_at = now() where id = ${row.daycare_id}`;
      } else if (ageGroup === "preschool") {
        await sql`update daycares set spots_preschool = spots_preschool + 1, spots_updated_at = now() where id = ${row.daycare_id}`;
      }
      const { queueAreaWaitlistMatch } = await import("@/lib/server/area-waitlist-job");
      queueAreaWaitlistMatch(row.daycare_id, true);
    }
    await sql`
      update withdrawals set invoice_id = ${invoiceId}, space_freed = ${closeout.freeSpace ? 1 : 0}
       where id = ${row.id}
    `;
    return { ok: true as const };
  });
