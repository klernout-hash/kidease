import { createFileRoute, notFound } from "@tanstack/react-router";
import { IndiaCentre, IndiaUnavailable } from "@/components/india-screens";
import { indiaLanguageParam } from "@/lib/india/surface";
import { loadIndiaCentre } from "@/lib/server/india";

/**
 * India surface: one listed centre and the adult tour request form.
 * Not found while the India switch is closed, and for a centre that is not on
 * the public list.
 */
export const Route = createFileRoute("/in_/centres/$centreId")({
  validateSearch: (search: Record<string, unknown>): { hl?: "kn" } =>
    indiaLanguageParam(search.hl) ? { hl: "kn" } : {},
  loader: async ({ params }) => {
    const data = await loadIndiaCentre({ data: { centreId: params.centreId } });
    if (data.state === "not-found") throw notFound();
    return data;
  },
  head: () => ({ meta: [{ title: "KidEase" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: Page,
});

function Page() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const params = Route.useParams();
  const lang = search.hl === "kn" ? "kn" : null;
  if (data.state === "ok") return <IndiaCentre data={data} lang={lang} />;
  if (data.state === "not-found") return null;
  return <IndiaUnavailable state={data.state} lang={lang} path={`/centres/${params.centreId}`} />;
}
