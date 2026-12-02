import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { formatStamp } from "@/lib/family-time";
import { confirmAction } from "@/lib/success-confirm";
import { Link } from "@tanstack/react-router";
import { AdminLicenseActions } from "@/components/admin-trust";
import { ListingStatusBadge } from "@/components/listing-status-badge";
import { Button } from "@/components/ui/button";
import { ds } from "@/lib/docusign-copy";
import {
  reviewCardLayout,
  reviewClaimKind,
  reviewDecisionFacts,
  trustDetailRow,
  type ReviewCardMode,
  type ReviewFactTone,
} from "@/lib/admin-review-card";
import { ADMIN_CENTRE_STAT_COPY, type AdminCentreListStat } from "@/lib/admin-stat-filter";
import { licenseDocHref, openPrivateDocHref, postPrivateDocForm } from "@/lib/private-docs";
import { isPrivateDocTooBig } from "@/lib/upload-limits";
import { UploadLimitHint } from "@/components/upload-limit-hint";
import { useReauthPrompt, withReauth } from "@/components/reauth-dialog";
import { signedPdfPath } from "@/lib/docusign-packs";
import { approvalHealthSummary, canOfferApprove, licenceFileMissingCopy, type ApprovalHealth } from "@/lib/approve-live";
import { listingStatusFromClaim } from "@/lib/listing-status";
import type { AdminCentreRow, Decision } from "@/lib/server/admin-centres";
import {
  HIDDEN_REVIEW_ADMIN_LABEL,
  isHiddenReviewFault,
  REMOVED_FROM_MASTER_ADMIN_LABEL,
  REMOVED_FROM_MASTER_FAULT,
} from "@/lib/listing-visibility";
import type { AdminContractRow, AdminPackRow } from "@/lib/server/contracts";
import type { LicenseReviewAction } from "@/lib/server/trust";
import { trustBadgesFor, type TrustListing } from "@/lib/trust";
import { useCopy } from "@/lib/use-copy";
import { ViewAsButton } from "@/components/view-as-button";
import { cn, displayCentreName } from "@/lib/utils";
import { queueStorefrontSrc } from "@/lib/queue-photo";
import { LISTING_PLACEHOLDER } from "@/lib/listing-photo";
import { HealthChecklist, HealthRing } from "@/components/profile-health-card";
import { compareHealth, profileHealth, type ProfileHealth } from "@/lib/profile-health";
import { ADMIN_QUEUE_PAGE, usePagedList } from "@/lib/use-paged-list";

const FACT_TONE: Record<ReviewFactTone, string> = {
  ready: "font-medium text-fg",
  missing: "text-muted",
  attention: "font-medium text-danger",
};

function formatWhen(value: string | null | undefined) {
  if (!value) return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  return formatStamp(at);
}

function DetailTable({ rows }: { rows: { label: string; value: string; extra?: ReactNode }[] }) {
  if (!rows.length) return null;
  return (
    <dl className="overflow-hidden rounded-lg bg-bg ring-1 ring-border">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-1 gap-0.5 border-t border-border px-2.5 py-1.5 first:border-t-0 sm:grid-cols-[8.5rem_1fr] sm:items-baseline sm:gap-3">
          <dt className="text-sm text-muted">{row.label}</dt>
          <dd className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm text-fg">
            <span>{row.value}</span>
            {row.extra}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function LicenceAttachControl({
  daycareId,
  hasFile,
  disabled,
  boxed,
  onAttached,
}: {
  daycareId: string;
  hasFile: boolean;
  disabled: boolean;
  boxed: boolean;
  onAttached: () => void;
}) {
  const { t } = useCopy();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const reauth = useReauthPrompt();

  return (
    <>
      <label className={cn("block px-2.5 py-2 text-sm", boxed && "border-t border-border")}>
        <span className="font-medium text-fg">{hasFile ? "Replace licence document" : "Attach licence document"}</span>
        <input
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary"
          disabled={disabled || saving}
          data-ke="admin-licence-upload"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file || saving) return;
            if (isPrivateDocTooBig(file.size)) {
              const message = t("uploadDocTooBig");
              setError(message);
              toast.error(message);
              return;
            }
            setError(null);
            setSaving(true);
            void withReauth(() => postPrivateDocForm(licenseDocHref(daycareId), {}, file), reauth.prompt)
              .then(() => {
                confirmAction(t, "licenceAttached");
                onAttached();
              })
              .catch((err) => {
                const message = err instanceof Error ? err.message : t("uploadDocTooBig");
                setError(message);
                toast.error(message);
              })
              .finally(() => setSaving(false));
          }}
        />
        <UploadLimitHint hint={saving ? "Saving licence document…" : t("uploadDocHint")} error={error} />
      </label>
      {reauth.dialog}
    </>
  );
}

function ReviewDocuments({
  centre,
  locked,
  onAttached,
  onStraighten,
}: {
  centre: AdminCentreRow;
  locked: boolean;
  onAttached?: () => void;
  onStraighten?: (daycareId: string) => Promise<{ polished: number; keptOriginal: number; skipped: number }>;
}) {
  const [attached, setAttached] = useState(false);
  useEffect(() => {
    setAttached(false);
  }, [centre.daycareId, centre.licensePhoto]);
  const hasFile = Boolean((centre.licensePhoto || "").trim()) || attached;
  const licenceMissing = licenceFileMissingCopy({
    licenseNumber: centre.licenseNumber,
    daycareId: centre.daycareId,
    storefrontPresent: Boolean(centre.storefrontPhoto),
  });
  const bare = !hasFile && !centre.storefrontPhoto;
  const upload = (
    <LicenceAttachControl
      daycareId={centre.daycareId}
      hasFile={hasFile}
      disabled={locked}
      boxed={!bare}
      onAttached={() => {
        setAttached(true);
        onAttached?.();
      }}
    />
  );
  return (
    <div className={bare ? "space-y-2" : "overflow-hidden rounded-lg bg-bg ring-1 ring-border"}>
      {bare ? (
        <p className="ke-empty text-start">
          {licenceFileMissingCopy({
            licenseNumber: centre.licenseNumber,
            daycareId: centre.daycareId,
          })}
        </p>
      ) : hasFile ? (
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between px-3 text-start text-sm font-medium text-primary hover:bg-surface"
          onClick={() => openPrivateDocHref(licenseDocHref(centre.daycareId))}
        >
          View licence document
        </button>
      ) : (
        <p className="px-2.5 py-2 text-sm text-muted">{licenceMissing}</p>
      )}
      {upload}
      {bare ? null : centre.storefrontPhoto ? (
        <figure className="border-t border-border p-2">
          <img
            src={queueStorefrontSrc(centre.storefrontPhoto)}
            alt={`Storefront for ${centre.name}`}
            className="h-16 w-full max-w-[12rem] rounded-md object-cover ring-1 ring-border"
            onError={(event) => {
              const img = event.currentTarget;
              if (img.getAttribute("data-fallback") === "1") return;
              img.setAttribute("data-fallback", "1");
              img.src = LISTING_PLACEHOLDER;
            }}
          />
          <figcaption className="mt-1 text-[11px] text-subtle">Storefront</figcaption>
        </figure>
      ) : (
        <p className="border-t border-border px-2.5 py-2 text-sm text-muted">No storefront photo uploaded yet.</p>
      )}
      <StraightenListingPhoto
        daycareId={centre.daycareId}
        storefront={centre.storefrontPhoto}
        disabled={locked}
        onStraighten={onStraighten}
      />
    </div>
  );
}

function StraightenListingPhoto({
  daycareId,
  storefront,
  disabled,
  onStraighten,
}: {
  daycareId: string;
  storefront: string | null;
  disabled: boolean;
  onStraighten?: (daycareId: string) => Promise<{ polished: number; keptOriginal: number; skipped: number }>;
}) {
  const { t } = useCopy();
  const [busy, setBusy] = useState(false);
  if (!onStraighten || !storefront?.startsWith("data:image/")) return null;
  return (
    <div className="border-t border-border px-2.5 py-2" data-ke="admin-straighten-photo">
      <Button
        type="button"
        variant="secondary"
        className="h-11 w-full sm:w-auto"
        disabled={disabled || busy}
        onClick={() => {
          setBusy(true);
          void onStraighten(daycareId)
            .then((res) => {
              if (res.polished > 0) {
                confirmAction(t, "photoStraightened", {
                  title:
                    res.polished === 1
                      ? t("successPhotoStraightened")
                      : `Straightened ${res.polished} listing photos.`,
                });
              } else if (res.keptOriginal > 0) {
                toast.message("Photo kept as uploaded. Straighten did not produce a better frame.");
              } else {
                toast.message("No centre-uploaded listing photo to straighten.");
              }
            })
            .catch((err) => {
              toast.error(err instanceof Error ? err.message : "Could not straighten that photo.");
            })
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "Straightening…" : "Straighten photo"}
      </Button>
    </div>
  );
}

function SectionLabel({ children }: { children: string }) {
  return <h4 className="text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">{children}</h4>;
}

export function AdminReviewNotice({
  title,
  body,
  tone = "neutral",
  marker,
}: {
  title: string;
  body: string;
  tone?: "neutral" | "danger";
  marker: "empty" | "error";
}) {
  return (
    <div
      className="ke-panel px-4 py-5 text-center"
      data-ke={marker === "empty" ? "admin-review-empty" : "admin-review-error"}
      role={tone === "danger" ? "alert" : undefined}
    >
      <p className="font-display text-lg tracking-tight">{title}</p>
      <p className={cn("mx-auto mt-1 max-w-sm text-sm leading-5", tone === "danger" ? "text-danger" : "text-muted")}>{body}</p>
    </div>
  );
}

export function ApprovalHealthNotice({ health }: { health: ApprovalHealth }) {
  const summary = approvalHealthSummary(health);
  return (
    <div
      className={cn(
        "rounded-xl px-3 py-2.5 ring-1",
        health.ok ? "bg-soft text-fg ring-primary/20" : "bg-surface text-fg ring-danger/30",
      )}
      data-ke="approval-health"
      data-ke-approval-ok={health.ok ? "yes" : "no"}
      role={health.ok ? "status" : "alert"}
    >
      <p className="font-display text-base tracking-tight">{summary.title}</p>
      <p className={cn("mt-0.5 text-sm leading-5", health.ok ? "text-fg" : "text-danger")}>{summary.body}</p>
      <ul className="mt-1.5 space-y-0.5 text-sm">
        {health.checks.map((check) => (
          <li key={check.id} data-ke-approval-check={check.id} data-ke-check-ok={check.ok ? "yes" : "no"}>
            <span className={check.ok ? "text-ok" : "font-medium text-danger"}>{check.ok ? "Passed" : "Failed"}</span>
            <span className="text-muted"> · {check.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AdminReviewLoading() {
  return (
    <div className="space-y-2" data-ke="admin-review-loading" aria-busy="true">
      {[0, 1].map((row) => (
        <div key={row} className="ke-panel px-3 py-2.5">
          <div className="h-5 w-44 animate-pulse rounded-md bg-surface-2" />
          <div className="mt-2 h-3.5 w-32 animate-pulse rounded-md bg-surface-2" />
          <div className="mt-3 grid grid-cols-3 gap-3 border-y border-border py-2">
            <div className="h-8 animate-pulse rounded-md bg-surface-2" />
            <div className="h-8 animate-pulse rounded-md bg-surface-2" />
            <div className="h-8 animate-pulse rounded-md bg-surface-2" />
          </div>
          <div className="mt-4 h-11 w-full animate-pulse rounded-full bg-surface-2 sm:w-40" />
        </div>
      ))}
      <p className="sr-only">Loading daycares waiting for review</p>
    </div>
  );
}

/** Photo strip: up to 4 photos, Airbnb style, with the count on the last tile. */
function ReviewPhotoStrip({ centre }: { centre: AdminCentreRow }) {
  const thumbs = centre.photoThumbs?.length ? centre.photoThumbs : centre.storefrontPhoto ? [centre.storefrontPhoto] : [];
  const count = centre.photoCount ?? thumbs.length;
  if (!thumbs.length) {
    return (
      <div className="flex h-28 items-center justify-center rounded-xl bg-danger/5 text-sm font-medium text-danger ring-1 ring-danger/30" data-ke="review-photo-strip" data-ke-photo-count="0">
        No photos yet
      </div>
    );
  }
  const rest = Math.max(0, count - thumbs.length);
  return (
    <div
      className={cn("grid h-36 gap-1 overflow-hidden rounded-xl sm:h-44", thumbs.length === 1 ? "grid-cols-1" : "grid-cols-[2fr_1fr]")}
      data-ke="review-photo-strip"
      data-ke-photo-count={count}
    >
      <img src={queueStorefrontSrc(thumbs[0])} alt={`${centre.name}, photo 1`} className="h-full w-full object-cover" loading="lazy" />
      {thumbs.length > 1 ? (
        <div className="grid grid-rows-2 gap-1">
          <img src={queueStorefrontSrc(thumbs[1])} alt={`${centre.name}, photo 2`} className="h-full w-full object-cover" loading="lazy" />
          <div className="relative">
            {thumbs[2] ? (
              <img src={queueStorefrontSrc(thumbs[2])} alt={`${centre.name}, photo 3`} className="h-full w-full object-cover" loading="lazy" />
            ) : (
              <div className="h-full w-full bg-surface-2" />
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-medium text-white">
              {rest > 0 ? `+${rest} · ${count} photos` : `${count} photos`}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The score card face: ring, band, green/red checklist, and what still blocks Approve. */
function ReviewHealthSnapshot({ centre, health }: { centre: AdminCentreRow; health: ProfileHealth }) {
  return (
    <div className="mt-3 space-y-3" data-ke="admin-review-health">
      <ReviewPhotoStrip centre={centre} />
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <HealthChecklist health={health} locale="en" />
        </div>
        <HealthRing health={health} locale="en" />
      </div>
      {health.blockers.length ? (
        <p className="rounded-lg bg-danger/5 px-3 py-2 text-sm text-danger ring-1 ring-danger/30" data-ke="approve-blockers" role="status">
          Approve opens when: {health.blockers.map((b) => b.en.toLowerCase()).join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

export function AdminReviewCard({
  centre,
  packs,
  busy,
  onDecide,
  onLicense,
  onLicenceUploaded,
  onStraighten,
  onUnmerge,
  onRestoreHiddenReview,
  onMergeHiddenReview,
  mode = "decision",
}: {
  centre: AdminCentreRow;
  packs?: AdminPackRow[];
  busy: string | null;
  onDecide: (id: string, decision: Decision) => void;
  onLicense: (id: string, action: LicenseReviewAction) => void;
  onLicenceUploaded?: () => void;
  onStraighten?: (daycareId: string) => Promise<{ polished: number; keptOriginal: number; skipped: number }>;
  onUnmerge?: (daycareId: string) => void;
  onRestoreHiddenReview?: (daycareId: string) => void;
  onMergeHiddenReview?: (daycareId: string) => void;
  mode?: ReviewCardMode;
}) {
  const { t, locale } = useCopy();
  const layout = reviewCardLayout(mode);
  const kind = reviewClaimKind(centre);
  const facts = reviewDecisionFacts(centre);
  const status = listingStatusFromClaim(centre.claimStatus, {
    live: centre.live,
    claimedAt: centre.claimedAt,
  });
  const locked = busy !== null;
  const health = centre.health ?? profileHealth({});
  const place = [centre.city, centre.province].filter(Boolean).join(", ");
  const contactName = centre.providerName?.trim() || "No contact name";
  const email = centre.providerEmail || centre.contactEmail || "";
  const submitted = formatWhen(centre.submittedAt);
  const reviewed = formatWhen(centre.reviewedAt);
  const documentsOnFace = layout.face.includes("documents");
  const licenceToolsOnFace = layout.face.includes("licence-tools");
  const trustRows = trustBadgesFor(centre as TrustListing, "admin").map((badge) =>
    trustDetailRow(badge.id, t(badge.labelKey)),
  );
  const contractRows = (packs || []).map((pack) => {
    const label = pack.packKind === "enrolment_pack" ? ds(locale, "packEnrolment") : ds(locale, "packAgreement");
    const value = pack.status === "none" ? ds(locale, "statusNone") : pack.status;
    const extra =
      pack.hasSignedPdf && pack.contractId ? (
        <a className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={signedPdfPath(pack.contractId)}>
          PDF
        </a>
      ) : null;
    return { label, value, extra };
  });

  return (
    <article
      className="ke-panel rounded-2xl px-3 py-3 shadow-card sm:px-4"
      data-ke="admin-review-card"
      data-ke-health-band={health.band}
      data-ke-review-mode={mode}
      data-ke-claim-kind={kind.id}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-lg leading-tight tracking-tight">{displayCentreName(centre.name)}</h3>
          <p className="mt-0.5 text-sm text-muted">{place || "Location not on file"}</p>
          {centre.fraudFlags?.length ? (
            <p
              className="mt-1 inline-flex flex-wrap items-center gap-1 rounded-full bg-danger/10 px-3 py-1 text-xs font-medium text-danger ring-1 ring-danger/30"
              data-ke="admin-claim-fraud"
            >
              Spam or fraud flag
              {centre.fraudFlags[0]?.score != null ? ` · score ${centre.fraudFlags[0].score}` : ""}
              {centre.fraudFlags[0]?.reasons ? ` · ${centre.fraudFlags[0].reasons.replace(/_/g, " ")}` : ""}
              {centre.fraudFlags.length > 1 ? ` · +${centre.fraudFlags.length - 1} more` : ""}
            </p>
          ) : null}
          {centre.addonLine ? (
            <p className="mt-1 text-sm text-fg" data-ke="admin-centre-addons">
              {centre.addonLine}
            </p>
          ) : null}
        </div>
        <div className="max-w-[45%] shrink-0 break-words pt-1 text-right">
          <p className="text-xs font-medium tracking-wide text-primary">{kind.label}</p>
          {status !== "waiting" ? (
            <div className="mt-2">
              <ListingStatusBadge claimStatus={centre.claimStatus} live={centre.live} claimedAt={centre.claimedAt} />
            </div>
          ) : null}
          {centre.mergedInto ? (
            <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-warn" data-ke="merged-into">
              Merged into {centre.mergedIntoName || "another listing"}
            </p>
          ) : isHiddenReviewFault(centre.importFault) ? (
            <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-warn" data-ke="hidden-review">
              {HIDDEN_REVIEW_ADMIN_LABEL}
            </p>
          ) : centre.importFault === REMOVED_FROM_MASTER_FAULT ? (
            <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-warn" data-ke="removed-from-master">
              {REMOVED_FROM_MASTER_ADMIN_LABEL}
            </p>
          ) : centre.importFault ? (
            <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-warn" data-ke="import-fault">
              Name not recoverable
            </p>
          ) : centre.isTest ? (
            <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-warn">QA test</p>
          ) : null}
        </div>
      </header>

      <p className="mt-2 text-sm leading-5">
        <span className="font-medium">{contactName}</span>
        <span className="text-muted"> · </span>
        {email ? (
          <a href={`mailto:${email}`} className="text-primary underline-offset-4 hover:underline">
            {email}
          </a>
        ) : (
          <span className="text-muted">No email on file</span>
        )}
      </p>
      {centre.providerUserId ? (
        <div className="mt-2">
          <ViewAsButton userId={centre.providerUserId} />
        </div>
      ) : null}
      {submitted ? <p className="mt-1 text-xs text-subtle">Submitted {submitted}</p> : null}

      {centre.mergedInto || centre.importFault ? null : <ReviewHealthSnapshot centre={centre} health={health} />}

      <dl className="mt-3 grid grid-cols-1 divide-y divide-border border-y border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0" data-ke="admin-review-facts">
        {facts.map((fact) => (
          <div key={fact.id} className="py-1.5 sm:px-3 sm:first:pl-0 sm:last:pr-0">
            <dt className="text-[10px] font-medium uppercase tracking-[0.14em] text-subtle">{fact.label}</dt>
            <dd className={cn("mt-0.5 text-sm", FACT_TONE[fact.tone])} data-ke-fact={fact.id}>
              {fact.status}
            </dd>
          </div>
        ))}
      </dl>

      {documentsOnFace ? (
        <div className="mt-3" data-ke="admin-review-documents">
          <SectionLabel>Files</SectionLabel>
          <div className="mt-2">
            <ReviewDocuments centre={centre} locked={locked} onAttached={onLicenceUploaded} onStraighten={onStraighten} />
          </div>
        </div>
      ) : null}

      {licenceToolsOnFace ? (
        <div className="mt-3">
          <SectionLabel>Registry</SectionLabel>
          <div className="mt-2">
            <AdminLicenseActions
              item={centre}
              busy={locked}
              showSignals={false}
              onReview={(action) => onLicense(centre.daycareId, action)}
            />
          </div>
        </div>
      ) : null}

      <div className="mt-3" data-ke="admin-review-actions">
        <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-subtle">Decision</p>
        {centre.mergedInto ? (
          <div className="mt-1.5">
            <Button
              variant="secondary"
              className="w-full sm:w-auto sm:min-w-36"
              disabled={locked || !onUnmerge}
              onClick={() => onUnmerge?.(centre.daycareId)}
            >
              Un-merge
            </Button>
          </div>
        ) : isHiddenReviewFault(centre.importFault) ? (
          <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <Button
              variant="secondary"
              className="w-full sm:w-auto sm:min-w-36"
              disabled={locked || !onRestoreHiddenReview}
              onClick={() => onRestoreHiddenReview?.(centre.daycareId)}
            >
              Restore
            </Button>
            <Button
              variant="secondary"
              className="w-full sm:w-auto sm:min-w-36"
              disabled={locked || !onMergeHiddenReview || !centre.reviewOf}
              onClick={() => onMergeHiddenReview?.(centre.daycareId)}
            >
              Merge
            </Button>
          </div>
        ) : centre.importFault ? (
          <p className="mt-1.5 text-sm text-muted">Hidden from search until a real centre name is on file.</p>
        ) : (
        <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center" role="group" aria-label={`Decision for ${centre.name}`}>
          {canOfferApprove(status) ? (
            <Button
              type="button"
              className="w-full sm:w-auto sm:min-w-36"
              disabled={locked || !health.minimumMet}
              title={health.minimumMet ? undefined : health.blockers.map((b) => b.en).join(". ")}
              data-ke="approve-button"
              data-ke-approve-mode={health.ready ? "ready" : health.minimumMet ? "override" : "blocked"}
              onClick={() => {
                if (!health.ready && !window.confirm(`${centre.name} is at ${health.score}%. Approve anyway?`)) return;
                onDecide(centre.daycareId, "approve");
              }}
            >
              {health.ready ? "Approve" : "Approve anyway"}
            </Button>
          ) : (
            <p className="text-sm font-medium text-primary" data-ke="approve-closed">
              Live: approval is closed
            </p>
          )}
          <Button
            variant="secondary"
            className="w-full sm:w-auto sm:min-w-36"
            disabled={locked || status === "declined"}
            onClick={() => onDecide(centre.daycareId, "waiting")}
          >
            {status === "waiting" ? "Keep waiting" : "Waiting"}
          </Button>
          <Button
            variant="secondary"
            className="w-full sm:w-auto sm:min-w-36"
            disabled={locked || status === "declined"}
            onClick={() => onDecide(centre.daycareId, "needs_docs")}
          >
            Needs a document
          </Button>
          <Button
            variant={status === "declined" ? "danger" : "secondary"}
            className={cn("w-full sm:ml-auto sm:w-auto sm:min-w-28", status === "declined" ? "" : "text-danger")}
            disabled={locked || status === "declined"}
            onClick={() => onDecide(centre.daycareId, "decline")}
          >
            Decline
          </Button>
        </div>
        )}
      </div>

      <details className="mt-3 border-t border-border pt-1" data-ke="admin-review-more">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm marker:content-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
          <span className="font-medium">Details</span>
          <span className="text-subtle">Files, trust, and contracts</span>
        </summary>
        <div className="space-y-3 pb-1 pt-2">
          {centre.address || centre.phone || reviewed ? (
            <div className="space-y-1 text-sm leading-6 text-muted">
              {centre.address ? <p>{centre.address}</p> : null}
              {centre.phone ? <p>{centre.phone}</p> : null}
              {reviewed ? (
                <p className="text-xs text-subtle">
                  Reviewed {reviewed}
                  {centre.reviewNote ? ` · ${centre.reviewNote}` : ""}
                </p>
              ) : null}
            </div>
          ) : null}
          {documentsOnFace ? null : (
            <div>
              <SectionLabel>Files</SectionLabel>
              <div className="mt-2">
                <ReviewDocuments centre={centre} locked={locked} onAttached={onLicenceUploaded} onStraighten={onStraighten} />
              </div>
            </div>
          )}
          <div data-ke="admin-review-trust">
            <SectionLabel>Trust</SectionLabel>
            <div className="mt-2">
              <DetailTable rows={trustRows} />
            </div>
          </div>
          <div data-ke="admin-review-contracts">
            <SectionLabel>Contracts</SectionLabel>
            <div className="mt-2">
              {contractRows.length ? (
                <DetailTable rows={contractRows} />
              ) : (
                <p className="text-sm text-muted">No contract packs on this centre.</p>
              )}
            </div>
          </div>
          {licenceToolsOnFace ? null : (
            <div>
              <SectionLabel>Registry</SectionLabel>
              <div className="mt-2">
                <AdminLicenseActions
                  item={centre}
                  busy={locked}
                  showSignals={false}
                  onReview={(action) => onLicense(centre.daycareId, action)}
                />
              </div>
            </div>
          )}
          <p>
            <Link
              to="/daycare/$slug"
              params={{ slug: centre.slug }}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              View listing
            </Link>
          </p>
        </div>
      </details>
    </article>
  );
}

export function AdminCentreStatList({
  stat,
  rows,
  unavailable,
  loading,
  error,
  contracts,
  busy,
  onDecide,
  onLicense,
  onLicenceUploaded,
  onStraighten,
  onUnmerge,
  onRestoreHiddenReview,
  onMergeHiddenReview,
}: {
  stat: AdminCentreListStat;
  rows: AdminCentreRow[];
  unavailable: boolean;
  loading?: boolean;
  error: string | null;
  contracts: AdminContractRow[];
  busy: string | null;
  onDecide: (id: string, decision: Decision) => void;
  onLicense: (id: string, action: LicenseReviewAction) => void;
  onLicenceUploaded?: () => void;
  onStraighten?: (daycareId: string) => Promise<{ polished: number; keptOriginal: number; skipped: number }>;
  onUnmerge?: (daycareId: string) => void;
  onRestoreHiddenReview?: (daycareId: string) => void;
  onMergeHiddenReview?: (daycareId: string) => void;
}) {
  const copy = ADMIN_CENTRE_STAT_COPY[stat];
  const [band, setBand] = useState<"all" | ProfileHealth["band"]>("all");
  const scored = rows.map((row) => ({ row, health: row.health ?? profileHealth({}) }));
  const bandCount = (b: ProfileHealth["band"]) => scored.filter((item) => item.health.band === b).length;
  const shown =
    stat === "waiting"
      ? scored
          .filter((item) => band === "all" || item.health.band === band)
          .sort((a, b) => compareHealth(a.health, b.health))
          .map((item) => item.row)
      : rows;
  const statPage = usePagedList(shown, ADMIN_QUEUE_PAGE, `${stat}:${band}`);
  const countLabel = loading || unavailable
    ? "—"
    : rows.length === 0
      ? copy.caughtUp || "None"
      : stat === "waiting"
        ? `${rows.length} daycare${rows.length === 1 ? "" : "s"}`
        : `${rows.length} to review`;

  return (
    <section className="mt-6" data-ke="admin-stat-list" data-ke-stat-list={stat}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">{copy.eyebrow}</p>
          <h2 className="mt-1 font-display text-xl tracking-tight">{copy.title}</h2>
          {stat === "waiting" ? (
            <p className="mt-1.5 text-sm leading-5 text-muted">
              Daycares in this queue are waiting for a decision. Read the licence, screening, and photos, then approve, keep waiting, or decline.
            </p>
          ) : null}
        </div>
        <p className="text-sm tabular-nums text-muted">{countLabel}</p>
      </div>
      {stat === "waiting" && !loading && !unavailable && rows.length ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by profile health" data-ke="health-filter">
          {(
            [
              ["all", `All ${rows.length}`],
              ["ready", `Ready ${bandCount("ready")}`],
              ["almost", `Almost ${bandCount("almost")}`],
              ["needs_work", `Needs work ${bandCount("needs_work")}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={band === id}
              onClick={() => setBand(id)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium ring-1 touch-manipulation",
                band === id ? "bg-fg text-bg ring-fg" : "bg-surface text-fg ring-border hover:ring-fg/40",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-3">
        {loading ? (
          <AdminReviewLoading />
        ) : unavailable ? (
          <AdminReviewNotice title="Queue unavailable" body={error || "This list could not be loaded."} tone="danger" marker="error" />
        ) : rows.length === 0 ? (
          <AdminReviewNotice title={copy.caughtUp || "None"} body={copy.empty} marker="empty" />
        ) : shown.length === 0 ? (
          <AdminReviewNotice title="Nothing in this group" body="Pick another filter to see the rest of the queue." marker="empty" />
        ) : (
          <>
          <ul className="space-y-3">
            {statPage.shown.map((centre) => (
              <li key={centre.daycareId}>
                <AdminReviewCard
                  centre={centre}
                  packs={contracts.find((row) => row.daycareId === centre.daycareId)?.packs}
                  busy={busy}
                  onDecide={onDecide}
                  onLicense={onLicense}
                  onLicenceUploaded={onLicenceUploaded}
                  onStraighten={onStraighten}
                  onUnmerge={onUnmerge}
                  onRestoreHiddenReview={onRestoreHiddenReview}
                  onMergeHiddenReview={onMergeHiddenReview}
                />
              </li>
            ))}
          </ul>
          {statPage.more > 0 ? (
            <button
              type="button"
              onClick={statPage.showMore}
              className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ring-1 ring-border hover:ring-fg/40"
              data-ke="admin-queue-more"
            >
              Show {Math.min(ADMIN_QUEUE_PAGE, statPage.more)} more ({statPage.more} left)
            </button>
          ) : null}
          </>
        )}
      </div>
    </section>
  );
}
