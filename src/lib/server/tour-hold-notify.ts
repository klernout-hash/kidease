import { tourStatusToLead } from "@/lib/lead-requests";
import { notifyThreadParty } from "@/lib/server/notify";
import { listCentreRecipients, recipientLocaleFor } from "@/lib/server/thread-access";
import { tx, type CopyKey } from "@/lib/copy";
import type { getSql } from "@/lib/db";
import type { AlertDispatchResult } from "@/lib/server/alert-dispatch";

type Sql = Awaited<ReturnType<typeof getSql>>;

export type TourEffectResult = { ok: boolean; errors: string[] };

function appOrigin() {
  return process.env.APP_ORIGIN || process.env.VITE_APP_URL || "https://kidease.ca";
}

/** Legacy callers can ignore the result; scheduled work must check it. */
export async function syncLeadFromTour(
  sql: Sql,
  tourId: string,
  status: string,
): Promise<TourEffectResult> {
  const errors: string[] = [];
  const next = tourStatusToLead(status);
  const tours = await sql<{
    user_id: string;
    daycare_id: string;
    child_id: string | null;
    child_name: string | null;
  }>`
    select user_id, daycare_id, child_id, child_name from tour_requests where id = ${tourId} limit 1
  `.catch(() => {
    errors.push("tour_lead_lookup_failed");
    return [];
  });
  if (tours[0] && status !== "cancelled" && status !== "declined" && status !== "expired") {
    const { rememberCentreLead } = await import("@/lib/server/lead-intake-write");
    const done = status === "completed" || status === "attended";
    const result = await rememberCentreLead(sql, {
      entry: done ? "tour_completed" : "tour_request",
      daycareId: tours[0].daycare_id,
      parentUserId: tours[0].user_id,
      childId: tours[0].child_id,
      childLabel: tours[0].child_name,
    });
    if (!result.ok) errors.push("tour_lead_intake_failed");
  }
  await sql`
    update lead_requests
    set status = ${next},
        updated_at = now(),
        responded_at = coalesce(responded_at, now())
    where source_kind = ${"tour_request"} and source_id = ${tourId}
  `.catch(() => {
    errors.push("tour_lead_update_failed");
  });
  return { ok: errors.length === 0, errors };
}

/** The same email/display-name precedence as lookupUser, with visible read failures. */
async function tourParent(sql: Sql, userId: string, errors: string[]) {
  const users = await sql
    .query<{ email: string | null; name: string | null }>(
      `select email, name, "emailVerified" from "user" where id = $1 limit 1`,
      [userId],
    )
    .catch(() => {
      errors.push("tour_parent_lookup_failed");
      return [];
    });
  const profiles = await sql
    .query<{ display_name: string | null }>(
      `select display_name, phone, city from profiles where user_id = $1 limit 1`,
      [userId],
    )
    .catch(() => {
      errors.push("tour_parent_profile_failed");
      return [];
    });
  return {
    email: users[0]?.email ?? null,
    name: (profiles[0]?.display_name || "").trim() || (users[0]?.name || "").trim() || null,
  };
}

export type TourSubjectKind = "confirmed" | "declined" | "moved" | "cancelled" | "expired" | "reminder";

const TOUR_SUBJECT_KEYS: Record<TourSubjectKind, CopyKey> = {
  confirmed: "tourMailConfirmed",
  declined: "tourMailDeclined",
  moved: "tourMailMoved",
  cancelled: "tourMailCancelled",
  expired: "tourMailExpired",
  reminder: "tourMailReminder",
};

/** Tour status subject in the recipient's language. */
export function tourMailSubject(kind: TourSubjectKind, centre: string, locale: "en" | "fr"): string {
  return tx(locale, TOUR_SUBJECT_KEYS[kind]).replaceAll("{name}", centre).slice(0, 160);
}

/**
 * Resend/SendGrid and existing push gates. Only this tour's alert is dispatched.
 * Recipients: the parent, the owners, and staff/managers with the requests
 * grant. The person who clicked (actorUserId) is never told about their own action.
 */
export async function notifyTourParties(
  sql: Sql,
  input: {
    conversationId: string;
    daycareId: string;
    daycareName: string;
    parentUserId: string;
    parentEmail?: string | null;
    parentName?: string | null;
    subject: string;
    /** Localized subject per recipient. Falls back to `subject`. */
    subjectKind?: TourSubjectKind;
    preview: string;
    now?: Date;
    actorUserId?: string | null;
  },
): Promise<TourEffectResult & { mail: string[]; alerts: AlertDispatchResult[] }> {
  const errors: string[] = [];
  const mail: string[] = [];
  const alerts: AlertDispatchResult[] = [];
  const threadUrl = `${appOrigin()}/inbox/${input.conversationId}`;
  const parent = input.parentUserId.startsWith("guest:")
    ? { email: input.parentEmail ?? null, name: input.parentName ?? null }
    : await tourParent(sql, input.parentUserId, errors);
  // Shared centre recipient policy (owners + granted staff), with failures observed.
  const ownerSql = ((parts: TemplateStringsArray, ...values: unknown[]) =>
    sql(parts, ...values).catch((error: unknown) => {
      // Only the owner read is load-bearing; a missing staff table is not a failure.
      if (parts.join("").includes("provider_daycares")) errors.push("tour_owner_lookup_failed");
      throw error;
    })) as Sql;
  const owners = await listCentreRecipients(ownerSql, input.daycareId, {
    area: "requests",
    actorUserId: input.actorUserId,
  }).catch(() => {
    errors.push("tour_owner_lookup_failed");
    return [];
  });
  const subjectFor = (locale: "en" | "fr") =>
    input.subjectKind ? tourMailSubject(input.subjectKind, input.daycareName, locale) : input.subject;

  const sendMail = async (
    to: string | null | undefined,
    name: string | null | undefined,
    locale: "en" | "fr",
  ) => {
    try {
      const result = await notifyThreadParty({
        to,
        name,
        subject: subjectFor(locale),
        preview: input.preview,
        threadUrl,
        daycareName: input.daycareName,
      });
      mail.push(result.status);
      if (result.status === "failed") errors.push("tour_mail_failed");
    } catch {
      mail.push("failed");
      errors.push("tour_mail_failed");
    }
  };
  const sendAlert = async (userId: string, category: "tour" | "enquiry", href: string, locale: "en" | "fr") => {
    try {
      const { dispatchTourCustomerAlert } = await import("@/lib/server/alert-dispatch");
      const result = await dispatchTourCustomerAlert({
        userId,
        category,
        tier: 3,
        actorUserId: input.actorUserId,
        locale,
        vars: { name: input.daycareName },
        href,
        dedupeKey: `tour:${input.conversationId}:${userId}:${input.subject}`.slice(0, 180),
        emailFallback: false,
        now: input.now,
      });
      alerts.push(result);
      if (!result.ok) errors.push(...result.errors);
    } catch {
      alerts.push({ status: "skipped", reason: "error", pushed: false, emailed: false });
      errors.push("tour_alert_failed");
    }
  };

  const parentIsActor = Boolean(input.actorUserId) && input.actorUserId === input.parentUserId;
  if (!parentIsActor) {
    const parentLocale = input.parentUserId.startsWith("guest:")
      ? "en"
      : await recipientLocaleFor(sql, input.parentUserId).catch(() => "en" as const);
    await sendMail(parent.email || input.parentEmail, parent.name || input.parentName, parentLocale);
    if (input.parentUserId && !input.parentUserId.startsWith("guest:")) {
      await sendAlert(input.parentUserId, "tour", `/inbox/${input.conversationId}`, parentLocale);
    }
  }
  for (const owner of owners) {
    await sendMail(owner.email, owner.name, owner.locale);
    if (owner.userId)
      await sendAlert(
        owner.userId,
        "enquiry",
        `/inbox/${input.conversationId}?view=centre&detail=1`,
        owner.locale,
      );
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)], mail, alerts };
}
