import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouteContext, useRouterState } from "@tanstack/react-router";
import { ensureFrenchCopy, frenchCopyReady, tx, type CopyKey } from "./copy-runtime";
import { isShippedLocale, type ShippedLocale } from "./languages";
import { localeFromSearch } from "./locale-geo";
import { pathLocale } from "./locale-path";
import { useAppStore } from "./store";

/**
 * French document URLs (`/fr`, `/fr/get-app`, …) use French on the first paint.
 * A saved choice wins on unprefixed pages. Otherwise the root hint (Quebec
 * location, or English) is used. English and French are complete. The other
 * eight locales use full packs.
 */
export type CopyValue = { locale: ShippedLocale; t: (key: CopyKey) => string };

/**
 * Perf: every card, link and badge calls useCopy (about 600 calls on a search
 * page of 96 cards). Each call used to subscribe to the store and the router
 * on its own, so each router or store change ran thousands of selectors. The
 * root reads the copy once and shares it; the value is the same everywhere
 * because every input is global (store locale, URL, root locale hint).
 */
const CopyContext = createContext<CopyValue | null>(null);

export function CopyProvider({ value, children }: { value: CopyValue; children?: ReactNode }) {
  return createElement(CopyContext.Provider, { value }, children);
}

export function useCopy(): CopyValue {
  const shared = useContext(CopyContext);
  // Whether a component sits under CopyProvider never changes while it is mounted,
  // so the hooks below run on every render of a component or on none.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return shared ?? useOwnCopy();
}

function useOwnCopy(): CopyValue {
  const storeLocale = useAppStore((s) => s.locale);
  const localeLocked = useAppStore((s) => s.localeLocked);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const hinted = useRouteContext({ from: "__root__" }) as {
    visitorLocale?: { locale?: string };
  };
  const stored: ShippedLocale = isShippedLocale(storeLocale) ? storeLocale : "en";
  const fromHint = isShippedLocale(hinted.visitorLocale?.locale) ? hinted.visitorLocale.locale : null;
  const fromQuery = localeFromSearch(searchStr);
  const locale: ShippedLocale =
    pathLocale(pathname) === "fr" ? "fr" : (fromQuery ?? (localeLocked ? stored : (fromHint ?? stored)));
  const [frenchReady, setFrenchReady] = useState(frenchCopyReady);
  useEffect(() => {
    if (locale !== "fr" || frenchCopyReady()) return;
    let live = true;
    void ensureFrenchCopy().then(() => {
      if (live) setFrenchReady(true);
    });
    return () => {
      live = false;
    };
  }, [locale]);
  // A new `t` every render retriggers effects that load server functions
  // (parent desk, listing) until the throttle returns 429.
  const copyLocale = locale === "fr" && !frenchReady ? "en" : locale;
  const t = useCallback((key: CopyKey) => tx(copyLocale, key), [copyLocale]);
  return useMemo(() => ({ locale, t }), [locale, t]);
}

// Small shared helpers ride in this always-loaded module instead of adding their own
// client chunks (client JS file budget in scripts/check-client-budget.mjs).
export { apiErrorMessage, localizeApiError } from "./api-error-copy";
export { tourCalendarPack } from "./tour-add-to-calendar";
export { setThreadBlocked, subscribeThreadBlocks, threadBlocked } from "./thread-block-state";
export { ADMIN_QUEUE_PAGE, usePagedList } from "./use-paged-list";
export { intlLocale } from "./languages";
