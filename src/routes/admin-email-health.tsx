import { Suspense } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { createFileRoute } from "@tanstack/react-router";
import { beforeLoadAdminDesk } from "@/lib/server/admin-route";
import { DeskSkeleton } from "@/components/page-skeleton";

const EmailHealthPage = lazyNamed(() => import("@/components/admin-email-health-page"), "EmailHealthPage");

export const Route = createFileRoute("/admin-email-health")({
  beforeLoad: beforeLoadAdminDesk,
  head: () => ({
    meta: [
      { title: "Email health · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: EmailHealthRoute,
});

function EmailHealthRoute() {
  return (
    <Suspense fallback={<DeskSkeleton />}>
      <EmailHealthPage />
    </Suspense>
  );
}
