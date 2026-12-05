/**
 * Monthly bills job. Once a month (centre local time) every active booking at an
 * allow-listed centre that can take card payments gets one bill, sent as a
 * one-off Stripe Connect invoice through the same path a centre uses by hand
 * (createBillCore, sendBillCore, attachConnectBill). Never a Stripe Subscription.
 *
 * Off: nothing runs. Dry run (flag on, _LIVE off): reads and logs only, no bill,
 * no Stripe call, no message. The amount is always bookings.monthly_amount.
 *
 * Duplicate safety: invoices already has unique (booking_id, period) from
 * migration 0013, so two runs can never bill the same booking and month.
 */
import {
  AUTO_BILLS_ALLOWLIST_ENV,
  AUTO_BILLS_CREATED_BY,
  AUTO_BILLS_MAX_PER_RUN,
  allowlistLets,
  autoBillsMode,
  billingWindow,
  centreSummaryText,
  localDateIn,
  parseAutoBillsAllowlist,
  type AutoBillsAllowlist,
  type AutoBillsMode,
  type CentreRunSummary,
  type SkipReason,
} from "@/lib/auto-monthly-bills";

export type SqlLike = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

export type AutoBillsDeps = {
  sql: SqlLike;
  now: Date;
  mode: AutoBillsMode;
  /** Raw AUTO_BILLS_ONLY_DAYCARE_IDS value. */
  allowlistRaw?: string | null;
  /** Writes one draft bill and returns its id. Throws BILL_DUPLICATE_MESSAGE on a clash. */
  createBill: (input: {
    daycareId: string;
    parentUserId: string;
    childId: string | null;
    bookingId: string;
    amountCad: number;
    period: string;
    dueAt: string;
    memo: string;
    createdBy: string;
  }) => Promise<{ id: string }>;
  /** Sends a draft bill: status sent, thread message, Stripe invoice, parent notice. */
  sendBill: (billId: string) => Promise<unknown>;
  /** One short note to the centre after its bills went out. Failures are ignored. */
  notifyCentre?: (
    daycareId: string,
    text: (locale: "en" | "fr") => string,
    summary: CentreRunSummary,
  ) => Promise<void>;
  maxPerRun?: number;
};

type Candidate = {
  booking_id: string;
  parent_user_id: string;
  child_id: string | null;
  daycare_id: string;
  daycare_name: string;
  province: string | null;
  monthly_amount: number | string;
};

type InvoiceSeen = {
  booking_id: string;
  period: string;
  status: string;
  created_at: string | Date;
};

export type AutoBillsResult = {
  ok: boolean;
  mode: AutoBillsMode;
  reason?: string;
  scanned: number;
  /** Dry run only: bookings that would be billed. */
  wouldBill: number;
  wouldBillCad: number;
  created: number;
  sent: number;
  skipped: Record<SkipReason, number>;
  failed: { bookingId: string; reason: string }[];
  centres: CentreRunSummary[];
};

const CANDIDATE_CAP = 5000;
const PG_UNIQUE_VIOLATION = "23505";

function emptySkips(): Record<SkipReason, number> {
  return {
    not_allowed: 0,
    not_due: 0,
    already_billed: 0,
    open_withdrawal: 0,
    duplicate: 0,
    limit: 0,
  };
}

function isDuplicate(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return e?.code === PG_UNIQUE_VIOLATION || /already exists/i.test(String(e?.message || ""));
}

/** A reason a person can read. Never raw driver text, which can carry connection details. */
function failureReason(error: unknown, step: "create" | "send"): string {
  const message = error instanceof Error ? error.message : "";
  if (/Enter an amount/i.test(message)) return "bad_amount";
  if (/Parent not found/i.test(message)) return "parent_missing";
  return step === "create" ? "bill_not_created" : "bill_saved_not_sent";
}

export async function runAutoMonthlyBills(deps: AutoBillsDeps): Promise<AutoBillsResult> {
  const result: AutoBillsResult = {
    ok: true,
    mode: deps.mode,
    scanned: 0,
    wouldBill: 0,
    wouldBillCad: 0,
    created: 0,
    sent: 0,
    skipped: emptySkips(),
    failed: [],
    centres: [],
  };
  if (deps.mode === "off") return result;

  const live = deps.mode === "live";
  let allowlist: AutoBillsAllowlist = parseAutoBillsAllowlist(deps.allowlistRaw);
  if (!allowlist) {
    if (live) {
      // Live with no allow-list bills nobody: the first rollout is always named centres or an explicit *.
      return { ...result, reason: `no-allowlist (set ${AUTO_BILLS_ALLOWLIST_ENV})` };
    }
    // Dry run with no allow-list previews every centre. It writes nothing but one log row.
    allowlist = "all";
  }
  const ids = allowlist === "all" ? null : [...allowlist];

  // Booking status 'active' only: a withdrawn, cancelled or paused booking is never billed.
  // An open withdrawal notice (withdrawals.id = 'wd_' + booking id) also stops the bill.
  const rows = await deps.sql.query<Candidate>(
    `select b.id as booking_id, b.user_id as parent_user_id, b.child_id, b.daycare_id,
            b.monthly_amount, d.name as daycare_name, d.province
       from bookings b
       join daycares d on d.id = b.daycare_id
       join stripe_accounts sa on sa.daycare_id = b.daycare_id
      where b.status = 'active'
        and b.monthly_amount > 0
        and coalesce(b.is_demo, 0) = 0
        and coalesce(d.is_demo, 0) = 0
        and sa.charges_enabled = 1
        and left(coalesce(sa.stripe_account_id, ''), 5) = 'acct_'
        and ($1::text[] is null or b.daycare_id = any($1::text[]))
        and not exists (select 1 from withdrawals w where w.id = 'wd_' || b.id)
      order by b.daycare_id, b.id
      limit $2`,
    [ids, CANDIDATE_CAP],
  );
  result.scanned = rows.length;
  if (!rows.length) return result;

  const periods = new Set<string>();
  const windows = new Map<string, ReturnType<typeof billingWindow>>();
  for (const row of rows) {
    const window = billingWindow(deps.now, row.province);
    windows.set(row.daycare_id, window);
    periods.add(window.period);
  }
  const seen = await deps.sql.query<InvoiceSeen>(
    `select booking_id, period, status, created_at
       from invoices
      where booking_id = any($1::text[])
        and (period = any($2::text[]) or created_at > now() - interval '45 days')`,
    [rows.map((row) => row.booking_id), [...periods]],
  );
  const seenByBooking = new Map<string, InvoiceSeen[]>();
  for (const item of seen) {
    const list = seenByBooking.get(item.booking_id) ?? [];
    list.push(item);
    seenByBooking.set(item.booking_id, list);
  }

  const summaries = new Map<string, CentreRunSummary>();
  const summaryFor = (row: Candidate, period: string) => {
    let summary = summaries.get(row.daycare_id);
    if (!summary) {
      summary = {
        daycareId: row.daycare_id,
        daycareName: row.daycare_name,
        period,
        created: 0,
        sent: 0,
        skipped: 0,
        failed: [],
      };
      summaries.set(row.daycare_id, summary);
    }
    return summary;
  };

  const maxPerRun = deps.maxPerRun ?? AUTO_BILLS_MAX_PER_RUN;
  let handled = 0;
  for (const row of rows) {
    const window = windows.get(row.daycare_id)!;
    const summary = summaryFor(row, window.period);
    const skip = (reason: SkipReason) => {
      result.skipped[reason] += 1;
      summary.skipped += 1;
    };
    if (!allowlistLets(allowlist, row.daycare_id)) {
      skip("not_allowed");
      continue;
    }
    if (!window.due) {
      skip("not_due");
      continue;
    }
    const mine = seenByBooking.get(row.booking_id) ?? [];
    const billedThisMonth = mine.some((item) => {
      if (item.period === window.period) return true; // any status: the unique key covers voided bills too
      if (item.status === "void") return false;
      return localDateIn(new Date(item.created_at), window.timeZone).period === window.period;
    });
    if (billedThisMonth) {
      skip("already_billed");
      continue;
    }
    if (handled >= maxPerRun) {
      skip("limit");
      continue;
    }
    handled += 1;
    const amountCad = Math.round(Number(row.monthly_amount));
    if (!live) {
      result.wouldBill += 1;
      result.wouldBillCad += amountCad;
      continue;
    }
    let billId = "";
    try {
      const bill = await deps.createBill({
        daycareId: row.daycare_id,
        parentUserId: row.parent_user_id,
        childId: row.child_id,
        bookingId: row.booking_id,
        amountCad,
        period: window.period,
        dueAt: window.dueAt,
        memo: "Monthly bill",
        createdBy: AUTO_BILLS_CREATED_BY,
      });
      billId = bill.id;
    } catch (error) {
      if (isDuplicate(error)) {
        skip("duplicate");
      } else {
        const item = { bookingId: row.booking_id, reason: failureReason(error, "create") };
        result.failed.push(item);
        summary.failed.push(item);
      }
      continue;
    }
    result.created += 1;
    summary.created += 1;
    try {
      await deps.sendBill(billId);
      result.sent += 1;
      summary.sent += 1;
    } catch (error) {
      // The draft stays in the centre's Bills page. The parent sees nothing until it is sent.
      const item = { bookingId: row.booking_id, reason: failureReason(error, "send") };
      result.failed.push(item);
      summary.failed.push(item);
    }
  }

  result.centres = [...summaries.values()].filter(
    (s) => s.created + s.skipped + s.failed.length > 0,
  );
  if (live && deps.notifyCentre) {
    for (const summary of result.centres) {
      if (!summary.sent && !summary.failed.length) continue;
      await deps
        .notifyCentre(summary.daycareId, (locale) => centreSummaryText(summary, locale), summary)
        .catch(() => undefined);
    }
  }
  result.ok = result.failed.length === 0;
  return result;
}

/** One automation_runs row. No parent names, emails or amounts per family: counts and booking ids only. */
export async function logAutoBillsRun(
  sql: SqlLike,
  result: AutoBillsResult,
  at: Date,
): Promise<void> {
  const detail = JSON.stringify({
    mode: result.mode,
    reason: result.reason ?? null,
    scanned: result.scanned,
    wouldBill: result.wouldBill,
    wouldBillCad: result.wouldBillCad,
    created: result.created,
    sent: result.sent,
    skipped: result.skipped,
    failed: result.failed.slice(0, 50),
    centres: result.centres.slice(0, 100).map((c) => ({
      daycareId: c.daycareId,
      period: c.period,
      created: c.created,
      sent: c.sent,
      skipped: c.skipped,
      failed: c.failed.length,
    })),
  });
  await sql
    .query(
      `insert into automation_runs (id, automation, started_at, finished_at, ok, detail)
       values ($1, $2, $3, now(), $4, $5)`,
      [
        `ar_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
        "auto-monthly-bills",
        at.toISOString(),
        result.ok,
        detail.slice(0, 8000),
      ],
    )
    .catch(() => undefined);
}

/** The route's entry point: reads flags and env, wires the real bill functions. */
export async function runAutoMonthlyBillsNow(now = new Date()): Promise<AutoBillsResult> {
  const { autoMonthlyBillsEnabled, autoMonthlyBillsLiveEnabled } = await import("@/lib/features");
  const mode = autoBillsMode(autoMonthlyBillsEnabled(), autoMonthlyBillsLiveEnabled());
  if (mode === "off") {
    return runAutoMonthlyBills({
      sql: { query: async () => [] },
      now,
      mode,
      createBill: unreachable,
      sendBill: unreachable,
    });
  }
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const billing = await import("@/lib/server/billing");
  const result = await runAutoMonthlyBills({
    sql: sql as unknown as SqlLike,
    now,
    mode,
    allowlistRaw: process.env[AUTO_BILLS_ALLOWLIST_ENV],
    createBill: (input) => billing.createBillCore(sql, input),
    sendBill: (billId) => billing.sendBillCore(sql, billId, null, { autoBill: true }),
    notifyCentre: (daycareId, text, summary) =>
      notifyCentreOfBills(sql as unknown as SqlLike, daycareId, text, summary),
  });
  await logAutoBillsRun(sql as unknown as SqlLike, result, now);
  return result;
}

async function unreachable(): Promise<never> {
  throw new Error("auto bills are off");
}

async function notifyCentreOfBills(
  sql: SqlLike,
  daycareId: string,
  text: (locale: "en" | "fr") => string,
  summary: CentreRunSummary,
): Promise<void> {
  const { listCentreRecipients } = await import("@/lib/server/thread-access");
  const { dispatchCustomerAlert } = await import("@/lib/server/alert-dispatch");
  const people = await listCentreRecipients(sql as never, daycareId, {
    area: "bills",
    need: "view",
  });
  for (const person of people) {
    if (!person.userId) continue;
    const locale = person.locale === "fr" ? "fr" : "en";
    await dispatchCustomerAlert({
      userId: person.userId,
      category: "billing",
      tier: 3,
      billScope: "family_bill",
      locale,
      vars: { name: summary.daycareName, status: `Monthly: ${text(locale)}` },
      href: "/provider?tab=bills",
      dedupeKey: `bill:auto:${daycareId}:${summary.period}:${summary.sent}-${summary.failed.length}:${person.userId}`,
      emailFallback: false,
    }).catch(() => undefined);
  }
}
