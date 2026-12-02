import { useRouteContext } from "@tanstack/react-router";

/**
 * English is the default unless the visitor chose French (Kyle, 30 Nov 2026).
 * A French device or browser language alone no longer moves the page onto /fr,
 * so this boot no longer redirects. A saved choice is applied by the server.
 */
export function FrCaDeviceBoot() {
  return null;
}
export function useFrCaPack(): boolean {
  const ctx = useRouteContext({ from: "__root__" }) as { frCa?: boolean };
  return ctx.frCa === true;
}
