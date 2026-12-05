import {
  createFileRoute,
  Link,
  notFound,
  redirect,
  useNavigate,
  useParams,
  useSearch,
  useLoaderData,
  useRouter,
} from "@tanstack/react-router";
import { ChevronLeft, MapPinned, MessageCircle, MessageSquare, Star } from "lucide-react";
import { parentLoginSearch, parentSignupSearch } from "@/lib/auth/parent-login";
import { FoundingMemberBadge } from "@/components/founding-member-badge";
import { ProviderBadge } from "@/components/provider-badge";
import { ShareListingButton } from "@/components/share-button";
import { FreeListingShareActions } from "@/components/free-listing-share";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Shell } from "@/components/shell";
import { ListingHeroGallery } from "@/components/listing-hero-gallery";
import { ListingRail } from "@/components/listing-rail";
import { RequestSpotSheet } from "@/components/request-spot";
import { RequestTourSheet } from "@/components/request-tour";
import { RequestInfoSheet } from "@/components/request-info";
import { RequestMessageSheet } from "@/components/request-message";
import { ListingTourTimes } from "@/components/listing-tour-times";
import {
  ListingHeaderPills,
  ListingJumpNav,
  ListingProgramsTable,
  ListingSnapshotGrid,
} from "@/components/listing-parent-pack";
import { WaitlistOptIn } from "@/components/waitlist-opt-in";
import { JoinWaitlist } from "@/components/join-waitlist";
import { getListingPipelineState } from "@/lib/server/spot-offers";
import { GoogleRating } from "@/components/google-rating";
import { BuildingPhoto, ListingPhotoFallback } from "@/components/building-photo";
import {
  LISTING_PLACEHOLDER,
  classifyListingPhotos,
  isFailedPhotoUrl,
  isOfficialBuildingPhoto,
  isOwnerUploadedPhoto,
  ownerUploadedPhotos,
  primaryListingPhoto,
} from "@/lib/listing-photo";
import { explorePhotoSlides } from "@/components/photo-carousel";
import { isMissingCatalogueBuilding } from "@/lib/catalogue-buildings";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { DETAIL_SIZES, LISTING_LCP_WIDTHS, photoSrcSet, photoUrl } from "@/lib/photo";
import { Button } from "@/components/ui/button";
import {
  getDaycare,
  getHiddenReviewRedirect,
  getListingSeo,
  type CentreJobPost,
} from "@/lib/server/daycares";
import { cityHubCityName, cityHubDefForPlace } from "@/lib/city-hubs";
import {
  listingBreadcrumbJsonLdScript,
  listingCanonicalUrl,
  listingJsonLdScript,
  listingPageTitle as listingSeoPageTitle,
  listingSeoHeadTags,
} from "@/lib/listing-seo";
import { ListingCultureCard } from "@/components/listing-culture-card";
import { SaveListingButton } from "@/components/save-listing-button";
import { KidEaseApprovalStrip } from "@/components/kidease-approval";
import {
  listingHasOwnerClaim,
  publicApprovalEligible,
  showPublicClaimPrompt,
} from "@/lib/approve-live";
import { listingOfferGroups } from "@/lib/listing-offers";
import { safetyLabel } from "@/lib/parent-listing";
import { ListingRoomRail } from "@/components/listing-room-rail";
import { MealPublicSummary } from "@/components/meals-editor";
import { emptyMealOfferings, publicMealSummary } from "@/lib/meal-offerings";
import { spaceTypeLabel, type SpaceGroup } from "@/lib/listing-spaces";
import { licenseRecordUrl, subsidyEstimatorUrl } from "@/lib/licensing";
import { reportSearchProvince } from "@/lib/licensing-offices";
import {
  listingSubsidy,
  subsidyCapsDailyFee,
  subsidyNote,
  subsidyNoteKey,
} from "@/lib/fee-program";
import { publicMonthlyFee } from "@/lib/listing-fee";
import { publicLicenseBadge } from "@/lib/license-verify";
import { TrustBadge } from "@/components/trust-badge";
import { BackgroundCheckAttestation } from "@/components/background-check-attestation";
import { VerifiedCheck } from "@/components/verified-check";
import { showVerifiedCheck } from "@/lib/listing-verified";
import { ListingReport } from "@/components/listing-report";
import { ListingMoreActions, ListingMoreItem } from "@/components/listing-more-actions";
import { ListingActionCard } from "@/components/listing-action-card";
import { SafetyReportButton } from "@/components/safety-actions";
import type { CopyKey } from "@/lib/copy";
import { hasCompare, toggleCompareItem } from "@/lib/compare";
import { useParentPlusAccess } from "@/lib/use-parent-plus";
import { BlockDaycareButton } from "@/components/block-user";
import { capturePostHogEvent } from "@/lib/posthog";
import { provinceCode } from "@/lib/product-events";
import { trackProductEvent } from "@/lib/track-product-event";
import { SIGNUP_FUNNEL_EVENT, signupFunnelPayload, signupPromptStep } from "@/lib/signup-funnel";
import { formatMonthlyFee, listingFeeNotes } from "@/lib/public-programs";
import { honestVacancy, liveLookingOnly } from "@/lib/now-loops";
import { MIN_REVIEW_COUNT } from "@/lib/quality";
import { parentRatingShown, ratingFloor } from "@/lib/review-reports";
import { ReviewReportButton } from "@/components/review-report-button";
import { rememberViewed } from "@/lib/recent";
import { trackLocation } from "@/lib/telemetry";
import { useAppStore } from "@/lib/store";
import { parentMatchScore } from "@/lib/parent-match";
import { parentUrgencyScore } from "@/lib/parent-urgency";
import { doorDistanceKm } from "@/lib/card-distance";
import { parentDistanceLabel } from "@/lib/distance-label";
import { ListingBadges } from "@/components/listing-badges";
import { SponsoredMark } from "@/components/sponsored-mark";
import { CompletenessBanner } from "@/components/listing-completeness";
import { ListingReviewForm } from "@/components/listing-review-form";
import { ListingOwnerReply } from "@/components/listing-owner-reply";
import { ReviewSummary } from "@/components/review-summary";
import { NetCostCalculator } from "@/components/net-cost-calculator";
import { InspectionTrustCard } from "@/components/inspection-trust-card";
import { ReviewDimensionBars } from "@/components/review-dimension-bars";
import { HiringEceBadge } from "@/components/hiring-ece-badge";
import { EceJobApply } from "@/components/ece-job-board";
import { VacancyFreshness, vacancyLine } from "@/components/vacancy-freshness";
import { ListingStatusBadge } from "@/components/listing-status-badge";
import { CompareBar } from "@/components/compare-bar";
import { EmptyState } from "@/components/empty-state";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useRoleChrome } from "@/components/role-chrome";
import {
  listingActionModeForChrome,
  showsListingClaimStatus,
  showsOwnListingEdit,
  showsParentListingActions,
} from "@/lib/role-access";
import { isPublicListing } from "@/lib/listing-visibility";
import { suppressionReasonLabel } from "@/lib/listing-suppression";
import { ListingCategoryChips } from "@/components/parent-category-filters";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";
import { listingPageTitle } from "@/lib/listing-meta";
import { hreflangLinks, localePath } from "@/lib/locale-path";
import { captureRankingEvent, publicTelHref, publicWebsiteHref } from "@/lib/ranking/events";
import { canText, smsHref } from "@/lib/contact-links";
import { daycareTextBody, nativeFeelCopy } from "@/lib/native-feel-copy";
import { documentUiPlatform } from "@/lib/ui-platform";
import { rankingContextFor } from "@/lib/ranking/context";
import { isTransientListingError, rethrowRouterControl } from "@/lib/listing-loader-errors";
import {
  decideListingLoader,
  listingNotFoundHead,
  shouldNotFoundListing,
} from "@/lib/listing-not-found";
import { ListingNotFoundPage } from "@/components/page-not-found";
import { captureMarketplaceFunnel } from "@/lib/marketplace-funnel";
import { classifyFacilityType, type FacilityType } from "@/lib/facility-type";
import { publicAgeSourceUrl, standardAgeLabelsForListing } from "@/lib/standard-age-groups";
import type { ListingSeoSource } from "@/lib/listing-seo";
import { formatMonth, displayCentreName, displayListingText, money } from "@/lib/utils";
import { openDirections } from "@/lib/maps";
import { ListingMap } from "@/components/listing-map";
import { OpenInMapsLink } from "@/components/map-unavailable";
import type { PublicInspection } from "@/lib/inspection-history";
import type { AvailabilityRow, Daycare, DaycareCard as Card, Review } from "@/lib/types";
import { parseListingAsk, type ListingAsk } from "@/lib/lead-requests";
import { roomPhotoIndex } from "@/lib/listing-gallery";

export const Route = createFileRoute("/daycare/$slug")({
  validateSearch: (s: Record<string, unknown>) => {
    const ask = parseListingAsk(s.ask);
    return ask ? { ask } : {};
  },
  loader: async ({ params }) => {
    try {
      const seo = await getListingSeo({ data: params.slug });
      const hidden = shouldNotFoundListing(seo)
        ? await getHiddenReviewRedirect({ data: params.slug })
        : null;
      const decision = decideListingLoader(params.slug, seo, hidden);
      if (decision.type === "redirect-keeper") {
        throw redirect({
          to: "/daycare/$slug",
          params: { slug: decision.slug },
          statusCode: 301,
        });
      }
      if (decision.type === "redirect-city") {
        throw redirect({
          to: "/daycare/city/$city",
          params: { city: decision.city },
          statusCode: 301,
        });
      }
      if (decision.type === "redirect-search") {
        throw redirect({
          to: "/search",
          search: { q: decision.q },
          statusCode: 301,
        });
      }
      if (decision.type === "not-found") throw notFound();
      return decision.seo;
    } catch (error) {
      rethrowRouterControl(error, params.slug);
    }
  },
  notFoundComponent: ListingNotFoundPage,
  errorComponent: ListingRetryPage,
  wrapInSuspense: true,
  headers: ({ loaderData }) => {
    if (loaderData?.noindex) return { "X-Robots-Tag": "noindex, nofollow" };
    return undefined;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return listingNotFoundHead();
    const canonical = listingCanonicalUrl(loaderData.slug);
    const jsonLd = listingJsonLdScript(loaderData);
    const crumbs = listingBreadcrumbJsonLdScript(loaderData);
    const hero = primaryListingPhoto(loaderData.photos);
    const image = hero
      ? [
          {
            rel: "preload" as const,
            as: "image" as const,
            href: photoUrl(hero, 480),
            imageSrcSet: photoSrcSet(hero, LISTING_LCP_WIDTHS),
            imageSizes: DETAIL_SIZES,
            fetchPriority: "high" as const,
          },
        ]
      : [];
    return {
      meta: listingSeoHeadTags(loaderData),
      links: [
        ...(canonical ? [{ rel: "canonical", href: canonical }] : []),
        ...hreflangLinks(`/daycare/${loaderData.slug}`),
        ...image,
      ],
      scripts: [
        ...(jsonLd ? [{ type: "application/ld+json", children: jsonLd }] : []),
        ...(crumbs ? [{ type: "application/ld+json", children: crumbs }] : []),
      ],
    };
  },
  component: Listing,
});

export function ListingRetryPage() {
  const { t } = useCopy();
  const router = useRouter();
  return (
    <Shell>
      <main className="ke-gutter mx-auto max-w-lg py-16" data-ke="listing-retry">
        <EmptyState
          title={t("listingRetry")}
          body={t("listingRetryLead")}
          action={t("tryAgain")}
          onAction={() => {
            void router.invalidate();
          }}
          secondary={t("search")}
          secondaryTo="/search"
        />
      </main>
    </Shell>
  );
}

export function Listing() {
  const { slug } = useParams({ strict: false }) as { slug: string };
  const search = useSearch({ strict: false }) as { ask?: ListingAsk };
  const seo = useLoaderData({ strict: false }) as ListingSeoSource | undefined;
  const { t, locale } = useCopy();
  function reportSafetyHref(province: string | null | undefined) {
    const code = reportSearchProvince(province) || (province || "").trim().toUpperCase();
    return `${localePath("/report", locale)}?province=${encodeURIComponent(code)}#${encodeURIComponent(code)}`;
  }
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const chrome = useRoleChrome();
  const { compareMax } = useParentPlusAccess();
  const [data, setData] = useState<{
    daycare: Daycare;
    reviews: Review[];
    availability: AvailabilityRow[];
    familyGuide?: { dropoff: string; bring: string; handbook: string } | null;
    documentsVerified?: boolean;
    nearby: Card[];
    spaces?: SpaceGroup | null;
    jobs?: CentreJobPost[];
    inspections?: PublicInspection[];
    inspectionSync?: {
      inspectedOn: string;
      outcome: string;
      summary: string;
      sourceUrl: string;
      source: string;
    } | null;
    reviewReports?: boolean;
    eceJobs?: boolean;
  } | null>(null);
  const [photo, setPhoto] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [gap, setGap] = useState<"missing" | "retry" | null>(null);
  const [reload, setReload] = useState(0);
  const origin = useAppStore((s) => s.origin);
  const located = useAppStore((s) => s.located);
  const radiusKm = useAppStore((s) => s.radiusKm);
  const ageGroup = useAppStore((s) => s.ageGroup);

  useEffect(() => {
    let live = true;
    setGap(null);
    setData(null);
    let settled = false;
    // A plain flag, not a state updater with a side effect, so a slow load always lands on Retry.
    const watchdog = window.setTimeout(() => {
      if (!live || settled) return;
      setGap("retry");
    }, 12_000);
    void getDaycare({ data: slug })
      .then((res) => {
        settled = true;
        if (!live) return;
        if (!res) setGap("missing");
        else {
          setGap(null);
          setData(res);
        }
      })
      .catch((error) => {
        settled = true;
        if (!live) return;
        setGap(isTransientListingError(error) ? "retry" : "missing");
      });
    return () => {
      live = false;
      window.clearTimeout(watchdog);
    };
  }, [slug, reload]);

  // A flagged QA account may request a spot on a hidden test listing (same rule as the server).
  const [fixtureUsable, setFixtureUsable] = useState(false);
  useEffect(() => {
    const listing = data?.daycare;
    if (!listing || !(listing.isTest || listing.visibility === "admin_only")) {
      setFixtureUsable(false);
      return;
    }
    let active = true;
    void getListingPipelineState({ data: { daycareId: listing.id } })
      .then((state) => {
        if (active) setFixtureUsable(state.fixtureUsable);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const id = data.daycare.id;
    function sync() {
      setComparing(hasCompare(id, data?.daycare.slug));
    }
    sync();
    window.addEventListener("kidease-compare", sync);
    return () => window.removeEventListener("kidease-compare", sync);
  }, [data]);

  // Exactly one listing_viewed per listing per page view, always with
  // listing_id. A refetch of `data` must not send it again (C7).
  const viewedListingId = useRef<string | null>(null);
  useEffect(() => {
    if (!data) return;
    const id = data.daycare.id;
    if (!id || viewedListingId.current === id) return;
    viewedListingId.current = id;
    const ctx = rankingContextFor(id);
    captureRankingEvent("listing_viewed", {
      listing_id: id,
      position: ctx.position,
      sort: ctx.sort,
      variant: ctx.variant,
      province: provinceCode(data.daycare.province),
      surface: "listing",
    });
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const ask = search.ask;
    if (ask === "tour") {
      setTourOpen(true);
      return;
    }
    if (isPending) return;
    if (!ask) return;
    if (ask === "info") {
      setInfoOpen(true);
      return;
    }
    if (!user) {
      goLogin("guestSignInReturn", ask);
      return;
    }
    if (ask === "spot") setRequestOpen(true);
    if (ask === "waitlist") {
      window.setTimeout(() => {
        document
          .getElementById("waitlist-opt-in")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
    }
  }, [data, user, isPending, search.ask]);

  // A tap on a request button while the page was still loading is kept, and runs through the
  // loaded page's own handler (sign-in prompts included) once the page has loaded.
  const [queuedAsk, setQueuedAsk] = useState<FirstPaintAsk | null>(null);
  useEffect(() => {
    if (!data || !queuedAsk) return;
    const kind = queuedAsk;
    setQueuedAsk(null);
    if (kind === "message") onMessage();
    else if (kind === "tour") onTour();
    else if (kind === "info") onInfo();
    else {
      // Save keeps its own state (the saved heart, the sign-in sheet for a visitor): press the
      // loaded page's button, so what it opens is not thrown away with the first paint.
      const buttons = Array.from(
        document.querySelectorAll<HTMLElement>('.ke-listing-page [data-ke="save-listing"]'),
      );
      (buttons.find((button) => button.offsetParent !== null) ?? buttons[0])?.click();
    }
  }, [data, queuedAsk]);

  useEffect(() => {
    if (!data) return;
    const d = data.daycare;
    const spots = d.spotsInfant + d.spotsToddler + d.spotsPreschool;
    const prices = [d.infantMonthly, d.toddlerMonthly, d.preschoolMonthly].filter(
      (n): n is number => n != null && n > 0,
    );
    rememberViewed({
      ...d,
      distanceKm: 0,
      spotsTotal: spots,
      fromPrice: prices.length ? Math.min(...prices) : 0,
    });
    const origin = useAppStore.getState().origin;
    trackLocation("view", origin.lat, origin.lng, origin.label, { slug: d.slug });
    captureMarketplaceFunnel({ step: "listing_view", source: "listing", dest_path: "/daycare" });
    document.title = listingSeoPageTitle(d, locale === "fr" ? "fr" : "en") || listingPageTitle(d);
  }, [data, locale]);

  if (gap) {
    const retrying = gap === "retry";
    return (
      <Shell>
        <main
          className="ke-gutter mx-auto max-w-lg py-16"
          data-ke={retrying ? "listing-retry" : "listing-missing"}
        >
          <EmptyState
            title={t(retrying ? "listingRetry" : "listingMissing")}
            body={t(retrying ? "listingRetryLead" : "listingMissingLead")}
            action={retrying ? t("tryAgain") : t("search")}
            actionTo={retrying ? undefined : "/search"}
            onAction={
              retrying
                ? () => {
                    setGap(null);
                    setData(null);
                    setReload((n) => n + 1);
                  }
                : undefined
            }
            secondary={retrying ? t("search") : t("tryAgain")}
            secondaryTo={retrying ? "/search" : undefined}
            onSecondary={
              retrying
                ? undefined
                : () => {
                    setGap(null);
                    setData(null);
                    setReload((n) => n + 1);
                  }
            }
          />
        </main>
      </Shell>
    );
  }

  // First paint: the server sent the listing itself, so the page opens in its real layout.
  // Reviews, openings by month and nearby centres fill in when the full read lands.
  if (!data && seo?.preview) {
    return (
      <ListingFirstPaint
        d={seo.preview}
        joined={seo.joined ?? null}
        slug={slug}
        onAsk={setQueuedAsk}
        photo={photo}
        onPhoto={setPhoto}
        galleryOpen={galleryOpen}
        onGalleryOpen={setGalleryOpen}
      />
    );
  }

  if (!data) {
    const earlyPhoto = primaryListingPhoto(seo?.photos);
    const earlySlides = explorePhotoSlides(
      seo?.id,
      Array.isArray(seo?.photos) ? seo.photos : earlyPhoto ? [earlyPhoto] : [],
    );
    const earlyReal =
      earlySlides[0] ||
      (earlyPhoto && isRealListingPhoto(earlyPhoto) && !isMissingCatalogueBuilding(earlyPhoto)
        ? earlyPhoto
        : "");
    const earlyName = seo ? displayCentreName(locale === "fr" ? seo.nameFr : seo.name) : "";
    const earlyDesc = displayListingText(locale === "fr" ? seo?.descriptionFr : seo?.description);
    const earlyHours = displayListingText(locale === "fr" ? seo?.hoursFr : seo?.hours);
    const earlyAddress = [
      displayListingText(seo?.address),
      seo?.city,
      [seo?.province, seo?.postalCode].filter(Boolean).join(" "),
    ]
      .map((part) => (part || "").trim())
      .filter(Boolean)
      .join(", ");
    return (
      <Shell>
        {/* min-h keeps the footer below the fold until the full listing paints;
            on tall tablets the footer flashed in and jumped away (CLS ~0.24). */}
        <main className="ke-listing-page mx-auto min-h-[100dvh] w-full max-w-none overflow-x-hidden">
          <div className="lg:ke-gutter lg:pt-4">
            <div
              className="ke-listing-hero relative overflow-hidden lg:rounded-[14px]"
              data-empty={earlyReal ? undefined : "true"}
            >
              {earlyReal ? (
                <BuildingPhoto
                  eager
                  priority
                  src={earlyReal}
                  alt={earlyName || undefined}
                  sizes={DETAIL_SIZES}
                  width={768}
                  height={576}
                  className="size-full object-cover"
                />
              ) : (
                <ListingPhotoFallback plain className="size-full" />
              )}
            </div>
          </div>
          <div className="ke-gutter">
            {earlyName ? (
              <h1 className="mt-3 font-display text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] md:text-[2rem]">
                {earlyName}
              </h1>
            ) : null}
            <p className="mt-1 text-sm text-muted">
              {[seo?.city, seo?.province].filter(Boolean).join(", ")}
            </p>
            {earlyHours ? (
              <p className="mt-2 text-sm text-muted">
                {t("hours")} · {earlyHours}
              </p>
            ) : null}
            <div className="mt-4 lg:hidden">
              <EarlyListingActions locale={locale} />
            </div>
            <div id="listing-overview" className="mt-6 space-y-6">
              {earlyDesc ? (
                <section data-ke="listing-about">
                  <h2 className="font-display text-2xl">{t("listingAboutCentre")}</h2>
                  {earlyDesc.length > 180 ? (
                    <details className="group mt-2">
                      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                        <span className="block max-w-prose font-normal text-muted line-clamp-4 group-open:hidden">
                          {earlyDesc}
                        </span>
                        <span className="inline-flex min-h-11 items-center text-sm font-semibold">
                          {locale === "fr" ? "Voir plus" : "Show more"}
                        </span>
                      </summary>
                      <p className="mt-2 hidden max-w-prose text-muted group-open:block">
                        {earlyDesc}
                      </p>
                    </details>
                  ) : (
                    <p className="mt-2 max-w-prose text-muted">{earlyDesc}</p>
                  )}
                </section>
              ) : null}
              {earlyAddress ? (
                <section>
                  <h2 className="font-display text-2xl">{t("listingWhere")}</h2>
                  <p className="mt-2 text-sm text-muted">{earlyAddress}</p>
                  {seo?.addressProtected ? (
                    <p className="mt-2 max-w-prose text-sm" data-ke="home-address-note">
                      {t("homeAddressNote")}
                    </p>
                  ) : null}
                </section>
              ) : null}
              <section id="listing-reviews">
                <h2 className="font-display text-2xl">{t("listingReviewsTitle")}</h2>
                <p className="mt-2 max-w-prose text-sm text-muted" data-ke="verified-review-note">
                  {t("verifiedReviewNote")}
                </p>
              </section>
              <p className="max-w-prose text-sm">
                <a
                  href={reportSafetyHref(seo?.province)}
                  className="inline-flex min-h-11 items-center text-muted underline-offset-4 hover:underline"
                  data-ke="report-safety-link"
                >
                  {t("reportSafetyConcern")}
                </a>
              </p>
              <div className="space-y-3" aria-hidden="true">
                <div className="flex flex-wrap gap-2">
                  <div className="ke-skel h-8 w-28 rounded-full" />
                  <div className="ke-skel h-8 w-24 rounded-full" />
                  <div className="ke-skel h-8 w-32 rounded-full" />
                </div>
                <div className="ke-skel h-28 w-full rounded-xl" />
              </div>
            </div>
          </div>
          <aside
            className="ke-listing-summary ke-panel mx-4 mb-6 hidden h-fit px-4 py-4 shadow-card lg:mx-0 lg:block"
            data-ke="listing-action-summary"
          >
            <EarlyListingActions locale={locale} />
          </aside>
        </main>
      </Shell>
    );
  }

  const d = data.daycare;
  const ownsListing = chrome.ownedSlugs.includes(d.slug);
  const actionMode = listingActionModeForChrome(chrome, ownsListing);
  const parentActions = showsParentListingActions(actionMode);
  const ownEdit = showsOwnListingEdit(actionMode, ownsListing);
  const km = doorDistanceKm(origin, { lat: d.lat, lng: d.lng });
  const ranked = {
    ...d,
    matchScore: parentMatchScore(
      { ...d, distanceKm: km ?? undefined },
      { ageGroup, radiusKm, distanceKnown: located },
    ),
    urgencyScore: parentUrgencyScore(d, { ageGroup }),
  };
  const name = displayCentreName(locale === "fr" ? d.nameFr : d.name);
  const licenceHref = licenseRecordUrl(
    d.province,
    name,
    d.licenseNumber,
    locale === "fr" ? "fr" : "en",
  );
  const loc = locale === "fr" ? "fr" : "en";
  const desc = displayListingText(locale === "fr" ? d.descriptionFr : d.description);
  const hours = displayListingText(locale === "fr" ? d.hoursFr : d.hours);
  const tagline = displayListingText(locale === "fr" ? d.taglineFr : d.tagline);
  const address = displayListingText(d.address);
  const classified = classifyListingPhotos(d.photos);
  const interiors = classified.interiors;
  const photos = (() => {
    const list = [classified.storefront, ...interiors].filter(Boolean);
    list.sort((a, b) => Number(isOfficialBuildingPhoto(b)) - Number(isOfficialBuildingPhoto(a)));
    return list.length ? list : [LISTING_PLACEHOLDER];
  })();
  // The centre's own uploads, wherever they sit on the listing. With none, the page shows one
  // KidEase picture and says the centre has not added its own photos yet (Kyle, 3 Dec 2026).
  const ownPhotos = ownerUploadedPhotos([
    ...photos,
    ...(data.spaces?.spaces ?? []).flatMap((space) => space.photos),
  ]).filter((src) => !isFailedPhotoUrl(src));
  const showsKidEasePhoto = ownPhotos.length === 0;
  const cardSlides = explorePhotoSlides(
    d.id,
    photos.filter((src) => src !== LISTING_PLACEHOLDER),
  );
  const gallery = showsKidEasePhoto ? cardSlides : ownPhotos;
  const roomPhotos = interiors.filter((src) => isOwnerUploadedPhoto(src));
  const prices = [d.infantMonthly, d.toddlerMonthly, d.preschoolMonthly]
    .map((amount) => publicMonthlyFee(amount, d))
    .filter((n): n is number => n != null && n > 0);
  const from = prices.length ? Math.min(...prices) : 0;
  const live = Boolean(d.live) || fixtureUsable;
  const known = Boolean(d.availabilityKnown);
  const licensed = publicLicenseBadge(d);
  const approved = publicApprovalEligible(d);
  const verifiedCheck = showVerifiedCheck(d);
  const facilityLabel = t(facilityTypeLabelKey(classifyFacilityType(d).type));
  const neighbourhood = (d.addressPlace || "")
    .split(/[·,]/)
    .map((part) => part.trim())
    .find((part) => part && part.toLowerCase() !== d.city.toLowerCase() && !/\d/.test(part));
  const publicPlace = neighbourhood
    ? `${neighbourhood} · ${d.city}, ${d.province}`
    : `${d.city}, ${d.province}`;
  const updatedAt = d.lastVacancyUpdatedAt || d.lastPhotoUpdatedAt;
  const updatedLabel = updatedAt
    ? new Date(updatedAt).toLocaleDateString(intlLocale(locale), {
        month: "short",
        day: "numeric",
      })
    : "";
  const agesLabel = standardAgeLabelsForListing(d, loc).join(" · ");
  const ageSourceUrl = publicAgeSourceUrl(d.agesSourceUrl);
  const feeNotes = listingFeeNotes(d);
  const showCentreFees = feeNotes.priceList;
  const publicFees = {
    infantMonthly: showCentreFees ? publicMonthlyFee(d.infantMonthly, d) : null,
    toddlerMonthly: showCentreFees ? publicMonthlyFee(d.toddlerMonthly, d) : null,
    preschoolMonthly: showCentreFees ? publicMonthlyFee(d.preschoolMonthly, d) : null,
    partTimeMonthly: showCentreFees ? publicMonthlyFee(d.partTimeMonthly, d) : null,
  };
  const hasPublicFees = Object.values(publicFees).some((amount) => amount != null);
  const subsidy = listingSubsidy(d);
  const directionsPlace = {
    address: d.addressProtected ? "" : address,
    city: d.city,
    province: d.province,
    postalCode: d.addressProtected ? "" : d.postalCode,
  };
  const reviewFloor = ratingFloor(Boolean(data?.reviewReports), MIN_REVIEW_COUNT);
  const parentRated = parentRatingShown(d.parentReviewCount, d.parentRatingX10, reviewFloor);
  const googleRated = d.reviewCount > 0 && d.ratingX10 > 0;

  function goLogin(
    reason?: "needSignInTour" | "needSignInSave" | "needSignInMessage" | "guestSignInReturn",
    ask?: ListingAsk,
  ) {
    if (reason) toast.message(t(reason));
    const listingPath = localePath(`/daycare/${slug}`, locale);
    const next =
      ask === "tour"
        ? `${listingPath}?ask=tour`
        : ask === "spot"
          ? `${listingPath}?ask=spot`
          : ask === "waitlist"
            ? `${listingPath}?ask=waitlist`
            : ask === "info"
              ? `${listingPath}?ask=info`
              : listingPath;
    void navigate({
      to: locale === "fr" ? "/fr/login" : "/login",
      search: parentLoginSearch(next),
    });
  }

  function onInfo() {
    if (!user) {
      goLogin("guestSignInReturn", "info");
      return;
    }
    captureMarketplaceFunnel({
      step: "contact",
      source: "listing",
      dest_path: "/daycare",
      contact: "info",
    });
    capturePostHogEvent("listing_request_started", { intent: "info" });
    setInfoOpen(true);
  }

  function onRequest() {
    if (!live) return;
    if (!user) {
      goLogin("guestSignInReturn", "spot");
      return;
    }
    captureMarketplaceFunnel({
      step: "contact",
      source: "listing",
      dest_path: "/daycare",
      contact: "spot",
    });
    trackProductEvent("enrolment_requested", { source: "listing", surface: "spot" });
    capturePostHogEvent("listing_request_started", { intent: "spot" });
    setRequestOpen(true);
  }

  function onTour() {
    captureMarketplaceFunnel({
      step: "contact",
      source: "listing",
      dest_path: "/daycare",
      contact: "tour",
    });
    capturePostHogEvent("listing_request_started", { intent: "tour" });
    setTourOpen(true);
  }

  function onMessage() {
    if (!user) {
      capturePostHogEvent(
        SIGNUP_FUNNEL_EVENT,
        signupFunnelPayload(signupPromptStep("message"), { source: "listing" }),
      );
      toast.message(t("signupWhyMessage"));
      void navigate({
        to: locale === "fr" ? "/fr/login" : "/login",
        search: parentSignupSearch(localePath(`/daycare/${slug}`, locale), "message"),
      });
      return;
    }
    captureMarketplaceFunnel({
      step: "contact",
      source: "listing",
      dest_path: "/daycare",
      contact: "message",
    });
    capturePostHogEvent("listing_request_started", { intent: "message" });
    setMessageOpen(true);
  }

  const offerClaim = chrome.role !== "government" && showPublicClaimPrompt(d);
  const cityHub = cityHubDefForPlace(d.city, d.province);
  const heroBack = cityHub
    ? { to: "/daycare/city/$city" as const, city: cityHub.slug }
    : { to: "/search" as const };
  const claimed = listingHasOwnerClaim(d);
  const tourReady = Boolean(live || claimed);
  const primaryLabel = tourReady ? t("requestTour") : t("requestInfo");
  const primaryAction = tourReady ? onTour : onInfo;
  const nextStepLead = listingNextStepLead(tourReady, locale);

  // What is open and what it costs, said once on the action card and once on the phone's bottom bar.
  // Only a fresh, confirmed vacancy makes a status line; only a posted fee or a fee program makes a fee line.
  const distanceLabel = parentDistanceLabel({
    km,
    away: t("kmAway"),
    about: t("homeAddressAbout"),
    locale,
    show: located,
    approximate: Boolean(d.addressProtected),
  });
  const spotsLine = (count: number) => `${count} ${count === 1 ? t("spotOne") : t("spots")}`;
  const vacancy = honestVacancy(d);
  const vacancyNote = vacancyLine(d, t, locale);
  const actionStatus =
    vacancy.kind === "open" || vacancy.kind === "waitlist"
      ? {
          tone: vacancy.kind === "open" ? ("open" as const) : ("wait" as const),
          title: vacancy.kind === "open" ? spotsLine(vacancy.spots) : t("waitlist"),
          note: vacancyNote.kind !== "unknown" ? vacancyNote.text : undefined,
        }
      : null;
  const feeFromLine =
    showCentreFees && from > 0 ? `${t("monthlyFrom")} ${money(from, locale)}${t("month")}` : "";
  const actionFee =
    subsidy || feeFromLine ? (
      <>
        <ListingBadges item={ranked} compact feeOnly />
        {feeFromLine ? (
          <a href="#listing-fees" className="ke-action-price">
            {feeFromLine}
          </a>
        ) : null}
      </>
    ) : null;
  const callHref = publicTelHref(d.phone);
  const siteHref = publicWebsiteHref(d.website);
  function trackCall() {
    const ctx = rankingContextFor(d.id);
    captureMarketplaceFunnel({
      step: "contact",
      source: "listing",
      dest_path: "/daycare",
      contact: "phone",
    });
    captureRankingEvent("phone_clicked", {
      listing_id: d.id,
      position: ctx.position,
      sort: ctx.sort,
      variant: ctx.variant,
    });
  }
  function trackWebsite() {
    const ctx = rankingContextFor(d.id);
    captureMarketplaceFunnel({
      step: "contact",
      source: "listing",
      dest_path: "/daycare",
      contact: "website",
    });
    captureRankingEvent("website_clicked", {
      listing_id: d.id,
      position: ctx.position,
      sort: ctx.sort,
      variant: ctx.variant,
    });
  }

  function openRoomPhoto(src: string) {
    const index = roomPhotoIndex(gallery, src);
    if (index == null) return;
    setPhoto(index);
    setGalleryOpen(true);
  }

  function ListingEditLink() {
    if (!ownEdit) return null;
    return (
      <Button className="rounded-[14px]" data-ke="listing-edit" asChild>
        <Link to="/provider" search={{ desk: "listings" }}>
          {t("deskHomeEdit")}
        </Link>
      </Button>
    );
  }

  function ListingOverflowItems() {
    return (
      <>
        {parentActions && !tourReady ? (
          <ListingMoreItem onClick={onTour}>
            {locale === "fr" ? "Demander une visite" : "Ask about a visit"}
          </ListingMoreItem>
        ) : null}
        {parentActions && live ? (
          <ListingMoreItem onClick={onRequest}>{t("requestSpotCta")}</ListingMoreItem>
        ) : null}
        {parentActions ? (
          <>
            <ListingMoreItem onClick={onMessage} data-ke="listing-message-cta">
              <MessageCircle className="size-4" /> {t("message")}
            </ListingMoreItem>
            <span className="sr-only" data-ke="listing-sticky-message">
              {t("stickyMessage")} {t("stickyInfo")}
            </span>
          </>
        ) : null}
        {parentActions && live ? (
          <ListingMoreItem onClick={onInfo}>{t("requestInfo")}</ListingMoreItem>
        ) : null}
        {parentActions ? (
          <ListingMoreItem asChild>
            <a href="#listing-availability-details">
              {locale === "fr" ? "Disponibilité et liste d’attente" : "Availability and waitlist"}
            </a>
          </ListingMoreItem>
        ) : null}
        <ListingMoreItem onClick={() => toggleCompareItem({ id: d.id, slug: d.slug }, compareMax)}>
          {comparing ? t("comparing") : t("compareAdd")}
        </ListingMoreItem>
        <ListingMoreItem onClick={() => void openDirections(d.lat, d.lng, name, directionsPlace)}>
          <MapPinned className="size-4" /> {t("directions")}
        </ListingMoreItem>
        {offerClaim ? (
          <Link
            to="/claim"
            search={{ id: d.id, q: name }}
            className="flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:bg-surface-2"
          >
            {t("claimFreeListing")}
          </Link>
        ) : null}
        {licenceHref ? (
          <a
            href={licenceHref}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:bg-surface-2"
          >
            {t("viewLicenceRecord")}
          </a>
        ) : null}
        {publicTelHref(d.phone) ? (
          <a
            href={publicTelHref(d.phone) || undefined}
            className="flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:bg-surface-2"
            onClick={() => {
              const ctx = rankingContextFor(d.id);
              captureMarketplaceFunnel({
                step: "contact",
                source: "listing",
                dest_path: "/daycare",
                contact: "phone",
              });
              captureRankingEvent("phone_clicked", {
                listing_id: d.id,
                position: ctx.position,
                sort: ctx.sort,
                variant: ctx.variant,
              });
            }}
          >
            {t("call")}
          </a>
        ) : null}
        {canText(d.phone) ? (
          <a
            href={smsHref(d.phone, daycareTextBody(locale, name)) || undefined}
            className="flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:bg-surface-2"
            data-ke="listing-text"
            onClick={(event) => {
              // Messages on iOS reads "&body=", Android "?body=".
              const href = smsHref(d.phone, daycareTextBody(locale, name), documentUiPlatform());
              if (href) event.currentTarget.href = href;
              captureMarketplaceFunnel({
                step: "contact",
                source: "listing",
                dest_path: "/daycare",
                contact: "phone",
              });
            }}
          >
            {nativeFeelCopy(locale).contactText}
          </a>
        ) : null}
        {publicWebsiteHref(d.website) ? (
          <a
            href={publicWebsiteHref(d.website) || undefined}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:bg-surface-2"
            onClick={() => {
              const ctx = rankingContextFor(d.id);
              captureMarketplaceFunnel({
                step: "contact",
                source: "listing",
                dest_path: "/daycare",
                contact: "website",
              });
              captureRankingEvent("website_clicked", {
                listing_id: d.id,
                position: ctx.position,
                sort: ctx.sort,
                variant: ctx.variant,
              });
            }}
          >
            {t("listingWebsite")}
          </a>
        ) : null}
        <a
          href={subsidyEstimatorUrl(d.province)}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:bg-surface-2"
        >
          {t("checkSubsidy")}
        </a>
        {parentActions ? (
          <div onClick={(event) => event.stopPropagation()}>
            <BlockDaycareButton daycareId={d.id} />
            <SafetyReportButton target="listing" daycareId={d.id} />
          </div>
        ) : null}
      </>
    );
  }

  function DirectionsButton({ className = "" }: { className?: string }) {
    return (
      <Button
        type="button"
        variant="secondary"
        className={`rounded-[14px] ${className}`}
        data-ke="get-directions"
        onClick={() => void openDirections(d.lat, d.lng, name, directionsPlace)}
      >
        <MapPinned className="size-4" />
        {t("getDirections")}
      </Button>
    );
  }

  function ListingActions() {
    return (
      <div
        className="grid gap-2"
        data-ke={
          parentActions
            ? "listing-parent-actions"
            : ownEdit
              ? "listing-own-edit"
              : "listing-actions-none"
        }
      >
        <ListingEditLink />
        {parentActions ? (
          <Button
            className="min-h-11 w-full whitespace-normal rounded-[14px] touch-manipulation"
            data-ke="listing-primary-cta"
            onClick={primaryAction}
          >
            {primaryLabel}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <Shell>
      <article
        data-ke="listing-desk"
        className="ke-listing-page ke-listing-read mx-auto min-w-0 w-full max-w-none pb-[calc(14rem+env(safe-area-inset-bottom))]"
      >
        <div className="min-w-0 md:mb-6 md:px-4 md:pt-4 lg:col-span-2 lg:ke-gutter">
          <ListingHeroGallery
            photos={gallery}
            index={photo}
            onIndex={setPhoto}
            open={galleryOpen}
            onOpenChange={setGalleryOpen}
            back={heroBack}
            slug={d.slug}
            name={name}
            daycareId={d.id}
            nextPath={localePath(`/daycare/${slug}`, locale)}
            photoId={roomPhotos.length ? undefined : "listing-photos"}
            claim={offerClaim}
            showSave={parentActions}
          />
          {showsKidEasePhoto ? (
            <p
              className="mt-2 px-4 text-sm text-muted md:px-0"
              data-ke="listing-kidease-photo-note"
            >
              {t("listingKidEasePhotoNote")}
            </p>
          ) : null}
        </div>
        <div className="ke-gutter">
          <nav className="ke-listing-crumb relative z-10 mt-3 hidden flex-wrap items-center gap-x-1.5 gap-y-0 bg-bg text-muted md:flex">
            <Link to={localePath("/", locale)} className="ke-crumb hover:text-fg hover:underline">
              KidEase
            </Link>
            {cityHub ? (
              <>
                <span aria-hidden>/</span>
                <Link
                  to={localePath(`/daycare/city/${cityHub.slug}`, locale)}
                  className="ke-crumb hover:text-fg hover:underline"
                >
                  {locale === "fr"
                    ? `Garderies à ${cityHubCityName(cityHub, "fr")}`
                    : `Daycare in ${cityHubCityName(cityHub, "en")}`}
                </Link>
              </>
            ) : (
              <>
                <span aria-hidden>/</span>
                <Link
                  to={localePath("/search", locale)}
                  className="ke-crumb hover:text-fg hover:underline"
                >
                  {t("backToExplore")}
                </Link>
              </>
            )}
            <span aria-hidden>/</span>
            <span className="text-fg">{name}</span>
          </nav>
          <header className="ke-listing-head mt-1">
            <Link
              to={
                cityHub
                  ? localePath(`/daycare/city/${cityHub.slug}`, locale)
                  : localePath("/search", locale)
              }
              className="ke-listing-backlink"
              data-ke="listing-backlink"
            >
              <ChevronLeft className="size-[18px]" aria-hidden />
              {cityHub ? listingCityBackLabel(cityHub, locale) : t("backToExplore")}
            </Link>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1" data-ke="listing-name">
                <div className="flex flex-wrap items-start gap-x-1">
                  <h1 className="min-w-0 font-display text-[1.6rem] font-extrabold leading-tight tracking-[-0.03em] md:text-[2rem]">
                    {name}
                  </h1>
                  {verifiedCheck ? <VerifiedCheck className="mt-1 shrink-0" /> : null}
                  {data.documentsVerified ? (
                    <p
                      className="mt-2 inline-flex min-h-11 items-center rounded-full bg-ok/10 px-3 text-sm font-medium text-ok"
                      data-ke="documents-verified"
                    >
                      {locale === "fr" ? "Documents vérifiés" : "Documents verified"}
                    </p>
                  ) : null}
                </div>
              </div>
              {gallery.length ? null : (
                <ShareListingButton
                  slug={d.slug}
                  name={name}
                  appearance="icon"
                  className="ke-listing-share-bare shrink-0"
                />
              )}
              <div className="ke-listing-title-actions" data-ke="listing-title-actions">
                <ShareListingButton slug={d.slug} name={name} appearance="labeled" />
                {parentActions ? (
                  <SaveListingButton
                    daycareId={d.id}
                    nextPath={localePath(`/daycare/${slug}`, locale)}
                    appearance="ghost"
                    showLabel
                  />
                ) : null}
              </div>
            </div>
            {/* P3-4: below the title row, full width. Inside the row it squeezed the title to one letter per line. */}
            {!isPublicListing(d) ? (
              <p
                className="mt-2 w-full rounded-xl bg-surface px-3 py-2 text-sm font-medium ring-1 ring-border"
                data-ke="hidden-from-public"
              >
                {t("hiddenFromPublic")}
                {d.suppressionReason ? (
                  <span className="mt-1 block font-normal" data-ke="suppression-reason">
                    {suppressionReasonLabel(d.suppressionReason, locale === "fr" ? "fr" : "en")} ·{" "}
                    <Link
                      to="/admin-listing-suppressions"
                      className="text-primary underline underline-offset-4"
                    >
                      {t("suppressionManage")}
                    </Link>
                  </span>
                ) : null}
              </p>
            ) : null}
            <p className="mt-2 text-base text-muted" data-ke="listing-place-type">
              {facilityLabel} · {publicPlace}
              {distanceLabel ? ` · ${distanceLabel}` : ""}
            </p>
            {d.province &&
            d.licenseNumber &&
            (d.licenseStatus === "matched" || d.registryMatchState === "matched") &&
            String(d.amenities || "")
              .toLowerCase()
              .includes("licensed") ? (
              <p
                className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-full bg-[#e8eeff] px-3 text-sm font-bold text-[#1A3790]"
                data-ke="listing-licensed-pill"
              >
                {listingLicensedWord(locale)} · {d.province}
              </p>
            ) : null}
            <ListingCategoryChips listing={d} />
            {d.addressProtected ? (
              <p className="mt-2 max-w-prose text-sm" data-ke="home-address-note">
                {t("homeAddressNote")}
              </p>
            ) : null}
            <SponsoredMark show={d.featuredCity} className="mt-2" />
            <FoundingMemberBadge show={d.foundingMember} className="mt-2" />
            <ProviderBadge
              tier={d.badgeTier}
              href={localePath("/badges", locale)}
              className="mt-1"
            />
            {approved || licensed ? (
              <p
                className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                data-ke="listing-trust-line"
              >
                {approved ? (
                  <KidEaseApprovalStrip eligible={publicApprovalEligible(d)} variant="inline" />
                ) : licensed ? (
                  <TrustBadge badge={licensed} compact />
                ) : null}
              </p>
            ) : null}
            {parentRated ? (
              <a
                href="#listing-reviews"
                className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm"
              >
                <Star className="size-3.5 fill-current" />
                <span className="font-semibold tabular-nums">
                  {((d.parentRatingX10 ?? 0) / 10).toFixed(1)}
                </span>
                <span className="text-muted">
                  · {d.parentReviewCount} {t("reviews")}
                </span>
              </a>
            ) : googleRated ? (
              <div className="mt-1">
                <GoogleRating
                  item={d}
                  ratingX10={d.ratingX10}
                  reviewCount={d.reviewCount}
                  compact
                />
              </div>
            ) : null}
            <ListingBadges item={ranked} compact feeOnly />
            <HiringEceBadge show={Boolean(data.jobs?.length)} />
          </header>
          <ListingJumpNav />
          <div className="mt-6">
            <div id="listing-overview" className="ke-listing-sections min-w-0 scroll-mt-24">
              {/* Claim review status is the owner's (and admin's) business. Parents saw a stray "WAITING" bar here. */}
              {!live &&
              d.claimStatus &&
              d.claimStatus !== "unclaimed" &&
              showsListingClaimStatus(actionMode, ownsListing) ? (
                <ListingStatusBadge
                  claimStatus={d.claimStatus}
                  live={live}
                  className="inline-block w-fit"
                />
              ) : null}
              {ownEdit ? <CompletenessBanner item={d} /> : null}

              <ListingActionCard
                joined={tourReady}
                parent={parentActions}
                status={actionStatus}
                fee={actionFee}
                lead={parentActions ? nextStepLead : undefined}
                primary={
                  parentActions
                    ? { label: primaryLabel, onClick: primaryAction, tour: tourReady }
                    : null
                }
                onMessage={parentActions && tourReady ? onMessage : null}
                waitlistHref={parentActions && tourReady ? "#listing-availability-details" : null}
                secondary={
                  parentActions
                    ? {
                        label: tourReady ? t("requestInfo") : listingAskVisitLabel(locale),
                        onClick: tourReady ? onInfo : onTour,
                      }
                    : null
                }
                call={callHref ? { href: callHref, onClick: trackCall } : null}
                website={siteHref ? { href: siteHref, onClick: trackWebsite } : null}
                onDirections={() => void openDirections(d.lat, d.lng, name, directionsPlace)}
                claim={offerClaim ? { id: d.id, q: name } : null}
                edit={ownEdit ? <ListingEditLink /> : null}
                more={
                  <ListingMoreActions>
                    <ListingOverflowItems />
                    <div className="px-1 py-1">
                      <ShareListingButton
                        slug={d.slug}
                        name={name}
                        appearance="labeled"
                        className="w-full"
                      />
                      <FreeListingShareActions
                        slug={d.slug}
                        name={name}
                        lat={d.lat}
                        lng={d.lng}
                        {...directionsPlace}
                      />
                    </div>
                  </ListingMoreActions>
                }
              />

              <section className="ke-listing-glance" data-ke="listing-glance">
                <h2 className="font-display text-2xl">{t("listingGlance")}</h2>
                <ListingHeaderPills
                  item={d}
                  agesLabel={agesLabel}
                  hours={hours}
                  feeFrom={showCentreFees ? from : 0}
                />
                {ageSourceUrl ? (
                  <p className="mt-1 text-xs leading-5 text-muted" data-ke="province-age-label">
                    {t("agesFromProvince")}{" "}
                    <a
                      className="font-medium text-primary underline-offset-4 hover:underline"
                      href={ageSourceUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {t("agesFromProvinceLink")}
                    </a>
                  </p>
                ) : null}
              </section>

              <ListingAbout desc={desc} tagline={tagline} aidNote={!hasPublicFees} />

              {(data.spaces?.spaces ?? []).some((space) => space.photos.length) ? (
                <section id="listing-photos" className="scroll-mt-24" data-ke="public-room-photos">
                  <h2 className="font-display text-[1.375rem] font-semibold leading-snug">
                    {locale === "fr" ? "Pièces et espaces" : "Rooms and spaces"}
                  </h2>
                  <div className="mt-4 space-y-5">
                    {data
                      .spaces!.spaces.filter((space) => space.photos.length)
                      .map((space) => (
                        <div key={space.id} data-ke="named-room">
                          <h3 className="text-base font-semibold leading-6">{space.name}</h3>
                          <p className="text-base leading-6 text-muted">
                            {spaceTypeLabel(space.spaceType, locale)}
                          </p>
                          <div
                            className="ke-room-rail mt-2 flex gap-3 overflow-x-auto pb-1"
                            tabIndex={0}
                          >
                            {space.photos.map((src, index) => (
                              <button
                                key={src}
                                type="button"
                                data-ke="listing-room-card"
                                onClick={() => openRoomPhoto(src)}
                                className="w-[min(78%,16rem)] shrink-0 text-start touch-manipulation"
                                aria-label={`${space.name} ${index + 1}`}
                              >
                                <BuildingPhoto
                                  src={src}
                                  alt=""
                                  className="aspect-[4/3] w-full rounded-xl object-cover"
                                  width={480}
                                  height={360}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                </section>
              ) : (
                <ListingRoomRail photos={roomPhotos} onOpen={openRoomPhoto} />
              )}

              <ListingOffers
                amenities={d.amenities}
                mealsOn={Boolean(d.financial?.meals)}
                offerings={d.mealOfferings ?? emptyMealOfferings()}
              />

              <ListingSnapshotGrid item={d} />

              <ListingCultureCard daycare={d} />

              {data.familyGuide &&
              (data.familyGuide.dropoff || data.familyGuide.bring || data.familyGuide.handbook) ? (
                <section data-ke="public-family-guide">
                  <h2 className="font-display text-2xl">
                    {locale === "fr" ? "Guide des familles" : "Family guide"}
                  </h2>
                  <dl className="mt-3 space-y-2 text-sm">
                    {data.familyGuide.dropoff ? (
                      <div>
                        <dt className="font-medium">
                          {locale === "fr" ? "Arrivée et départ" : "Drop-off and pickup"}
                        </dt>
                        <dd className="text-muted">{data.familyGuide.dropoff}</dd>
                      </div>
                    ) : null}
                    {data.familyGuide.bring ? (
                      <div>
                        <dt className="font-medium">
                          {locale === "fr" ? "Quoi apporter" : "What to bring"}
                        </dt>
                        <dd className="text-muted">{data.familyGuide.bring}</dd>
                      </div>
                    ) : null}
                    {data.familyGuide.handbook ? (
                      <div>
                        <dt className="font-medium">
                          {locale === "fr" ? "Manuel des parents" : "Parent handbook"}
                        </dt>
                        <dd className="text-muted">{data.familyGuide.handbook}</dd>
                      </div>
                    ) : null}
                  </dl>
                </section>
              ) : null}
              <section id="listing-availability-details" className="scroll-mt-24">
                <h2 className="font-display text-2xl">{t("listingOpenings")}</h2>
                {vacancy.kind === "open" ? (
                  <ul className="ke-openings-card" data-ke="listing-openings-card">
                    {(
                      [
                        ["infant", d.spotsInfant],
                        ["toddler", d.spotsToddler],
                        ["preschool", d.spotsPreschool],
                      ] as const
                    )
                      .filter(([, count]) => count > 0)
                      .map(([group, count]) => (
                        <li key={group}>
                          <span className="ke-opening-group">{t(group)}</span>
                          <span className="ke-opening-pill">{spotsLine(count)}</span>
                        </li>
                      ))}
                  </ul>
                ) : null}
                {known ? (
                  <ul className="mt-3 divide-y divide-border text-sm">
                    {(Array.isArray(data.availability) ? data.availability : []).map((row) => (
                      <li key={row.month} className="py-2.5">
                        <p className="font-medium">{formatMonth(row.month, locale)}</p>
                        <p className="mt-0.5 text-muted tabular-nums">
                          {t("infant")} {row.infant} · {t("toddler")} {row.toddler} ·{" "}
                          {t("preschool")} {row.preschool}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 max-w-prose text-sm text-muted">{t("availUnknownLead")}</p>
                )}
                <VacancyFreshness item={d} className="mt-2 text-xs text-subtle" lead />
                {parentActions && live ? (
                  <div className="mt-4">
                    <WaitlistOptIn
                      daycareId={d.id}
                      daycareSlug={d.slug}
                      province={d.province}
                      next={`/daycare/${d.slug}?ask=waitlist`}
                    />
                  </div>
                ) : null}
                {parentActions ? (
                  <JoinWaitlist daycareId={d.id} next={`/daycare/${d.slug}`} />
                ) : null}
              </section>

              <ListingTourTimes daycare={d} onBook={onTour} canBook={live && parentActions} />
              <ListingProgramsTable item={d} />

              <section
                id="listing-fees"
                className={hasPublicFees ? "scroll-mt-24" : "sr-only"}
                data-ke="fees-and-support"
              >
                <h2 className="font-display text-2xl">{t("listingFeesTitle")}</h2>
                {hasPublicFees ? (
                  <ul className="mt-3 divide-y divide-border">
                    {publicFees.infantMonthly != null ? (
                      <PriceRow
                        label={t("infantFee")}
                        value={formatMonthlyFee(publicFees.infantMonthly, locale)}
                        extra={`${d.spotsInfant} ${t("spots")}`}
                      />
                    ) : null}
                    {publicFees.toddlerMonthly != null ? (
                      <PriceRow
                        label={t("toddlerFee")}
                        value={formatMonthlyFee(publicFees.toddlerMonthly, locale)}
                        extra={`${d.spotsToddler} ${t("spots")}`}
                      />
                    ) : null}
                    {publicFees.preschoolMonthly != null ? (
                      <PriceRow
                        label={t("preschoolFee")}
                        value={formatMonthlyFee(publicFees.preschoolMonthly, locale)}
                        extra={`${d.spotsPreschool} ${t("spots")}`}
                      />
                    ) : null}
                    {publicFees.partTimeMonthly != null ? (
                      <PriceRow
                        label={t("partTimeHalfDay")}
                        value={formatMonthlyFee(publicFees.partTimeMonthly, locale)}
                        extra=""
                      />
                    ) : null}
                  </ul>
                ) : null}
                {feeNotes.mb10 ? (
                  <p className="mt-2 max-w-prose text-sm text-muted">{t("feeProgramMb10Day")}</p>
                ) : null}
                {hasPublicFees && feeNotes.source === "website" ? (
                  <p className="mt-2 text-xs text-muted">
                    {t("feeSourceWebsite")} {t("feeNoCheckDate")}
                  </p>
                ) : null}
                {hasPublicFees && feeNotes.source === "public" ? (
                  <p className="mt-2 text-xs text-muted">
                    {t("feeSourcePublic")} {t("feeNoCheckDate")}
                  </p>
                ) : null}
                {hasPublicFees && feeNotes.confidence === "centre" ? (
                  <p className="mt-2 max-w-prose text-sm text-muted" data-ke="fee-confidence">
                    <span className="font-medium text-fg">{t("feeConfirmedByCentre")}</span>{" "}
                    {t("feeConfirmedByCentreLead")}
                  </p>
                ) : null}
                {!hasPublicFees ? (
                  <p className="sr-only" data-ke="fee-ask-centre">
                    {t("feeAskCentre")}
                  </p>
                ) : null}
                <p className="mt-3 text-sm text-muted">
                  {t("feesAndSubsidies")}: {t("aidOnListing")}
                </p>
                {hasPublicFees ? (
                  <div className="mt-4">
                    <NetCostCalculator
                      province={d.province}
                      fees={publicFees}
                      participating={subsidyCapsDailyFee(listingSubsidy(d))}
                    />
                  </div>
                ) : null}
              </section>

              <section
                id="listing-subsidies"
                className="ke-listing-subsidies scroll-mt-24"
                aria-label={t("feesAndSubsidies")}
              >
                <h2 className="font-display text-2xl">{t("listingFeesTitle")}</h2>
                <div className="ke-fee-program" data-ke="listing-fee-program">
                  <ListingBadges item={ranked} compact feeOnly />
                </div>
                <p className="mt-2 max-w-prose text-sm text-muted">
                  {subsidy ? subsidyNote(subsidy, locale) : t(subsidyNoteKey(d))}
                </p>
                <div className="mt-3 flex flex-col items-start gap-1">
                  {subsidy ? (
                    <a
                      href={subsidy.subsidy_source}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {t("seeOfficialRecord")}
                    </a>
                  ) : null}
                  <a
                    href={subsidyEstimatorUrl(d.province)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {t("checkSubsidy")}
                  </a>
                  <Link
                    to={localePath("/benefits", locale)}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {t("benefitsTab")}
                  </Link>
                  <Link
                    to="/tour-checklist"
                    className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
                  >
                    {t("tourChecklist")}
                  </Link>
                </div>
              </section>

              <section id="listing-licence" className="scroll-mt-24" data-ke="listing-things">
                <h2 className="font-display text-[1.375rem] font-semibold leading-snug">
                  {t("listingLicenceSafety")}
                </h2>
                {d.safetyFeatures?.length ? (
                  <ul className="mt-3 space-y-2 text-base leading-7" data-ke="listing-safety">
                    {d.safetyFeatures.map((id) => (
                      <li key={id}>{safetyLabel(id, locale)}</li>
                    ))}
                  </ul>
                ) : null}
                <InspectionTrustCard
                  province={d.province}
                  name={name}
                  licenseNumber={d.licenseNumber}
                  listingId={d.id}
                  licenseStatus={d.licenseStatus}
                  licenseExpiry={d.licenseExpiry}
                  claimed={Boolean(d.claimed)}
                  inspections={data.inspections}
                  compact
                />
                {!tourReady ? (
                  <p className="mt-3 text-sm text-muted">
                    {t("unclaimedNotice")}{" "}
                    <Link
                      to="/verify"
                      hash="unclaimed"
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {t("unclaimedWhatMeans")}
                    </Link>
                  </p>
                ) : null}
                {data.inspectionSync ? (
                  <section
                    className="mt-4 rounded-2xl bg-surface p-4 text-sm leading-6"
                    data-ke="inspection-sync"
                  >
                    <h2 className="font-display text-2xl">
                      {locale === "fr" ? "Dernière inspection" : "Latest inspection"}
                    </h2>
                    <p className="mt-2">
                      {data.inspectionSync.inspectedOn} · {data.inspectionSync.outcome}
                    </p>
                    <p>
                      <a className="underline" href={data.inspectionSync.sourceUrl}>
                        {data.inspectionSync.source}
                      </a>
                    </p>
                  </section>
                ) : null}
                <p className="mt-2 max-w-prose text-sm text-muted">
                  {licensed ? t("licenceRecordLead") : t("licenceRecordUnverified")}
                </p>
                <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm">
                  {licensed && !approved ? (
                    <Meta label={t("licenseStatus")} value={t(licensed.labelKey as CopyKey)} />
                  ) : null}
                  <Meta label={t("lastInspection")} value={t("seeOfficialRecord")} />
                </dl>
                <div className="mt-3 flex flex-col items-start gap-1">
                  {licenceHref ? (
                    <a
                      href={licenceHref}
                      target="_blank"
                      rel="noreferrer"
                      data-ke="listing-licence"
                      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {t("viewLicenceRecord")}
                    </a>
                  ) : null}
                  <Link
                    to="/verify"
                    className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {t("learnMore")}
                  </Link>
                </div>
                <div className="mt-3 flex flex-col items-start gap-1">
                  <ListingReport daycareId={d.id} centreName={name} />
                  <SafetyReportButton target="listing" daycareId={d.id} />
                  <SafetyReportButton target="centre" daycareId={d.id} />
                </div>
              </section>

              {live ? (
                <section data-ke="listing-provider">
                  <h2 className="font-display text-[1.375rem] font-semibold leading-snug">
                    {locale === "fr" ? "Le centre" : "The centre"}
                  </h2>
                  <div className="mt-3 max-w-lg rounded-2xl bg-surface p-4 ring-1 ring-border">
                    <p className="text-lg font-semibold leading-7">{name}</p>
                    <p className="text-base leading-7 text-muted">
                      {[d.city, d.province].filter(Boolean).join(", ")}
                    </p>
                    {d.licenseNumber ? (
                      <p className="mt-2 text-base leading-7">
                        {locale === "fr" ? "Numéro de permis" : "Licence number"} ·{" "}
                        {d.licenseNumber}
                      </p>
                    ) : null}
                    <BackgroundCheckAttestation
                      daycareId={d.id}
                      locale={locale === "fr" ? "fr" : "en"}
                    />
                  </div>
                </section>
              ) : null}
              {data.jobs?.length ? (
                <section data-ke="centre-jobs">
                  <h2 className="font-display text-2xl">
                    {locale === "fr" ? "Offres de personnel" : "Staff openings"}
                  </h2>
                  <ul className="mt-3 divide-y divide-border">
                    {data.jobs.map((job) => (
                      <li key={job.id} className="py-3">
                        <p className="font-medium">{job.role}</p>
                        {job.note ? <p className="mt-1 text-sm text-muted">{job.note}</p> : null}
                        {data.eceJobs ? <EceJobApply jobId={job.id} /> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section id="listing-reviews" className="scroll-mt-24">
                <h2 className="font-display text-2xl">{t("listingReviewsTitle")}</h2>
                <p className="mt-2 max-w-prose text-sm text-muted" data-ke="verified-review-note">
                  {t("verifiedReviewNote")}
                </p>
                {parentRated ? (
                  <p className="mt-2 inline-flex items-center gap-2 text-sm">
                    <Star className="size-3.5 fill-fg" />
                    <span className="font-medium tabular-nums">
                      {((d.parentRatingX10 ?? 0) / 10).toFixed(1)}
                    </span>
                    <span className="text-muted">
                      ({d.parentReviewCount} {t("reviews")})
                    </span>
                  </p>
                ) : null}
                <ReviewDimensionBars
                  reviews={data.reviews}
                  slug={d.slug}
                  signedIn={Boolean(chrome.signedIn && !chrome.guestView)}
                />
                <ReviewSummary daycareId={d.id} />
                {data.reviews.length ? (
                  <ul className="mt-3 divide-y divide-border">
                    {data.reviews.map((r) => (
                      <li key={r.id} className="py-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-medium">{r.author}</p>
                          <span className="inline-flex items-center gap-1 text-sm">
                            <Star className="size-3.5 fill-fg" />
                            {r.rating}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-muted">
                          {locale === "fr" ? r.bodyFr : r.body}
                        </p>
                        <ListingOwnerReply
                          reviewId={r.id}
                          ownsListing={ownsListing}
                          reply={r.ownerReply || null}
                        />
                        {data.reviewReports ? <ReviewReportButton reviewId={r.id} /> : null}
                        <SafetyReportButton target="review" daycareId={d.id} reviewId={r.id} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted">{t("reviewsEnrolledEmpty")}</p>
                )}
                {googleRated ? (
                  <div className="mt-3" data-ke="listing-google-rating">
                    <GoogleRating item={d} ratingX10={d.ratingX10} reviewCount={d.reviewCount} />
                  </div>
                ) : null}
                <ListingReviewForm daycareId={d.id} slug={d.slug} />
              </section>

              <section id="listing-location" className="scroll-mt-24" data-ke="listing-location">
                <div className="flex items-end justify-between gap-3">
                  <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">
                    {t("listingWhere")}
                  </h2>
                  <DirectionsButton className="shrink-0" />
                </div>
                <div
                  className="mt-3 overflow-hidden rounded-[1.25rem] ring-1 ring-border"
                  data-ke="listing-map-frame"
                >
                  <ListingMap
                    lat={d.lat}
                    lng={d.lng}
                    radiusM={d.addressProtected ? d.mapRadiusM : null}
                    title={d.addressProtected ? `${name} area` : `${name} on the map`}
                    address={
                      d.addressProtected
                        ? d.addressPlace || d.city
                        : `${address}, ${d.city}, ${d.province} ${d.postalCode}`
                    }
                  />
                </div>
                <p className="mt-3 text-sm text-muted" data-ke="listing-address">
                  {d.addressProtected
                    ? d.addressPlace || `${d.city}, ${d.province}`
                    : `${address}, ${d.city}, ${d.province} ${d.postalCode}`}
                </p>
                <p className="mt-2" data-ke="listing-open-maps">
                  <OpenInMapsLink
                    address={
                      d.addressProtected
                        ? d.addressPlace || d.city
                        : `${address}, ${d.city}, ${d.province} ${d.postalCode}`
                    }
                    lat={d.lat}
                    lng={d.lng}
                  />
                </p>
              </section>

              <p className="max-w-prose text-sm">
                <a
                  href={reportSafetyHref(d.province)}
                  className="inline-flex min-h-11 items-center text-muted underline-offset-4 hover:underline"
                  data-ke="report-safety-link"
                >
                  {t("reportSafetyConcern")}
                </a>
              </p>
              <p className="max-w-prose text-xs leading-5 text-subtle">
                {[
                  facilityLabel,
                  updatedLabel ? `${t("updatedLabel")} ${updatedLabel}` : "",
                  live ? t("liveListingLine") : "",
                  t("freeListingNotAd"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          {data.nearby.length ? (
            <ListingRail
              title={t("similar")}
              items={liveLookingOnly(data.nearby)}
              seeAllHref={localePath("/search", locale)}
              className="mt-12 first:mt-12"
            />
          ) : null}
        </div>
        <aside
          className="ke-listing-summary ke-panel mx-4 hidden h-fit space-y-3 rounded-2xl border border-border px-5 py-5 shadow-card lg:mx-0 lg:mr-4 lg:block"
          style={{ gridRow: 2, top: "calc(var(--ke-header-h, 4rem) + 1rem)" }}
          aria-labelledby="listing-next-step"
          data-ke="listing-action-summary"
        >
          <h2 id="listing-next-step" className="font-display text-xl font-semibold">
            {locale === "fr" ? "Votre prochaine étape" : "Your next step"}
          </h2>
          {parentActions ? (
            <p className="text-sm text-muted" data-ke="listing-next-step-lead">
              {nextStepLead}
            </p>
          ) : null}
          <div className="mt-3 grid gap-1.5">
            <ListingActions />

            <ListingMoreActions>
              <ListingOverflowItems />
              <div className="px-1 py-1">
                <ShareListingButton
                  slug={d.slug}
                  name={name}
                  appearance="labeled"
                  className="w-full"
                />
                <FreeListingShareActions
                  slug={d.slug}
                  name={name}
                  lat={d.lat}
                  lng={d.lng}
                  {...directionsPlace}
                />
              </div>
            </ListingMoreActions>
            {parentActions ? (
              <SaveListingButton
                daycareId={d.id}
                nextPath={localePath(`/daycare/${slug}`, locale)}
                appearance="ghost"
              />
            ) : null}
          </div>
          <p className="mt-3 text-xs text-subtle">{t("privacyNote")}</p>
        </aside>
      </article>

      {!requestOpen && !tourOpen && !infoOpen && !messageOpen && !galleryOpen ? (
        <div className={LISTING_BAR_CLASS} data-ke="listing-sticky-bar">
          <div
            className="mx-auto flex max-w-lg items-center gap-2"
            data-ke={parentActions ? "listing-parent-actions" : undefined}
          >
            <div className="ke-sticky-facts min-w-0 flex-1" data-ke="listing-sticky-facts">
              {subsidy ? (
                <ListingBadges item={ranked} compact feeOnly />
              ) : feeFromLine ? (
                <p className="ke-sticky-fee">{feeFromLine}</p>
              ) : null}
              {actionStatus ? (
                <p className="ke-sticky-status" data-tone={actionStatus.tone}>
                  {actionStatus.title}
                </p>
              ) : subsidy || feeFromLine ? null : (
                <p className="ke-sticky-kind">{facilityLabel}</p>
              )}
            </div>
            {parentActions ? (
              <>
                {tourReady ? (
                  <Button
                    variant="secondary"
                    className="ke-sticky-round size-11 min-h-11 min-w-11 shrink-0 rounded-full p-0 touch-manipulation"
                    aria-label={t("listingMessageCentre")}
                    data-ke="listing-sticky-message-button"
                    onClick={onMessage}
                  >
                    <MessageSquare className="size-5" aria-hidden />
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    className="ke-sticky-round size-11 min-h-11 min-w-11 shrink-0 rounded-full p-0 touch-manipulation"
                    aria-label={t("getDirections")}
                    onClick={() => void openDirections(d.lat, d.lng, name, directionsPlace)}
                  >
                    <MapPinned className="size-5" aria-hidden />
                  </Button>
                )}
                <Button
                  className="min-h-11 min-w-0 shrink whitespace-normal rounded-full px-5 touch-manipulation"
                  data-ke="listing-sticky-cta"
                  onClick={primaryAction}
                >
                  {primaryLabel}
                </Button>
              </>
            ) : ownEdit ? (
              <ListingEditLink />
            ) : null}
          </div>
        </div>
      ) : null}

      <RequestSpotSheet
        daycare={d}
        open={requestOpen}
        intent="spot"
        onClose={() => setRequestOpen(false)}
      />
      <RequestTourSheet
        daycare={d}
        open={tourOpen}
        unclaimed={!tourReady}
        onClose={() => setTourOpen(false)}
        onRequestInfo={() => setInfoOpen(true)}
      />
      <RequestInfoSheet daycare={d} open={infoOpen} onClose={() => setInfoOpen(false)} />
      <RequestMessageSheet daycare={d} open={messageOpen} onClose={() => setMessageOpen(false)} />
      <CompareBar hidden={infoOpen || requestOpen || tourOpen || messageOpen} />
    </Shell>
  );
}

const FACILITY_LABEL: Record<FacilityType, CopyKey> = {
  child_care_centre: "facilityTypeCentre",
  family_home: "facilityTypeHome",
  group_home: "facilityTypeGroupHome",
  nursery_preschool: "facilityTypeNursery",
  school_age: "facilityTypeSchool",
};

function facilityTypeLabelKey(type: FacilityType): CopyKey {
  return FACILITY_LABEL[type];
}

function ListingOffers({
  amenities,
  mealsOn,
  offerings,
}: {
  amenities?: string | null;
  mealsOn: boolean;
  offerings: ReturnType<typeof emptyMealOfferings>;
}) {
  const { locale } = useCopy();
  const loc = locale === "fr" ? "fr" : "en";
  const offer = listingOfferGroups(amenities, loc);
  const meals = publicMealSummary(offerings, loc, mealsOn);
  if (!meals.lines.length && !meals.legacyOnly && !offer.groups.length) return null;
  return (
    <>
      {meals.lines.length || meals.legacyOnly ? (
        <div data-ke="listing-meals">
          <MealPublicSummary offerings={offerings} legacyMeals={mealsOn} locale={loc} />
        </div>
      ) : null}
      {offer.groups.length ? (
        <section data-ke="listing-offers">
          <h2 className="font-display text-[1.375rem] font-semibold leading-snug">
            {loc === "fr" ? "Ce que cette garderie offre" : "What this daycare offers"}
          </h2>
          {offer.groups.map((group) => (
            <div key={group.id} className="mt-4">
              <h3 className="text-base font-semibold">{group.title}</h3>
              <ul className="mt-2 space-y-2 text-base leading-7">
                {group.items.slice(0, 6).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {group.items.length > 6 ? (
                <details className="mt-1">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-semibold">
                    {loc === "fr" ? "Tout afficher" : "Show all"}
                  </summary>
                  <ul className="space-y-2 text-base leading-7">
                    {group.items.slice(6).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="ke-fact">
      <dt className="text-[11px] leading-4 text-muted">{label}</dt>
      <dd className="truncate text-sm font-medium leading-5">{value}</dd>
    </div>
  );
}

function PriceRow({ label, value, extra }: { label: string; value: string; extra: string }) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-1.5">
      <span>{label}</span>
      <span className="shrink-0 tabular-nums">
        {value}
        {extra ? <span className="ml-2 text-xs text-muted">{extra}</span> : null}
      </span>
    </li>
  );
}

/** A press made on the first paint that the loaded page carries out. */
type FirstPaintAsk = "tour" | "info" | "message" | "save";

/** About this centre: the same block in the loaded page and in its first paint. */
function ListingAbout({
  desc,
  tagline,
  aidNote,
}: {
  desc: string;
  tagline: string;
  aidNote: boolean;
}) {
  const { t, locale } = useCopy();
  if (!(desc || tagline || "").trim()) return null;
  return (
    <section data-ke="listing-about">
      <h2 className="font-display text-2xl">{t("listingAboutCentre")}</h2>
      {tagline.trim() && tagline !== desc ? (
        <p className="mt-2 max-w-prose text-base leading-7">{tagline}</p>
      ) : null}
      {desc.length > 180 ? (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="block max-w-prose text-base font-normal leading-7 text-fg line-clamp-4 group-open:hidden">
              {desc}
            </span>
            <span className="inline-flex min-h-11 items-center text-sm font-semibold">
              {locale === "fr" ? "Voir plus" : "Show more"}
            </span>
          </summary>
          <p className="ke-listing-expand mt-2 hidden max-w-prose text-base leading-7 text-fg group-open:block">
            {desc}
          </p>
        </details>
      ) : (
        <p className="mt-2 max-w-prose text-base leading-7 text-fg">{desc}</p>
      )}
      {aidNote ? (
        <p className="mt-3 text-sm text-muted">
          {t("feesAndSubsidies")}: {t("aidOnListing")}
        </p>
      ) : null}
    </section>
  );
}

/** Wording the loaded page and its first paint share, so the two can never say different things. */
function listingNextStepLead(tourReady: boolean, locale: string): string {
  return tourReady
    ? locale === "fr"
      ? "Consultez les heures de visite ou demandez au centre de vous renseigner."
      : "See posted tour times, or ask the daycare about a visit."
    : locale === "fr"
      ? "Demandez des renseignements à cette garderie. Le centre vous répond dès qu’il le peut."
      : "Ask this daycare for information. The centre replies when it can.";
}
function listingAskVisitLabel(locale: string): string {
  return locale === "fr" ? "Demander une visite" : "Ask about a visit";
}
function listingLicensedWord(locale: string): string {
  return locale === "fr" ? "Permis" : "Licensed";
}
function listingCityBackLabel(
  cityHub: NonNullable<ReturnType<typeof cityHubDefForPlace>>,
  locale: string,
): string {
  return locale === "fr"
    ? `Garderies à ${cityHubCityName(cityHub, "fr")}`
    : `Daycare in ${cityHubCityName(cityHub, "en")}`;
}

const LISTING_BAR_CLASS = `ke-safe-x fixed inset-x-0 z-20 border-t border-border bg-surface/95 [--ke-pad-x:0.75rem] py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden bottom-[var(--ke-keyboard,0px)] [[data-channel=app]:not([data-keyboard=open])_&]:bottom-[calc(5rem+var(--ke-safe-bottom,0px))]`;

/**
 * A listing before its reviews, openings by month and nearby centres have arrived
 * (Kyle approved this on 3 Dec 2026: "the loading version matches the real page").
 *
 * It is built from the same pieces as the loaded page, in the same order, from the listing
 * the server already sent: the photo with Back, Share and Save, the name and place, the
 * chips, the action card with the same buttons, At a glance and About. What only the full
 * read knows (openings by month, fees table, inspections, reviews, the map, nearby centres)
 * keeps its heading and a quiet placeholder, so nothing below changes shape when it lands.
 * The server sealed this listing for the viewer: a home daycare has no street here.
 */
function ListingFirstPaint({
  d,
  joined,
  slug,
  onAsk,
  photo,
  onPhoto,
  galleryOpen,
  onGalleryOpen,
}: {
  d: Daycare;
  /** Null when the server could not tell in time: the card is a placeholder, not a guess. */
  joined: boolean | null;
  slug: string;
  /** Keeps a tap made while loading; the loaded page runs it. */
  onAsk: (kind: FirstPaintAsk) => void;
  /** The photo viewer's state lives in the page, so an open viewer stays open when the page loads. */
  photo: number;
  onPhoto: (index: number) => void;
  galleryOpen: boolean;
  onGalleryOpen: (open: boolean) => void;
}) {
  const { t, locale } = useCopy();
  const chrome = useRoleChrome();
  const fr = locale === "fr";
  const ownsListing = chrome.ownedSlugs.includes(d.slug);
  const actionMode = listingActionModeForChrome(chrome, ownsListing);
  const parentActions = showsParentListingActions(actionMode);
  const name = displayCentreName(fr ? d.nameFr : d.name);
  const desc = displayListingText(fr ? d.descriptionFr : d.description);
  const hours = displayListingText(fr ? d.hoursFr : d.hours);
  const tagline = displayListingText(fr ? d.taglineFr : d.tagline);
  const address = displayListingText(d.address);
  const showCentreFees = listingFeeNotes(d).priceList;
  const hasPublicFees =
    showCentreFees &&
    [d.infantMonthly, d.toddlerMonthly, d.preschoolMonthly, d.partTimeMonthly].some(
      (amount) => publicMonthlyFee(amount, d) != null,
    );
  const classified = classifyListingPhotos(d.photos);
  const photos = [classified.storefront, ...classified.interiors].filter(Boolean);
  photos.sort((a, b) => Number(isOfficialBuildingPhoto(b)) - Number(isOfficialBuildingPhoto(a)));
  const ownPhotos = ownerUploadedPhotos(photos).filter((src) => !isFailedPhotoUrl(src));
  const showsKidEasePhoto = ownPhotos.length === 0;
  const gallery = showsKidEasePhoto
    ? explorePhotoSlides(
        d.id,
        photos.filter((src) => src !== LISTING_PLACEHOLDER),
      )
    : ownPhotos;
  const cityHub = cityHubDefForPlace(d.city, d.province);
  const heroBack = cityHub
    ? { to: "/daycare/city/$city" as const, city: cityHub.slug }
    : { to: "/search" as const };
  const facilityLabel = t(facilityTypeLabelKey(classifyFacilityType(d).type));
  const neighbourhood = (d.addressPlace || "")
    .split(/[·,]/)
    .map((part) => part.trim())
    .find((part) => part && part.toLowerCase() !== d.city.toLowerCase() && !/\d/.test(part));
  const publicPlace = neighbourhood
    ? `${neighbourhood} · ${d.city}, ${d.province}`
    : `${d.city}, ${d.province}`;
  const agesLabel = standardAgeLabelsForListing(d, fr ? "fr" : "en").join(" · ");
  const licensed = publicLicenseBadge(d);
  const approved = publicApprovalEligible(d);
  const subsidy = listingSubsidy(d);
  const offerClaim = chrome.role !== "government" && showPublicClaimPrompt(d);
  const tourReady = joined === true;
  const primaryLabel = tourReady ? t("requestTour") : t("requestInfo");
  const nextStepLead = listingNextStepLead(tourReady, locale);
  const vacancy = honestVacancy(d);
  const vacancyNote = vacancyLine(d, t, locale);
  const actionStatus =
    joined !== null && (vacancy.kind === "open" || vacancy.kind === "waitlist")
      ? {
          tone: vacancy.kind === "open" ? ("open" as const) : ("wait" as const),
          title:
            vacancy.kind === "open"
              ? `${vacancy.spots} ${vacancy.spots === 1 ? t("spotOne") : t("spots")}`
              : t("waitlist"),
          note: vacancyNote.kind !== "unknown" ? vacancyNote.text : undefined,
        }
      : null;
  const callHref = publicTelHref(d.phone);
  const siteHref = publicWebsiteHref(d.website);
  const directionsPlace = {
    address: d.addressProtected ? "" : address,
    city: d.city,
    province: d.province,
    postalCode: d.addressProtected ? "" : d.postalCode,
  };
  const ask = (kind: FirstPaintAsk) => () => onAsk(kind);
  const onMessage = ask("message");
  const noop = () => undefined;
  // The same line the loaded page prints under the map. A home daycare gets its area, never a street.
  const whereLine = d.addressProtected
    ? d.addressPlace || `${d.city}, ${d.province}`
    : `${address}, ${d.city}, ${d.province} ${d.postalCode}`;
  const later = (lines: string) => (
    <div className="ke-first-paint-later mt-3 space-y-2" aria-hidden="true">
      <div className={`ke-skel w-full rounded-xl ${lines}`} />
    </div>
  );

  return (
    <Shell>
      <main
        data-ke="listing-desk"
        data-first-paint="true"
        aria-busy="true"
        // Save opens its own sheet and keeps its own state. Pressed here, it would be thrown away
        // a moment later with the first paint, so the press is kept for the loaded page's button.
        onClickCapture={(event) => {
          if (!(event.target as HTMLElement).closest('[data-ke="save-listing"]')) return;
          event.preventDefault();
          event.stopPropagation();
          onAsk("save");
        }}
        className="ke-listing-page ke-listing-read mx-auto min-w-0 w-full max-w-none pb-[calc(14rem+env(safe-area-inset-bottom))]"
      >
        <div className="min-w-0 md:mb-6 md:px-4 md:pt-4 lg:col-span-2 lg:ke-gutter">
          <ListingHeroGallery
            photos={gallery}
            index={photo}
            onIndex={onPhoto}
            open={galleryOpen}
            onOpenChange={onGalleryOpen}
            back={heroBack}
            slug={d.slug}
            name={name}
            daycareId={d.id}
            nextPath={localePath(`/daycare/${slug}`, locale)}
            photoId="listing-photos"
            claim={offerClaim}
            showSave={parentActions}
          />
          {showsKidEasePhoto ? (
            <p
              className="mt-2 px-4 text-sm text-muted md:px-0"
              data-ke="listing-kidease-photo-note"
            >
              {t("listingKidEasePhotoNote")}
            </p>
          ) : null}
        </div>
        <div className="ke-gutter">
          <header className="ke-listing-head mt-1">
            <Link
              to={
                cityHub
                  ? localePath(`/daycare/city/${cityHub.slug}`, locale)
                  : localePath("/search", locale)
              }
              className="ke-listing-backlink"
              data-ke="listing-backlink"
            >
              <ChevronLeft className="size-[18px]" aria-hidden />
              {cityHub ? listingCityBackLabel(cityHub, locale) : t("backToExplore")}
            </Link>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1" data-ke="listing-name">
                <div className="flex flex-wrap items-start gap-x-1">
                  <h1 className="min-w-0 font-display text-[1.6rem] font-extrabold leading-tight tracking-[-0.03em] md:text-[2rem]">
                    {name}
                  </h1>
                  {showVerifiedCheck(d) ? <VerifiedCheck className="mt-1 shrink-0" /> : null}
                </div>
              </div>
              {gallery.length ? null : (
                <ShareListingButton
                  slug={d.slug}
                  name={name}
                  appearance="icon"
                  className="ke-listing-share-bare shrink-0"
                />
              )}
              <div className="ke-listing-title-actions" data-ke="listing-title-actions">
                <ShareListingButton slug={d.slug} name={name} appearance="labeled" />
                {parentActions ? (
                  <SaveListingButton
                    daycareId={d.id}
                    nextPath={localePath(`/daycare/${slug}`, locale)}
                    appearance="ghost"
                    showLabel
                  />
                ) : null}
              </div>
            </div>
            <p className="mt-2 text-base text-muted" data-ke="listing-place-type">
              {facilityLabel} · {publicPlace}
            </p>
            {d.province &&
            d.licenseNumber &&
            (d.licenseStatus === "matched" || d.registryMatchState === "matched") &&
            String(d.amenities || "")
              .toLowerCase()
              .includes("licensed") ? (
              <p
                className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-full bg-[#e8eeff] px-3 text-sm font-bold text-[#1A3790]"
                data-ke="listing-licensed-pill"
              >
                {listingLicensedWord(locale)} · {d.province}
              </p>
            ) : null}
            <ListingCategoryChips listing={d} />
            {d.addressProtected ? (
              <p className="mt-2 max-w-prose text-sm" data-ke="home-address-note">
                {t("homeAddressNote")}
              </p>
            ) : null}
            {approved || licensed ? (
              <p
                className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                data-ke="listing-trust-line"
              >
                {approved ? (
                  <KidEaseApprovalStrip eligible={publicApprovalEligible(d)} variant="inline" />
                ) : licensed ? (
                  <TrustBadge badge={licensed} compact />
                ) : null}
              </p>
            ) : null}
            <ListingBadges item={d} compact feeOnly />
          </header>
          <ListingJumpNav />
          <div className="mt-6">
            <div id="listing-overview" className="ke-listing-sections min-w-0 scroll-mt-24">
              {joined === null ? (
                <div
                  className="ke-listing-action"
                  data-ke="listing-action-card"
                  data-joined="unknown"
                  aria-hidden="true"
                >
                  <div className="ke-action-card">
                    <div className="ke-skel h-12 w-full rounded-full" />
                    <div className="ke-skel h-12 w-full rounded-full" />
                    <div className="ke-skel h-6 w-2/3 rounded-full" />
                  </div>
                </div>
              ) : (
                <ListingActionCard
                  joined={tourReady}
                  parent={parentActions}
                  status={actionStatus}
                  fee={subsidy ? <ListingBadges item={d} compact feeOnly /> : null}
                  lead={parentActions ? nextStepLead : undefined}
                  primary={
                    parentActions
                      ? {
                          label: primaryLabel,
                          onClick: ask(tourReady ? "tour" : "info"),
                          tour: tourReady,
                        }
                      : null
                  }
                  onMessage={parentActions && tourReady ? onMessage : null}
                  waitlistHref={parentActions && tourReady ? "#listing-availability-details" : null}
                  secondary={
                    parentActions
                      ? {
                          label: tourReady ? t("requestInfo") : listingAskVisitLabel(locale),
                          onClick: ask(tourReady ? "info" : "tour"),
                        }
                      : null
                  }
                  call={callHref ? { href: callHref, onClick: noop } : null}
                  website={siteHref ? { href: siteHref, onClick: noop } : null}
                  onDirections={() => void openDirections(d.lat, d.lng, name, directionsPlace)}
                  claim={offerClaim ? { id: d.id, q: name } : null}
                  more={
                    <ListingMoreActions>
                      <div className="px-1 py-1">
                        <ShareListingButton
                          slug={d.slug}
                          name={name}
                          appearance="labeled"
                          className="w-full"
                        />
                      </div>
                    </ListingMoreActions>
                  }
                />
              )}

              <section className="ke-listing-glance" data-ke="listing-glance">
                <h2 className="font-display text-2xl">{t("listingGlance")}</h2>
                <ListingHeaderPills item={d} agesLabel={agesLabel} hours={hours} feeFrom={0} />
              </section>

              <ListingAbout desc={desc} tagline={tagline} aidNote={!hasPublicFees} />

              <section id="listing-availability-details" className="scroll-mt-24">
                <h2 className="font-display text-2xl">{t("listingOpenings")}</h2>
                {later("h-28")}
              </section>

              <section
                id="listing-subsidies"
                className="ke-listing-subsidies scroll-mt-24"
                aria-label={t("feesAndSubsidies")}
              >
                <h2 className="font-display text-2xl">{t("listingFeesTitle")}</h2>
                {subsidy ? (
                  <div className="ke-fee-program" data-ke="listing-fee-program">
                    <ListingBadges item={d} compact feeOnly />
                  </div>
                ) : null}
                {later("h-10")}
              </section>

              <section id="listing-licence" className="scroll-mt-24" data-ke="listing-things">
                <h2 className="font-display text-[1.375rem] font-semibold leading-snug">
                  {t("listingLicenceSafety")}
                </h2>
                {later("h-24")}
              </section>

              <section id="listing-reviews" className="scroll-mt-24">
                <h2 className="font-display text-2xl">{t("listingReviewsTitle")}</h2>
                <p className="mt-2 max-w-prose text-sm text-muted" data-ke="verified-review-note">
                  {t("verifiedReviewNote")}
                </p>
              </section>

              <section id="listing-location" className="scroll-mt-24" data-ke="listing-location">
                <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">
                  {t("listingWhere")}
                </h2>
                {later("h-44")}
                <p className="mt-3 text-sm text-muted" data-ke="listing-address">
                  {whereLine}
                </p>
              </section>
            </div>
          </div>
        </div>
      </main>

      {galleryOpen ? null : (
        <div className={LISTING_BAR_CLASS} data-ke="listing-sticky-bar" data-first-paint="true">
          <div
            className="mx-auto flex max-w-lg items-center gap-2"
            data-ke={parentActions ? "listing-parent-actions" : undefined}
          >
            <div className="ke-sticky-facts min-w-0 flex-1" data-ke="listing-sticky-facts">
              {subsidy ? <ListingBadges item={d} compact feeOnly /> : null}
              {actionStatus ? (
                <p className="ke-sticky-status" data-tone={actionStatus.tone}>
                  {actionStatus.title}
                </p>
              ) : subsidy ? null : (
                <p className="ke-sticky-kind">{facilityLabel}</p>
              )}
            </div>
            {parentActions && joined !== null ? (
              <>
                {tourReady ? (
                  <Button
                    variant="secondary"
                    className="ke-sticky-round size-11 min-h-11 min-w-11 shrink-0 rounded-full p-0 touch-manipulation"
                    aria-label={t("listingMessageCentre")}
                    data-ke="listing-sticky-message-button"
                    onClick={onMessage}
                  >
                    <MessageSquare className="size-5" aria-hidden />
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    className="ke-sticky-round size-11 min-h-11 min-w-11 shrink-0 rounded-full p-0 touch-manipulation"
                    aria-label={t("getDirections")}
                    onClick={() => void openDirections(d.lat, d.lng, name, directionsPlace)}
                  >
                    <MapPinned className="size-5" aria-hidden />
                  </Button>
                )}
                <Button
                  className="min-h-11 min-w-0 shrink whitespace-normal rounded-full px-5 touch-manipulation"
                  data-ke="listing-sticky-cta"
                  onClick={ask(tourReady ? "tour" : "info")}
                >
                  {primaryLabel}
                </Button>
              </>
            ) : null}
          </div>
        </div>
      )}
    </Shell>
  );
}

/**
 * B04: while the full listing loads, the old placeholder said requests would
 * show once the listing "opened", with no button. That only meant the page
 * was still loading. Keep real buttons here; the ask opens once loaded.
 */
function EarlyListingActions({ locale }: { locale: string }) {
  const fr = locale === "fr";
  const chrome = useRoleChrome();
  // Same rule as the loaded page: a daycare (or a role still loading) gets no parent asks.
  if (!showsParentListingActions(listingActionModeForChrome(chrome, false))) return null;
  return (
    <div className="mt-3 space-y-2" data-ke="listing-early-actions">
      <p className="sr-only">
        {fr
          ? "La fiche se charge. Vous pouvez déjà faire une demande."
          : "This listing is loading. You can already send a request."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          to="."
          search={{ ask: "spot" }}
          className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-fg"
          data-ke="listing-early-spot"
        >
          {fr ? "Demander une place" : "Request a spot"}
        </Link>
        <Link
          to="."
          search={{ ask: "waitlist" }}
          className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-border"
          data-ke="listing-early-waitlist"
        >
          {fr ? "Liste d’attente" : "Join the waitlist"}
        </Link>
      </div>
    </div>
  );
}
