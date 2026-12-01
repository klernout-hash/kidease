import { createServerFn } from "@tanstack/react-start";
import { secondFactorMiddleware, sessionBearerMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { nid } from "@/lib/utils";
import { ADMIN_EMAIL, lookupUser } from "@/lib/server/notify";
import { requireStepUpSecret } from "@/lib/server/step-up-secret";
import {
  TWO_FACTOR_MAX_ATTEMPTS,
  decideTwoFactorStart,
  friendlyTwoFactorMailError,
  twoFactorHourlyWait,
  twoFactorWaitSeconds,
} from "@/lib/two-factor-start";
import { TWO_FACTOR_HOURLY_MS } from "@/lib/auth-rate-limit";
import { TWO_FACTOR_DEVICE_TTL_MS } from "@/lib/two-factor-cookie";
import { sendTransactionalMail } from "@/lib/transactional-mail";
import { brandedNotice } from "@/lib/email-layout";
import { OTP_SUBJECT_EN, OTP_SUBJECT_FR, explicitAuthUiLocale } from "@/lib/fr-auth-qc";

const TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = TWO_FACTOR_MAX_ATTEMPTS;

async function hashCode(code: string) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(`${requireStepUpSecret(process.env)}:${code}`).digest("hex");
}

async function ensureTable() {
  if (!import.meta.env.SSR) return;
  const { ensureLoginChallenges } = await import("./runtime-schema");
  await ensureLoginChallenges();
}

/**
 * `uiLocale` is the language of the sign-in screen the person is on. An
 * explicit "fr" (/fr/verify-2fa, /fr/gov/login) sends French even when
 * FEATURE_FR_AUTH_QC is off; "en" sends English. With no UI language the
 * flag-gated Quebec guess decides (frenchAuthMailForEmail), as before.
 */
async function sendCodeEmail(to: string, code: string, uiLocale?: "fr" | "en" | null) {
  const ui = explicitAuthUiLocale(uiLocale);
  const french = ui
    ? ui === "fr"
    : await (await import("@/lib/server/fr-auth-mail.server")).frenchAuthMailForEmail(to);
  const subject = french ? OTP_SUBJECT_FR : OTP_SUBJECT_EN;
  const lead = french
    ? "Ce code expire dans 10 minutes. Utilisez-le pour terminer la connexion."
    : "This code expires in 10 minutes. Use it to finish signing in.";
  const ignore = french
    ? "Il expire dans 10 minutes. Si vous n’avez pas essayé de vous connecter, ignorez ce courriel."
    : "It expires in 10 minutes. If you did not try to sign in, you can ignore this email.";
  const reason = french
    ? "Vous recevez ce message parce qu’une connexion à KidEase a été demandée."
    : "You get this because someone asked to sign in to KidEase.";
  const text = french
    ? `Votre code de connexion KidEase est ${code}.\n\nIl expire dans 10 minutes. Si vous n’avez pas essayé de vous connecter, ignorez ce courriel.\n\n${reason}\n\nKidEase · kidease.ca`
    : `Your KidEase sign-in code is ${code}.\n\nIt expires in 10 minutes. If you did not try to sign in, you can ignore this email.\n\n${reason}\n\nKidEase · kidease.ca`;
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:28px;letter-spacing:.12em;">${code}</h1>
      <p style="margin:16px 0 0;color:#5c6578;">${lead}</p>
      <p style="margin:16px 0 0;color:#5c6578;font-size:13px;">${reason}</p>
    </td></tr>
  </table>
</body></html>`;
  const result = await sendTransactionalMail({
    purpose: "2fa",
    to,
    subject,
    text,
    html,
    replyTo: ADMIN_EMAIL,
    branded: brandedNotice({
      heading: subject,
      text: ignore,
      code,
      reason,
      locale: french ? "fr" : "en",
    }),
  });
  console.info(`[kidease-2fa] via=${result.via} status=${result.status}`);
  return result.status;
}

/**
 * Does the server see a signed-in session? `/verify-2fa` asks this before it
 * sends anyone back to sign-in, so a slow or missing browser session does not
 * bounce a signed-in officer to /login.
 */
export const getVerify2faServerSession = createServerFn({ method: "GET" })
  .middleware([sessionBearerMiddleware])
  .handler(async ({ context }): Promise<{ signedIn: boolean; userId: string | null }> => {
    try {
      const { getSessionUser } = await import("@/lib/auth/verify.server");
      const user = await getSessionUser(context.bearerToken);
      return user?.id ? { signedIn: true, userId: user.id } : { signedIn: false, userId: null };
    } catch {
      return { signedIn: false, userId: null };
    }
  });

export const getTwoFactorStatus = createServerFn({ method: "GET" })
  .middleware([secondFactorMiddleware])
  .handler(async ({ context }) => {
    const { isCurrentUserTwoFactorVerified } = await import("./two-factor.server");
    const verified = isCurrentUserTwoFactorVerified(context.userId);
    // FEATURE_MFA_ALL_DESKS: owners and staff may not skip the code either. False while the flag is off.
    const { mfaAllDesksEnabled } = await import("@/lib/desk-mfa");
    const required = mfaAllDesksEnabled()
      ? await (await import("./desk-mfa.server")).isDeskUser(context.userId).catch(() => true)
      : false;
    if (!verified) return { verified: false, required };
    try {
      const { assertTrustedDeviceActive } = await import("./two-factor.server");
      await assertTrustedDeviceActive(context.userId);
    } catch {
      return { verified: false, required };
    }
    return { verified: true, required };
  });

export const startTwoFactor = createServerFn({ method: "POST" })
  .middleware([secondFactorMiddleware])
  .validator((input: { force?: boolean; locale?: string } = {}) => ({
    force: Boolean(input?.force),
    // The sign-in screen's language (#1014 item 4). Only "fr" / "en" survive.
    locale: explicitAuthUiLocale(input?.locale),
  }))
  .handler(async ({ context, data }) => {
    const { blockViewAsSideEffect } = await import("@/lib/view-as-public");
    blockViewAsSideEffect("two_factor");
    requireStepUpSecret(process.env);
    const actor = await lookupUser(context.userId);
    const email = (actor.email || "").trim().toLowerCase();
    const emailed = email.replace(/(^.).*(@.*$)/, "$1•••$2");
    if (!email) throw new Error("This account has no email for a verification code.");
    await ensureTable();
    const sql = await getSql();
    const recent = await sql<{ created_at: string; expires_at: string; attempts: number }>`
      select created_at, expires_at, attempts from login_challenges
      where user_id = ${context.userId}
      order by created_at desc limit 1
    `.catch(() => []);
    const last = recent[0];
    const lastSnapshot = last
      ? {
          createdAtMs: new Date(last.created_at).getTime(),
          expiresAtMs: new Date(last.expires_at).getTime(),
          attempts: last.attempts,
        }
      : null;
    const decision = decideTwoFactorStart({
      force: data.force,
      last: lastSnapshot,
    });
    // Auto-start remounts wait/reuse. Explicit resend waits only for the short
    // cooldown — never because a previous unused code is still valid.
    if (decision === "wait") {
      return {
        ok: true as const,
        emailed,
        wait: true as const,
        sent: false as const,
        waitSeconds: twoFactorWaitSeconds({ force: data.force, last: lastSnapshot }),
      };
    }
    if (decision === "reuse") {
      return { ok: true as const, emailed, wait: true as const, reused: true as const, sent: false as const };
    }
    if (import.meta.env.SSR) {
      const { ensureTwoFactorSends } = await import("./runtime-schema");
      await ensureTwoFactorSends(sql);
    }
    const sends = await sql<{ created_at: string }>`
      select created_at from two_factor_sends
      where user_id = ${context.userId} and created_at > now() - interval '1 hour'
      order by created_at asc
    `.catch(() => []);
    const hourly = twoFactorHourlyWait({
      sentInWindow: sends.length,
      oldestMs: sends[0] ? new Date(sends[0].created_at).getTime() : Date.now() - TWO_FACTOR_HOURLY_MS,
    });
    if (hourly.blocked) {
      return {
        ok: true as const,
        emailed,
        wait: true as const,
        sent: false as const,
        waitSeconds: hourly.waitSeconds,
        hourly: true as const,
      };
    }
    const { randomInt } = await import("node:crypto");
    const code = String(randomInt(100000, 999999));
    const id = nid("2fa");
    let status: "sent" | "logged";
    try {
      status = await sendCodeEmail(email, code, data.locale);
    } catch (err) {
      throw new Error(friendlyTwoFactorMailError(err));
    }
    // A logged or unsent code is not a code the person can use. Do not store it.
    if (status !== "sent") {
      return { ok: true as const, emailed, status, sent: false as const };
    }
    // Persist after a successful send. A mint replaces every unused code for this user.
    await sql`delete from login_challenges where user_id = ${context.userId}`;
    await sql.query(
      `insert into login_challenges (id, user_id, email, code_hash, expires_at) values ($1,$2,$3,$4,$5)`,
      [id, context.userId, email, await hashCode(code), new Date(Date.now() + TTL_MS).toISOString()],
    );
    await sql.query(`insert into two_factor_sends (id, user_id) values ($1,$2)`, [nid("2fas"), context.userId]).catch(
      () => undefined,
    );
    return {
      ok: true as const,
      emailed,
      status,
      sent: true as const,
    };
  });

export async function consumeTwoFactorCode(userId: string, code: string) {
  if (code.length !== 6) throw new Error("Enter the 6-digit code from your email.");
  await ensureTable();
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    code_hash: string;
    attempts: number;
    expires_at: string;
  }>`
    select id, code_hash, attempts, expires_at
    from login_challenges
    where user_id = ${userId}
    order by created_at desc limit 1
  `;
  const row = rows[0];
  if (!row) throw new Error("Request a new code first.");
  if (new Date(row.expires_at).getTime() < Date.now()) throw new Error("That code expired. Request a new one.");
  if (row.attempts >= MAX_ATTEMPTS) throw new Error("Too many tries. Request a new code.");
  if (row.code_hash !== (await hashCode(code))) {
    await sql`update login_challenges set attempts = attempts + 1 where id = ${row.id}`;
    throw new Error("That code is not correct.");
  }
  await sql`delete from login_challenges where user_id = ${userId}`;
}

export const verifyTwoFactorCode = consumeTwoFactorCode;

export const verifyTwoFactor = createServerFn({ method: "POST" })
  .middleware([secondFactorMiddleware])
  .validator((input: { code: string; remember?: boolean; turnstileToken?: string }) => ({
    code: String(input.code || "").replace(/\D/g, "").slice(0, 6),
    remember: Boolean(input.remember),
    turnstileToken: String(input.turnstileToken || ""),
  }))
  .handler(async ({ context, data }) => {
    const { blockViewAsSideEffect } = await import("@/lib/view-as-public");
    blockViewAsSideEffect("two_factor");
    const { assertTurnstileToken } = await import("@/lib/server/turnstile");
    await assertTurnstileToken(data.turnstileToken);
    await consumeTwoFactorCode(context.userId, data.code);
    const {
      requestDeviceHints,
      writeTwoFactorDeviceCookie,
      writeTwoFactorSessionCookie,
    } = await import("./two-factor.server");
    writeTwoFactorSessionCookie(context.userId);
    if (data.remember) {
      const remembered = writeTwoFactorDeviceCookie(context.userId, TWO_FACTOR_DEVICE_TTL_MS);
      const hints = requestDeviceHints();
      const { persistTrustedDevice } = await import("./trusted-devices");
      await persistTrustedDevice({
        userId: context.userId,
        deviceId: remembered.deviceId,
        exp: remembered.exp,
        userAgent: hints.userAgent,
        ip: hints.ip,
      });
    }
    const { markAdminIdleFresh, writeReauthCookie } = await import("./reauth.server");
    writeReauthCookie(context.userId);
    // Admin idle must start on step-up, not only after the first requireAdmin call.
    await markAdminIdleFresh(context.userId);
    return { ok: true as const };
  });
