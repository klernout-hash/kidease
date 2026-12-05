import { Suspense, useEffect, useMemo, useState } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { Link, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { DaycareCard } from "@/components/daycare-card";
import { EmptyState } from "@/components/empty-state";
import { FirstRunExample } from "@/components/first-run";
import { ListingStatusBadge } from "@/components/listing-status-badge";
import { PipelineBadge } from "@/components/pipeline-badge";
import { SavedTrack } from "@/components/saved-track";
import { ShortlistCompareTable } from "@/components/shortlist-compare";
import { TrustSignals } from "@/components/trust-badge";
import { Button } from "@/components/ui/button";
import { MultiApplyPanel } from "@/components/multi-apply-sheet";
import { mirrorOfflineSaved, readOfflineSaved, type OfflineSaved } from "@/lib/offline-shortlist";
import { parseTrackStatus, type TrackStatus } from "@/lib/parent-tracker";
import { leaveShortlistShare } from "@/lib/server/parent-tracker";
import { MAX_SHORTLIST_COMPARE, toggleCompareSelection } from "@/lib/shortlist";
import { useAppStore } from "@/lib/store";
import type { Booking, DaycareCard as Card, TourRequest } from "@/lib/types";
import { parentListingFeesVisible, parentListingMonthlyFee } from "@/lib/public-fees";
import { parentDeskPath } from "@/lib/desk-nav";
import { useCopy } from "@/lib/use-copy";
import { useRuntimeSwitches } from "@/lib/use-runtime-switches";
import { RuntimePaused } from "@/components/runtime-paused";
import { useStoreChannel, useStoreShell } from "@/lib/use-native-shell";
import { StoreMapFallback } from "@/components/store-map-fallback";
import { useParentPlusAccess } from "@/lib/use-parent-plus";

const MapView = lazyNamed(() => import("@/components/map-view"), "MapView");

const SAVED_EAGER_CARDS = 4;

function InvitePartnerLink() {
  const { t } = useCopy();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <Button asChild variant="ghost" className="mt-2 min-h-11">
      <Link to={parentDeskPath(pathname)} search={{ tab: "family" }} hash="invite-partner" data-ke="saved-invite-partner">
        {t("shareShortlist")}
      </Link>
    </Button>
  );
}

export function ParentShortlist({
  items: rawItems,
  ready,
  located,
  tours,
  bookings,
  compareMax = MAX_SHORTLIST_COMPARE,
  shared = false,
  onTrack,
  onLeave,
}: {
  items: Array<Card & { distanceKm: number }>;
  ready: boolean;
  located: boolean;
  tours: TourRequest[];
  bookings: Booking[];
  /** Free is 5. Parent Plus is 10. */
  compareMax?: number;
  shared?: boolean;
  onTrack?: (id: string, next: { trackStatus: TrackStatus; callNote: string; tourNote: string }) => void;
  onLeave?: () => void;
}) {
  const items = useMemo(() => (Array.isArray(rawItems)
    ? rawItems.map((item) => ({ ...item, fromPrice: parentListingMonthlyFee(item) ?? 0 }))
    : []), [rawItems]);
  const { t, locale } = useCopy();
  const publicMap = useRuntimeSwitches().publicMap;
  const feesOn = parentListingFeesVisible();
  const storeChannel = useStoreChannel();
  const storeShell = useStoreShell();
  const { plusOpen } = useParentPlusAccess();
  const leadKey = storeShell ? "shortlistLeadApp" : plusOpen ? "shortlistLeadOpen" : "shortlistLead";
  const origin = useAppStore((s) => s.origin);
  const radiusKm = useAppStore((s) => s.radiusKm);
  const [picked, setPicked] = useState<string[]>([]);
  const [offline, setOffline] = useState<OfflineSaved[]>([]);
  const [mapOn, setMapOn] = useState(false);
  const visible = ready ? items : items.slice(0, SAVED_EAGER_CARDS);
  const compared = useMemo(() => items.filter((item) => picked.includes(item.id)).slice(0, compareMax), [compareMax, items, picked]);
  const distances = useMemo(() => Object.fromEntries(items.map((item) => [item.id, item.distanceKm])), [items]);

  useEffect(() => {
    if (items.length) {
      void mirrorOfflineSaved(items.map((item) => ({ id: item.id, name: item.name, city: item.city, slug: item.slug })));
      return;
    }
    void readOfflineSaved().then(setOffline).catch(() => undefined);
  }, [items]);

  if (!items.length && offline.length) {
    const note =
      locale === "fr"
        ? "Enregistré sur cet appareil. Reconnectez-vous pour actualiser."
        : "Saved on this device. Connect again to refresh.";
    return (
      <div className="mx-auto mt-6 w-full max-w-[1120px]">
        <h2 className="font-display text-2xl" data-tour="parent-saved">{t("saved")}</h2>
        <ul className="mt-4 w-full space-y-2">
          {offline.map((row) => (
            <li key={row.id}>
              <Link to="/daycare/$slug" params={{ slug: row.slug }} className="block min-h-11 rounded-xl bg-surface px-4 py-3 ring-1 ring-border">
                <span className="block font-medium text-fg">{row.name}</span>
                {row.city ? <span className="block text-sm text-muted">{row.city}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">{note}</p>
        {!shared ? <InvitePartnerLink /> : null}
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="mx-auto mt-6 w-full max-w-[1120px]">
        <h2 className="font-display text-2xl" data-tour="parent-saved">{t("saved")}</h2>
        <div className="mt-4 w-full">
          <EmptyState title={t("noSaved")} body={t(leadKey)} action={t("emptyFindCare")} actionTo="/search" extra={<FirstRunExample id="parent-saved" />} />
          {!shared ? <InvitePartnerLink /> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="ke-saved-root mt-6" data-ke="saved-root">
      <div data-ke="saved-head">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl" data-tour="parent-saved">{t("saved")}</h2>
          <Button
            type="button"
            variant="secondary"
            aria-pressed={mapOn}
            data-ke="saved-map-toggle"
            onClick={() => setMapOn((on) => !on)}
          >
            {mapOn ? t("savedList") : t("savedMap")}
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted">{t(leadKey)}</p>
        {shared ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="text-sm text-fg" data-ke="shortlist-shared">
              {t("shareShortlistShared")}
            </p>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void leaveShortlistShare()
                  .then(() => onLeave?.())
                  .catch(() => toast.error(t("trackSaveFailed")));
              }}
            >
              {t("shareShortlistLeave")}
            </Button>
          </div>
        ) : (
          <InvitePartnerLink />
        )}
        <p className="mt-2 text-sm text-muted">
          {t("shortlistCompareLead")}{" "}
          {picked.length ? (
            <span className="font-medium text-fg">
              {t("compare")} · {picked.length}/{compareMax}
            </span>
          ) : null}
        </p>
        {picked.length >= compareMax ? <p className="mt-1 text-xs text-subtle">{t("shortlistCompareMax")}</p> : null}
        {picked.length === 1 ? <p className="mt-1 text-xs text-subtle">{t("shortlistNeedTwo")}</p> : null}
        {picked.length ? (
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => setPicked([])}>
            {t("clearCompare")}
          </Button>
        ) : null}
      </div>

      <ShortlistCompareTable
        items={compared}
        distancesKm={distances}
        located={located}
        onRemove={(id) => setPicked((cur) => cur.filter((x) => x !== id))}
      />

      <div data-ke="saved-request">
        <MultiApplyPanel centres={visible} returnTo="/parent?tab=saved" />
      </div>

      <div data-ke="saved-list" className="space-y-6">
      {mapOn && !publicMap ? (
        <RuntimePaused id="publicMap" compact onContinue={() => setMapOn(false)} continueLabel={locale === "fr" ? "Voir la liste" : "Show the list"} />
      ) : mapOn ? (
        <div className="h-[min(72dvh,36rem)] min-h-[18rem] overflow-hidden rounded-[14px] shadow-card ring-1 ring-border">
          {storeChannel === "huawei" ? (
            <StoreMapFallback />
          ) : (
          <Suspense fallback={<div className="ke-skel size-full" aria-hidden="true" />}>
            <MapView
              itemsOnly
              items={visible}
              origin={
                located && Number.isFinite(origin.lat)
                  ? { lat: origin.lat, lng: origin.lng }
                  : { lat: visible[0]?.lat ?? origin.lat, lng: visible[0]?.lng ?? origin.lng }
              }
              radiusKm={radiusKm}
              onSelect={() => undefined}
              onFallback={() => setMapOn(false)}
            />
          </Suspense>
          )}
        </div>
      ) : (
      <div className="ke-saved-grid" data-ke="saved-grid">
        {visible.map((item) => {
          const on = picked.includes(item.id);
          const atCap = !on && picked.length >= compareMax;
          return (
            <div key={item.id} className="min-w-0 space-y-2">
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 overflow-hidden">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={on}
                    disabled={atCap}
                    onChange={() => setPicked((cur) => toggleCompareSelection(cur, item.id, compareMax))}
                  />
                  <span>{t("addToCompare")}</span>
                </label>
                {item.live || (item.claimStatus && item.claimStatus !== "unclaimed") ? (
                  <ListingStatusBadge claimStatus={item.claimStatus} live={item.live} />
                ) : null}
                <PipelineBadge
                  tourStatus={tours.find((tour) => tour.daycareId === item.id)?.status}
                  bookingStatus={bookings.find((b) => b.daycareId === item.id)?.status ?? null}
                />
                <TrustSignals item={item} surface="parent" compact />
              </div>
              <DaycareCard item={item} showDistance={located} presentation="visual" showFees={feesOn} />
              <SavedTrack
                daycareId={item.id}
                status={parseTrackStatus(item.trackStatus)}
                callNote={item.callNote ?? ""}
                tourNote={item.tourNote ?? ""}
                onChange={(next) => onTrack?.(item.id, next)}
              />
            </div>
          );
        })}
      </div>
      )}
      </div>
    </div>
  );
}
