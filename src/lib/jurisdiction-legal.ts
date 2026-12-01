import { createServerFn } from "@tanstack/react-start";
import type { LegalRouteDecision } from "@/lib/jurisdictions/legal-pages";
import type { CountryCode } from "@/lib/jurisdictions/types";

export type LegalRouteRead = { decision: LegalRouteDecision; available: CountryCode[] };

/**
 * /legal/<country>/<doc>: the flag is read on the server so the browser never
 * guesses it from a missing env. Off (default): only Canada is available, so
 * /legal/ca/* 301s to /terms etc. and /legal/in/* is a 404.
 */
export const readLegalRoute = createServerFn({ method: "GET" })
  .validator((input: { country?: string; doc?: string } | undefined) => ({
    country: String(input?.country || "").slice(0, 8),
    doc: String(input?.doc || "").slice(0, 16),
  }))
  .handler(async ({ data }): Promise<LegalRouteRead> => {
    const { jurisdictionInEnabled } = await import("@/lib/features");
    const { availableCountries } = await import("@/lib/jurisdictions/resolve");
    const { decideLegalRoute } = await import("@/lib/jurisdictions/legal-pages");
    const available = availableCountries({ FEATURE_JURISDICTION_IN: jurisdictionInEnabled() });
    return { decision: decideLegalRoute({ country: data.country, doc: data.doc, available }), available };
  });
