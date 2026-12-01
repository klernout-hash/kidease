import { useEffect, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import {
  drainOfflineQueue,
  offlineQueueOn,
  pendingOfflineWrites,
  subscribeOfflineQueue,
} from "@/lib/offline-client";
import { useCopy } from "@/lib/use-copy";
// From its own module, not the use-copy re-export: the parent-navigation
// fixture stubs use-copy with useCopy alone.
import { intlLocale } from "@/lib/languages";

function subscribeOnline(fn: () => void) {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
}

/**
 * FEATURE_OFFLINE_QUEUE (default off). One plain banner while offline or
 * while queued changes wait, and the sync loop that sends them on reconnect.
 * Flag off: renders nothing and starts nothing.
 */
export function OfflineBoot() {
  const { t } = useCopy();
  const [on, setOn] = useState(false);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const waiting = useSyncExternalStore(subscribeOfflineQueue, pendingOfflineWrites, () => 0);

  useEffect(() => {
    let live = true;
    void offlineQueueOn().then((value) => {
      if (live) setOn(value);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const sync = () => {
      void drainOfflineQueue().catch(() => undefined);
    };
    sync();
    const visible = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", visible);
    // Retry with backoff inside drainOfflineQueue; this only wakes it up.
    const timer = window.setInterval(() => {
      if (navigator.onLine && pendingOfflineWrites() > 0) sync();
    }, 15_000);
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(timer);
    };
  }, [on]);

  if (!on || (online && waiting === 0)) return null;
  const text = !online
    ? waiting > 0
      ? t("offlineBannerWaiting").replace("{count}", String(waiting))
      : t("offlineBanner")
    : t("offlineBannerSyncing").replace("{count}", String(waiting));
  return (
    <div
      role="status"
      aria-live="polite"
      data-ke="offline-banner"
      data-online={online ? "true" : "false"}
      data-waiting={waiting}
      className="ke-safe-x fixed inset-x-0 top-0 z-[90] flex min-h-11 items-center justify-center gap-2 bg-fg px-4 pt-[env(safe-area-inset-top)] text-center text-sm font-medium text-bg"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </div>
  );
}

/** "Last saved 9:42 a.m." under a read screen showing its offline copy. */
export function OfflineCopyNote({ savedAt }: { savedAt: string | null }) {
  const { t, locale } = useCopy();
  if (!savedAt) return null;
  const time = new Date(savedAt).toLocaleString(intlLocale(locale), { dateStyle: "medium", timeStyle: "short" });
  return (
    <p className="text-sm text-muted" role="status" data-ke="offline-copy">
      {t("offlineShowingSaved").replace("{time}", time)}
    </p>
  );
}
