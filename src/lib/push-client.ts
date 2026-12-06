import { PUSH_DISABLED_MESSAGE, PUSH_SCAFFOLD_MESSAGE, PUSH_WEB_BLOCKED_MESSAGE } from "@/lib/push";
import { notificationActionUrl } from "@/lib/notification-actions";
import { isNative, nativePlatform } from "@/lib/native";
import { amazonBuildOnAmazonDevice } from "@/lib/amazon/gate";
import {
  googleServicesHidden,
  readClientPlayServices,
  readClientStoreChannel,
} from "@/lib/native-entitlements";
import { SAMSUNG_PUSH_FALLBACK_MESSAGE, samsungPushFallback } from "@/lib/samsung/platform";
import { pushOpenPath, pushPermissionDecision, pushRegisterLocale } from "@/lib/push-lifecycle";

const PUSH_TOKEN_KEY = "ke-push-token";

export type PushRegisterResult =
  | { ok: true; platform: "ios" | "android" | "huawei" }
  | { ok: false; reason: "disabled" | "no-plugin" | "denied" | "register-failed"; error: string };

let registrationListening = false;

export async function androidStorePermission(request: boolean): Promise<boolean> {
  const { registerPlugin } = await import("@capacitor/core");
  const store = registerPlugin<{
    notificationPermission(options: { request: boolean }): Promise<{ granted: boolean }>;
  }>("KidEaseStore");
  return (await store.notificationPermission({ request })).granted;
}

/** A prior Yes can predate the grant. Only check the OS here, never ask it. */
export async function pushPermissionStillPending(samsungFallback: boolean): Promise<boolean> {
  if (!isNative() || nativePlatform() === "web") return false;
  const channel = readClientStoreChannel();
  try {
    if (channel === "huawei" || amazonBuildOnAmazonDevice({ userAgent: navigator.userAgent })) {
      return !(await androidStorePermission(false));
    }
    if (
      samsungPushFallback(samsungFallback, channel, readClientPlayServices()) === "skip" ||
      googleServicesHidden(channel)
    )
      return false;
    const { PushNotifications } = await import("@capacitor/push-notifications");
    return pushPermissionDecision((await PushNotifications.checkPermissions()).receive) === "ask";
  } catch {
    return false;
  }
}

/**
 * Native Capacitor registration. No-ops on www and when the caller has not
 * confirmed FEATURE_PUSH is on. Safe to call from NativeBoot.
 */
export async function registerPushDevice(opts?: {
  enabled?: boolean;
  samsungFallback?: boolean;
  allowPermissionPrompt?: boolean;
}): Promise<PushRegisterResult> {
  if (opts?.enabled !== true) {
    return { ok: false, reason: "disabled", error: PUSH_DISABLED_MESSAGE };
  }
  if (typeof window === "undefined" || !isNative()) {
    return { ok: false, reason: "disabled", error: PUSH_WEB_BLOCKED_MESSAGE };
  }
  if (
    samsungPushFallback(
      opts.samsungFallback === true,
      readClientStoreChannel(),
      readClientPlayServices(),
    ) === "skip"
  ) {
    return { ok: false, reason: "disabled", error: SAMSUNG_PUSH_FALLBACK_MESSAGE };
  }
  const channel = readClientStoreChannel();
  const amazon = amazonBuildOnAmazonDevice({ userAgent: navigator.userAgent });
  if (channel === "huawei" || amazon) {
    try {
      if (!(await androidStorePermission(opts.allowPermissionPrompt !== false))) {
        return { ok: false, reason: "denied", error: "Notifications are off for KidEase." };
      }
      const token = amazon
        ? await readAdmToken()
        : await import("@/lib/huawei/platform-client").then(({ readHuaweiPushToken }) =>
            readHuaweiPushToken(),
          );
      if (!token) return { ok: false, reason: "register-failed", error: PUSH_SCAFFOLD_MESSAGE };
      const platform = amazon ? "android" : "huawei";
      const { registerPushToken } = await import("@/lib/server/push-api");
      const result = await registerPushToken({
        data: { token, platform, provider: amazon ? "adm" : "hms", locale: currentPushLocale() },
      });
      if (!result.ok) return { ok: false, reason: "disabled", error: result.error };
      await rememberPushToken(token);
      return { ok: true, platform };
    } catch {
      return { ok: false, reason: "no-plugin", error: PUSH_SCAFFOLD_MESSAGE };
    }
  }
  if (googleServicesHidden(channel)) {
    return { ok: false, reason: "disabled", error: PUSH_DISABLED_MESSAGE };
  }

  const platform = nativePlatform();
  if (platform !== "ios" && platform !== "android") {
    return { ok: false, reason: "disabled", error: PUSH_WEB_BLOCKED_MESSAGE };
  }

  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const current = await PushNotifications.checkPermissions();
    const decision = pushPermissionDecision(current.receive);
    if (decision === "ask" && opts.allowPermissionPrompt === false) {
      return { ok: false, reason: "denied", error: "Notifications are off for KidEase." };
    }
    const receive =
      decision === "ask" ? (await PushNotifications.requestPermissions()).receive : current.receive;
    if (pushPermissionDecision(receive) !== "register") {
      return { ok: false, reason: "denied", error: "Notifications are off for KidEase." };
    }
    if (!registrationListening) {
      registrationListening = true;
      await PushNotifications.addListener("registration", (event) => {
        const token = String(event?.value || "").trim();
        if (!token) return;
        void rememberPushToken(token);
        void import("@/lib/server/push-api").then(({ registerPushToken }) =>
          registerPushToken({
            data: {
              token,
              platform,
              provider: platform === "ios" ? "apns" : "fcm",
              locale: currentPushLocale(),
            },
          }),
        );
      });
      await PushNotifications.addListener("registrationError", () => undefined);
      await PushNotifications.addListener("pushNotificationActionPerformed", (event) => {
        const data = event.notification?.data || {};
        const path = pushOpenPath(String(data.url || ""));
        // "reply" / "approve_tour" arrive once the store build registers the
        // KE_MESSAGE / KE_TOUR_REQUEST categories (docs/native-feel.md). Tap is "tap".
        if (path) window.location.assign(notificationActionUrl(path, event.actionId));
      });
    }
    await PushNotifications.register();
    return { ok: true, platform };
  } catch {
    // Plugin missing, or FCM / APNs is not in this binary yet.
    return { ok: false, reason: "no-plugin", error: PUSH_SCAFFOLD_MESSAGE };
  }
}

function currentPushLocale(): "en" | "fr" {
  try {
    const match = document.cookie.match(/(?:^|; )kidease-locale=([^;]+)/);
    const cookie = match ? decodeURIComponent(match[1]) : "";
    if (cookie) return pushRegisterLocale(cookie);
    return pushRegisterLocale(document.documentElement.lang);
  } catch {
    return "en";
  }
}

async function rememberPushToken(token: string): Promise<void> {
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.set({ key: PUSH_TOKEN_KEY, value: token });
  } catch {
    /* the website has no Preferences store */
  }
}

/**
 * Send the saved token again on app open and when the system rotates it.
 * Does not ask for permission and does not delete the token.
 */
export async function reregisterStoredPush(): Promise<string | null> {
  if (typeof window === "undefined" || !isNative()) return null;
  let token = "";
  try {
    const { Preferences } = await import("@capacitor/preferences");
    const saved = await Preferences.get({ key: PUSH_TOKEN_KEY });
    token = String(saved.value || "").trim();
  } catch {
    token = "";
  }
  const platform = nativePlatform();
  if (platform !== "ios" && platform !== "android") return null;
  if (googleServicesHidden(readClientStoreChannel())) {
    // PushRegistrationBoot refreshes the HMS or ADM token after prior opt-in.
    return token || null;
  }
  const provider = platform === "ios" ? "apns" : "fcm";
  if (token) {
    try {
      const { registerPushToken } = await import("@/lib/server/push-api");
      await registerPushToken({ data: { token, platform, provider, locale: currentPushLocale() } });
    } catch {
      /* the saved token stays on this phone */
    }
  }
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const current = await PushNotifications.checkPermissions();
    if (current.receive !== "granted") return token || null;
    if (!registrationListening) {
      registrationListening = true;
      await PushNotifications.addListener("registration", (event) => {
        const next = String(event?.value || "").trim();
        if (!next) return;
        void rememberPushToken(next);
        void import("@/lib/server/push-api").then(({ registerPushToken }) =>
          registerPushToken({
            data: { token: next, platform, provider, locale: currentPushLocale() },
          }),
        );
      });
    }
    await PushNotifications.register();
  } catch {
    /* this binary has no push plugin yet */
  }
  return token || null;
}

/** Drop this phone's token while the session still exists. Other phones stay. */
export async function releasePushOnSignOut(): Promise<void> {
  if (typeof window === "undefined") return;
  let token = "";
  try {
    const { Preferences } = await import("@capacitor/preferences");
    const saved = await Preferences.get({ key: PUSH_TOKEN_KEY });
    token = String(saved.value || "").trim();
  } catch {
    return;
  }
  if (!token) return;
  try {
    const { revokeMyPushDevice } = await import("@/lib/server/push-api");
    await revokeMyPushDevice({ data: { token } });
  } catch {
    return;
  }
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.remove({ key: PUSH_TOKEN_KEY });
  } catch {
    /* the server row is already gone */
  }
}

type KidEaseAdmPlugin = { register(): Promise<{ registrationId: string }> };

/** Only the Amazon build includes the ADM plugin. */
async function readAdmToken(): Promise<string> {
  const { registerPlugin } = await import("@capacitor/core");
  const adm = registerPlugin<KidEaseAdmPlugin>("KidEaseAdm");
  const { registrationId } = await adm.register();
  return String(registrationId || "").trim();
}
