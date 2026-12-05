import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { MARKETING_PAGE_SEO, pageSeoHead } from "@/lib/page-seo";

export const Route = createFileRoute("/badges")({
  head: () => pageSeoHead(MARKETING_PAGE_SEO.badges),
  component: lazyRouteComponent(() => import("@/components/badges-page"), "BadgesPage"),
});
