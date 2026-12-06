/**
 * Device-token register + dry-run counts. Live FCM / APNs lives in push-send.ts.
 * Flag helper lives in src/lib/flags.ts so env + optional PostHog stay in sync.
 *
 * FEATURE_PUSH defaults off. Register refuses to persist when the flag is off.
 * send / dry-run never leave this process.
 */

import { evaluateFeatureFlag, type EnvMap } from "../flags.ts";
import { pushArmed } from "../channel-readiness.ts";
import { admRegistrationAllowed } from "../amazon/gate.ts";
import { hmsAlertConfigured } from "../push.ts";
import { isNativeUserAgent, storeChannelFromSignals } from "../native-entitlements.ts";
import { BASE36, secureRandomString } from "../secure-random.ts";

export const PUSH_SCAFFOLD_MESSAGE =
  "Push is scaffolded only. FEATURE_PUSH is off until Kyle adds Firebase and Apple credentials.";

export const PUSH_DISABLED_MESSAGE =
  "Push registration is off. FEATURE_PUSH is unset or 0: www and production stay silent.";

export const PUSH_DRY_RUN_MESSAGE =
  "Dry-run only. No notification was sent. Live send is not wired.";

export const PUSH_WEB_BLOCKED_MESSAGE =
  "Push registration is native-only (iOS / Android). www does not collect tokens.";

export const ADM_BLOCKED_MESSAGE =
  "Amazon Device Messaging is only for the Amazon Appstore build on an Amazon device, with FEATURE_AMAZON_ADM on.";

export type PushPlatform = "ios" | "android" | "huawei";
export type PushProvider = "fcm" | "apns" | "adm" | "hms";

export type PushRegisterInput = {
  token: string;
  platform: string;
  provider?: string;
  deviceId?: string;
  locale?: string;
  /** Request user agent. ADM tokens need the Amazon build on an Amazon device. */
  userAgent?: string;
};

export type ValidPushRegister = {
  token: string;
  platform: PushPlatform;
  provider: PushProvider;
  deviceId: string;
  locale: string;
};

export type PushRegisterResult =
  { ok: true; id: string; created: boolean } | { ok: false; skipped: true; error: string };

export type PushTokenRow = {
  id: string;
  user_id: string;
  token: string;
  platform: PushPlatform;
  provider: PushProvider;
};

export type PushDryRunResult = {
  ok: false;
  skipped: true;
  dryRun: true;
  tokenCount: number;
  platforms: { ios: number; android: number };
  error: string;
};

type Sql = {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
};

export function pushEnabled(env?: EnvMap): boolean {
  return evaluateFeatureFlag("FEATURE_PUSH", env);
}

export function isPushToken(value: string): boolean {
  return /^[\x21-\x7E]{16,4096}$/.test(value);
}

export function parsePushPlatform(raw: unknown): PushPlatform | null {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (v === "ios" || v === "android" || v === "huawei") return v;
  return null;
}

export function parsePushProvider(
  raw: unknown,
  platform?: PushPlatform | null,
): PushProvider | null {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (platform === "huawei") return v === "hms" ? v : null;
  if (v === "fcm" || v === "apns") return v;
  if (v === "adm" && platform === "android") return v;
  if (!v && platform === "ios") return "apns";
  if (!v && platform === "android") return "fcm";
  return null;
}

export function validateRegisterInput(
  input: PushRegisterInput,
): { ok: true; data: ValidPushRegister } | { ok: false; error: string } {
  const token = String(input.token || "").trim();
  if (!isPushToken(token)) return { ok: false, error: "A valid device token is required." };
  const platform = parsePushPlatform(input.platform);
  if (!platform) return { ok: false, error: PUSH_WEB_BLOCKED_MESSAGE };
  const provider = parsePushProvider(input.provider, platform);
  if (!provider)
    return { ok: false, error: "provider must be fcm, apns, adm (Android), or hms (Huawei)." };
  const deviceId = String(input.deviceId || "")
    .trim()
    .slice(0, 120);
  const localeRaw = String(input.locale || "")
    .trim()
    .toLowerCase()
    .slice(0, 12);
  const locale =
    localeRaw === "fr" || localeRaw.startsWith("fr-")
      ? "fr"
      : localeRaw === "en" || localeRaw.startsWith("en-")
        ? "en"
        : "";
  return { ok: true, data: { token, platform, provider, deviceId, locale } };
}

export function newPushTokenId(): string {
  return `pt_${secureRandomString(BASE36, 8)}${Date.now().toString(36).slice(-4)}`;
}

/**
 * Persist a device token for the signed-in user. No-ops when FEATURE_PUSH is
 * off, or on Vercel Production when FCM / APNs secrets are missing.
 * Preview/dev may register with the flag on. Upserts on token so a reinstall
 * / re-login moves the row to the current user.
 */
export async function upsertPushDeviceToken(
  sql: Sql,
  userId: string,
  input: PushRegisterInput,
  env: EnvMap = process.env,
): Promise<PushRegisterResult> {
  if (!pushArmed(env)) {
    return { ok: false, skipped: true, error: PUSH_DISABLED_MESSAGE };
  }
  const parsed = validateRegisterInput(input);
  if (!parsed.ok) return { ok: false, skipped: true, error: parsed.error };
  if (
    parsed.data.provider === "adm" &&
    !admRegistrationAllowed(env, { userAgent: input.userAgent })
  ) {
    return { ok: false, skipped: true, error: ADM_BLOCKED_MESSAGE };
  }

  if (parsed.data.provider === "hms" && !hmsAlertRegistrationAllowed(env, input.userAgent)) {
    return { ok: false, skipped: true, error: PUSH_DISABLED_MESSAGE };
  }
  const { token, platform, provider, deviceId, locale } = parsed.data;
  const id = newPushTokenId();
  const rows = await sql.query<{ id: string }>(
    `insert into push_device_tokens (id, user_id, token, platform, provider, device_id, locale, kind)
     values ($1, $2, $3, $4, $5, $6, $7, 'alert')
     on conflict (token) do update set
       user_id = excluded.user_id, platform = excluded.platform, provider = excluded.provider,
       device_id = excluded.device_id, locale = excluded.locale, last_seen_at = now(),
       kind = case when push_device_tokens.user_id = excluded.user_id
                        and push_device_tokens.provider = excluded.provider
                        and push_device_tokens.kind in ('call', 'call_alert')
                   then 'call_alert' else 'alert' end
     returning id`,
    [id, userId, token, platform, provider, deviceId || null, locale || null],
  );
  const savedId = rows[0].id;
  return { ok: true, id: savedId, created: savedId === id };
}

export async function listPushDeviceTokens(sql: Sql, userId?: string): Promise<PushTokenRow[]> {
  if (userId) {
    return sql.query<PushTokenRow>(
      `select id, user_id, token, platform, provider from push_device_tokens where user_id = $1 and kind in ('alert', 'call_alert')`,
      [userId],
    );
  }
  return sql.query<PushTokenRow>(
    `select id, user_id, token, platform, provider from push_device_tokens where kind in ('alert', 'call_alert')`,
  );
}

/** Drop this phone only. Another account's token, or this account's other phones, stay. */
export async function revokePushDeviceToken(
  sql: Sql,
  userId: string,
  token: string,
): Promise<boolean> {
  const owner = String(userId || "").trim();
  const value = String(token || "").trim();
  if (!owner || !isPushToken(value)) return false;
  await sql.query(`delete from push_device_tokens where user_id = $1 and token = $2`, [
    owner,
    value,
  ]);
  return true;
}

export async function countPushDeviceTokens(sql: Sql): Promise<number> {
  const rows = await sql
    .query<{ n: number }>(`select count(*)::int as n from push_device_tokens`)
    .catch(() => [{ n: 0 }]);
  return rows[0]?.n ?? 0;
}

/**
 * Admin / server dry-run. Looks up stored tokens and returns counts.
 * Never calls a vendor. FEATURE_PUSH off still returns a skipped dry-run.
 */
export async function dryRunPushNotification(
  input: { userId?: string; title?: string; body?: string },
  opts: { sql: Sql; env?: EnvMap },
): Promise<PushDryRunResult> {
  const env = opts.env || process.env;
  void String(input.title || "").slice(0, 80);
  void String(input.body || "").slice(0, 160);
  if (!pushEnabled(env)) {
    return {
      ok: false,
      skipped: true,
      dryRun: true,
      tokenCount: 0,
      platforms: { ios: 0, android: 0 },
      error: PUSH_SCAFFOLD_MESSAGE,
    };
  }
  const rows = await listPushDeviceTokens(opts.sql, input.userId).catch(() => [] as PushTokenRow[]);
  const platforms = { ios: 0, android: 0 };
  for (const row of rows) {
    if (row.platform === "ios") platforms.ios += 1;
    if (row.platform !== "ios") platforms.android += 1;
  }
  console.info("[kidease-push]", {
    event: "dry-run",
    tokenCount: rows.length,
    platforms,
    scoped: Boolean(input.userId),
  });
  return {
    ok: false,
    skipped: true,
    dryRun: true,
    tokenCount: rows.length,
    platforms,
    error: PUSH_DRY_RUN_MESSAGE,
  };
}

export function hmsAlertRegistrationAllowed(env: EnvMap, userAgent?: string): boolean {
  return (
    hmsAlertConfigured(env) &&
    isNativeUserAgent(userAgent || "") &&
    storeChannelFromSignals({ userAgent }) === "huawei"
  );
}
