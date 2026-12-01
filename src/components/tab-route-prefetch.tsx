import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { useRoleChrome } from "@/components/role-chrome";

/** Code for the five bottom tabs and the desks, by role. Loaders are not run. */
export function tabRoutesFor(role: string | null | undefined): string[] {
  if (role === "provider") return ["/provider", "/inbox", "/menu"];
  if (role === "parent") return ["/parent", "/inbox", "/search", "/menu"];
  return ["/search", "/menu"];
}

/**
 * After the first paint and an idle moment, fetch the route code for the tabs
 * so a tab tap does not wait on a chunk download (slow 4G). Code only: no
 * loader runs and no data is requested. Skipped with Save-Data or 2G.
 */
export function TabRoutePrefetch() {
  const router = useRouter();
  const chrome = useRoleChrome();
  const role = chrome.role;
  useEffect(() => {
    const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (net?.saveData || /(^|-)2g$/.test(net?.effectiveType || "")) return;
    const core = router as unknown as {
      loadRouteChunk?: (route: unknown) => Promise<unknown>;
      routesByPath?: Record<string, unknown>;
    };
    if (typeof core.loadRouteChunk !== "function" || !core.routesByPath) return;
    let cancelled = false;
    const run = () => {
      for (const path of tabRoutesFor(role)) {
        if (cancelled) return;
        const route = core.routesByPath?.[path];
        if (route) void core.loadRouteChunk?.(route)?.catch?.(() => undefined);
      }
    };
    const idle =
      typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 6000 }) : window.setTimeout(run, 3000);
    return () => {
      cancelled = true;
      if (typeof cancelIdleCallback === "function" && typeof requestIdleCallback === "function") cancelIdleCallback(idle as number);
      else window.clearTimeout(idle as number);
    };
  }, [router, role]);
  return null;
}
