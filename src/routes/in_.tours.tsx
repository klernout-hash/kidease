import { createFileRoute, notFound } from "@tanstack/react-router";
import { IndiaTours, IndiaUnavailable } from "@/components/india-screens";
import { indiaLanguageParam } from "@/lib/india/surface";
import { loadIndiaTours } from "@/lib/server/india";

/**
 * India surface: a signed-in India account's tour requests, and its centre's
 * requests if it answers for one. Not found while the India switch is closed.
 */
export const Route = createFileRoute("/in_/tours")({
  validateSearch: (search: Record<string, unknown>): { hl?: "kn" } =>
    indiaLanguageParam(search.hl) ? { hl: "kn" } : {},
  loader: async () => {
    const data = await loadIndiaTours();
    if (data.state === "not-found") throw notFound();
    return data;
  },
  head: () => ({ meta: [{ title: "KidEase" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: Page,
});

function Page() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const lang = search.hl === "kn" ? "kn" : null;
  if (data.state === "ok") return <IndiaTours data={data} lang={lang} />;
  if (data.state === "not-found") return null;
  return <IndiaUnavailable state={data.state} lang={lang} path="/tours" />;
}
