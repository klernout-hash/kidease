import { showLicenceVerifiedBadge } from "@/lib/license-status";
import { Link } from "@tanstack/react-router";
import { Check, Star } from "lucide-react";
import { memo, type ReactNode } from "react";
import type { DaycareCard as Card } from "@/lib/types";
import { isSafeSitemapSlug } from "@/lib/sitemap";
import { explorePhotoSlides, PhotoCarousel } from "@/components/photo-carousel";
import { FoundingMemberBadge } from "@/components/founding-member-badge";
import { SaveListingButton } from "@/components/save-listing-button";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";
import { useRoleChrome } from "@/components/role-chrome";
import { showsParentBrowseActions } from "@/lib/role-access";
import { cn, displayCentreName, displayListingText, money } from "@/lib/utils";
import { isDoorPin } from "@/lib/card-distance";
import { distanceKm as kmBetween } from "@/lib/proximity";
import { useAppStore } from "@/lib/store";
import { useSearchCardOrigin } from "@/components/search-card-context";
import type { CopyKey } from "@/lib/copy";
import { parentDistanceLabel } from "@/lib/distance-label";
import { cardPlaceLine } from "@/lib/home-phone";
import { originIsParentLocation } from "@/lib/presence";
import { honestCardDistance } from "@/lib/plausible-distance";
import { listingAgeChips, parentAgeLabel } from "@/lib/parent-listing";
import { listingAgeRangeText } from "@/lib/listing-ages";
import { standardAgeLabelsForListing } from "@/lib/standard-age-groups";
import { classifyFacilityType, facilityTypeSeoKind } from "@/lib/facility-type";
import { publicLicenseBadge } from "@/lib/license-verify";
import { isCatalogueMatchedBadge, trustBadgesFor, type TrustBadge as TrustBadgeModel } from "@/lib/trust";
import { publicApprovalEligible, publicBrowseClaim } from "@/lib/approve-live";
import {
  cardPhotoLicenseWarning,
  showCardLivePill,
} from "@/lib/card-photo-pills";
import { parentIncompleteLabel } from "@/components/listing-completeness";
import { photoLine, vacancyLine } from "@/components/vacancy-freshness";
import { TrustBadge, TrustSignals } from "@/components/trust-badge";
import { GuestFavoriteBadge } from "@/components/guest-favorite";
import { ProviderBadge } from "@/components/provider-badge";
import { MatchCue, UrgencyCue } from "@/components/rank-cues";
import {
  canShowMatchScore,
  honestVacancy,
  liveLookingGaps,
} from "@/lib/now-loops";
import { MIN_REVIEW_COUNT } from "@/lib/quality";
import { parentRatingShown } from "@/lib/review-reports";
import { listingSubsidy } from "@/lib/fee-program";
import { isOntarioCapMonthly, publicMonthlyFee } from "@/lib/listing-fee";
import { hasCitedListingFee } from "@/lib/cited-fee";
import { SubsidyPill } from "@/components/subsidy-pill";
import { CardMicroPills } from "@/components/card-micro-pills";
import { SponsoredMark } from "@/components/sponsored-mark";
import { VerifiedCheck } from "@/components/verified-check";
import { showVerifiedCheck } from "@/lib/listing-verified";

function whyMatchLine(
  item: Card,
  t: (key: CopyKey) => string,
): string {
  const who: Record<string, CopyKey> = {
    infant: "whySpotsWhoInfant",
    toddler: "whySpotsWhoToddler",
    preschool: "whySpotsWhoPreschool",
    "school-age": "whySpotsWhoSchool",
    any: "whySpotsWhoAny",
  };
  const parts = (item.smartMatchWhy ?? []).map((reason) => {
    if (reason.code === "close_work" || reason.code === "close_home") return "";
    if (reason.code === "complete" || reason.code === "claim_verified") return "";
    if (reason.code === "age_fit") {
      if (reason.age === "infant") return t("whyAgeInfant");
      if (reason.age === "toddler") return t("whyAgeToddler");
      if (reason.age === "preschool") return t("whyAgePreschool");
      if (reason.age === "school-age") return t("whyAgeSchool");
    }
    if (reason.code === "spots_fresh") {
      const label = t(who[reason.age || "any"] ?? "whySpotsWhoAny");
      if (reason.days === 0) return t("whySpotsToday").replace("{who}", label);
      if (reason.days === 1) return t("whySpotsOne").replace("{who}", label);
      return t("whySpotsDays").replace("{who}", label).replace("{n}", String(reason.days ?? ""));
    }
    if (reason.code === "subsidy") return t("whySubsidy");
    if (reason.code === "hours_days") return t("whyHoursDays");
    if (reason.code === "complete") return t("whyComplete");
    if (reason.code === "claim_verified") return t("whyClaim");
    return "";
  });
  return parts.filter(Boolean).join(" · ");
}

const LIVE_PILL =
  "inline-flex items-center rounded-full bg-ok font-bold leading-none text-surface shadow-card";

function spotBadgeLabel(item: Card, locale: string): string | null {
  const vacancy = honestVacancy(item);
  const fr = locale === "fr";
  if (vacancy.kind === "waitlist") return fr ? "Liste d’attente" : "Waitlist";
  if (vacancy.kind !== "open" || vacancy.spots <= 0) return null;
  const bands = [
    item.spotsInfant > 0 ? { n: item.spotsInfant, en: "infant", fr: "nourrisson" } : null,
    item.spotsToddler > 0 ? { n: item.spotsToddler, en: "toddler", fr: "tout-petit" } : null,
    item.spotsPreschool > 0 ? { n: item.spotsPreschool, en: "preschool", fr: "préscolaire" } : null,
  ].filter((band): band is { n: number; en: string; fr: string } => band != null);
  const count = bands.length === 1 ? bands[0].n : vacancy.spots;
  const age = bands.length === 1 ? (fr ? bands[0].fr : bands[0].en) : "";
  const word = count === 1 ? (fr ? "place" : "spot") : fr ? "places" : "spots";
  return age ? `${count} ${age} ${word}` : `${count} ${word}`;
}

/** Short chips the locked card shows. Unknown amenities are left off. */
function lockedAmenityChips(item: Card, locale: string): string[] {
  const fr = locale === "fr";
  const keys = new Set(
    String(item.amenities || "")
      .toLowerCase()
      .split(/[^a-z0-9-]+/)
      .filter(Boolean),
  );
  const languages = `${item.languages || ""} ${(item.staffLanguages || []).join(" ")}`.toLowerCase();
  const chips: string[] = [];
  if (keys.has("meals") || item.financial?.meals) chips.push(fr ? "Repas" : "Meals");
  if (keys.has("outdoor") || keys.has("yard") || keys.has("garden")) chips.push(fr ? "Extérieur" : "Outdoor");
  if (keys.has("french") || keys.has("bilingual") || /\bfr(ench|ançais)?\b/.test(languages)) chips.push(fr ? "Français" : "French");
  if (keys.has("home") || keys.has("group-home") || item.facilityType === "family_home") chips.push(fr ? "En milieu familial" : "Home-based");
  return chips.slice(0, 3);
}

function cardArea(item: Card): string {
  const city = (item.city || "").trim();
  const place = (item.addressPlace || "").trim();
  if (!place) return city;
  const neighbourhood = place
    .split(/[·,]/)
    .map((part) => part.trim())
    .find((part) => part && part.toLowerCase() !== city.toLowerCase() && !/^[A-Z]\d[A-Z]/i.test(part));
  return neighbourhood || city;
}

function CardPhotoBadges({
  item,
  compact,
  hollowPhoto,
  showLivePill,
  licenseWarning,
  showSubsidy = true,
  spotLabel = null,
}: {
  item: Card;
  compact: boolean;
  hollowPhoto: boolean;
  showLivePill: boolean;
  licenseWarning: TrustBadgeModel | null;
  showSubsidy?: boolean;
  spotLabel?: string | null;
}) {
  const { t } = useCopy();
  const pill = compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[12px]";
  return (
    <div
      className={cn(
        "pointer-events-none absolute z-[2] flex flex-col items-start",
        "max-w-[calc(100%-4.25rem)]",
        compact ? "start-2 top-2 gap-1" : "start-3 top-3 gap-1.5",
      )}
    >
      <SponsoredMark show={item.featuredCity} />
      {spotLabel ? (
        <span data-ke="card-spot-badge" className={cn("inline-flex items-center gap-1 rounded-full bg-white font-bold text-fg shadow-card", pill)}>
          <span className={cn("size-2 rounded-full", spotLabel.toLowerCase().includes("wait") || spotLabel.toLowerCase().includes("attente") ? "bg-[#8A93AD]" : "bg-[#0E9F6E]")} />
          {spotLabel}
        </span>
      ) : null}
      {showLivePill || (showSubsidy && listingSubsidy(item)) ? (
        <div className="flex flex-wrap items-center gap-1" data-ke="card-photo-pills">
          {showLivePill ? (
            <span data-ke="card-live-pill" className={cn(LIVE_PILL, pill)}>
              {t("live")}
            </span>
          ) : null}
          {showSubsidy ? <SubsidyPill item={item} /> : null}
        </div>
      ) : null}
      {!compact && !hollowPhoto && licenseWarning ? (
        <span className="pointer-events-auto">
          <TrustBadge badge={licenseWarning} compact />
        </span>
      ) : null}
      {!compact && !hollowPhoto ? (
        <span className="pointer-events-auto">
          <GuestFavoriteBadge item={item} compact surface="photo" />
          <ProviderBadge tier={item.badgeTier} compact className="ms-1" />
        </span>
      ) : null}
    </div>
  );
}

function ListingAnchor({
  slug,
  className,
  children,
  "data-ke": dataKe,
  label,
}: {
  slug: string;
  className?: string;
  children: ReactNode;
  "data-ke"?: string;
  label?: string;
}) {
  const { locale } = useCopy();
  if (!isSafeSitemapSlug(slug)) {
    return (
      <div className={className} data-ke={dataKe}>
        {children}
      </div>
    );
  }
  return (
    <Link
      to={localePath(`/daycare/${slug}`, locale)}
      preload="intent"
      className={className}
      data-ke={dataKe}
    >
      {label ? <span className="sr-only">{label}</span> : null}
      {children}
    </Link>
  );
}

function ProvincialOpeningLine({ item }: { item: Card }) {
  const { t, locale } = useCopy();
  const row = item.provincialOpening;
  if (!row) return null;
  const date = new Date(row.asOf);
  const label = Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(intlLocale(locale), { dateStyle: "medium" });
  const ages = row.ageLabel === "All ages" ? t("provincialOpeningsAllAges") : "";
  return (
    <p className="mt-0.5 text-[13px] leading-5 text-muted" data-ke="provincial-openings">
      {t("provincialOpenings")} · {row.total}
      {ages ? ` · ${ages}` : ""}
      {label ? ` · ${t("provincialOpeningsAsOf").replace("{date}", label)}` : ""}
    </p>
  );
}

export const DaycareCard = memo(function DaycareCard({
  item,
  showDistance = true,
  compact = false,
  eager = false,
  priority = false,
  presentation = "rail",
  labelFar = false,
  ratingFloor = MIN_REVIEW_COUNT,
  showFees = true,
  wide = false,
}: {
  item: Card;
  showDistance?: boolean;
  cta?: "book" | "details";
  compact?: boolean;
  eager?: boolean;
  /** First search card only. Paints in the first HTML for LCP. */
  priority?: boolean;
  /** Rail keeps the dense tile. Visual is the photo-led search and home card. */
  presentation?: "rail" | "visual";
  /** Name search: show kilometres, and the province once a centre is far away. */
  labelFar?: boolean;
  /** Public floor is 3. The review-report flag can lower it to 1. */
  ratingFloor?: number;
  /** Saved and compare hide dollar amounts unless paid plans are on. */
  showFees?: boolean;
  /** Phone home: the wide card of the "Based on your search" row (approved mock-up). */
  wide?: boolean;
}) {
  const { t, locale } = useCopy();
  const role = useRoleChrome().role;
  const parentActions = showsParentBrowseActions(role);
  const name = displayCentreName(locale === "fr" ? item.nameFr : item.name);
  const live = Boolean(item.live);
  const offerClaim = publicBrowseClaim({
    role,
    listingActive: item.listingActive,
    claimed: item.claimed,
    live: item.live,
    claimStatus: item.claimStatus,
    claimedAt: item.claimedAt,
  });
  const searchCardOrigin = useSearchCardOrigin();
  // Perf (search TBT): on search the page passes the origin down, so the card
  // does not watch the store there (a store change re-rendered every card).
  const storedOrigin = useAppStore((s) => (searchCardOrigin ? null : s.origin));
  const storedOriginSource = useAppStore((s) => (searchCardOrigin ? null : s.originSource));
  const origin = searchCardOrigin ? searchCardOrigin.origin : (storedOrigin as NonNullable<typeof storedOrigin>);
  const originSource = searchCardOrigin ? searchCardOrigin.source : (storedOriginSource as NonNullable<typeof storedOriginSource>);
  const rawKm = kmBetween(origin, { lat: item.lat, lng: item.lng });
  const distanceKm = isDoorPin(item.lat, item.lng) ? rawKm : null;
  const subsidy = listingSubsidy(item);
  // KB-55: a monthly fee shows only when it is this listing's own, cited fee.
  const feeOk =
    item.fromPrice > 0 &&
    hasCitedListingFee(item) &&
    publicMonthlyFee(item.fromPrice, item) != null;
  const gaps = liveLookingGaps(item);
  const vacancy = honestVacancy(item);
  const freshness = vacancyLine(item, t, locale);
  const incompleteLabel = parentIncompleteLabel(item, t);
  const freshnessText = freshness.kind === "unknown" ? t("vacancyNotConfirmed") : freshness.text;
  const GAP_COPY = {
    ages: "cardGapAges",
    fees: "cardGapFees",
    photo: "cardGapPhoto",
  } as const;
  const farAway = labelFar && typeof distanceKm === "number" && distanceKm >= 80;
  const away = parentDistanceLabel({
    km: distanceKm,
    away: t("kmAway"),
    locale,
    approximate: Boolean(item.addressProtected),
    about: t("homeAddressAbout"),
    show:
      showDistance &&
      honestCardDistance({
        km: distanceKm,
        listingCity: item.city,
        originLabel: origin.label,
        originSource: originIsParentLocation(originSource) ? originSource : originSource,
        showDistance,
        labelFar: farAway || labelFar,
      }),
  });
  const listedPhotos = Array.isArray(item.photos) ? item.photos : [];
  const photos = explorePhotoSlides(item.id, listedPhotos);
  // Every card paints a picture now (the centre's own, or a KidEase one), so the licence
  // warning and badges on the photo always have a photo to sit on.
  const hollowPhoto = photos.length === 0;
  const provinceCode = (item.province || "").trim().toUpperCase();
  const licensedHere =
    Boolean(provinceCode && item.licenseNumber) &&
    (item.licenseStatus === "matched" || item.registryMatchState === "matched") &&
    String(item.amenities || "").toLowerCase().includes("licensed");

  const license = publicLicenseBadge(item);
  const cardTrust = trustBadgesFor(item, "card");
  const showLivePill = showCardLivePill(live, publicApprovalEligible(item));
  const licenseWarning =
    license && !isCatalogueMatchedBadge(license) && cardPhotoLicenseWarning(license.id) ? license : null;
  const loc = locale === "fr" ? "fr" : "en";
  const ages = standardAgeLabelsForListing(item, loc).join(" · ");
  const hours = displayListingText(item.hours).replace(/Monday to Friday/i, "Mon–Fri").trim();
  const facility = classifyFacilityType(item);
  const typeLabel = facilityTypeSeoKind(facility.type, loc);
  const ageChips = listingAgeChips(item);
  const line3 = [typeLabel, hours].filter(Boolean).join(" · ");
  const photosAge = photoLine(item, t, locale);
  const photoText = photosAge.kind === "unknown" ? "" : photosAge.text;
  const spotsKnown =
    vacancy.kind === "open"
      ? `${vacancy.spots} ${vacancy.spots === 1 ? t("spotOne") : t("spots")}`
      : vacancy.kind === "waitlist"
        ? t("waitlist")
        : t(vacancy.labelKey);
  const openSpotsLine = vacancy.kind === "open" || vacancy.kind === "waitlist" ? spotsKnown : "";
  const daily = showFees && (subsidy?.subsidy_type === "ten" || subsidy?.subsidy_type === "ten_max" || subsidy?.subsidy_type === "qc_965");
  const frCard = locale === "fr";
  const priceAmount = !showFees
    ? ""
    : subsidy?.subsidy_type === "qc_965"
    ? money(9.65, locale)
    : subsidy?.subsidy_type === "ten" || subsidy?.subsidy_type === "ten_max"
      ? money(10, locale)
      : feeOk
        ? money(item.fromPrice, locale)
        : "";
  // F2: /fr/parent cards said "$10 / day max" in English.
  const priceUnit =
    subsidy?.subsidy_type === "ten_max"
      ? frCard ? " / jour max." : " / day max"
      : daily
        ? frCard ? " / jour" : " / day"
        : feeOk
          ? t("month")
          : "";
  const priceOnPhoto = daily && !isOntarioCapMonthly(item.fromPrice);
  const ontarioCap = showFees && String(item.province || "").toUpperCase() === "ON" && isOntarioCapMonthly(item.fromPrice);
  const showParentAverage = parentRatingShown(item.parentReviewCount, item.parentRatingX10, ratingFloor);
  const verifiedCheck = showVerifiedCheck(item);

  const placeLine = [item.city, away];
  if (presentation === "visual") {
    const areaPlace = cardArea(item);
    const cardVerified = showLicenceVerifiedBadge(item);
    const laptopAges = listingAgeRangeText(item, "short", loc);
    const cardFeeProgram = subsidy ? (locale === "fr" ? subsidy.subsidy_label_fr : subsidy.subsidy_label) : "";
    const areaLine = [areaPlace, away].filter(Boolean).join(" · ");
    // Phone and tablet home (approved mock-up, 3 Dec 2026). Two grey lines under the name:
    // the place ("St. Vital, Winnipeg" when a neighbourhood is known, otherwise the city),
    // then the distance and one green fact the listing has earned (open spots first,
    // otherwise the cited fee program). A wide card puts the distance beside the place.
    const phonePlace = cardPlaceLine(areaPlace, item.city);
    const awayShort = parentDistanceLabel({
      km: distanceKm,
      away: "km",
      locale,
      approximate: Boolean(item.addressProtected),
      about: t("homeAddressAbout"),
      show: Boolean(away),
    });
    const phoneFact = openSpotsLine || cardFeeProgram;
    const spotLabel = spotBadgeLabel(item, locale);
    const amenityChips = lockedAmenityChips(item, locale);
    // The photo already shows the $10/day pill: do not print the same price twice.
    const feeChip = !ontarioCap && priceAmount && !(daily && listingSubsidy(item)) ? `${priceAmount}${priceUnit}` : "";
    return (
      <article data-slug={item.slug} data-ke="visual-card" className="ke-visual-card group flex h-full w-full min-w-0 flex-col">
        <div className="relative">
          <ListingAnchor slug={item.slug} label={name} className="block text-inherit no-underline">
            <PhotoCarousel
              photos={photos}
              eager={eager}
              priority={priority}
              claim={offerClaim}
              rounded="rounded-2xl"
              className="ke-card-photo"
              still
            />
          </ListingAnchor>
          <CardPhotoBadges
            item={item}
            compact={false}
            hollowPhoto={hollowPhoto}
            showLivePill={showLivePill}
            licenseWarning={licenseWarning}
            spotLabel={spotLabel}
          />
          {licensedHere && !hollowPhoto ? (
            <span data-ke="card-licensed" className="pointer-events-none absolute bottom-3 start-3 z-[2] inline-flex min-h-7 items-center gap-1 rounded-full bg-white/90 px-2.5 text-[12px] font-bold text-[#1A3790] shadow-card">
              <Check className="size-3.5" aria-hidden="true" />
              {locale === "fr" ? "Permis" : "Licensed"} · {provinceCode}
            </span>
          ) : null}
          {parentActions ? <SaveListingButton daycareId={item.id} /> : null}
        </div>
        <ListingAnchor slug={item.slug} data-ke="card-view-details" label={`${t("viewDetails")} · ${name}`} className="mt-2 flex min-h-11 flex-1 flex-col text-inherit no-underline">
          <div className="flex min-h-10 items-start gap-1" data-ke="card-name">
            <div className="flex min-w-0 flex-1 items-start gap-0.5">
              <h3 className="line-clamp-2 min-w-0 whitespace-normal text-[15px] min-h-10 font-semibold leading-5 tracking-[-0.02em] text-fg">
                {name}
              </h3>
              {verifiedCheck ? <VerifiedCheck className="shrink-0" /> : null}
            </div>
            {showParentAverage ? (
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[13px] leading-none tabular-nums">
                <Star className="size-3 fill-fg text-fg" strokeWidth={0} />
                <span className="font-semibold">{((item.parentRatingX10 ?? 0) / 10).toFixed(1)}</span>
                <span className="font-normal text-muted">({item.parentReviewCount})</span>
              </span>
            ) : null}
          </div>
          <FoundingMemberBadge show={item.foundingMember} className="mt-1" />
          <p className="mt-0.5 min-h-5 truncate text-[13px] leading-5 text-muted" data-ke="card-area" data-far={farAway ? "1" : undefined}>
            {/* The place sits in its own span so a narrow card can show the distance alone. */}
            {areaPlace && away ? (
              <>
                <span data-ke="card-area-place">{areaPlace} · </span>
                {away}
              </>
            ) : (
              areaLine || "\u00a0"
            )}
          </p>
          <span className="ke-home-laptop-only">
            {[awayShort, item.city].filter(Boolean).join(" · ")}
          </span>
          <span data-ke="card-phone-lines" className="hidden">
            <span data-ke="card-phone-place">
              {wide ? [phonePlace, awayShort].filter(Boolean).join(" · ") : phonePlace || "\u00a0"}
            </span>
            <span data-ke="card-phone-facts">
              {wide ? null : awayShort}
              {!wide && awayShort && (phoneFact || cardVerified) ? " · " : null}
              {phoneFact ? <b data-ke="card-phone-fact">{phoneFact}</b> : null}
              {cardVerified ? (
                <span data-ke="card-phone-verified">
                  {phoneFact ? " · " : null}
                  {t("badgeVerified")}
                </span>
              ) : null}
              {!wide && !awayShort && !phoneFact && !cardVerified ? "\u00a0" : null}
              {wide && !phoneFact && !cardVerified ? "\u00a0" : null}
            </span>
          </span>
          {/* Coloured badges, each shown only when the centre has earned it (approved draft):
              Verified (navy) when KidEase approved the licence document, and the cited fee
              program (green), for example CA$10 / Day. */}
          {cardFeeProgram || laptopAges ? (
            <span className="ke-home-laptop-only" data-ke="home-laptop-fee-ages">
              {[cardFeeProgram, laptopAges].filter(Boolean).join(" · ")}
            </span>
          ) : null}
          {cardVerified || cardFeeProgram ? (
            <p className="mt-0.5 flex min-h-5 flex-wrap gap-x-2 text-[13px] font-bold leading-5" data-ke="card-badges">
              {cardVerified ? <span className="text-primary" data-ke="card-badge-verified">{t("badgeVerified")}</span> : null}
              {cardFeeProgram ? <span className="text-ok" data-ke="card-badge-fee">{cardFeeProgram}</span> : null}
            </p>
          ) : null}
          <CardMicroPills item={item} detourOnly />
          {ages ? (
            <p className="mt-0.5 whitespace-normal break-words text-[13px] font-medium leading-5 text-fg" data-ke="card-age-range" title={ages}>
              {ages}
            </p>
          ) : null}
          {feeChip || amenityChips.length ? (
            <p className="mt-1 flex flex-nowrap gap-1 overflow-hidden" data-ke="card-amenity-chips">
              {feeChip ? <span className="inline-flex shrink-0 items-center rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-fg">{feeChip}</span> : null}
              {amenityChips.map((chip) => (
                <span key={chip} className="inline-flex shrink-0 items-center rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-fg">{chip}</span>
              ))}
            </p>
          ) : null}
        </ListingAnchor>
        {openSpotsLine || ontarioCap ? (
          <p className="mt-0.5 truncate text-[13px] leading-5 text-fg" data-ke={openSpotsLine ? "card-open-spots" : "card-status"}>
            {ontarioCap ? (
              <a href="https://www.ontario.ca/page/child-care-ontario" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline" target="_blank" rel="noreferrer">
                {t("ontarioCapFee")}
              </a>
            ) : openSpotsLine}
          </p>
        ) : null}
      </article>
    );
  }

  return (
    <article data-slug={item.slug} className="ke-tile group flex h-full min-w-0 w-full flex-col">
      <div className="relative">
        <ListingAnchor slug={item.slug} label={name} className="block text-inherit no-underline">
          {/* Rail and visual photos share the Recently Viewed picture box. */}
          <PhotoCarousel
            photos={photos}
            eager={eager}
            priority={priority}
            claim={offerClaim}
            rounded="rounded-2xl"
            className="ke-card-photo"
          />
        </ListingAnchor>
        <CardPhotoBadges
          item={item}
          compact={compact}
          hollowPhoto={hollowPhoto}
          showLivePill={showLivePill}
          licenseWarning={licenseWarning}
        />
        {parentActions ? <SaveListingButton daycareId={item.id} /> : null}
      </div>

      <ListingAnchor slug={item.slug} data-ke="card-view-details" label={`${t("viewDetails")} · ${name}`} className="flex min-h-11 flex-1 flex-col text-inherit no-underline">
        <div className="mt-1 flex flex-1 flex-col space-y-px text-fg">
          <div className="flex items-start gap-1" data-ke="card-name">
            <div className="flex min-w-0 flex-1 items-start gap-0.5">
              <h3 className="min-w-0 truncate text-[12px] font-semibold leading-[1.25] tracking-[-0.2px] text-fg">
                {name}
              </h3>
              {verifiedCheck ? <VerifiedCheck className="shrink-0" /> : null}
            </div>
            {showParentAverage ? (
              <span className="mt-px inline-flex shrink-0 items-center gap-0.5 text-[12px] leading-none tabular-nums" title={t("parentReviews")}>
                <Star className="size-2.5 fill-fg text-fg" strokeWidth={0} />
                <span className="font-semibold">{((item.parentRatingX10 ?? 0) / 10).toFixed(1)}</span>
                <span className="font-normal text-muted">({item.parentReviewCount})</span>
              </span>
            ) : null}
          </div>
          {!compact ? <FoundingMemberBadge show={item.foundingMember} className="mt-1" /> : null}
          {!compact && publicApprovalEligible(item) ? (
            <p className="text-[11px] font-medium leading-4 text-primary" data-ke="kidease-approved-marker">
              {t("kideaseApprovedMarker")}
            </p>
          ) : null}
          {showDistance ? (
            <p className="truncate text-[12px] font-normal leading-4 text-muted">
              {placeLine.filter(Boolean).join(" · ")}
              {farAway ? ` · ${item.province}` : ""}
            </p>
          ) : (
            <p className="truncate text-[12px] font-normal leading-4 text-muted">
              {item.city}
              {farAway ? ` · ${item.province}` : ""}
            </p>
          )}
          {showDistance ? <CardMicroPills item={item} detourOnly /> : null}
          {line3 ? <p className="truncate text-[12px] font-normal leading-4 text-muted">{line3}</p> : null}
          {gaps.length ? (
            <p className="truncate text-[12px] font-normal leading-4 text-muted">
              {gaps.map((gap) => t(GAP_COPY[gap])).join(" · ")}
            </p>
          ) : incompleteLabel ? (
            <p className="truncate text-[12px] font-normal leading-4 text-muted">{incompleteLabel}</p>
          ) : null}
          {spotsKnown ? (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <span className="ke-honesty">{spotsKnown}</span>
              {!compact && !hollowPhoto && photoText ? <span className="ke-honesty">{photoText}</span> : null}
              {!compact ? <MatchCue score={canShowMatchScore(item) ? item.matchScore : undefined} compact /> : null}
              {!compact ? <UrgencyCue score={item.urgencyScore} compact /> : null}
            </div>
          ) : null}
          {freshnessText ? (
            <p className="text-[12px] leading-4 text-muted" data-ke="vacancy-confirmed">
              {freshnessText}
            </p>
          ) : null}
          <ProvincialOpeningLine item={item} />
          <div className="flex min-h-12 flex-wrap content-start gap-1 pt-1">
            {ageChips.map((band) => (
              <span key={band} title={parentAgeLabel(band, loc)} className="max-w-full truncate rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium">
                {parentAgeLabel(band, loc)}
              </span>
            ))}
          </div>
          <div className="mt-auto pt-3">
            {!showFees ? (
              <p className="min-h-4" />
            ) : !priceOnPhoto && priceAmount ? (
              <p className="min-h-4 text-[12px] leading-4 tabular-nums">
                <span className="font-semibold">{priceAmount}</span>
                <span className="font-normal text-muted">{priceUnit}</span>
              </p>
            ) : !priceOnPhoto ? (
              <p className="min-h-4 text-[12px] leading-4 text-muted">{t("feeAskCentre")}</p>
            ) : (
              <p className="min-h-4 text-[12px] leading-4">&nbsp;</p>
            )}
          </div>
        </div>
      </ListingAnchor>
      {!compact && cardTrust.length ? (
        <div className="pt-0.5">
          <TrustSignals item={item} surface="card" compact />
        </div>
      ) : null}
    </article>
  );
});
