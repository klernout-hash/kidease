import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { MARKETING_PAGE_SEO_FR, pageSeoHead } from "@/lib/page-seo";

export const Route = createFileRoute("/fr/badges")({
  head: () => pageSeoHead(MARKETING_PAGE_SEO_FR.badges),
  component: lazyRouteComponent(() => import("@/components/badges-page"), "BadgesPage"),
});
