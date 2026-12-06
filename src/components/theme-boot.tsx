import { useRouterState } from "@tanstack/react-router";
import { useEffect, useLayoutEffect } from "react";
import { paintStatusBar } from "@/lib/native";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMyTheme, saveMyTheme } from "@/lib/server/account-prefs";
import { useAppStore } from "@/lib/store";
import { applyTheme, readStoredThemePreference, readThemePreference, setThemePersister, shownThemePreference, signInThemePlan, supportsSystemAppearance, subscribeSystemTheme } from "@/lib/theme";
import { applyTextScale, readTextScale } from "@/lib/text-scale";

/** Hydrate the stored Appearance preference and keep System in sync with the OS. */
export function ThemeBoot() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const supportsSystem = supportsSystemAppearance(pathname);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const { user, isPending } = useCurrentUserState();

  useLayoutEffect(() => {
    const pref = readStoredThemePreference() ?? (supportsSystem ? "system" : readThemePreference());
    const resolved = applyTheme(shownThemePreference(pref));
    const textScale = readTextScale();
    applyTextScale(textScale);
    useAppStore.setState({ theme: pref, resolvedTheme: resolved, textScale });
    return subscribeSystemTheme(() => {
      const current = useAppStore.getState().theme;
      if (current !== "system") return;
      const next = applyTheme(shownThemePreference(current));
      useAppStore.setState({ resolvedTheme: next });
    });
  }, [supportsSystem]);

  useEffect(() => {
    // The native status bar can miss the first call while the bridge starts, which
    // left white icons on the light page (Android 12/14/15). Paint again shortly
    // after, and whenever the app comes back to the front. No-op on the web.
    void paintStatusBar(resolvedTheme);
    const timers = [400, 1500].map((ms) => window.setTimeout(() => void paintStatusBar(resolvedTheme), ms));
    const onVisible = () => {
      if (document.visibilityState === "visible") void paintStatusBar(resolvedTheme);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [resolvedTheme]);

  useEffect(() => {
    if (isPending || !user) {
      setThemePersister(null);
      return;
    }
    let cancel = false;
    void getMyTheme({ data: supportsSystem })
      .then((account) => {
        if (cancel) return;
        const plan = signInThemePlan(account, readStoredThemePreference());
        const theme = account === null && !readStoredThemePreference() && supportsSystem ? "system" : plan.theme;
        const resolvedTheme = applyTheme(shownThemePreference(theme));
        useAppStore.setState({ theme, resolvedTheme });
        if (plan.save) void saveMyTheme({ data: { theme: plan.theme } }).catch(() => undefined);
        setThemePersister((next) => {
          void saveMyTheme({ data: { theme: next } }).catch(() => undefined);
        });
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
      setThemePersister(null);
    };
  }, [isPending, user, supportsSystem]);

  return null;
}
