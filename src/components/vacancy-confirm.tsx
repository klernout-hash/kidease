import { useState } from "react";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { vacancyFreshness, vacancyTimestamp } from "@/lib/listing-readiness";
import { vacancyConfirmPriority } from "@/lib/director-nudges";
import { dedupeConfirmListings } from "@/lib/confirm-listings";
import { refreshVacancy } from "@/lib/server/claims";
import { WaitlistPulseButton } from "@/components/waitlist-pulse-button";
import { useCentreWrite } from "@/lib/use-centre-write";
import { useCopy } from "@/lib/use-copy";
import type { Daycare } from "@/lib/types";
import { intlLocale } from "@/lib/languages";

function formatStamp(iso: string, locale: string) {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(ts);
}

function lastConfirmedLabel(
  item: Pick<Daycare, "lastVacancyUpdatedAt" | "spotsUpdatedAt">,
  t: (key: "vacancyLastConfirmed" | "vacancyNeverConfirmed") => string,
  locale: string,
) {
  const at = vacancyTimestamp(item);
  const state = vacancyFreshness(at);
  if (state.kind === "unknown" || !at) return t("vacancyNeverConfirmed");
  const stamp = formatStamp(at, locale);
  return stamp ? `${t("vacancyLastConfirmed")} ${stamp}` : t("vacancyNeverConfirmed");
}

/**
 * Centre-desk confirm loop. Stamps last_vacancy_updated_at only: never invents
 * open-spot counts. That timestamp is what parent “recently confirmed” filters use.
 */
export function VacancyConfirmLoop({
  listings,
  onConfirmed,
}: {
  listings: Array<Pick<Daycare, "id" | "name" | "nameFr" | "lastVacancyUpdatedAt" | "spotsUpdatedAt">>;
  onConfirmed: () => void | Promise<void>;
}) {
  const { t, locale } = useCopy();
  const canChange = useCentreWrite("vacancy");
  const canNotify = useCentreWrite("waitlist_notify");
  const [busyId, setBusyId] = useState<string | null>(null);

  const unique = dedupeConfirmListings(listings);
  if (!unique.length) return null;
  const ordered = vacancyConfirmPriority(unique);

  return (
    <section className="mb-8 rounded-xl bg-surface p-5 ring-1 ring-border">
      <h2 className="font-display text-2xl">{t("vacancyConfirmTitle")}</h2>
      <p className="mt-1 text-sm text-muted">{t("vacancyRefreshLead")}</p>
      <ul className="mt-4 space-y-3">
        {ordered.map((d) => {
          const name = locale === "fr" && d.nameFr ? d.nameFr : d.name;
          return (
            <li
              key={d.id}
              className="flex w-full min-w-0 flex-col items-stretch gap-3 rounded-lg bg-bg px-4 py-3 ring-1 ring-border sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium">{name}</p>
                <p className="mt-0.5 text-sm text-muted">{lastConfirmedLabel(d, t, locale)}</p>
              </div>
              {canChange || canNotify ? <div className="flex w-full min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                {canChange ? <Button
                  type="button"
                  size="sm"
                  className="w-full whitespace-normal sm:w-auto"
                  disabled={busyId === d.id}
                  onClick={() => {
                    setBusyId(d.id);
                    void refreshVacancy({ data: { daycareId: d.id } })
                      .then(() => {
                        confirmAction(t, "openingsUpdated");
                        return onConfirmed();
                      })
                      .catch((err) => toast.error(err instanceof Error ? err.message : "Error"))
                      .finally(() => setBusyId(null));
                  }}
                >
                  {t("vacancyRefresh")}
                </Button> : null}
                {canNotify ? <WaitlistPulseButton daycareId={d.id} compact onPulsed={onConfirmed} /> : null}
              </div> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
