/**
 * Client-safe createServerFn for push register + admin dry-run.
 * Do not live in a `*.server.*` file. Token SQL is dynamically imported
 * only inside handlers so the browser never pulls the query helpers twice.
 */

import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { requireAdmin } from "@/lib/server/roles";
import {
  PUSH_DRY_RUN_MESSAGE,
  PUSH_SCAFFOLD_MESSAGE,
  pushCredentialsPresent,
  pushEnvPresence,
  type PushEnvPresence,
} from "@/lib/push";
import { pushArmed } from "@/lib/channel-readiness";

export type PushClientStatus = {
  enabled: boolean;
  localTourCard?: true;
  credentialsPresent: boolean;
  presence: PushEnvPresence;
  nativeOnly: true;
  ready: false;
  message: string;
};

export type PushRegisterPayload = {
  token: string;
  platform: string;
  provider?: string;
  deviceId?: string;
  locale?: string;
};

export type PushRegisterFnResult =
  | { ok: true; id: string; created: boolean }
  | { ok: false; skipped: true; error: string };

export type PushDryRunFnResult = {
  ok: false;
  skipped: true;
  dryRun: true;
  tokenCount: number;
  platforms: { ios: number; android: number };
  error: string;
};

export const getPushClientStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async (): Promise<PushClientStatus> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { isNativeUserAgent, storeChannelFromSignals } =
      await import("@/lib/native-entitlements");
    const { admRegistrationAllowed } = await import("@/lib/amazon/gate");
    const { admConfigured, apnsConfigured, fcmConfigured } = await import("@/lib/push");
    const { hmsAlertRegistrationAllowed } = await import("./push-tokens");
    const userAgent = getRequest().headers.get("user-agent") || "";
    const channel = storeChannelFromSignals({ userAgent });
    const enabled =
      pushArmed() &&
      isNativeUserAgent(userAgent) &&
      (channel === "huawei"
        ? hmsAlertRegistrationAllowed(process.env, userAgent)
        : channel === "amazon"
          ? admConfigured() && admRegistrationAllowed(process.env, { userAgent })
          : channel === "apple"
            ? apnsConfigured()
            : channel === "google" || channel === "samsung"
              ? fcmConfigured()
              : false);
    const { evaluateFeatureFlag } = await import("@/lib/flags");
    const localTourCard =
      isNativeUserAgent(userAgent) &&
      (channel === "google" ||
        channel === "samsung" ||
        channel === "huawei" ||
        channel === "amazon") &&
      evaluateFeatureFlag("FEATURE_TOUR_DAY_CARD");
    return {
      enabled,
      ...(localTourCard ? { localTourCard: true as const } : {}),
      credentialsPresent: pushCredentialsPresent(),
      presence: pushEnvPresence(),
      nativeOnly: true,
      ready: false,
      message: enabled ? PUSH_DRY_RUN_MESSAGE : PUSH_SCAFFOLD_MESSAGE,
    };
  });

export const registerPushToken = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: PushRegisterPayload) => ({
    token: String(input?.token || "").trim(),
    platform: String(input?.platform || "").trim(),
    provider: input?.provider ? String(input.provider).trim() : undefined,
    deviceId: input?.deviceId ? String(input.deviceId).trim() : undefined,
    locale: input?.locale ? String(input.locale).trim() : undefined,
  }))
  .handler(async ({ context, data }): Promise<PushRegisterFnResult> => {
    const { upsertPushDeviceToken } = await import("./push-tokens");
    const { getRequest } = await import("@tanstack/react-start/server");
    let userAgent = "";
    try {
      userAgent = getRequest()?.headers.get("user-agent") || "";
    } catch {
      userAgent = "";
    }
    const sql = await getSql();
    return upsertPushDeviceToken(sql, context.userId, { ...data, userAgent });
  });

export const revokeMyPushDevice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { token?: string }) => ({
    token: String(input?.token || "").trim(),
  }))
  .handler(async ({ context, data }) => {
    const { revokePushDeviceToken } = await import("./push-tokens");
    const sql = await getSql();
    const ok = await revokePushDeviceToken(sql, context.userId, data.token);
    return { ok };
  });

export const dryRunPush = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId?: string; title?: string; body?: string } = {}) => ({
    userId: input?.userId ? String(input.userId).trim() : undefined,
    title: input?.title ? String(input.title).trim().slice(0, 80) : undefined,
    body: input?.body ? String(input.body).trim().slice(0, 160) : undefined,
  }))
  .handler(async ({ context, data }): Promise<PushDryRunFnResult> => {
    await requireAdmin(context.userId);
    const { dryRunPushNotification } = await import("./push-tokens");
    const sql = await getSql();
    return dryRunPushNotification(data, { sql });
  });
