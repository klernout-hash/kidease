import { createFileRoute } from "@tanstack/react-router";
import { SecurityPage } from "@/components/security-page";
import { pageSeoHead } from "@/lib/page-seo";
import { loadSecurityPageFlags } from "@/lib/security-page-loader";

export const Route = createFileRoute("/fr/security")({
  loader: () => loadSecurityPageFlags(),
  head: () =>
    pageSeoHead({
      title: "Sécurité · KidEase",
      description: "Comment KidEase traite la connexion et les dossiers d'enfants. KidEase ne revendique aucune certification de sécurité.",
      path: "/fr/security",
    }),
  component: FrSecurityRoute,
});

function FrSecurityRoute() {
  const flags = Route.useLoaderData();
  return <SecurityPage locale="fr" flags={flags} />;
}
