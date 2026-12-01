import { googleServicesHidden, isNativeUserAgent, readClientStoreChannel } from "./native-entitlements.ts";
import { readDevicePref } from "./device-prefs.ts";

export type NativePlatform = "ios" | "android" | "web";

type CapWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
};

export function isNative(): boolean {
  if (typeof window === "undefined") return false;
  if ((window as CapWindow).Capacitor?.isNativePlatform?.()) return true;
  return isNativeUserAgent(window.navigator.userAgent);
}

export function nativePlatform(): NativePlatform {
  if (typeof window === "undefined") return "web";
  const p = (window as CapWindow).Capacitor?.getPlatform?.();
  if (p === "ios" || p === "android") return p;
  return "web";
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  const iosHome = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return standalone || iosHome || isNative();
}

export function isIosBrowser(): boolean {
  if (typeof window === "undefined") return false;
  return /iPad|iPhone|iPod/.test(window.navigator.userAgent);
}

/** True Apple silicon / Intel Mac — not an iPad spoofing Macintosh. */
export function isMac(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const mac = /Macintosh|Mac OS X/.test(ua);
  const iPad = /iPad/.test(ua) || (mac && (window.navigator.maxTouchPoints ?? 0) > 1);
  return mac && !iPad && !/iPhone|iPod/.test(ua);
}

export type DeviceLocation = { lat: number; lng: number; accuracyM?: number };

function fromCoords(coords: { latitude: number; longitude: number; accuracy?: number }): DeviceLocation {
  const accuracy = coords.accuracy;
  return {
    lat: coords.latitude,
    lng: coords.longitude,
    accuracyM: typeof accuracy === "number" && Number.isFinite(accuracy) ? accuracy : undefined,
  };
}

async function browserLocationAlreadyGranted(): Promise<boolean> {
  try {
    return typeof navigator !== "undefined" &&
      (await navigator.permissions?.query({ name: "geolocation" }))?.state === "granted";
  } catch {
    return false;
  }
}

/** Precise location while the app is in use. Never request background location. */
export async function getDeviceLocation(opts?: { precise?: boolean; allowPrompt?: boolean }): Promise<DeviceLocation | null> {
  const enableHighAccuracy = opts?.precise !== false;
  const allowPrompt = opts?.allowPrompt !== false;
  const huawei = googleServicesHidden(readClientStoreChannel());
  if (huawei) {
    // The HMS bridge does not expose a reliable read-only permission check.
    if (!allowPrompt) return null;
    const { huaweiDeviceLocation } = await import("./huawei-location");
    return huaweiDeviceLocation(opts);
  }
  if (isNative()) {
    try {
      const { Geolocation } = await import("@capacitor/geolocation");
      if (!allowPrompt && (await Geolocation.checkPermissions()).location !== "granted") return null;
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy,
        timeout: 12000,
      });
      return fromCoords(pos.coords);
    } catch {
      return null;
    }
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) return null;
  if (!allowPrompt && !(await browserLocationAlreadyGranted())) return null;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(fromCoords(pos.coords)),
      () => resolve(null),
      { enableHighAccuracy, timeout: 12000, maximumAge: enableHighAccuracy ? 8_000 : 60_000 },
    );
  });
}

/** Automatic updates must never start a permission prompt. */
export function watchDeviceLocation(onFix: (pos: DeviceLocation) => void): () => void {
  let stopped = false;
  if (googleServicesHidden(readClientStoreChannel())) return () => {};
  if (isNative()) {
    let watchId: string | undefined;
    void import("@capacitor/geolocation").then(async ({ Geolocation }) => {
      if (stopped) return;
      const { location } = await Geolocation.checkPermissions();
      if (stopped || location !== "granted") return;
      const id = await Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 12000 }, (pos) => {
        if (stopped || !pos) return;
        onFix(fromCoords(pos.coords));
      });
      if (stopped) await Geolocation.clearWatch({ id });
      else watchId = id;
    }).catch(() => {});
    return () => {
      stopped = true;
      if (!watchId) return;
      const id = watchId;
      void import("@capacitor/geolocation").then(({ Geolocation }) => Geolocation.clearWatch({ id })).catch(() => {});
    };
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) return () => {};
  const geolocation = navigator.geolocation;
  let id: number | undefined;
  void browserLocationAlreadyGranted().then((granted) => {
    if (!granted || stopped) return;
    id = geolocation.watchPosition(
      (pos) => { if (!stopped) onFix(fromCoords(pos.coords)); },
      () => {},
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 8_000 },
    );
  }).catch(() => {});
  return () => {
    stopped = true;
    if (id !== undefined) geolocation.clearWatch(id);
  };
}

/** Native app, plugin present, and the person left Haptics on. Never on the website. */
export function hapticsAllowed(input: { native: boolean; pluginAvailable: boolean; enabled: boolean }): boolean {
  return input.native && input.pluginAvailable && input.enabled;
}

/** Capacitor Haptics is built into this app (false on the website and on builds without it). */
export function hapticsSupported(): boolean {
  if (!isNative()) return false;
  const cap = (window as CapWindow & { Capacitor?: { isPluginAvailable?: (name: string) => boolean } }).Capacitor;
  return cap?.isPluginAvailable ? cap.isPluginAvailable("Haptics") : true;
}

/** Every haptic call checks this first: native, plugin present, setting On. */
export function hapticsActive(): boolean {
  return hapticsAllowed({ native: isNative(), pluginAvailable: hapticsSupported(), enabled: readDevicePref("haptics") });
}

/** Primary taps. */
export async function hapticLight(): Promise<void> {
  if (!hapticsActive()) return;
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    /* web or denied */
  }
}

async function hapticNotice(kind: "SUCCESS" | "ERROR"): Promise<void> {
  if (!hapticsActive()) return;
  try {
    const { Haptics, NotificationType } = await import("@capacitor/haptics");
    await Haptics.notification({ type: NotificationType[kind === "SUCCESS" ? "Success" : "Error"] });
  } catch {
    /* web or denied */
  }
}

/** Saved. */
export function hapticSuccess(): Promise<void> {
  return hapticNotice("SUCCESS");
}

/** Could not save. */
export function hapticError(): Promise<void> {
  return hapticNotice("ERROR");
}

/** Switches and pickers. */
export async function hapticSelection(): Promise<void> {
  if (!hapticsActive()) return;
  try {
    const { Haptics } = await import("@capacitor/haptics");
    await Haptics.selectionStart();
    await Haptics.selectionChanged();
    await Haptics.selectionEnd();
  } catch {
    /* web or denied */
  }
}

export type ShareAttempt = "shared" | "cancelled" | "unavailable";

export function isShareCancellation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  const message = "message" in err ? String((err as { message?: unknown }).message) : "";
  if (name === "AbortError") return true;
  return /cancel|abort|dismiss/i.test(message);
}

/** True when an OS share sheet is likely to appear. Desktop Chrome often
 *  implements `navigator.share` with no picker (or an instant abort). */
export function preferOsShare(): boolean {
  if (isNative()) return true;
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  const ua = navigator.userAgent || "";
  const ipadOs = /Macintosh|Mac OS X/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  return /Android|iPhone|iPad|iPod/i.test(ua) || ipadOs;
}

export type WebShareData = { title?: string; text?: string; url?: string };

/** True when the browser exposes a usable Web Share target for this payload. */
export function canUseWebShare(data?: WebShareData): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  if (data && typeof navigator.canShare === "function") {
    try {
      if (!navigator.canShare(data)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Desktop Chrome/Edge often expose `navigator.share` with no visible sheet.
 * Prefer Capacitor, `preferOsShare` (mobile UA / iPadOS), or coarse/touch Web Share.
 */
export function shouldOfferWebShare(data?: WebShareData): boolean {
  if (isNative()) return true;
  if (!canUseWebShare(data)) return false;
  if (preferOsShare()) return true;
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(pointer: coarse)").matches) return true;
  } catch {
    /* ignore */
  }
  return false;
}

export async function shareText(title: string, text: string, url?: string): Promise<ShareAttempt> {
  try {
    if (isNative()) {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, text, url });
      return "shared";
    }
    if (shouldOfferWebShare({ title, text, url })) {
      await navigator.share({ title, text, url });
      return "shared";
    }
  } catch (err) {
    if (isShareCancellation(err)) return "cancelled";
    return "unavailable";
  }
  return "unavailable";
}

export async function hideNativeSplash(): Promise<void> {
  if (!isNative()) return;
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide();
  } catch {
    /* web */
  }
}

export async function paintStatusBar(resolved?: "light" | "dark"): Promise<void> {
  if (!isNative()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    const dark =
      resolved === "dark" ||
      (resolved !== "light" && document.documentElement.dataset.resolvedTheme === "dark");
    // Capacitor: Style.Light = dark text/icons for a light background,
    // Style.Dark = light text/icons for a dark background. (It was the other
    // way round, so a light page got white icons on #fafafa, 1.04:1.)
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
  } catch {
    /* plugin not ready yet: ThemeBoot paints again */
  }
  try {
    const { StatusBar } = await import("@capacitor/status-bar");
    const dark =
      resolved === "dark" ||
      (resolved !== "light" && document.documentElement.dataset.resolvedTheme === "dark");
    // Separate call: Android 15 edge-to-edge rejects a bar colour, and that
    // must not undo the icon style above.
    await StatusBar.setBackgroundColor({ color: dark ? "#161b26" : "#f6f8fd" });
  } catch {
    /* ios/android variant */
  }
}

type BeforeInstall = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredInstall: BeforeInstall | null = null;
const installListeners = new Set<() => void>();

function hashedStylesheetsApplied(): boolean {
  const sheets = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="/assets/"]');
  if (!sheets.length) return true;
  return [...sheets].every((link) => Boolean(link.sheet));
}

/**
 * Register /sw.js on load for the website.
 * A standalone window or the Microsoft Store channel also registers from
 * channel-boot.js, before this bundle runs. Never inside the iOS or Android shells.
 */
export function registerOfflineShell(): void {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  if (isNative()) return;
  if (!window.isSecureContext) return;
  window.addEventListener("load", () => {
    // A 404 stylesheet means this document is stale. Do not re-register a
    // worker that can keep serving it — asset-recover.js will reload once.
    if (!hashedStylesheetsApplied()) return;
    void navigator.serviceWorker
      .register("/sw.js?v=9", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        void reg.update();
      })
      .catch(() => {
        /* registration is best-effort */
      });
  });
}

export function captureInstallPrompt(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstall = event as BeforeInstall;
    installListeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    installListeners.forEach((fn) => fn());
  });
}

export function hasInstallPrompt(): boolean {
  return Boolean(deferredInstall);
}

export function onInstallChange(fn: () => void): () => void {
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}

export async function promptInstall(): Promise<boolean> {
  if (!deferredInstall) return false;
  await deferredInstall.prompt();
  const { outcome } = await deferredInstall.userChoice;
  deferredInstall = null;
  installListeners.forEach((fn) => fn());
  return outcome === "accepted";
}
