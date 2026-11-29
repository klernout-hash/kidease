import { isNative, nativePlatform, type NativePlatform } from "@/lib/native";
import { isNativeUserAgent, readClientStoreChannel, shellBlocksCommerce } from "./native-entitlements.ts";

/** One codebase, two looks. Same listings and accounts. */
export type Runtime = NativePlatform; // "web" | "ios" | "android"
export type Channel = "website" | "app";

/**
 * Storefront (laptop www.kidease.ca) at Tailwind `lg` and up, and only in the
 * browser — never inside the Capacitor native shell.
 *
 * App chrome: phone-width web (below 1024px) OR Capacitor iOS/Android OR ?app=1.
 */
export const STOREFRONT_MIN_PX = 1024;

function forceAppFromUrl(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("app") === "1" || q.get("channel") === "app") return true;
    if (q.get("app") === "0" || q.get("channel") === "website") return false;
  } catch {
    /* ignore */
  }
  return false;
}

export function resolveChannel(input: {
  native: boolean;
  widthPx: number;
  heightPx?: number;
  forceApp?: boolean;
  microsoftStore?: boolean;
}): Channel {
  if (input.forceApp || input.native) return "app";
  if (input.widthPx < STOREFRONT_MIN_PX) return "app";
  // Portrait tablets keep bottom tabs. Windows can rotate and still use the desktop layout.
  if (!input.microsoftStore && input.heightPx !== undefined && input.widthPx <= input.heightPx) return "app";
  return "website";
}

export function runtime(): Runtime {
  return nativePlatform();
}

export function readWidth(): number {
  if (typeof window === "undefined") return STOREFRONT_MIN_PX;
  return window.innerWidth;
}

export function channel(): Channel {
  const uaNative = typeof navigator !== "undefined" && isNativeUserAgent(navigator.userAgent);
  const heightPx = typeof window === "undefined" ? undefined : window.innerHeight;
  return resolveChannel({
    native: isNative() || uaNative,
    widthPx: readWidth(),
    heightPx,
    forceApp: forceAppFromUrl(),
    microsoftStore: readClientStoreChannel() === "microsoft",
  });
}

export function isApp() {
  return channel() === "app";
}

export function isWebsite() {
  return channel() === "website";
}

/**
 * First-party channel boot lives at `/channel-boot.js` (CSP `'self'` + nonce).
 * Keep STOREFRONT_MIN_PX in sync with that file (1024). Production HTML
 * scripts are nonce-stamped in `server/middleware/csp.ts`.
 */

export function paintRuntime() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const store = readClientStoreChannel();
  root.dataset.store = store;
  const platform = nativePlatform();
  // Any store with payments off uses the native hide, including the Microsoft package.
  if (!shellBlocksCommerce(store)) root.dataset.runtime = "web";
  else if (platform === "ios" || platform === "android") root.dataset.runtime = platform;
  else root.dataset.runtime = "native";
  root.dataset.channel = channel();
}

export function startChannelListener(): () => void {
  if (typeof window === "undefined") return () => {};
  const sync = () => paintRuntime();
  sync();
  const mq = window.matchMedia(`(min-width: ${STOREFRONT_MIN_PX}px)`);
  mq.addEventListener("change", sync);
  return () => mq.removeEventListener("change", sync);
}
