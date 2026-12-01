/**
 * Text a parent or daycare only when they consented and have not opted out.
 * Bodies must already name KidEase. Failures never throw to the caller.
 *
 * Blueprint: every text is in the recipient's own language, and anything that
 * is not a safety alert (tier 1) is not sent from 21:00 to 07:00 in the
 * recipient's zone. FEATURE_SMS still gates the send inside sendSms.
 */

import { getSql } from "@/lib/db";
import { smsConsentAllows } from "@/lib/sms-copy";
import { isAddressBlocked, readConsent } from "@/lib/server/casl-consent";
import { sendSms } from "@/lib/server/sms";
import { listCentreRecipients } from "@/lib/server/thread-access";
import { recipientLocale, smsAllowedNow, type RouteLocale, type Tier } from "@/lib/notification-routing";
import type { StaffArea } from "@/lib/staff-permissions";

export type SmsBody = string | ((locale: RouteLocale) => string);

export async function notifyConsentedUserSms(input: {
  userId: string;
  body: SmsBody;
  /** Defaults to 2 (action needed): never a safety text unless the caller says so. */
  tier?: Tier;
  actorUserId?: string | null;
  now?: Date;
}): Promise<void> {
  const userId = String(input.userId || "").trim();
  if (!userId) return;
  if (input.actorUserId && input.actorUserId === userId) return;
  try {
    const sql = await getSql();
    const rows = await sql<{
      phone: string | null;
      sms_consent: number | boolean | null;
      locale: string | null;
      locale_chosen: unknown;
      time_zone: string | null;
    }>`
      select phone, sms_consent, locale, locale_chosen, time_zone from profiles where user_id = ${userId} limit 1
    `.catch(() =>
      sql<{
        phone: string | null;
        sms_consent: number | boolean | null;
        locale: string | null;
        locale_chosen: unknown;
        time_zone: string | null;
      }>`
        select phone, sms_consent, null as locale, null as locale_chosen, null as time_zone
        from profiles where user_id = ${userId} limit 1
      `.catch(() => []),
    );
    const phone = rows[0]?.phone || "";
    const smsConsent = rows[0]?.sms_consent === 1 || rows[0]?.sms_consent === true;
    if (!smsAllowedNow({ tier: input.tier ?? 2, now: input.now ?? new Date(), timeZone: rows[0]?.time_zone })) {
      return;
    }
    const casl = await readConsent(userId, "sms", "service");
    const addressBlocked = phone ? await isAddressBlocked("sms", phone, "service") : false;
    const decision = smsConsentAllows({
      smsConsent,
      caslGranted: casl.granted,
      addressBlocked,
    });
    if (!decision.ok) return;
    const locale = recipientLocale(
      rows[0] ? { locale: rows[0].locale, localeChosen: rows[0].locale_chosen } : null,
    );
    const body = typeof input.body === "function" ? input.body(locale) : input.body;
    await sendSms({
      to: phone,
      body,
      audience: "user",
      consentGranted: true,
    });
  } catch {
    console.error("[kidease-sms] notify skipped");
  }
}

/**
 * Text everyone at the centre who works this area: owners, plus staff and
 * managers with the grant. Same list as the bell, email and push.
 */
export async function notifyCentreSms(input: {
  daycareId: string;
  body: SmsBody;
  area?: StaffArea;
  actorUserId?: string | null;
  tier?: Tier;
}): Promise<void> {
  const daycareId = String(input.daycareId || "").trim();
  if (!daycareId) return;
  try {
    const sql = await getSql();
    const people = await listCentreRecipients(sql, daycareId, {
      area: input.area ?? "requests",
      actorUserId: input.actorUserId,
    });
    const ids = new Set<string>();
    for (const person of people) {
      if (person.userId) ids.add(person.userId);
    }
    await Promise.all(
      [...ids].map((userId) =>
        notifyConsentedUserSms({ userId, body: input.body, tier: input.tier, actorUserId: input.actorUserId }),
      ),
    );
  } catch {
    console.error("[kidease-sms] centre notify skipped");
  }
}
