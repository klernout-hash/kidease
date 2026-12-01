import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { beforeLoadAdminDesk } from "@/lib/server/admin-route";
import {
  liftListingSuppression,
  listListingSuppressions,
  restoreListingSuppression,
  type SuppressedListingRow,
} from "@/lib/server/listing-suppression";
import { suppressionReasonLabel } from "@/lib/listing-suppression";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/admin-listing-suppressions")({
  beforeLoad: beforeLoadAdminDesk,
  loader: () => listListingSuppressions(),
  head: () => ({
    meta: [
      { title: "Hidden listings · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminListingSuppressionsPage,
});

function AdminListingSuppressionsPage() {
  const initial = Route.useLoaderData();
  const [rows, setRows] = useState<SuppressedListingRow[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hidden = rows.filter((row) => !row.liftedAt).length;

  async function toggle(row: SuppressedListingRow) {
    setBusy(row.listingId);
    setError(null);
    try {
      const lift = !row.liftedAt;
      const result = lift
        ? await liftListingSuppression({ data: { listingId: row.listingId } })
        : await restoreListingSuppression({ data: { listingId: row.listingId } });
      if (!result.ok) throw new Error("not changed");
      setRows((current) =>
        current.map((item) =>
          item.listingId === row.listingId ? { ...item, liftedAt: lift ? new Date().toISOString() : null } : item,
        ),
      );
    } catch {
      setError("Could not update that listing. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Shell>
      <main className="mx-auto w-full min-w-0 max-w-3xl px-4 py-8">
        <h1 className="font-display text-[clamp(1.75rem,4vw,2.25rem)] leading-tight">Hidden listings</h1>
        <p className="mt-3 max-w-prose text-base leading-6">
          These rows are hidden from parents, search, the sitemap and counts. Nothing was deleted. Un-hide a row if the
          official licence list shows it is open and not a duplicate.
        </p>
        <p className="mt-2 text-sm text-muted" data-ke="suppression-count">
          {hidden} hidden · {rows.length - hidden} shown again
        </p>
        {error ? (
          <p className="mt-4 text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        {rows.length === 0 ? (
          <div className="mt-8">
            <p className="text-sm leading-6">No hidden listings.</p>
            <div className="mt-4">
              <Button asChild>
                <Link to="/admin">Back to admin</Link>
              </Button>
            </div>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl bg-surface ring-1 ring-border">
            {rows.map((row) => (
              <li key={row.listingId} className="space-y-1 p-4 text-sm leading-6" data-ke="suppression-row">
                <p className="font-medium">
                  {row.name || row.listingId}
                  {row.city ? ` · ${row.city}` : ""}
                  {row.province ? `, ${row.province}` : ""}
                </p>
                <p data-ke="suppression-reason">{suppressionReasonLabel(row.reason)}</p>
                <p className="break-words text-muted">
                  {row.listingId} · {row.source}
                  {row.note ? ` · ${row.note}` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {row.slug ? (
                    <Button asChild variant="secondary">
                      <Link to="/daycare/$slug" params={{ slug: row.slug }}>
                        Open listing
                      </Link>
                    </Button>
                  ) : null}
                  <Button type="button" disabled={busy === row.listingId} onClick={() => void toggle(row)}>
                    {row.liftedAt ? "Hide again" : "Un-hide"}
                  </Button>
                  {row.liftedAt ? <span className="text-muted">Shown again</span> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </Shell>
  );
}
