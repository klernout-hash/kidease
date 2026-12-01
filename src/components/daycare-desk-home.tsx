import { Link } from "@tanstack/react-router";
import { FoundingMemberBadge } from "@/components/founding-member-badge";
import { listingCompleteness, vacancyUpdatedThisWeek, type CompletenessField } from "@/lib/listing-readiness";
import { isOpenLeadStatus, type LeadRequest } from "@/lib/lead-requests";
import { daycareCapPrompt } from "@/lib/upgrade-prompt";
import { useCopy } from "@/lib/use-copy";
import type { CopyKey } from "@/lib/copy";
import type { Daycare, TourRequest } from "@/lib/types";

const MISSING_KEY: Record<CompletenessField, CopyKey> = {
  fees: "deskMissFees",
  ages: "ages",
  hours: "hours",
  license: "license",
  photo: "deskMissPhotos",
};

/** Daycare landing: replies waiting, listing gaps, and the current plan. */
export function DaycareDeskHome({
  listings,
  leads,
  tours,
  planName,
  paid,
  renewsOn,
  inquiryUsed = 0,
  inquiryCap = null,
  dismissed = false,
  settled = false,
  onDismiss,
  hideListingGaps = false,
}: {
  listings: Daycare[];
  leads: LeadRequest[];
  tours: TourRequest[];
  planName: string;
  paid: boolean;
  renewsOn?: string | null;
  inquiryUsed?: number;
  inquiryCap?: number | null;
  dismissed?: boolean;
  settled?: boolean;
  onDismiss?: () => void;
  hideListingGaps?: boolean;
}) {
  const { t } = useCopy();
  void planName;
  void paid;
  void renewsOn;
  void dismissed;
  void onDismiss;
  const waitingLeads = leads.filter((lead) => isOpenLeadStatus(lead.status));
  const waitingTours = tours.filter((tour) => tour.status === "pending");
  const waiting = waitingLeads.length + waitingTours.length;
  const primary = listings[0];
  const completeness = primary ? listingCompleteness(primary) : null;
  const missing = completeness?.missing ?? [];
  const cap = daycareCapPrompt(inquiryUsed, inquiryCap);
  const capCopy =
    cap === "at"
      ? t("daycareCapHit")
      : cap === "near"
        ? t("daycareCapNear").replace("{used}", String(inquiryUsed)).replace("{cap}", String(inquiryCap ?? ""))
        : null;

  if (hideListingGaps) {
    if (!capCopy && waiting === 0) return null;
    return (
      <div data-ke="daycare-desk" data-settled={settled ? "1" : "0"}>
        {capCopy ? (
          <p className="rounded-xl bg-surface px-4 py-3 text-sm text-fg ring-1 ring-border" data-ke="daycare-cap-prompt">
            {capCopy}
          </p>
        ) : null}
        {waiting > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-3" data-ke="today-enquiries">
            <div>
              <p className="font-semibold">{t("deskHomeEnquiries")}</p>
              <p className="text-sm text-fg">{t("deskHomeWaiting").replace("{n}", String(waiting))}</p>
            </div>
            <Link to="/provider" search={{ desk: "requests" }} className="inline-flex min-h-11 items-center rounded-full bg-surface-2 px-4 text-sm font-semibold">
              {t("deskHomeOpenEnquiries")}
            </Link>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mb-6 space-y-3" data-ke="daycare-desk" data-settled={settled ? "1" : "0"}>
      {capCopy ? (
        <p className="rounded-xl bg-surface px-4 py-3 text-sm text-fg ring-1 ring-border" data-ke="daycare-cap-prompt">
          {capCopy}
        </p>
      ) : null}

      <section className="rounded-[1.4rem] bg-surface px-4 py-3 ring-1 ring-border" data-ke="today-enquiries">
        <h2 className="font-display text-lg font-extrabold">{t("deskHomeEnquiries")}</h2>
        {waiting === 0 ? (
          <p className="mt-1 text-sm text-muted">{t("deskHomeNothingWaiting")}</p>
        ) : (
          <p className="mt-1 text-sm text-fg">{t("deskHomeWaiting").replace("{n}", String(waiting))}</p>
        )}
        <Link to="/provider" search={{ desk: "requests" }} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary">
          {t("deskHomeOpenEnquiries")}
        </Link>
      </section>

      {hideListingGaps ? null : <section className="rounded-xl bg-surface px-4 py-3 ring-1 ring-border">
        <h2 className="font-display text-xl">{t("deskHomeListing")}</h2>
        <FoundingMemberBadge show={primary?.foundingMember} className="mt-2" />
        {primary && vacancyUpdatedThisWeek(primary) ? (
          <p className="mt-2 inline-flex min-h-11 items-center rounded-full bg-primary/10 px-3 text-sm font-semibold text-primary" data-ke="updated-this-week">
            {t("deskUpdatedThisWeek")}
          </p>
        ) : null}
        {!primary ? (
          <p className="mt-1 text-sm text-muted">{t("deskHomeAddCentre")}</p>
        ) : missing.length === 0 ? (
          <p className="mt-1 text-sm text-muted">{t("deskHomeComplete").replace("{name}", primary.name)}</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">{t("deskHomeMissing").replace("{name}", primary.name)}</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-fg">
              {missing.map((field) => (
                <li key={field}>{t(MISSING_KEY[field])}</li>
              ))}
            </ul>
          </>
        )}
        <Link to="/provider" search={{ desk: "listings" }} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary">
          {primary ? t("deskHomeEdit") : t("deskHomeMyListing")}
        </Link>
      </section>}
    </div>
  );
}
