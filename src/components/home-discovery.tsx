import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { browseTypeRailItems, FacilityTypeRails } from "@/components/facility-type-rail-list";
import { BROWSE_DAYCARE_TYPES, BROWSE_RAIL_CAP, type BrowseDaycareType } from "@/components/facility-type-rails";
import { ListingRail } from "@/components/listing-rail";
import { EmptyState } from "@/components/empty-state";
import { honestVacancy, homeRailItems, liveLookingOnly } from "@/lib/now-loops";
import { ageGroupRows, closestRows, feeProgramRows, HOME_ROW_CAP, infantCareRows, newOnKidEaseRows, verifiedCentreRows } from "@/lib/home-rows";
import { planRowsOnce, uniqueCentres } from "@/lib/same-centre";
import { localePath } from "@/lib/locale-path";
import { mostSavedRows } from "@/lib/most-saved";
import { getMostSavedIds } from "@/lib/server/most-saved";
import type { DaycareCard as Card } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";

export function HomeDiscovery({
  ready,
  shown,
  publicFeatured,
  placeLabel,
  /** First photo is the phone LCP when no live rail sits above these cards. */
  priorityFirst = false,
  laptopClaim,
  liveOnly,
  hasPublic,
  onShowAll,
  careType,
  onCareType,
  city,
}: {
  ready: boolean;
  shown: Card[];
  publicFeatured: Card[];
  placeLabel?: string;
  priorityFirst?: boolean;
  laptopClaim?: ReactNode;
  liveOnly: boolean;
  hasPublic: boolean;
  onShowAll: () => void;
  careType?: BrowseDaycareType;
  onCareType?: (type?: BrowseDaycareType) => void;
  city?: string;
}) {
  const { t, locale } = useCopy();
  const liveLookingRail = useMemo(
    () => homeRailItems(liveLookingOnly(publicFeatured), { city: placeLabel, label: placeLabel }),
    [placeLabel, publicFeatured],
  );
  // "Most saved by parents" (Kyle, 3 Dec 2026). Asked for after first paint; the row sits
  // near the end of the page, below the fold, so it never moves anything a parent sees.
  const [savedIds, setSavedIds] = useState<string[]>([]);
  useEffect(() => {
    const place = city?.trim() || "";
    if (!ready || place.length < 2) return;
    let live = true;
    getMostSavedIds({ data: place })
      .then((ids) => {
        if (live && Array.isArray(ids)) setSavedIds(ids);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [city, ready]);
  // One row per centre (Kyle, 4 Dec 2026): rows fill in render order and a
  // centre already shown in an earlier row is skipped, so the next one fills
  // its place. Recently viewed sits outside this and keeps its centres.
  const kinds = careType ? [careType] : BROWSE_DAYCARE_TYPES;
  const plan = useMemo(() => {
    const pool = uniqueCentres(shown);
    const open = uniqueCentres(liveLookingRail.filter((row) => honestVacancy(row).kind === "open"));
    let fee: ReturnType<typeof feeProgramRows<Card>> = { kind: "ten", rows: [] };
    const rows = planRowsOnce<Card, string>([
      { key: "availableNow", build: (free) => free(open).slice(0, HOME_ROW_CAP) },
      { key: "closest", build: (free) => closestRows(free(pool)) },
      {
        key: "availableNextMonth",
        build: (free) => free(pool).filter((row) => honestVacancy(row).kind === "open").slice(0, HOME_ROW_CAP),
      },
      {
        key: "fee",
        build: (free) => {
          fee = feeProgramRows(free(pool));
          return fee.rows;
        },
      },
      { key: "infant", build: (free) => infantCareRows(free(pool)) },
      { key: "toddler", build: (free) => ageGroupRows(free(pool), "toddler") },
      { key: "preschool", build: (free) => ageGroupRows(free(pool), "preschool") },
      ...kinds.map((kind) => ({
        key: `type:${kind}`,
        build: (free: (rows: readonly Card[]) => Card[]) => browseTypeRailItems(free(pool), kind, BROWSE_RAIL_CAP, true),
      })),
      { key: "verified", build: (free) => verifiedCentreRows(free(pool)) },
      { key: "new", build: (free) => newOnKidEaseRows(free(pool)) },
      // Last in the plan, so the ids arriving late never move a centre in an earlier row.
      { key: "mostSaved", build: (free) => mostSavedRows(free(pool), savedIds) },
    ]);
    const typeRows: Partial<Record<BrowseDaycareType, Card[]>> = {};
    for (const kind of kinds) typeRows[kind] = rows[`type:${kind}`];
    return { rows, feeKind: fee.kind, typeRows };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveLookingRail, shown, savedIds, kinds.join(",")]);
  const availableNow = plan.rows.availableNow;
  const closest = plan.rows.closest;
  const availableNextMonth = plan.rows.availableNextMonth;
  const feeRow = { kind: plan.feeKind, rows: plan.rows.fee };
  const infantCare = plan.rows.infant;
  const toddlerCare = plan.rows.toddler;
  const preschoolCare = plan.rows.preschool;
  const verifiedCentres = plan.rows.verified;
  const newOnKidEase = plan.rows.new;
  const mostSaved = plan.rows.mostSaved;
  const inCity = city?.trim() ? `&q=${encodeURIComponent(city.trim())}` : "";
  const seeAll = (query: string) => localePath(`/search?${query}${inCity}`, locale);
  if (!ready && shown.length === 0) return <HomeCardSkeleton />;
  if (shown.length === 0) {
    return (
      <div className="mt-6 rounded-xl bg-bg ring-1 ring-border">
        <EmptyState
          title={liveOnly && hasPublic ? t("noLiveResults") : t("noResults")}
          body={liveOnly && hasPublic ? t("noLiveResultsLead") : t("noResultsLead")}
          action={liveOnly && hasPublic ? t("showAll") : t("changeLocation")}
          onAction={liveOnly && hasPublic ? onShowAll : undefined}
          actionTo={liveOnly && hasPublic ? undefined : `${localePath("/", locale)}?change=1`}
          secondary={liveOnly && hasPublic ? t("noLiveResultsClaim") : undefined}
          secondaryTo={liveOnly && hasPublic ? "/claim" : undefined}
        />
        {laptopClaim}
      </div>
    );
  }
  const leadRows = [
    { key: "availableNow", title: t("availableNow"), items: availableNow, href: seeAll("openings=1"), eager: priorityFirst },
    { key: "closest", title: t("homeRowClosest"), items: closest, href: seeAll("sort=distance") },
    { key: "availableNextMonth", title: t("availableNextMonth"), items: availableNextMonth, href: seeAll("openings=1") },
    { key: "fee", title: t(feeRow.kind === "ten" ? "homeRowTenDollar" : "homeRowReducedFees"), items: feeRow.rows, href: seeAll("subsidy=1") },
    { key: "infant", title: t("homeRowInfant"), items: infantCare, href: seeAll("age=infant") },
    { key: "toddler", title: t("homeRowToddler"), items: toddlerCare, href: seeAll("age=toddler") },
    { key: "preschool", title: t("homeRowPreschool"), items: preschoolCare, href: seeAll("age=preschool") },
  ].filter(({ items }) => items.length > 0);
  const trailingRows = [
    { key: "verified", title: t("homeRowVerified"), items: verifiedCentres },
    { key: "mostSaved", title: t("homeRowMostSaved"), items: mostSaved },
    { key: "new", title: t("homeRowNew"), items: newOnKidEase },
  ].filter(({ items }) => items.length > 0);
  const typeKeys = kinds.filter((kind) => plan.typeRows[kind]?.length).map((kind) => `type:${kind}`);
  const renderedKeys = [...leadRows.map(({ key }) => key), ...typeKeys, ...trailingRows.map(({ key }) => key)];
  const claimAfter = renderedKeys[1] ?? renderedKeys[0];
  const claimType = kinds.find((kind) => claimAfter === `type:${kind}`);
  return (
    <>
      {leadRows.map(({ key, title, items, href, eager }) => (
        <Fragment key={key}>
          <ListingRail
            title={title}
            items={items}
            seeAllHref={key === "availableNow" || key === "availableNextMonth" ? undefined : href}
            laptopTitleHref={href}
            eagerThumbs={eager ?? false}
            visual
            showFees={false}
          />
          {key === claimAfter ? laptopClaim : null}
        </Fragment>
      ))}
      <FacilityTypeRails
        items={shown}
        rows={plan.typeRows}
        afterRail={claimType ? { type: claimType, content: laptopClaim } : undefined}
        visual
        showFees={false}
        skipLiveLooking
        menu={!onCareType}
        selected={careType}
        onSelect={onCareType}
        city={city}
        eagerThumbs={priorityFirst && availableNow.length === 0}
      />
      {trailingRows.map(({ key, title, items }) => (
        <Fragment key={key}>
          <ListingRail title={title} items={items} eagerThumbs={false} visual showFees={false} />
          {key === claimAfter ? laptopClaim : null}
        </Fragment>
      ))}
      {claimAfter === undefined ? laptopClaim : null}
    </>
  );
}

function HomeCardSkeleton() {
  return (
    <div className="ke-rail ke-rail--visual mt-6" aria-busy="true">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="ke-rail-card flex-col space-y-2" aria-hidden="true">
          <div className="ke-skel ke-card-photo w-full" />
          <div className="ke-skel h-4 w-3/4" />
          <div className="ke-skel h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
