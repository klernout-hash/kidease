import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  LICENCE_COUNTDOWN_DAYS,
  LICENCE_WARN_MONTHS,
  licenceStateLabel,
  type LicenceComplianceCounts,
  type LicenceComplianceReport,
  type LicenceComplianceState,
} from "@/lib/licence-compliance";
import { listLicenceCompliance } from "@/lib/server/licence-compliance";

type Filter = "all" | keyof LicenceComplianceCounts;

const FILTERS: Array<{ id: keyof LicenceComplianceCounts; label: string }> = [
  { id: "revoked", label: "Revoked" },
  { id: "suspended", label: "Suspended" },
  { id: "expired", label: "Expired, not live" },
  { id: "final_days", label: "Expires within 14 days" },
  { id: "due_soon", label: "Expires within 2 months" },
  { id: "no_date", label: "No expiry date (claimed)" },
];

const STATE_CLASS: Record<LicenceComplianceState, string> = {
  revoked: "bg-danger/10 text-danger",
  suspended: "bg-danger/10 text-danger",
  expired: "bg-danger/10 text-danger",
  final_days: "bg-danger/10 text-danger",
  due_soon: "bg-warn/15 text-warn",
  no_date: "bg-surface-2 text-muted",
  ok: "bg-ok/15 text-ok",
};

/**
 * Admin > Trust: centres whose licence on file is expired, suspended, revoked or due within 2 months,
 * and claimed centres with no expiry date. Read only: the rule itself lives in licence-compliance.ts.
 */
export function AdminLicenceCompliance() {
  const [report, setReport] = useState<LicenceComplianceReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let live = true;
    void listLicenceCompliance()
      .then((next) => {
        if (live) setReport(next);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const rows = useMemo(() => {
    const all = report?.rows ?? [];
    return filter === "all" ? all : all.filter((row) => row.state === filter);
  }, [report, filter]);

  const unavailable = failed || report?.available === false;
  const notLive = report ? report.counts.revoked + report.counts.suspended + report.counts.expired : 0;

  return (
    <section data-ke="admin-licence-compliance" aria-labelledby="admin-licence-compliance-title">
      <h2 id="admin-licence-compliance-title" className="font-display text-2xl">
        Licence compliance
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        A listing comes off the public site the day after the licence date on file, and at once when a reviewer marks the licence suspended or revoked.
        The centre is warned on its desk from {LICENCE_WARN_MONTHS} months before, with a daily countdown for the last {LICENCE_COUNTDOWN_DAYS} days. The
        dates are the ones saved on the KidEase listing, not a live provincial record. Parents are never shown an expired label. Claimed centres with no
        expiry date are listed so they can be followed up; they are not removed.
      </p>

      {unavailable ? (
        <p className="mt-4 rounded-xl bg-surface px-4 py-4 text-sm ring-1 ring-border" role="alert" data-ke="admin-licence-compliance-failed">
          This list could not be loaded. No count is shown, so nothing is assumed. Reload the page to try again.
        </p>
      ) : !report ? (
        <p className="mt-4 text-sm text-muted" role="status">
          Loading licence compliance…
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm" data-ke="admin-licence-compliance-coverage">
            <span className="font-semibold tabular-nums">{notLive.toLocaleString("en-CA")}</span> not live today for a licence reason. An expiry date is on file for{" "}
            <span className="font-semibold tabular-nums">{report.datesOnFile.toLocaleString("en-CA")}</span> of{" "}
            <span className="tabular-nums">{report.listings.toLocaleString("en-CA")}</span> listings, so a centre with no date cannot show up as expired.
          </p>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by licence state">
            <button
              type="button"
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
              className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm ring-1 ring-border ${filter === "all" ? "bg-primary text-primary-fg" : "bg-surface"}`}
            >
              All <span className="ml-2 tabular-nums">{report.rows.length}</span>
            </button>
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
                data-ke="admin-licence-filter"
                data-state={item.id}
                className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm ring-1 ring-border ${filter === item.id ? "bg-primary text-primary-fg" : "bg-surface"}`}
              >
                {item.label} <span className="ml-2 tabular-nums">{report.counts[item.id]}</span>
              </button>
            ))}
          </div>
          {report.truncated ? (
            <p className="mt-3 text-sm text-warn" role="status">
              More centres match than this list can show. The first {report.rows.length} are listed, the most serious first.
            </p>
          ) : null}
          <div className="mt-4 overflow-x-auto rounded-xl bg-surface ring-1 ring-border">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="bg-surface-2 text-start text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 text-start font-medium">Centre</th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">Licence no.</th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">State</th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">Expiry on file</th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">Off the site from</th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">In search</th>
                  <th scope="col" className="px-4 py-2 text-start font-medium">Claimed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.length === 0 ? (
                  <tr>
                    <td className="px-4 py-6 text-muted" colSpan={7} data-ke="admin-licence-compliance-empty">
                      {filter === "all" ? "No centre is on this list today." : "No centre is in this state today."}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.id} data-ke="admin-licence-row" data-state={row.state}>
                      <td className="px-4 py-2">
                        <Link to="/daycare/$slug" params={{ slug: row.slug }} className="font-medium text-primary underline-offset-4 hover:underline">
                          {row.name}
                        </Link>
                        <p className="text-xs text-muted">{[row.city, row.province].filter(Boolean).join(", ")}</p>
                      </td>
                      <td className="px-4 py-2 tabular-nums">{row.licenseNumber || "Not on file"}</td>
                      <td className="px-4 py-2">
                        <span className={`inline-block rounded-full px-2.5 py-1 text-xs ${STATE_CLASS[row.state]}`}>{licenceStateLabel(row.state, "en")}</span>
                      </td>
                      <td className="px-4 py-2 tabular-nums">{row.expiry || "None"}</td>
                      <td className="px-4 py-2 tabular-nums">{row.offLiveOn || "—"}</td>
                      <td className="px-4 py-2">{row.live ? "Yes" : "No"}</td>
                      <td className="px-4 py-2">{row.claimed ? "Yes" : "No"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
