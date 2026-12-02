import { useEffect, useState } from "react";
import { intlLocale } from "@/lib/languages";
import type { LicenceDocumentState } from "@/lib/licence-document";
import { getLicenceDocument } from "@/lib/server/licence-document";
import type { Daycare } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";

function longDate(iso: string | null, locale: string): string {
  if (!iso) return "";
  const at = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleDateString(intlLocale(locale), { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/** Loads what KidEase holds for this centre's licence document. Reloads when the desk reloads the listing. */
export function useLicenceDocument(daycare: Daycare): LicenceDocumentState | null {
  const [state, setState] = useState<LicenceDocumentState | null>(null);
  useEffect(() => {
    let live = true;
    void getLicenceDocument({ data: { daycareId: daycare.id } })
      .then((next) => {
        if (live) setState(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // The desk hands down a new listing object after every save or upload.
  }, [daycare]);
  return state;
}

/**
 * Under the licence upload: what KidEase read from the file, greyed out, and where the review stands.
 * The centre cannot type or change this date. The listing changes only after a KidEase reviewer approves.
 */
export function LicenceDocumentStatus({ daycare }: { daycare: Daycare }) {
  const { t, locale } = useCopy();
  const state = useLicenceDocument(daycare);
  if (!state?.uploadAvailable) return null;
  const latest = state.latest;
  const dateId = `licence-doc-date-${daycare.id}`;
  return (
    <div className="rounded-lg bg-bg p-4 ring-1 ring-border" data-ke="licence-document" data-review={latest?.reviewStatus || "none"}>
      <p className="font-medium">{t("licenceDocTitle")}</p>
      <p className="mt-1 text-sm text-muted">{t("licenceDocLead")}</p>
      {latest ? (
        <div className="mt-3 space-y-2">
          {latest.expiresOn ? (
            <label htmlFor={dateId} className="block text-sm">
              {latest.reviewStatus === "approved" ? t("trustLicenseExpiry") : t("licenceDocReadDate")}
              <input
                id={dateId}
                type="text"
                readOnly
                disabled
                aria-readonly="true"
                value={longDate(latest.expiresOn, locale)}
                className="mt-1 h-11 w-full cursor-not-allowed rounded-md border border-border bg-surface-2 px-3 text-muted"
                data-ke="licence-document-date"
              />
            </label>
          ) : latest.reviewStatus === "pending" ? (
            <p className="text-sm" data-ke="licence-document-no-date">
              {t("licenceDocNoDate")}
            </p>
          ) : null}
          <p className="text-sm text-muted" role="status" data-ke="licence-document-status">
            {latest.reviewStatus === "approved"
              ? t("licenceDocApproved")
              : latest.reviewStatus === "rejected"
                ? t("licenceDocRejected").replace("{reason}", latest.reviewReason || "")
                : t("licenceDocPending")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
