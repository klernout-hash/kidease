import { createFileRoute, notFound } from "@tanstack/react-router";
import { IndiaHome, IndiaUnavailable } from "@/components/india-screens";
import { indiaLanguageParam } from "@/lib/india/surface";
import { loadIndiaHome } from "@/lib/server/india";

/**
 * India surface: the list of verified centres in the pilot city.
 * With the India switch closed (every deployment today) the loader answers
 * "not-found" before any session or database read, and this is the normal 404.
 */
export const Route = createFileRoute("/in")({
  validateSearch: (search: Record<string, unknown>): { hl?: "kn" } =>
    indiaLanguageParam(search.hl) ? { hl: "kn" } : {},
  loader: async () => {
    const data = await loadIndiaHome();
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
  if (data.state === "ok") return <IndiaHome data={data} lang={lang} />;
  if (data.state === "not-found") return null;
  return <IndiaUnavailable state={data.state} lang={lang} path="/" />;
}
