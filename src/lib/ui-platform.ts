/**
 * Which phone conventions the UI follows: iOS (Apple HIG), Android
 * (Material 3), or plain web. Pure and DOM-free so scripts/native-feel.test.mjs
 * loads it in Node. public/ui-platform-boot.js mirrors detectUiPlatform()
 * before the app starts; keep the two in step.
 *
 * Order: the Capacitor bridge wins (the store apps), then the user agent
 * (Safari / Chrome on a phone, an installed web app). iPadOS 13+ reports a
 * Mac user agent, so a Mac UA with touch points counts as iOS.
 */

export type UiPlatform = "ios" | "android" | "web";

export const UI_PLATFORM_ATTR = "uiPlatform";

export type UiPlatformInput = {
  capacitorPlatform?: string | null;
  userAgent?: string | null;
  maxTouchPoints?: number | null;
};

export function detectUiPlatform(input: UiPlatformInput): UiPlatform {
  const cap = String(input.capacitorPlatform || "").toLowerCase();
  if (cap === "ios" || cap === "android") return cap;
  const ua = String(input.userAgent || "");
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  // Android before Mac: some Android tablets add "Macintosh" in desktop mode.
  if (/Android/i.test(ua)) return "android";
  if (/Macintosh|Mac OS X/.test(ua) && (input.maxTouchPoints ?? 0) > 1) return "ios";
  return "web";
}

type CapWindow = {
  Capacitor?: { getPlatform?: () => string };
  navigator?: { userAgent?: string; maxTouchPoints?: number };
};

/** Runtime read. Server render and unknown browsers are "web". */
export function uiPlatform(win: CapWindow | undefined = typeof window === "undefined" ? undefined : (window as unknown as CapWindow)): UiPlatform {
  if (!win) return "web";
  let cap: string | undefined;
  try {
    cap = win.Capacitor?.getPlatform?.();
  } catch {
    cap = undefined;
  }
  return detectUiPlatform({
    capacitorPlatform: cap,
    userAgent: win.navigator?.userAgent,
    maxTouchPoints: win.navigator?.maxTouchPoints,
  });
}

/** The platform the boot script stamped on <html>, or a fresh read. */
export function documentUiPlatform(): UiPlatform {
  if (typeof document === "undefined") return "web";
  const stamped = document.documentElement.dataset[UI_PLATFORM_ATTR];
  if (stamped === "ios" || stamped === "android" || stamped === "web") return stamped;
  return uiPlatform();
}

/**
 * Wording and layout that differ per platform. Messages: iMessage says
 * "Delivered" and "Read 3:41 PM"; Google Messages says "Sent" and "Read".
 */
export type PlatformConventions = {
  /** iOS: "Delivered"; Android and web: "Sent". */
  sentWord: "delivered" | "sent";
  /** iOS shows the time with Read; Google Messages does not. */
  readShowsTime: boolean;
  /** iOS edge swipe is native (WKWebView back-forward gestures). Android uses the back button. */
  backGesture: "edge-swipe" | "system-back" | "browser";
  /** Bubble shape family for CSS. */
  bubbles: "imessage" | "material" | "web";
  /** Swipe a bubble to reply (iOS 14+ Messages and Google Messages both do this). */
  swipeToReply: boolean;
};

export function platformConventions(platform: UiPlatform): PlatformConventions {
  if (platform === "ios") {
    return { sentWord: "delivered", readShowsTime: true, backGesture: "edge-swipe", bubbles: "imessage", swipeToReply: true };
  }
  if (platform === "android") {
    return { sentWord: "sent", readShowsTime: false, backGesture: "system-back", bubbles: "material", swipeToReply: true };
  }
  return { sentWord: "sent", readShowsTime: true, backGesture: "browser", bubbles: "web", swipeToReply: false };
}

/** iOS "Large" (the default Dynamic Type size) body text is 17pt. */
export const IOS_DEFAULT_BODY_PX = 17;
export const TYPE_SCALE_MIN = 0.85;
export const TYPE_SCALE_MAX = 1.5;

/**
 * Text scale from the iOS Dynamic Type body size (read from a probe with
 * `font: -apple-system-body`). The default size gives exactly 1, so nobody's
 * layout changes unless they changed Text Size in Settings. Larger
 * accessibility sizes are capped at 1.5 so screens stay usable; iOS zoom
 * and pinch zoom still work on top.
 */
export function dynamicTypeScale(bodyPx: number | null | undefined): number {
  const px = Number(bodyPx);
  if (!Number.isFinite(px) || px <= 0) return 1;
  const ratio = px / IOS_DEFAULT_BODY_PX;
  if (Math.abs(ratio - 1) < 0.03) return 1;
  const clamped = Math.min(TYPE_SCALE_MAX, Math.max(TYPE_SCALE_MIN, ratio));
  return Math.round(clamped * 20) / 20;
}
