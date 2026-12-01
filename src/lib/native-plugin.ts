/**
 * Safe access to Capacitor plugins.
 *
 * Two production crashes came from here:
 * - KIDEASE-9 `"Preferences.then()" is not implemented on ios`: a plugin made by
 *   registerPlugin is a Proxy that answers every property, including `then`.
 *   Returning it from an async function (or awaiting it) makes the promise call
 *   `plugin.then(...)`, which the bridge rejects. Wrap the methods you need in a
 *   plain object with `pluginMethods` instead.
 * - KIDEASE-6 `"App" plugin is not implemented on web`: the KidEase user agent
 *   can say "native" while the page has no Capacitor bridge (an in-app browser,
 *   a cold WebView before the bridge loads). Plugin calls need the real bridge:
 *   `hasNativeBridge()`, not the user-agent check.
 *
 * Pure apart from the `window` read. scripts/native-plugin.test.mjs loads it in Node.
 */

type CapWindow = { Capacitor?: { isNativePlatform?: () => boolean } };

/** True only when the Capacitor native bridge is present (iOS or Android shell). */
export function hasNativeBridge(win: unknown = typeof window === "undefined" ? undefined : window): boolean {
  try {
    return (win as CapWindow | undefined)?.Capacitor?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

type AnyFn = (...args: never[]) => unknown;

/**
 * A plain (non-thenable) object with only the named methods, bound to the
 * plugin. Safe to return from an async function or to await.
 */
export function pluginMethods<T extends object, K extends keyof T>(plugin: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const key of keys) {
    const fn = plugin[key] as unknown as AnyFn;
    (out as Record<PropertyKey, unknown>)[key] = (...args: never[]) => fn.apply(plugin, args);
  }
  return out;
}

export type PreferencesStore = {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
};

/** Capacitor Preferences on the native shell, as a plain object. Null on the web. */
export async function nativePreferencesStore(): Promise<PreferencesStore | null> {
  if (!hasNativeBridge()) return null;
  const { Preferences } = await import("@capacitor/preferences");
  return pluginMethods(Preferences, ["get", "set", "remove"] as const);
}

type CapacitorApp = typeof import("@capacitor/app").App;

/**
 * Run `fn` with the Capacitor App plugin on the native shell only. Errors are
 * swallowed (and returned as null) so a missing bridge is never an unhandled
 * rejection. On the web this is a no-op that resolves to null.
 */
export async function withNativeApp<R>(fn: (app: CapacitorApp) => R | Promise<R>): Promise<R | null> {
  if (!hasNativeBridge()) return null;
  try {
    const { App } = await import("@capacitor/app");
    return await fn(App);
  } catch {
    return null;
  }
}
