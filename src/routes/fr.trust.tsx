import { createFileRoute } from "@tanstack/react-router";
import { SecurityPage } from "@/components/security-page";
import { loadSecurityPageFlags } from "@/lib/security-page-loader";

export const Route = createFileRoute("/fr/trust")({
  loader: () => loadSecurityPageFlags(),
  component: FrTrustRoute,
});

function FrTrustRoute() {
  const flags = Route.useLoaderData();
  return <SecurityPage locale="fr" flags={flags} />;
}
