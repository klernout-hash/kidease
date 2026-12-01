import { Suspense } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { createFileRoute } from "@tanstack/react-router";
import { beforeLoadAdminDesk } from "@/lib/server/admin-route";
import { DeskSkeleton } from "@/components/page-skeleton";

const AdminContractsPage = lazyNamed(() => import("@/components/admin-contracts-page"), "AdminContractsPage");

export const Route = createFileRoute("/admin-contracts")({
  beforeLoad: beforeLoadAdminDesk,
  head: () => ({
    meta: [
      { title: "Admin contracts · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminContractsRoute,
});

function AdminContractsRoute() {
  return (
    <Suspense fallback={<DeskSkeleton />}>
      <AdminContractsPage />
    </Suspense>
  );
}
