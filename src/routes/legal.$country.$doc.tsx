import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { CanadaLegalAlias, CountryLegalPage, GrievanceUnavailable } from "@/components/jurisdiction-legal-page";
import { PageNotFound } from "@/components/page-not-found";
import { readLegalRoute } from "@/lib/jurisdiction-legal";
import { pageCanonicalUrl } from "@/lib/page-seo";

/**
 * /legal/<country>/<doc> (terms, privacy, cookies, grievance).
 * FEATURE_JURISDICTION_IN off (default): /legal/ca/* 301s to /terms, /privacy,
 * /cookies, and /legal/in/* is a 404. Nothing changes for Canada.
 */
export const Route = createFileRoute("/legal/$country/$doc")({
  validateSearch: (search: Record<string, unknown>): { lang?: string } =>
    typeof search.lang === "string" && search.lang ? { lang: search.lang.slice(0, 8) } : {},
  loaderDeps: ({ search }) => ({ lang: search.lang }),
  loader: async ({ params, deps }) => {
    const read = await readLegalRoute({ data: { country: params.country, doc: params.doc } });
    const d = read.decision;
    if (d.kind === "redirect") throw redirect({ href: d.to, statusCode: d.status });
    if (d.kind === "not-found") throw notFound();
    return { decision: d, available: read.available, lang: deps.lang ?? null };
  },
  head: ({ loaderData }) => {
    const d = loaderData?.decision;
    if (!d || d.kind !== "render" || d.country !== "CA") {
      // Draft and unavailable pages stay out of search indexes.
      return { meta: [{ title: "Legal · KidEase" }, { name: "robots", content: "noindex, nofollow" }] };
    }
    return {
      meta: [{ title: "Legal · KidEase" }],
      links: [{ rel: "canonical", href: pageCanonicalUrl(d.canonical) }],
    };
  },
  component: LegalCountryRoute,
  notFoundComponent: () => <PageNotFound />,
});

function LegalCountryRoute() {
  const { decision, available, lang } = Route.useLoaderData();
  if (decision.kind === "unavailable") return <GrievanceUnavailable country={decision.country} requestedLocale={lang} />;
  if (decision.kind !== "render") return <PageNotFound />;
  if (decision.country === "CA") return <CanadaLegalAlias doc={decision.doc} available={available} />;
  return <CountryLegalPage country={decision.country} doc={decision.doc} requestedLocale={lang} available={available} />;
}
