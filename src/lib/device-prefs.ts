/**
 * Settings that belong to this phone or browser, not the account:
 * "Haptics" and "Set time zone automatically". Both default to On.
 *
 * Stored in localStorage (it persists inside the Capacitor WebView too) and
 * cached in memory, so hapticLight() can read it synchronously on every tap.
 * No app imports, so node tests load this file directly.
 */

export type DevicePrefKey = "haptics" | "tzAuto";

const STORAGE_KEY: Record<DevicePrefKey, string> = {
  haptics: "kidease-haptics",
  tzAuto: "kidease-tz-auto",
};

const cache = new Map<DevicePrefKey, boolean>();
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** "0" means Off. Anything else, or nothing stored, means On. */
export function parseDevicePref(raw: string | null | undefined): boolean {
  return raw !== "0";
}

export function readDevicePref(key: DevicePrefKey): boolean {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(STORAGE_KEY[key]) ?? null;
  } catch {
    raw = null;
  }
  const value = parseDevicePref(raw);
  cache.set(key, value);
  return value;
}

export function writeDevicePref(key: DevicePrefKey, value: boolean): void {
  cache.set(key, value);
  try {
    storage()?.setItem(STORAGE_KEY[key], value ? "1" : "0");
  } catch {
    /* private mode: the in-memory value still applies for this visit */
  }
  listeners.forEach((fn) => fn());
}

export function subscribeDevicePrefs(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Tests only. */
export function resetDevicePrefCache(): void {
  cache.clear();
}
