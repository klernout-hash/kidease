/**
 * Website analytics / session-replay consent (PIPEDA-friendly).
 *
 * Stored in localStorage as `granted` or `denied` under ANALYTICS_CONSENT_KEY
 * (same key the PostHog replay gate already reads — do not invent another).
 *
 * - unset: no choice yet → do not load PostHog; show the banner
 * - granted: visitor tapped Allow analytics
 * - denied: visitor tapped Essential (required cookies only)
 *
 * The Capacitor shell uses the same Allow step before PostHog starts.
 */

export type AnalyticsConsent = "unset" | "granted" | "denied";

export const ANALYTICS_CONSENT_KEY = "kidease-analytics-consent";

function normalizeConsent(raw: string | null): AnalyticsConsent {
  const saved = String(raw ?? "").trim();
  if (saved === "granted" || saved === "denied") return saved;
  const lower = saved.toLowerCase();
  if (lower === "allow" || lower === "allowed" || lower === "1" || lower === "true" || lower === "opt-in") {
    return "granted";
  }
  if (
    lower === "essential" ||
    lower === "required" ||
    lower === "0" ||
    lower === "false" ||
    lower === "opt-out"
  ) {
    return "denied";
  }
  return "unset";
}

export function readAnalyticsConsent(storage?: Pick<Storage, "getItem"> | null): AnalyticsConsent {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return "unset";
    return normalizeConsent(store.getItem(ANALYTICS_CONSENT_KEY));
  } catch {
    /* private mode / blocked storage */
  }
  return "unset";
}

export function writeAnalyticsConsent(
  value: AnalyticsConsent,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  try {
    const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return;
    if (value === "unset") store.removeItem(ANALYTICS_CONSENT_KEY);
    else store.setItem(ANALYTICS_CONSENT_KEY, value);
  } catch {
    /* ignore */
  }
}

export type ConsentPreferences = {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
};

/**
 * Plain, non-thenable wrapper around the Capacitor Preferences plugin. The
 * plugin is a Proxy that answers `then`, so it must never be returned from an
 * async function or awaited directly.
 */
export function consentStore(plugin: ConsentPreferences): ConsentPreferences {
  return {
    get: (options) => plugin.get(options),
    set: (options) => plugin.set(options),
  };
}

/** Keep a copy outside WebView storage and migrate an existing web choice. */
export async function restoreNativeAnalyticsConsent(
  preferences: ConsentPreferences,
  storage?: Storage,
): Promise<AnalyticsConsent> {
  const local = readAnalyticsConsent(storage);
  const saved = normalizeConsent((await preferences.get({ key: ANALYTICS_CONSENT_KEY })).value);
  if (local !== "unset") {
    if (saved !== local) await preferences.set({ key: ANALYTICS_CONSENT_KEY, value: local });
    return local;
  }
  if (saved !== "unset") writeAnalyticsConsent(saved, storage);
  return saved;
}

/** PostHog (pageviews, autocapture, replay) only after Allow. */
export function analyticsConsentAllowsCapture(
  consent: AnalyticsConsent = readAnalyticsConsent(),
): boolean {
  return consent === "granted";
}

/** Replay follows the same Allow decision. Unset is not a yes. */
export function analyticsConsentAllowsReplay(
  consent: AnalyticsConsent = readAnalyticsConsent(),
): boolean {
  return analyticsConsentAllowsCapture(consent);
}

export type AnalyticsConsentSurfaceInput = {
  native?: boolean;
  consent?: AnalyticsConsent;
};

/** Website and the Capacitor shell. Unset is not a yes on either. */
export function analyticsConsentApplies(_input: AnalyticsConsentSurfaceInput = {}): boolean {
  return true;
}

/** Show Essential vs Allow until a stored choice exists — website and Capacitor. */
export function shouldShowAnalyticsConsentBanner(
  input: AnalyticsConsentSurfaceInput = {},
): boolean {
  if (!analyticsConsentApplies(input)) return false;
  const consent = input.consent ?? readAnalyticsConsent();
  return consent === "unset";
}

/** Wait for `load` this long, then idle-arm so `/search` content can win LCP. */
export const ANALYTICS_CONSENT_BANNER_LOAD_CAP_MS = 2500;
/** Idle timeout after first paint / load before we listen for first input. */
export const ANALYTICS_CONSENT_BANNER_IDLE_TIMEOUT_MS = 2000;
/**
 * First input finalizes LCP. Reveal on a later task so `/menu` LCP stays the
 * heading and `/parent` + `/verify-2fa` INP do not include banner paint.
 */
export const ANALYTICS_CONSENT_BANNER_REVEAL_YIELD_MS = 0;
export const ANALYTICS_CONSENT_BANNER_INTERACTION_EVENTS = [
  "pointerdown",
  "keydown",
  "touchstart",
  "scroll",
  "focusin",
] as const;

type IdleCallback = (deadline?: { didTimeout: boolean; timeRemaining: () => number }) => void;

export type ConsentBannerScheduleEnv = {
  readyState?: DocumentReadyState;
  requestIdleCallback?: (cb: IdleCallback, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
  setTimeout?: (cb: () => void, ms: number) => number;
  clearTimeout?: (id: number) => void;
  addLoadListener?: (cb: () => void) => () => void;
  addInteractionListener?: (cb: () => void) => () => void;
  /** After first input, run `show` on a later task (default: setTimeout 0). */
  yieldReveal?: (cb: () => void) => () => void;
};

/**
 * Mount the cookie banner after first contentful paint / load idle.
 * Analytics stay off until Allow — only the chrome is deferred.
 */
export function scheduleAnalyticsConsentBannerReveal(
  show: () => void,
  env: ConsentBannerScheduleEnv = {},
): () => void {
  let cancelled = false;
  let revealed = false;
  let idleId = 0;
  let fallbackId = 0;
  let capId = 0;
  let removeLoad: (() => void) | undefined;
  let removeInteraction: (() => void) | undefined;
  let cancelYield: (() => void) | undefined;

  const setT = env.setTimeout ?? ((cb: () => void, ms: number) => globalThis.setTimeout(cb, ms) as unknown as number);
  const clearT = env.clearTimeout ?? ((id: number) => globalThis.clearTimeout(id));
  const ric =
    env.requestIdleCallback ??
    (typeof globalThis.requestIdleCallback === "function"
      ? globalThis.requestIdleCallback.bind(globalThis)
      : undefined);
  const cancelRic =
    env.cancelIdleCallback ??
    (typeof globalThis.cancelIdleCallback === "function"
      ? globalThis.cancelIdleCallback.bind(globalThis)
      : undefined);

  const reveal = () => {
    if (cancelled || revealed) return;
    revealed = true;
    removeInteraction?.();
    removeInteraction = undefined;
    cancelYield?.();
    cancelYield = undefined;
    show();
  };

  const defaultYieldReveal = (cb: () => void) => {
    const id = setT(cb, ANALYTICS_CONSENT_BANNER_REVEAL_YIELD_MS);
    return () => clearT(id);
  };

  const scheduleReveal = () => {
    if (cancelled || revealed) return;
    cancelYield?.();
    const yielder = env.yieldReveal ?? defaultYieldReveal;
    cancelYield = yielder(reveal);
  };

  const defaultInteractionListen = (cb: () => void) => {
    if (typeof window === "undefined") return () => undefined;
    const opts = { once: true, passive: true, capture: true } as const;
    const onEvent = () => cb();
    for (const name of ANALYTICS_CONSENT_BANNER_INTERACTION_EVENTS) {
      window.addEventListener(name, onEvent, opts);
    }
    return () => {
      for (const name of ANALYTICS_CONSENT_BANNER_INTERACTION_EVENTS) {
        window.removeEventListener(name, onEvent, opts);
      }
    };
  };

  const armInteraction = () => {
    if (cancelled || revealed) return;
    const listen = env.addInteractionListener ?? defaultInteractionListen;
    removeInteraction = listen(scheduleReveal);
  };

  const armIdle = () => {
    if (cancelled || revealed) return;
    clearT(capId);
    capId = 0;
    if (ric) {
      idleId = ric(armInteraction, { timeout: ANALYTICS_CONSENT_BANNER_IDLE_TIMEOUT_MS });
      return;
    }
    fallbackId = setT(armInteraction, ANALYTICS_CONSENT_BANNER_IDLE_TIMEOUT_MS);
  };

  const ready = env.readyState ?? (typeof document !== "undefined" ? document.readyState : "loading");
  if (ready === "complete") {
    armIdle();
  } else {
    if (env.addLoadListener) {
      removeLoad = env.addLoadListener(armIdle);
    } else if (typeof window !== "undefined") {
      window.addEventListener("load", armIdle, { once: true });
      removeLoad = () => window.removeEventListener("load", armIdle);
    }
    capId = setT(armIdle, ANALYTICS_CONSENT_BANNER_LOAD_CAP_MS);
  }

  return () => {
    cancelled = true;
    removeLoad?.();
    removeInteraction?.();
    cancelYield?.();
    if (idleId && cancelRic) cancelRic(idleId);
    clearT(fallbackId);
    clearT(capId);
  };
}

/**
 * Start PostHog only after Allow. Capacitor uses the same choice as the website.
 * Unset and Essential do not start capture.
 */
export function shouldStartPostHog(input: AnalyticsConsentSurfaceInput = {}): boolean {
  return analyticsConsentAllowsCapture(input.consent ?? readAnalyticsConsent());
}

export type TelemetryKind = "posthog" | "sentry" | "web-vitals";

/**
 * Native shell: PostHog, Sentry, and web vitals wait for Allow.
 * Website: PostHog and Sentry wait for Allow. Web vitals stay as they are today.
 */
export function shouldStartTelemetry(
  kind: TelemetryKind,
  input: { native?: boolean; consent?: AnalyticsConsent } = {},
): boolean {
  const consent = input.consent ?? readAnalyticsConsent();
  const native =
    input.native ??
    (typeof window !== "undefined" &&
      (window.navigator.userAgent.includes("KidEaseNative") ||
        Boolean(
          (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
        )));
  if (native) return consent === "granted";
  if (kind === "posthog" || kind === "sentry") return consent === "granted";
  return true;
}
