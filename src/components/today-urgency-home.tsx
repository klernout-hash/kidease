import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { respondTourRequest } from "@/lib/server/tours";
import { listInbox } from "@/lib/server/inbox";
import { listProviderScreening } from "@/lib/server/provider-screening";
import type { LeadRequest } from "@/lib/lead-requests";
import { SetupProgress } from "@/components/listing-readiness-coach";
import {
  buildTodayRows,
  collectActionRequired,
  listingNeedsCompleteness,
  formatSlaCountdown,
  todayEmptyTruth,
  type TodayHref,
  type TodayRow,
  type TodayTone,
} from "@/lib/today-urgency";
import { listingVerifiedCoach } from "@/lib/listing-verified";
import { DailyCareDesk } from "@/components/daily-care-desk";
import { KidEaseApprovalStrip } from "@/components/kidease-approval";
import { publicApprovalEligible } from "@/lib/approve-live";
import { ProviderAttention } from "@/components/attention-list";
import { certExpiryDue } from "@/lib/cert-expiry";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useCopy } from "@/lib/use-copy";
import type { CopyKey } from "@/lib/copy";
import type { Conversation, Daycare, TourRequest } from "@/lib/types";
import { intlLocale } from "@/lib/languages";

const TONE_DOT: Record<TodayTone, string> = {
  navy: "bg-primary",
  ok: "bg-ok",
  danger: "bg-danger",
};

const ACTION_DETAIL: Record<string, CopyKey> = {
  verified: "todayActionVerified",
  licence: "todayActionLicence",
  listing: "todayActionListing",
  screening: "todayActionScreening",
  unread: "todayUnread",
};

function TodayLink({
  href,
  className,
  children,
}: {
  href: TodayHref;
  className?: string;
  children: React.ReactNode;
}) {
  if (href.to === "/inbox/$id") {
    return (
      <Link to="/inbox/$id" params={href.params} search={href.search} className={className}>
        {children}
      </Link>
    );
  }
  if (href.to === "/inbox") {
    return (
      <Link to="/inbox" search={href.search} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <Link to="/provider" search={href.search} className={className}>
      {children}
    </Link>
  );
}

function slaLabel(row: TodayRow, t: (key: CopyKey) => string) {
  const sla = formatSlaCountdown(row.slaRemainingMs ?? null);
  if (sla.overdue) return t("todaySlaOverdue");
  if (row.slaRemainingMs == null) return t("todaySlaUnknown");
  if (sla.hours >= 1) return t("todaySlaHours").replace("{n}", String(sla.hours));
  return t("todaySlaMinutes").replace("{n}", String(Math.max(1, sla.minutes)));
}

function emptyUntilLabel(iso: string | null, locale: string, t: (key: CopyKey) => string) {
  if (!iso) return t("todayAllSetSoon");
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return t("todayAllSetSoon");
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(ts);
}

export function TodayUrgencyHome({
  listings,
  tours,
  leads,
  onChanged,
  onOpenDesk,
  quietSetup = false,
  owner = false,
}: {
  listings: Daycare[];
  tours: TourRequest[];
  leads: LeadRequest[];
  onChanged: () => void;
  onOpenDesk: (desk: "listings" | "tours" | "licence" | "screening" | "requests") => void;
  quietSetup?: boolean;
  /** Screening records are owner-only on the server. Only a confirmed owner asks for them. */
  owner?: boolean;
}) {
  const { t, locale } = useCopy();
  const { user } = useCurrentUserState();
  const [threads, setThreads] = useState<Conversation[]>([]);
  const [screening, setScreening] = useState<Array<{
    daycareId: string;
    daycareName: string;
    screeningOnFile: boolean;
    people: Array<{ name: string; docs: Array<{ id: string | null; status: string; expiresOn: string | null }> }>;
  }>>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [declineFor, setDeclineFor] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");

  useEffect(() => {
    void listInbox({ data: { view: "centre" } })
      .then(setThreads)
      .catch(() => setThreads([]));
    // Staff (and an account whose role is not known yet) never call the owner-only
    // screening read: it answered 403 on the staff desk while the session loaded.
    if (!owner) {
      setScreening([]);
      return;
    }
    void listProviderScreening()
      .then((payload) =>
        setScreening(
          payload.centres.map((centre) => ({
            daycareId: centre.daycareId,
            daycareName: centre.daycareName,
            screeningOnFile: centre.screeningOnFile,
            people: centre.people.map((person) => ({
              name: person.name,
              docs: person.docs.map((doc) => ({ id: doc.id, status: doc.status, expiresOn: doc.expiresOn })),
            })),
          })),
        ),
      )
      .catch(() => setScreening([]));
  }, [listings.length, tours.length, owner]);

  const coachListings = useMemo(
    () =>
      listings.map((listing) => ({
        ...listing,
        screeningOnFile:
          listing.screeningOnFile ||
          screening.some((centre) => centre.daycareId === listing.id && centre.screeningOnFile),
      })),
    [listings, screening],
  );
  const rows = useMemo(
    () =>
      buildTodayRows({
        tours,
        threads,
        listings,
        screening,
        fallbackName: t("parentLabel"),
      }),
    [tours, threads, listings, screening, t],
  );
  const opsRows = useMemo(() => rows.filter((row) => row.kind !== "action"), [rows]);
  const actionRequired = useMemo(
    () =>
      collectActionRequired({ listings: coachListings, screening }).length > 0 ||
      coachListings.some((listing) => !listingVerifiedCoach(listing).verified),
    [coachListings, screening],
  );
  const empty = useMemo(
    () => (actionRequired ? null : todayEmptyTruth({ rows: opsRows, tours, leads })),
    [actionRequired, opsRows, tours, leads],
  );
  const emptyHref = empty?.href;
  const emptyDesk = emptyHref?.to === "/provider" ? emptyHref.search.desk : null;
  const firstTourId = opsRows.find((row) => row.kind === "tour_request" && row.tourId)?.tourId;

  async function decide(tourId: string, status: "accepted" | "declined") {
    if (status === "declined" && declineReason.trim().length < 2) {
      setDeclineFor(tourId);
      toast.error(t("tourDeclineNeedReason"));
      return;
    }
    setBusy(`${tourId}:${status}`);
    try {
      await respondTourRequest({
        data: { tourId, status, note: status === "declined" ? declineReason.trim() : undefined },
      });
      confirmAction(t, status === "accepted" ? "tourAccepted" : "tourDeclined");
      setDeclineFor(null);
      setDeclineReason("");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("tourRespondFailed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-6" data-tour="provider-attendance">
      {user?.id ? (
        <ProviderAttention
          asRows={quietSetup}
          userId={user.id}
          requests={[
            ...leads
              .filter((lead) => lead.status === "requested" || lead.status === "received")
              .map((lead) => ({
                id: lead.id,
                daycareId: lead.daycareId,
                title: lead.parentName || lead.daycareName,
                status: lead.status,
              })),
            ...tours
              .filter((tour) => tour.status === "pending")
              .map((tour) => ({
                id: tour.id,
                daycareId: tour.daycareId,
                title: tour.parentName || tour.daycareName,
                status: "pending",
              })),
          ]}
          documents={screening
            .filter((centre) => centre.people.some((person) => person.docs.some((doc) => doc.status === "missing")))
            .map((centre) => ({
              id: centre.daycareId,
              daycareId: centre.daycareId,
              title: centre.daycareName,
              status: "missing",
            }))}
          certs={screening.flatMap((centre) =>
            centre.people.flatMap((person) =>
              person.docs
                .filter((doc) => doc.expiresOn && certExpiryDue(doc.expiresOn))
                .map((doc) => ({
                  id: doc.id || `${centre.daycareId}:${person.name}`,
                  daycareId: centre.daycareId,
                  title: person.name || centre.daycareName,
                  expiresAt: doc.expiresOn as string,
                })),
            ),
          )}
          listings={listings.filter(listingNeedsCompleteness).map((listing) => ({
            id: listing.id,
            name: listing.name,
            open: true,
          }))}
        />
      ) : null}
      {quietSetup ? null : (
      <div>
        <h2 className="font-display text-2xl" data-tour="provider-today">{t("todayHome")}</h2>
        <p className="mt-1 text-sm text-muted">{t("todayHomeLead")}</p>
      </div>
      )}
      {quietSetup ? (
        <details className="py-3" data-ke="finish-listing-progress">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block font-semibold">{locale === "fr" ? "Terminer votre fiche" : "Finish your listing"}</span>
              <span className="mt-1 inline-flex rounded-full bg-[#fff1d6] px-2 py-0.5 text-xs font-semibold text-[#9a6400]">{locale === "fr" ? "Étape" : "Action"}</span>
            </span>
            <span className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#1A3790] px-4 text-sm font-semibold text-white">{locale === "fr" ? "Terminer" : "Finish"}</span>
          </summary>
          <div className="mt-3">
            <SetupProgress listings={coachListings} />
          </div>
        </details>
      ) : (
        <SetupProgress listings={coachListings} />
      )}
      {coachListings.filter((listing) => publicApprovalEligible(listing)).map((listing) => (
        <div key={listing.id}>
          <p className="font-medium">{listing.name}</p>
          <KidEaseApprovalStrip eligible audience="daycare" />
        </div>
      ))}
      {quietSetup ? (
        opsRows.length ? (
          <ul className="divide-y divide-border">
            {opsRows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{row.title}</p>
                  <p className="text-sm text-muted">{row.detail}</p>
                </div>
                <Button size="sm" variant="secondary" asChild>
                  <TodayLink href={row.href}>{t("todayOpenItem")}</TodayLink>
                </Button>
              </li>
            ))}
          </ul>
        ) : null
      ) : empty ? (
        <div className="rounded-xl bg-surface px-5 py-8 ring-1 ring-border">
          <p className="font-medium">
            {t("todayAllSet").replace("{when}", emptyUntilLabel(empty.untilLabel, locale, t))}
          </p>
          <p className="mt-2 text-sm text-muted">{t("todayAllSetLead")}</p>
          <div className="mt-4">
            {emptyDesk ? (
              <Button size="sm" variant="secondary" onClick={() => onOpenDesk(emptyDesk)}>
                {emptyDesk === "requests" ? t("leadInbox") : t("tourTimes")}
              </Button>
            ) : emptyHref ? (
              <Button size="sm" variant="secondary" asChild>
                <TodayLink href={emptyHref}>{t("messages")}</TodayLink>
              </Button>
            ) : null}
          </div>
        </div>
      ) : opsRows.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-card ring-1 ring-border">
          {opsRows.map((row) => (
            <li key={row.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`size-2 shrink-0 rounded-full ${TONE_DOT[row.tone]}`}
                      aria-hidden="true"
                    />
                    <p className="truncate font-medium">{row.title}</p>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {row.kind === "tour_request"
                      ? `${row.detail} · ${slaLabel(row, t)}`
                      : row.kind === "confirmed_tour"
                        ? `${t("todayConfirmed")} · ${row.detail}`
                        : t(ACTION_DETAIL[row.detail] ?? "todayActionListing")}
                  </p>
                </div>
                {row.kind === "tour_request" && row.tourId ? (
                  <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
                    {declineFor === row.tourId ? (
                      <textarea
                        rows={2}
                        placeholder={t("tourDeclineReason")}
                        className="w-full min-w-[16rem] rounded-md border border-border bg-bg px-3 py-2 text-sm"
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                      />
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant={row.tourId === firstTourId ? "primary" : "secondary"}
                        disabled={busy !== null}
                        onClick={() => void decide(row.tourId!, "accepted")}
                      >
                        {busy === `${row.tourId}:accepted` ? t("loading") : t("acceptTour")}
                      </Button>
                      <Button size="sm" variant="secondary" asChild>
                        <TodayLink href={row.href}>{t("todayProposeTime")}</TodayLink>
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => {
                          if (declineFor !== row.tourId) {
                            setDeclineFor(row.tourId!);
                            return;
                          }
                          void decide(row.tourId!, "declined");
                        }}
                      >
                        {busy === `${row.tourId}:declined` ? t("loading") : t("declineTour")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="secondary" asChild>
                    <TodayLink href={row.href}>
                      {row.kind === "unread"
                        ? t("openChat")
                        : row.kind === "confirmed_tour"
                          ? t("openChat")
                          : t("todayOpenItem")}
                    </TodayLink>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {quietSetup ? null : (
      <details className="rounded-xl border border-border bg-surface p-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("dailyCare")}</summary>
        <div className="mt-4">
          <DailyCareDesk role="provider" />
        </div>
      </details>
      )}
    </section>
  );
}
