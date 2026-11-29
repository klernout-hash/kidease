/**
 * Keeps profiles.time_zone in step with the device while "Set time zone
 * automatically" is on. Runs on boot, on app resume and when the tab
 * becomes visible. Writes only when the zone changed; never while Off.
 */
import { useSyncExternalStore } from "react";
import { readDevicePref, subscribeDevicePrefs, writeDevicePref } from "@/lib/device-prefs";
import { isValidTimeZone } from "@/lib/family-time";
import { autoTimeZoneUpdate, detectTimeZone, isCanadaTimeZone } from "@/lib/time-zone";

type AccountZone = { userId: string; timeZone: string | null; province: string | null };

let account: AccountZone | null = null;
let loading: Promise<AccountZone | null> | null = null;
let syncing: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function deviceTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(zone) ? zone.trim() : null;
  } catch {
    return null;
  }
}

async function loadAccount(userId: string): Promise<AccountZone | null> {
  if (account?.userId === userId) return account;
  if (!loading) {
    loading = import("@/lib/server/time-zone-api")
      .then(({ getMyTimeZone }) => getMyTimeZone())
      .then((row) => {
        account = { userId, timeZone: row.timeZone, province: row.province };
        emit();
        return account;
      })
      .catch(() => null)
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

async function save(userId: string, zone: string): Promise<boolean> {
  if (!isCanadaTimeZone(zone)) return false;
  try {
    const { saveMyTimeZone } = await import("@/lib/server/time-zone-api");
    await saveMyTimeZone({ data: { timeZone: zone } });
    account = { userId, timeZone: zone, province: account?.userId === userId ? account.province : null };
    emit();
    return true;
  } catch {
    return false;
  }
}

/** One pass of the automatic rule. Safe to call often. */
export function syncTimeZone(userId: string | null | undefined): Promise<void> {
  if (!userId || typeof window === "undefined") return Promise.resolve();
  if (syncing) return syncing;
  syncing = (async () => {
    const row = await loadAccount(userId);
    if (!row) return;
    const next = autoTimeZoneUpdate({
      auto: readDevicePref("tzAuto"),
      saved: row.timeZone,
      detected: detectTimeZone({ deviceZone: deviceTimeZone(), province: row.province }),
    });
    if (next) await save(userId, next);
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

/** Turning Automatic on applies the device zone right away. */
export async function setTimeZoneAuto(userId: string | null | undefined, on: boolean): Promise<void> {
  writeDevicePref("tzAuto", on);
  if (on) await syncTimeZone(userId);
}

/** A manual pick turns Automatic off so it is never overwritten. */
export async function chooseTimeZone(userId: string | null | undefined, zone: string): Promise<boolean> {
  if (!userId) return false;
  writeDevicePref("tzAuto", false);
  return save(userId, zone);
}

/** Forget the account on sign-out / user switch. */
export function resetTimeZoneAccount(): void {
  account = null;
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const off = subscribeDevicePrefs(fn);
  return () => {
    listeners.delete(fn);
    off();
  };
}

type Snapshot = { auto: boolean; saved: string | null; province: string | null; loaded: boolean; zone: string | null };
let snapshot: Snapshot = { auto: true, saved: null, province: null, loaded: false, zone: null };

function readSnapshot(): Snapshot {
  const auto = readDevicePref("tzAuto");
  const saved = account?.timeZone ?? null;
  const province = account?.province ?? null;
  const loaded = account !== null;
  const detected = detectTimeZone({ deviceZone: deviceTimeZone(), province });
  // While Automatic is on the device wins even before the save lands.
  const zone = auto ? (detected?.zone ?? saved) : (saved ?? detected?.zone ?? null);
  if (
    snapshot.auto !== auto ||
    snapshot.saved !== saved ||
    snapshot.province !== province ||
    snapshot.loaded !== loaded ||
    snapshot.zone !== zone
  ) {
    snapshot = { auto, saved, province, loaded, zone };
  }
  return snapshot;
}

/** SSR and hydration: no device zone yet, so times keep their old default until mount. */
const SERVER_SNAPSHOT: Snapshot = { auto: true, saved: null, province: null, loaded: false, zone: null };

/** Automatic on/off, saved account zone, and the zone to show times in. */
export function useTimeZoneSetting(): Snapshot {
  return useSyncExternalStore(subscribe, readSnapshot, () => SERVER_SNAPSHOT);
}

/** The zone to show a parent's own times in. Null on the server and before hydration. */
export function useViewerTimeZone(): string | null {
  return useTimeZoneSetting().zone;
}
