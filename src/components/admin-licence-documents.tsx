import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { AdminLicenceDocument } from "@/lib/licence-document";
import { listLicenceDocumentsToReview, reviewLicenceDocument } from "@/lib/server/licence-document";

/**
 * Admin > Trust: licence documents waiting for review.
 * The date KidEase read from the file is only a suggestion. The reviewer opens the file,
 * checks or corrects the date, and approves. Approval is the only thing that puts a
 * date on the listing, so a centre cannot give itself a later one.
 */
export function AdminLicenceDocuments() {
  const [rows, setRows] = useState<AdminLicenceDocument[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = () =>
    listLicenceDocumentsToReview()
      .then((next) => {
        setRows(next);
        setFailed(false);
      })
      .catch(() => setFailed(true));

  useEffect(() => {
    void load();
  }, []);

  const decide = (row: AdminLicenceDocument, decision: "approved" | "rejected") => {
    setBusy(row.id);
    void reviewLicenceDocument({
      data: {
        documentId: row.id,
        decision,
        expiresOn: decision === "approved" ? (dates[row.id] ?? row.expiresOn ?? "") : null,
        reason: reasons[row.id] || "",
      },
    })
      .then((result) => {
        toast.success(
          result.status !== "approved"
            ? "Rejected. The centre sees your reason."
            : result.badge
              ? `Approved. Expiry date on the listing: ${result.expiresOn}. Parents now see Licence verified.`
              : `Approved. Expiry date on the listing: ${result.expiresOn}.`,
        );
        return load();
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "That did not save."))
      .finally(() => setBusy(null));
  };

  return (
    <section data-ke="admin-licence-documents" aria-labelledby="admin-licence-documents-title">
      <h2 id="admin-licence-documents-title" className="font-display text-2xl">
        Licence documents to review
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        A centre uploads its licence and cannot type the expiry date. KidEase reads a date from a photo when it can. Open the file, check the date
        against the document, correct it if needed, then approve. The listing takes the date only when you approve. A listing that is off the site
        for an expired licence returns once the approved date is current. For a claimed centre with a current date, approving also shows
        Licence verified to parents. A centre still waiting on its claim gets that badge when the claim is approved.
      </p>
      {failed ? (
        <p className="mt-4 rounded-xl bg-surface px-4 py-4 text-sm ring-1 ring-border" role="alert">
          This list could not be loaded. Reload the page to try again.
        </p>
      ) : !rows ? (
        <p className="mt-4 text-sm text-muted" role="status">
          Loading licence documents…
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-4 rounded-xl bg-surface px-4 py-4 text-sm text-muted ring-1 ring-border" data-ke="admin-licence-documents-empty">
          No licence document is waiting for review.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-xl bg-surface p-4 ring-1 ring-border" data-ke="admin-licence-document" data-daycare={row.daycareId}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{row.centreName}</p>
                  <p className="text-sm text-muted">{[row.city, row.province].filter(Boolean).join(", ")}</p>
                </div>
                <a
                  href={`/api/centre-documents/${row.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4"
                  data-ke="admin-licence-document-open"
                >
                  Open the file{row.filename ? ` (${row.filename})` : ""}
                </a>
              </div>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted">Date KidEase read from the file</dt>
                  <dd className="tabular-nums" data-ke="admin-licence-document-read">{row.expiresOn || "Not read. Enter it from the file."}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Expiry date on the listing now</dt>
                  <dd className="tabular-nums">{row.expiryOnFile || "None"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Licence status now</dt>
                  <dd>{row.licenseStatus || "unverified"}</dd>
                </div>
              </dl>
              <div className="mt-3 grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
                <label className="text-sm">
                  Expiry date printed on the licence
                  <input
                    type="date"
                    className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                    value={dates[row.id] ?? row.expiresOn ?? ""}
                    onChange={(event) => setDates((current) => ({ ...current, [row.id]: event.target.value }))}
                    data-ke="admin-licence-document-date"
                  />
                </label>
                <label className="text-sm">
                  Reason, if you reject (the centre sees it)
                  <input
                    type="text"
                    maxLength={500}
                    className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                    value={reasons[row.id] ?? ""}
                    onChange={(event) => setReasons((current) => ({ ...current, [row.id]: event.target.value }))}
                    data-ke="admin-licence-document-reason"
                  />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" className="min-h-11" disabled={busy !== null} onClick={() => decide(row, "approved")} data-ke="admin-licence-document-approve">
                  Approve with this date
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy !== null}
                  onClick={() => decide(row, "rejected")}
                  data-ke="admin-licence-document-reject"
                >
                  Reject
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
