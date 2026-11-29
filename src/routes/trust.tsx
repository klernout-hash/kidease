import { createFileRoute } from "@tanstack/react-router";
import { SecurityPage } from "@/components/security-page";
import { loadSecurityPageFlags } from "@/lib/security-page-loader";
import { useCopy } from "@/lib/use-copy";

export const Route = createFileRoute("/trust")({
  loader: () => loadSecurityPageFlags(),
  component: TrustRoute,
});

function TrustRoute() {
  const { locale } = useCopy();
  const flags = Route.useLoaderData();
  return <SecurityPage locale={locale === "fr" ? "fr" : "en"} flags={flags} />;
}
