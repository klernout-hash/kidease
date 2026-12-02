import { Suspense } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { createFileRoute } from "@tanstack/react-router";
import { beforeLoadAdminDesk } from "@/lib/server/admin-route";
import { DeskSkeleton } from "@/components/page-skeleton";

const GhlLeadDeskPage = lazyNamed(() => import("@/components/admin-ghl-leads-page"), "GhlLeadDeskPage");

export const Route = createFileRoute("/admin-ghl-leads")({
  beforeLoad: beforeLoadAdminDesk,
  head: () => ({
    meta: [
      { title: "Signup check · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: GhlLeadRoute,
});

function GhlLeadRoute() {
  return (
    <Suspense fallback={<DeskSkeleton />}>
      <GhlLeadDeskPage />
    </Suspense>
  );
}
