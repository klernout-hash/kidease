import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  ANALYTICS_CONSENT_KEY,
  restoreNativeAnalyticsConsent,
  scheduleAnalyticsConsentBannerReveal,
  shouldShowAnalyticsConsentBanner,
  writeAnalyticsConsent,
} from "@/lib/analytics-consent";
import { applyPostHogRecordingGate, startPostHog } from "@/lib/posthog";
import { localePath } from "@/lib/locale-path";
import { OPEN_COOKIE_SETTINGS_EVENT } from "@/lib/prompt-manager";
import { useCopy } from "@/lib/use-copy";

const AUTH_PAGE = /^\/(?:fr\/)?(?:login|signup|parent\/signup|verify-2fa|forgot-password|reset-password)\/?$/;

/**
 * Essential vs Allow. Website and the Capacitor shell both wait for a choice
 * before PostHog or native crash reports start. Essential = required cookies only.
 * Allow = load PostHog, and start Sentry inside the app.
 */
export function CookieConsentBanner() {
  const { t, locale } = useCopy();
  const panel = useRef<HTMLElement>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [reopened, setReopened] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // EM4: on phones the bar covered Password and Sign in. Sign-in pages wait
  // for the choice until the next page. Analytics stay off until then.
  const authPage = AUTH_PAGE.test(pathname);
  const visible = open && (reopened || !authPage);

  useEffect(() => {
    let cancelled = false;
    let cancelReveal: (() => void) | undefined;
    void (async () => {
      const preferences = await nativePreferences().catch(() => null);
      if (cancelled) return;
      const wasUnset = shouldShowAnalyticsConsentBanner();
      const restored = await (preferences ? restoreNativeAnalyticsConsent(preferences).catch(() => null) : null);
      if (cancelled) return;
      if (wasUnset && restored === "granted") applyChoice();
      if (restored == null ? shouldShowAnalyticsConsentBanner() : restored === "unset") {
        cancelReveal = scheduleAnalyticsConsentBannerReveal(() => setOpen(true));
      }
    })();
    return () => {
      cancelled = true;
      cancelReveal?.();
    };
  }, []);

  // Footer "Cookie settings" reopens the bar. The saved choice otherwise lasts forever.
  useEffect(() => {
    const reopen = () => {
      setReopened(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const banner = panel.current;
    const tabs = document.querySelector<HTMLElement>('[data-ke="app-tab-bar"]');
    const update = () => {
      const rect = tabs?.getBoundingClientRect();
      // A landscape rail doesn't occupy the bottom edge.
      const bottomTabs = rect && rect.width >= root.clientWidth / 2 ? rect.height : 0;
      root.style.setProperty("--ke-bottom-tabs", `${bottomTabs}px`);
      root.style.setProperty("--ke-cookie-height", `${banner?.offsetHeight ?? 0}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    if (banner) observer.observe(banner);
    if (tabs) observer.observe(tabs);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--ke-bottom-tabs");
      root.style.removeProperty("--ke-cookie-height");
    };
  }, [pathname, visible]);

  useEffect(() => {
    if (!visible) return;
    document.documentElement.dataset.cookieBanner = "open";
    return () => {
      delete document.documentElement.dataset.cookieBanner;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !reopened) return;
    panel.current?.focus({ preventScroll: true });
  }, [visible, reopened]);

  async function choose(value: "granted" | "denied") {
    setSaving(true);
    writeAnalyticsConsent(value);
    applyChoice(value);
    try {
      const preferences = await nativePreferences();
      await preferences?.set({ key: ANALYTICS_CONSENT_KEY, value });
    } catch {
      // The WebView copy remains available if the native plugin fails.
    } finally {
      setSaving(false);
      setOpen(false);
      setReopened(false);
    }
  }

  if (!visible) return null;

  return (
    <aside
      data-ke="cookie-consent"
      role="region"
      aria-labelledby="ke-cookie-consent-title"
      aria-describedby="ke-cookie-consent-body"
      ref={panel}
      tabIndex={-1}
      className="ke-cookie-consent ke-safe-x [--ke-pad-x:0.75rem]"
    >
      <div className="ke-cookie-consent-panel mx-auto flex max-w-[80rem] flex-wrap items-center justify-between gap-x-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <p id="ke-cookie-consent-title" className="sr-only text-xs font-semibold leading-4 sm:not-sr-only">
            {t("cookieConsentTitle")}
          </p>
          <p id="ke-cookie-consent-body" className="sr-only">
            {t("cookieConsentBody")}
          </p>
          <p className="flex flex-wrap items-center gap-x-[8px] text-[11px] leading-4">
            <span className="hidden lg:inline">{t("cookieConsentBannerLead")} </span>
            <Link to={localePath("/cookies", locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center font-medium underline underline-offset-4">
              {t("cookies")}
            </Link>
            <span aria-hidden>·</span>
            <Link to={localePath("/privacy", locale)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center font-medium underline underline-offset-4">
              {t("privacy")}
            </Link>
          </p>
        </div>
        {/* Equal weight: same size, side by side. Nothing pre-selected. */}
        <div className="ml-auto flex flex-wrap justify-end gap-2 py-1">
          <Button type="button" role="button" variant="secondary" data-ke="cookie-essential" className="min-h-[44px] px-3 text-xs" disabled={saving} onClick={() => void choose("denied")}>
            {t("cookieConsentEssential")}
          </Button>
          <Button type="button" role="button" variant="secondary" data-ke="cookie-allow" className="min-h-[44px] px-3 text-xs" disabled={saving} onClick={() => void choose("granted")}>
            {t("cookieConsentAllowShort")}
          </Button>
        </div>
      </div>
    </aside>
  );
}


async function nativePreferences() {
  const { Capacitor } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform()) return null;
  const { Preferences } = await import("@capacitor/preferences");
  return Preferences;
}

function applyChoice(value: "granted" | "denied" = "granted") {
  if (value === "granted") {
    startPostHog();
    window.dispatchEvent(new Event("kidease:analytics-granted"));
  }
  applyPostHogRecordingGate();
}
