import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { LicenceDocumentUpload } from "@/components/licence-document-upload";
import { TrustSignals } from "@/components/trust-badge";
import { Field } from "@/components/provider-listing-forms";
import { getLicenceDocument } from "@/lib/server/licence-document";
import { attestStaffScreening, saveLicenseFields } from "@/lib/server/trust";
import { claimVerificationState, formatAttestedOn, isHonestLicenseMatch } from "@/lib/trust";
import { licenseRecordUrl, officialLicenceNumber } from "@/lib/licensing";
import { adminLicenceFact, approvalScreeningFact, publicApprovalEligible } from "@/lib/approve-live";
import { KidEaseApprovalStrip } from "@/components/kidease-approval";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";
import type { LicenceDocumentState } from "@/lib/licence-document";
import type { Daycare } from "@/lib/types";
import type { CopyKey } from "@/lib/copy";

function claimCopy(d: Daycare): { label: CopyKey; tip: CopyKey } {
  const state = claimVerificationState(d);
  if (state === "verified") return { label: "trustClaimVerified", tip: "trustClaimVerifiedTip" };
  if (state === "declined") return { label: "trustClaimDeclined", tip: "trustClaimDeclinedTip" };
  if (state === "unclaimed") return { label: "trustClaimUnclaimed", tip: "trustClaimUnclaimedTip" };
  return { label: "trustClaimReview", tip: "trustClaimReviewTip" };
}

export function ProviderTrustChecklist({ daycare, onSaved }: { daycare: Daycare; onSaved: () => void }) {
  const { t, locale } = useCopy();
  const serverRev = `${daycare.id}|${daycare.licenseNumber ?? ""}|${daycare.licenseExpiry ?? ""}|${daycare.firstAidExpiry ?? ""}|${daycare.licensedCapacity ?? ""}`;
  const [appliedRev, setAppliedRev] = useState(serverRev);
  const [licenseNumber, setLicenseNumber] = useState(daycare.licenseNumber ?? "");
  const [licenseExpiry, setLicenseExpiry] = useState(daycare.licenseExpiry ?? "");
  const [firstAidExpiry, setFirstAidExpiry] = useState(daycare.firstAidExpiry ?? "");
  const [capacity, setCapacity] = useState(daycare.licensedCapacity ? String(daycare.licensedCapacity) : "");
  if (appliedRev !== serverRev) {
    setAppliedRev(serverRev);
    setLicenseNumber(daycare.licenseNumber ?? "");
    setLicenseExpiry(daycare.licenseExpiry ?? "");
    setFirstAidExpiry(daycare.firstAidExpiry ?? "");
    setCapacity(daycare.licensedCapacity ? String(daycare.licensedCapacity) : "");
  }
  const [busy, setBusy] = useState<string | null>(null);
  // The expiry date comes from the uploaded licence document. Until this answers, the date field stays as it was.
  const [licenceDoc, setLicenceDoc] = useState<LicenceDocumentState | null>(null);
  useEffect(() => {
    let live = true;
    void getLicenceDocument({ data: { daycareId: daycare.id } })
      .then((next) => {
        if (live) setLicenceDoc(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [daycare.id, daycare.licenseExpiry]);
  const dateLocked = licenceDoc?.uploadAvailable === true;
  const attested = Boolean(daycare.staffScreeningAttested);
  const claim = claimCopy(daycare);
  const licence = adminLicenceFact(daycare);
  const licenceNumber = officialLicenceNumber(daycare.licenseNumber, daycare.id);
  const licenceHref = licenseRecordUrl(daycare.province, daycare.name, licenceNumber, locale === "fr" ? "fr" : "en");
  const screening = approvalScreeningFact(daycare);
  const screeningLabel =
    screening.id === "on_file" ? t("trustScreeningOnFile") : screening.id === "attested" ? t("trustStaffAttested") : t("trustStaffNone");
  const licenceTip =
    licence.tone === "attention"
      ? licence.status
      : isHonestLicenseMatch(daycare)
        ? t("trustLicensedMatchedTip")
        : licenceNumber
          ? t("licenceOnFile")
          : t("trustLicenseUnverifiedTip");

  return (
    <div className="space-y-5" data-ke="provider-trust">
      <KidEaseApprovalStrip eligible={publicApprovalEligible(daycare)} audience="daycare" />
      <TrustSignals item={daycare} surface="provider" />
      <ol className="space-y-4">
        <li className="rounded-lg bg-bg p-4 ring-1 ring-border">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">1 · {t("trustChecklistClaim")}</p>
          <p className="mt-1 font-medium">{t(claim.label)}</p>
          <p className="mt-1 text-sm text-muted">{t(claim.tip)}</p>
        </li>
        <li id="listing-health-license" className="rounded-lg bg-bg p-4 ring-1 ring-border">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">2 · {t("trustChecklistLicense")}</p>
          <p className="mt-1 font-medium" data-ke="provider-licence-status">
            {licenceNumber ? `${t("licenceOnFile")} · ${licenceNumber}` : t("trustLicenseUnverified")}
          </p>
          <p className="mt-1 text-sm text-muted">{licenceTip}</p>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy("license");
              void saveLicenseFields({
                data: {
                  daycareId: daycare.id,
                  licenseNumber,
                  licenseExpiry,
                  firstAidExpiry,
                  licensedCapacity: Number(capacity) || 0,
                },
              })
                .then(() => {
                  confirmAction(t, "editsSaved");
                  onSaved();
                })
                .catch((err) => toast.error(err instanceof Error ? err.message : t("saveChanges")))
                .finally(() => setBusy(null));
            }}
          >
            <Field label={t("licenceNo")} value={licenseNumber} onChange={setLicenseNumber} />
            <label className="text-sm">
              {t("trustLicenseExpiry")}
              <input
                type="date"
                className={
                  dateLocked
                    ? "mt-1 h-11 w-full cursor-not-allowed rounded-md border border-border bg-surface-2 px-3 text-muted"
                    : "mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                }
                value={licenseExpiry}
                onChange={(e) => setLicenseExpiry(e.target.value)}
                disabled={dateLocked}
                aria-describedby={dateLocked ? `licence-date-locked-${daycare.id}` : undefined}
                data-ke="provider-licence-expiry"
                data-locked={dateLocked ? "1" : "0"}
              />
              {dateLocked ? (
                <span id={`licence-date-locked-${daycare.id}`} className="mt-1 block text-xs text-muted" data-ke="provider-licence-expiry-locked">
                  {t("licenceDocLocked")}
                </span>
              ) : null}
            </label>
            <label className="text-sm">
              {t("trustFirstAidExpiry")}
              <input
                type="date"
                className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                value={firstAidExpiry}
                onChange={(e) => setFirstAidExpiry(e.target.value)}
              />
            </label>
            <label id="listing-health-capacity" className="text-sm">
              {t("trustCapacity")}
              <input
                type="number"
                min={0}
                className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3 tabular-nums"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </label>
            {!daycare.licensedCapacity ? (
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  size="sm"
                  data-ke="set-capacity"
                  onClick={() => document.getElementById("listing-health-capacity")?.querySelector("input")?.focus()}
                >
                  {locale === "fr" ? "Indiquer la capacité" : "Set capacity"}
                </Button>
              </div>
            ) : null}
            <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={busy !== null}>
                {t("saveChanges")}
              </Button>
              {licenceHref ? (
                <a
                  href={licenceHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline"
                >
                  {t("viewLicenceRecord")}
                </a>
              ) : null}
            </div>
          </form>
          {licenceDoc?.uploadAvailable ? (
            <LicenceDocumentUpload daycareId={daycare.id} state={licenceDoc} onChanged={setLicenceDoc} />
          ) : null}
        </li>
        <li className="rounded-lg bg-bg p-4 ring-1 ring-border">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">3 · {t("trustChecklistStaff")}</p>
          <p className="mt-1 font-medium" data-ke="provider-screening-status">{screeningLabel}</p>
          <h3 className="mt-1 font-medium">{t("trustAttestTitle")}</h3>
          <p className="mt-1 text-sm text-muted">{t("trustAttestLead")}</p>
          {attested ? (
            <p className="mt-3 rounded-md bg-surface px-3 py-2 text-sm">
              {t("trustAttestDone")}
              {daycare.staffScreeningAttestedAt
                ? ` · ${t("trustAttestDate")} ${formatAttestedOn(daycare.staffScreeningAttestedAt, intlLocale(locale))}`
                : ""}
            </p>
          ) : (
            <Button
              className="mt-3"
              size="sm"
              disabled={busy !== null}
              onClick={() => {
                setBusy("attest");
                void attestStaffScreening({ data: { daycareId: daycare.id } })
                  .then(() => {
                    confirmAction(t, "stepCompleted");
                    onSaved();
                  })
                  .catch((err) => toast.error(err instanceof Error ? err.message : t("trustAttestCta")))
                  .finally(() => setBusy(null));
              }}
            >
              {t("trustAttestCta")}
            </Button>
          )}
          <p className="mt-3 text-sm">
            <Link
              to="/provider"
              search={{ desk: "screening" }}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {t("screeningDesk")}
            </Link>
            {": "}
            {t("screeningDeskHint")}
          </p>
        </li>
      </ol>
    </div>
  );
}
