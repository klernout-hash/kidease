import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { isNative } from "@/lib/native";
import { hasNativeBridge, withNativeApp } from "@/lib/native-plugin";
import { resetTimeZoneAccount, syncTimeZone } from "@/lib/time-zone-sync";

/** Automatic time zone: check on boot, on app resume and when the tab is shown again. */
export function TimeZoneBoot() {
  const { user } = useCurrentUserState();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      resetTimeZoneAccount();
      return;
    }
    let stopped = false;
    const run = () => {
      if (!stopped) void syncTimeZone(userId);
    };
    run();
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    let removeNative: (() => void) | null = null;
    if (isNative() && hasNativeBridge()) {
      void withNativeApp((App) =>
        App.addListener("appStateChange", ({ isActive }) => {
          if (isActive) run();
        }),
      ).then((handle) => {
        if (!handle) return;
        if (stopped) void handle.remove();
        else removeNative = () => void handle.remove();
      });
    }
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      removeNative?.();
    };
  }, [userId]);

  return null;
}
