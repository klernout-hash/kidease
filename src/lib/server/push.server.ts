import {
  PUSH_CREDENTIALS_MESSAGE,
  PUSH_DRY_RUN_MESSAGE,
  PUSH_SCAFFOLD_MESSAGE,
  pushLive,
  pushEnabled,
} from "@/lib/push";

export type PushSendResult =
  | {
      ok: true;
      sent: number;
      failed: number;
      skipped: number;
      tokenCount: number;
    }
  | {
      ok: false;
      error: string;
      skipped: true;
      dryRun?: true;
      tokenCount?: number;
    };

/**
 * Server send helper. No-ops when FEATURE_PUSH is off.
 * When the flag is on but push provider credentials is missing, dry-runs token counts.
 * When the flag and credentials are present, sends via the device’s configured push provider.
 */
export async function sendPushNotification(input: {
  userId: string;
  title: string;
  body: string;
  url?: string;
  /** Notification buttons (Reply, Approve tour). See lib/notification-actions.ts. */
  actionCategory?: "message" | "tour_request" | null;
  locale?: string;
}): Promise<PushSendResult> {
  if (!pushEnabled()) {
    return { ok: false, skipped: true, error: PUSH_SCAFFOLD_MESSAGE };
  }
  // Admin > Demo workspace accounts never get a real push. The bell still shows.
  const { isDemoUserId } = await import("./demo-recipients");
  if (await isDemoUserId(input.userId).catch(() => false)) {
    return { ok: false, skipped: true, error: "Demo account: push is off." };
  }
  try {
    const { getSql } = await import("@/lib/db");
    const { listPushDeviceTokens, dryRunPushNotification } = await import("./push-tokens");
    const sql = await getSql();
    if (!pushLive()) {
      const result = await dryRunPushNotification(input, { sql });
      return {
        ok: false,
        skipped: true,
        dryRun: true,
        tokenCount: result.tokenCount,
        error: result.error || PUSH_CREDENTIALS_MESSAGE,
      };
    }
    const { sendPushToDevices } = await import("./push-send");
    const tokens = await listPushDeviceTokens(sql, input.userId);
    const result = await sendPushToDevices(
      {
        title: input.title,
        body: input.body,
        url: input.url,
        tokens,
        actionCategory: input.actionCategory,
        locale: input.locale,
      },
      { sql },
    );
    if (!result.ok) {
      return { ok: false, skipped: true, error: result.error, tokenCount: result.tokenCount };
    }
    return {
      ok: true,
      sent: result.sent,
      failed: result.failed,
      skipped: result.skipped,
      tokenCount: result.tokenCount,
    };
  } catch {
    return { ok: false, skipped: true, dryRun: true, tokenCount: 0, error: PUSH_DRY_RUN_MESSAGE };
  }
}
