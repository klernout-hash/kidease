import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AdminDemoWorkspacePage } from "@/components/admin-demo-workspace-page";
import { Shell } from "@/components/shell";
import { beforeLoadAdminDesk } from "@/lib/server/admin-route";
import {
  loadDemoWorkspacePage,
  markDemoWorkspaceAccount,
  rebuildDemoWorkspaceData,
} from "@/lib/server/demo-workspace";
import { useCopy } from "@/lib/use-copy";

export const Route = createFileRoute("/admin/demo")({
  beforeLoad: beforeLoadAdminDesk,
  loader: () => loadDemoWorkspacePage(),
  head: () => ({
    meta: [
      { title: "Demo workspace · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: DemoWorkspaceRoute,
});

function DemoWorkspaceRoute() {
  const page = Route.useLoaderData();
  const router = useRouter();
  const { t } = useCopy();
  return (
    <Shell>
      <main className="ke-admin-wrap mx-auto w-full min-w-0 max-w-3xl px-4 py-8">
        <h1 className="font-display text-[clamp(1.75rem,4vw,2.25rem)]">{t("adminNavDemo")}</h1>
        <p className="mt-2 max-w-prose text-sm leading-6 text-muted">{t("adminDemoLead")}</p>
        <div className="mt-8">
          <AdminDemoWorkspacePage
            page={page}
            t={t}
            onMark={async (email, on) => {
              const r = await markDemoWorkspaceAccount({ data: { email, on } });
              if (r.ok) await router.invalidate();
              return r;
            }}
            onRebuild={async (action) => {
              const r = await rebuildDemoWorkspaceData({ data: { action } });
              if (r.ok) await router.invalidate();
              return r;
            }}
          />
        </div>
      </main>
    </Shell>
  );
}
