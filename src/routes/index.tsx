import { HomeQuickActions } from "@/components/home-quick-actions";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { uniqueCentres } from "@/lib/same-centre";
import { useInNativeShell } from "@/lib/use-native-shell";
import { JsonLd } from "@/components/json-ld";
import { MARKETING_PAGE_SEO, organizationGraphJsonLdScript, pageSeoHead } from "@/lib/page-seo";
import { Suspense, useEffect, useMemo, useState } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { BadgeCheck, Camera, Lock, MapPin, MessageCircle, ListChecks } from "lucide-react";
import { HeroClaimStrip } from "@/components/hero-claim-strip";
const HomeHowVideo = lazyNamed(() => import("@/components/home-how-video"), "HomeHowVideo");
import { Shell } from "@/components/shell";
import { HomeCareTypeRow, type BrowseDaycareType } from "@/components/facility-type-rails";
import { CareCategoryIcon } from "@/components/care-category-icon";
import { getHomeCareType, setHomeCareType, subscribeHomeCareType } from "@/lib/home-care-selection";
import { HomeLaptopCategories } from "@/components/home-laptop-categories";
import { HomeDiscovery } from "@/components/home-discovery";
import { RecentlyViewedRow } from "@/components/recently-viewed-row";
import { Button } from "@/components/ui/button";
import {
  FeelPhoto,
} from "@/components/building-photo";
import { ChipButton } from "@/components/chip";
import { CARD_SIZES, CARD_WIDTHS, STEP_SIZES, photoSrcSet, photoUrl } from "@/lib/photo";
import { explorePhotoSlides } from "@/components/photo-carousel";
import { featuredDaycares } from "@/lib/server/daycares";
import { QUERY_STALE_MS, dedupedQuery } from "@/lib/fn-query";
import { BootPending } from "@/components/boot-pending";
import { HOME_PAINT_BUDGET_MS, ORIGIN_BUDGET_MS, withPaintBudget, withTimeoutFallback } from "@/lib/timeout";
import { clearSavedOrigin, readSavedOrigin } from "@/lib/geo";
import {
  coerceDirectoryOrigin,
  isChosenSavedOrigin,
  productHomeOrigin,
  readClientTimeZone,
  searchOriginOrWinnipeg,
  shouldForgetSavedOrigin,
  trustedSavedOrigin,
} from "@/lib/default-origin";
import { resolveRequestSearchOrigin } from "@/lib/server/request-origin";
import { useAppStore } from "@/lib/store";
import { useCopy } from "@/lib/use-copy";
import { uniqueById } from "@/lib/utils";
import { publicListings } from "@/lib/listing-visibility";
import { isClaimVerified } from "@/lib/trust";
import { readRecent } from "@/lib/recent";
import { isSafeSitemapSlug } from "@/lib/sitemap";
import { localePath } from "@/lib/locale-path";
import { ParentNextTour } from "@/components/parent-next-tour";
import { DeskHomeTitle } from "@/components/parent-explore-hello";
import { useRoleChrome } from "@/components/role-chrome";
import { ExploreAgeTiles } from "@/components/explore-age-tiles";
import { MobileSearchHome } from "@/components/mobile-search-sheet";
import { loadSearchMemory } from "@/lib/server/search-memory";
import { ChangePlaceLink, LocationPrompt } from "@/components/location-prompt";
import { SmartMatchEntry } from "@/components/smart-match";
import { readLiveSearchFlag } from "@/lib/explore-search";
import { compactSearchRadius } from "@/lib/search-radius";
import { HomeContinueCard, ResumeVisitCard } from "@/components/resume-visit";
import { ListingRail } from "@/components/listing-rail";
import { readRecentSearches } from "@/lib/recent-searches";
import { readMobileSearches } from "@/lib/mobile-search-v2";
import { basedOnSearchCity, lastSearchOnDevice } from "@/lib/home-phone";
import { captureMarketplaceFunnel } from "@/lib/marketplace-funnel";
import { featuredHomeAgreement, homeLiveStrip } from "@/lib/home-live-strip";
import type { DaycareCard as Card } from "@/lib/types";
import { honestVacancy, homeRailItems, liveLookingOnly } from "@/lib/now-loops";

const RoleEnrollChooser = lazyNamed(() => import("@/components/role-enroll"), "RoleEnrollChooser");
const RoleEnrollDialog = lazyNamed(() => import("@/components/role-enroll"), "RoleEnrollDialog");
const AirbnbCareCategories = lazyNamed(() => import("@/components/airbnb-screens"), "AirbnbCareCategories");

export function homeValidateSearch(s: Record<string, unknown>) {
  const change = s.change === "1" || s.change === true;
  const live = readLiveSearchFlag(s.live);
  return {
    ...(change ? { change: "1" as const } : {}),
    ...(live ? { live: 1 as const } : {}),
  };
}

export async function loadProductHome(knownAirbnbUi?: boolean) {
  const airbnbUiRead = typeof knownAirbnbUi === "boolean"
    ? Promise.resolve(knownAirbnbUi)
    : import("@/lib/airbnb-ui-flag").then((mod) => mod.readAirbnbUi()).catch(() => false);
  const raw = await withTimeoutFallback(resolveRequestSearchOrigin(), ORIGIN_BUDGET_MS, productHomeOrigin());
  const origin = searchOriginOrWinnipeg(raw);
  try {
    const painted = await withPaintBudget(
      featuredDaycares({ data: { lat: origin.lat, lng: origin.lng, label: origin.label, radiusKm: 25 } }),
      HOME_PAINT_BUDGET_MS,
    );
    const airbnbUi = await airbnbUiRead;
    return {
      featured: Array.isArray(painted.value) ? painted.value : [],
      featuredReady: painted.ready,
      origin,
      airbnbUi,
    };
  } catch {
    const airbnbUi = await airbnbUiRead;
    return {
      featured: [],
      featuredReady: true,
      origin,
      airbnbUi,
    };
  }
}

export type ProductHomeBoot = Awaited<ReturnType<typeof loadProductHome>>;

/** Same photo the first home rail marks eager. Preload that one, not a later claimed card. */
function homeLcpPhoto(rows: Card[]): string | undefined {
  const open = uniqueById(
    homeRailItems(liveLookingOnly(rows)).filter((row) => honestVacancy(row).kind === "open"),
  ).slice(0, 18);
  const pool = open.length ? open : rows;
  // The first card's own photo, or the KidEase picture it shows until the centre adds one.
  const first = pool[0];
  return first ? explorePhotoSlides(first.id, first.photos)[0] : undefined;
}

export const Route = createFileRoute("/")({
  validateSearch: homeValidateSearch,
  loader: ({ context }) => loadProductHome(context.airbnbUi),
  staleTime: 60_000,
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: BootPending,
  head: ({ loaderData }) => {
    const seo = pageSeoHead(MARKETING_PAGE_SEO.home);
    const rows = publicListings(Array.isArray(loaderData?.featured) ? loaderData.featured : []);
    const src = homeLcpPhoto(rows);
    if (!src) return seo;
    return {
      ...seo,
      links: [
        ...seo.links,
        {
          rel: "preload" as const,
          as: "image" as const,
          href: photoUrl(src, 480),
          imageSrcSet: photoSrcSet(src, CARD_WIDTHS),
          imageSizes: CARD_SIZES,
          fetchPriority: "high" as const,
        },
      ],
    };
  },
  component: Home,
});

function Home() {
  const search = Route.useSearch();
  return <HomePage boot={Route.useLoaderData()} liveClaimed={search.live === 1} />;
}

export function HomePage({ boot, liveClaimed = false }: { boot: ProductHomeBoot; liveClaimed?: boolean }) {
  const { t, locale } = useCopy();
  const chrome = useRoleChrome();
  const navigate = useNavigate();
  const nativeShell = useInNativeShell();
  // In the phone app a signed-in daycare owner opens on their Today, not the guest home.
  useEffect(() => {
    if (!nativeShell || chrome.role !== "provider" || chrome.guestView || chrome.pending) return;
    void navigate({ to: "/provider", search: { desk: "today" }, replace: true });
  }, [nativeShell, chrome.role, chrome.guestView, chrome.pending, navigate]);
  const origin = useAppStore((s) => s.origin);
  const originSource = useAppStore((s) => s.originSource);
  const setOrigin = useAppStore((s) => s.setOrigin);
  const liveOnly = useAppStore((s) => s.liveOnly);
  const setLiveOnly = useAppStore((s) => s.setLiveOnly);
  const radiusKm = useAppStore((s) => s.radiusKm);
  // One resolved place for the hero eyebrow and "Open spots in {city}".
  const spotsOrigin = originSource ? origin : boot.origin;
  const spotsCity = (spotsOrigin.label || "").split(",")[0].trim();
  const [homeType, setHomeType] = useState<BrowseDaycareType | undefined>(() => getHomeCareType());
  useEffect(() => subscribeHomeCareType(setHomeType), []);
  const [featured, setFeatured] = useState<Card[]>(publicListings(boot.featured ?? []));
  const [featuredReady, setFeaturedReady] = useState(boot.featuredReady !== false);
  const [recent, setRecent] = useState<Card[]>([]);
  const [enrollOpen, setEnrollOpen] = useState(false);

  useEffect(() => {
    if (!featured.length) return;
    captureMarketplaceFunnel({ step: "explore", source: "home", dest_path: "/search" });
  }, [featured.length]);

  useEffect(() => {
    const timeZone = readClientTimeZone();
    const rawSaved = readSavedOrigin();
    const saved = trustedSavedOrigin(rawSaved, { timeZone });
    // A place the parent picked stays put. NativeBoot has already applied it.
    if (saved && isChosenSavedOrigin(rawSaved)) return;
    const source = useAppStore.getState().originSource;
    if (source === "gps" || source === "manual") return;
    const next = coerceDirectoryOrigin(
      { lat: boot.origin.lat, lng: boot.origin.lng, label: boot.origin.label, source: boot.origin.source },
      timeZone,
    );
    if (saved) {
      // Saved before 3 Dec 2026, so it may be a guess that stuck (Vancouver shown in Winnipeg).
      // Where the visitor is wins once the IP names a Canadian city, and the old save is dropped.
      // With no IP city the old place stays in use.
      if (!shouldForgetSavedOrigin(rawSaved, next)) return;
      clearSavedOrigin();
    }
    setOrigin({ lat: next.lat, lng: next.lng, label: next.label }, next.source);
  }, [boot.origin.lat, boot.origin.lng, boot.origin.label, boot.origin.source, setOrigin]);

  // A signed-in parent may have picked a place on another device. Their account remembers it
  // (the search page already uses it); the home page now does too, so the network's guess
  // never stands in for a city the parent chose. Until that is known, no "Use my location"
  // prompt is shown to them.
  const parentAccount = chrome.role === "parent" && !chrome.guestView;
  const [accountPlaceChecked, setAccountPlaceChecked] = useState(false);
  useEffect(() => {
    if (!parentAccount) return;
    let live = true;
    void loadSearchMemory()
      .catch(() => null)
      .then((result) => {
        if (!live) return;
        const memory = result?.memory;
        const state = useAppStore.getState();
        const picked = state.originSource === "gps" || state.originSource === "manual" || state.originChosen;
        if (memory?.chosen && !picked && !isChosenSavedOrigin(readSavedOrigin())) {
          setOrigin({ lat: memory.lat, lng: memory.lng, label: memory.label, explicit: true }, "manual");
        }
        setAccountPlaceChecked(true);
      });
    return () => {
      live = false;
    };
  }, [parentAccount, setOrigin]);

  useEffect(() => {
    const loc = originSource ? origin : boot.origin;
    let cancelled = false;
    const loadFeatured = () => {
      if (!(loc.label || "").trim()) {
        setFeatured([]);
        setFeaturedReady(true);
        return;
      }
      void dedupedQuery(
        `home-featured:${loc.lat},${loc.lng},${radiusKm},${loc.label ?? ""}`,
        QUERY_STALE_MS,
        () => featuredDaycares({ data: { lat: loc.lat, lng: loc.lng, label: loc.label, radiusKm } }),
        { cacheIf: (rows) => Array.isArray(rows) && rows.length > 0 },
      )
        .then((rows) => {
          if (cancelled) return;
          const next = publicListings(uniqueById(rows));
          setFeatured(next);
          setFeaturedReady(true);
        })
        .catch(() => {
          if (cancelled) return;
          setFeatured([]);
          setFeaturedReady(true);
        });
    };
    // Catalogue XHR waits until the hero request is already in flight.
    const featuredWait = boot.featuredReady;
    const ric = typeof requestIdleCallback === "function" ? requestIdleCallback : null;
    const featuredId = featuredWait
      ? ric
        ? ric(loadFeatured, { timeout: 1500 })
        : window.setTimeout(loadFeatured, 400)
      : null;
    if (!featuredWait) loadFeatured();
    return () => {
      cancelled = true;
      if (featuredId != null) {
        if (ric) cancelIdleCallback(featuredId);
        else window.clearTimeout(featuredId);
      }
    };
  }, [origin, originSource, radiusKm, boot.origin, boot.featuredReady]);

  useEffect(() => {
    function sync() {
      setRecent(readRecent());
    }
    sync();
    window.addEventListener("kidease-recent", sync);
    return () => window.removeEventListener("kidease-recent", sync);
  }, []);
  const publicFeatured = useMemo(() => publicListings(featured), [featured]);
  const claimedLive = useMemo(
    () => publicFeatured.filter((row) => isClaimVerified(row)),
    [publicFeatured],
  );
  const liveCount = useMemo(() => publicFeatured.filter((r) => r.live).length, [publicFeatured]);
  const strip = homeLiveStrip(liveCount, publicFeatured.length);
  const featuredAgreement = featuredHomeAgreement(publicFeatured.length);
  const shown = useMemo(
    () => uniqueCentres(liveOnly ? publicFeatured.filter((r) => r.live) : publicFeatured),
    [publicFeatured, liveOnly],
  );
  const recentPublic = useMemo(
    () => publicListings(recent).filter((row) => isSafeSitemapSlug(row.slug)),
    [recent],
  );
  // The last place searched on this device, read after mount so the first HTML stays the same.
  const [lastSearch, setLastSearch] = useState("");
  useEffect(() => {
    setLastSearch(lastSearchOnDevice(readMobileSearches()[0], readRecentSearches()[0])?.where ?? "");
  }, []);
  const basedOnCity = basedOnSearchCity(lastSearch, spotsOrigin.label);

  const locationRole = chrome.pending ? "other" : chrome.role === "guest" ? "guest" : chrome.role === "parent" ? "parent" : "other";
  const laptopClaim = (
    <a href={localePath("/claim", locale)} data-ke="home-laptop-claim"
      className="ke-home-laptop-only mt-5 flex min-h-11 touch-manipulation items-center justify-center rounded-xl bg-surface-2 px-4 text-center text-sm font-semibold text-fg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
      {t("homePromoClaim")}
    </a>
  );
  const featuredSearch = (
    <>
      <div className="ke-home-laptop-only mb-4 text-center">
        <h1 className="text-[clamp(2rem,3vw,2.75rem)] font-extrabold leading-tight tracking-tight">{t("homeLaptopTitle")}</h1>
        <p className="mt-1.5 text-sm text-muted">{t("homeLaptopSubline")}</p>
      </div>
      <MobileSearchHome
        origin={originSource ? origin : boot.origin}
        radiusKm={radiusKm}
        follow={chrome.role === "guest" && !chrome.pending ? "guest" : "account"}
        onCommit={({ km, ...params }, place) => {
          if (place) setOrigin({ ...place, explicit: true }, place.source);
          void navigate({ to: locale === "fr" ? "/fr/search" : "/search", search: { ...params, ...compactSearchRadius({ km }) } });
        }}
      />
      <div data-ke="home-laptop-location" className="ke-home-laptop-only flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted">
        <span>{t("homeLaptopShowing").replace("{city}", spotsCity || t("nearMe"))}</span>
        <span aria-hidden="true">·</span>
        <LocationPrompt
          inline
          bootSource={boot.origin.source}
          bootLabel={boot.origin.label}
          role={locationRole}
          accountPending={parentAccount && !accountPlaceChecked}
        />
        <span aria-hidden="true">·</span>
        <ChangePlaceLink inline />
        <span aria-hidden="true" className="basis-full" />
        <SmartMatchEntry homeLink />
      </div>
      {/* One bubble under the search bar: "Find my match with AI" beside "Continue where
          you left off" (Kyle, 2 Dec 2026). It saves a row, so listings start higher. */}
      <div
        data-ke="home-hero-pills"
        className="ke-home-bubble mx-auto mt-2 flex min-h-11 w-full max-w-[960px] flex-wrap items-center justify-center gap-x-2.5 [&:has([data-ke=smart-match-open]):has([data-ke=resume-visit])_[data-ke=home-hero-dot]]:inline"
      >
        <SmartMatchEntry card />
        <span aria-hidden="true" data-ke="home-hero-dot" className="hidden text-muted">
          ·
        </span>
        <ResumeVisitCard quiet short />
        <a
          href={localePath("/search", locale)}
          data-ke="desk-continue"
          title={t("resumeVisitPill")}
          className="hidden min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 [[data-desk=1]_&]:inline-flex"
        >
          {t("homeContinue")}
        </a>
      </div>
      {/* Phones and tablets: one swipeable row of category chips with the KidEase category
          pictures (approved draft). Laptops keep the category row in the header. */}
      <div data-ke="home-chips" className="ke-home-chips" role="group" aria-label={t("railByCare")}>
        <span data-ke="home-chip" className="ke-home-chip" aria-current="page">
          <CareCategoryIcon id="all" />
          {t("catAll")}
        </span>
        <a href={`${localePath("/search", locale)}?openings=1`} data-ke="home-chip" className="ke-home-chip">
          <CareCategoryIcon id="open" index={1} />
          {t("sortOpen")}
        </a>
        <HomeCareTypeRow compact toSearch selected={homeType} onSelect={setHomeCareType} city={spotsOrigin.label} />
      </div>
      {/* The city may be only the network's guess (a Winnipeg connection that opens on
          Regina): one small card offers the device's location or a city of their choice. */}
      <LocationPrompt
        bootSource={boot.origin.source}
        bootLabel={boot.origin.label}
        role={locationRole}
        accountPending={parentAccount && !accountPlaceChecked}
      />
      {/* Phones and tablets (approved mock-up, 3 Dec 2026): the "Continue your search" card. */}
      <HomeContinueCard />
      <ExploreAgeTiles audience={chrome.role === "parent" ? "parent" : "guest"} />
      {/* No "Claim it free" for an account that already runs a centre. */}
      {chrome.role === "parent" || chrome.role === "provider" || chrome.ownedSlugs.length > 0 ? null : <HeroClaimStrip />}

      {featuredReady && strip.liveCount > 0 ? (
        <div className="mt-4 flex min-h-11 flex-wrap gap-2" data-ke="home-live-strip">
          <ChipButton on={liveOnly} onClick={() => setLiveOnly(true)}>
            {t(strip.liveLabelKey).replace("{n}", String(strip.liveCount))}
          </ChipButton>
          {featuredAgreement.showChip ? (
            <ChipButton on={!liveOnly} onClick={() => setLiveOnly(false)}>
              {t(strip.secondaryLabelKey).replace("{n}", String(strip.secondaryCount))}
            </ChipButton>
          ) : null}
        </div>
      ) : null}

    </>
  );

  return (
    <Shell
      headerCategories={boot.airbnbUi ? (
        // Sized fallback: a null fallback collapsed the 102px category row for a frame
        // after hydration and pushed the whole page (CLS ~0.28 on phones).
        <Suspense fallback={<div className="ke-header-cats-fallback" aria-hidden="true" />}>
          <AirbnbCareCategories />
        </Suspense>
      ) : (
        <HomeCareTypeRow
          compact
          toSearch
          selected={homeType}
          onSelect={setHomeCareType}
          city={origin.label}
        />
      )}
    >
      <main className="w-full min-w-0">
      <div data-ke="launch-shell" role="status" aria-live="polite" className="w-full text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">KidEase</p>
        <p className="mt-3 text-base font-medium text-fg">
          {locale === "fr" ? "Ouverture de votre espace" : "Opening your space"}
        </p>
      </div>
      <JsonLd json={organizationGraphJsonLdScript(locale === "fr" ? "fr" : "en")} />
      <div className="ke-home w-full min-w-0" data-ke="home-discovery-surface">
      <DeskHomeTitle
        guest={
          <>
            <p className="ke-desk-eyebrow ke-gutter mx-auto hidden w-full pt-3 [[data-desk=1]_&]:block" data-ke="home-eyebrow">
              {spotsCity ? t("exploreEyebrowIn").replace("{city}", spotsCity) : t("exploreEyebrow")}
              {spotsCity ? <ChangePlaceLink /> : null}
            </p>
            <h1 className="ke-desk-title ke-gutter mx-auto w-full pt-4 text-center text-[clamp(1.6rem,4.2vw,2.75rem)] font-extrabold leading-[1.1] tracking-[-0.02em]">
              <span data-ke="home-tagline">{t("tagline")}</span>
              <span data-ke="home-explore-headline">{t("exploreHeadline")}</span>
            </h1>
          </>
        }
      />
      <section data-ke="home-search-hero" className="from-soft border-b border-border bg-bg">
        <div className="ke-gutter mx-auto w-full pb-10 pt-2 md:pb-14">
          {featuredSearch}
        </div>
      </section>
      <HomeLaptopCategories city={spotsOrigin.label} />
      <HomeQuickActions city={spotsOrigin.label} />
      <div className="ke-home-web ke-web-only w-full [[data-channel=app]_&]:hidden">
        {/* Clean look: centres this family opened sit right under the search. */}
        <div className="ke-clean-only ke-gutter mx-auto w-full pt-4">
          <RecentlyViewedRow items={recentPublic} cards />
        </div>

        {/* The rows by category now live once, in the block below, for every screen.
            A second copy here was built and hidden, which doubled the page for no one. */}

        {/* Clean look: the claim line sits here, below the listings, instead of in the hero. */}
        <div className="ke-clean-only ke-gutter mx-auto w-full pb-8">
          <HeroClaimStrip lower />
        </div>

        <div className="ke-classic-only ke-gutter mx-auto w-full">
          <RecentlyViewedRow items={recentPublic} cards />
        </div>

      </div>

      <div className="ke-home-app ke-app-only hidden w-full [[data-channel=app]_&]:block">
        <section className="ke-gutter mx-auto w-full pb-4 pt-2">
          <div className="ke-clean-only pb-5">
            <RecentlyViewedRow items={recentPublic} cards />
          </div>
          <ParentNextTour />
          {/* Rows by category on every screen, phone to TV. Each row scrolls sideways;
              the card size follows the sizing rule in styles.css ("Home rows"). */}
          {!featuredReady || featuredAgreement.showSection ? (
          <div id="featured" data-ke="home-rows">
            <HomeDiscovery
              ready={featuredReady}
              shown={liveClaimed ? claimedLive : shown}
              publicFeatured={publicFeatured}
              placeLabel={spotsOrigin.label}
              laptopClaim={laptopClaim}
              priorityFirst
              liveOnly={liveOnly}
              hasPublic={publicFeatured.length > 0}
              onShowAll={() => setLiveOnly(false)}
              careType={homeType}
              onCareType={(type) => setHomeCareType(type)}
              city={spotsOrigin.label}
            />
          </div>
          ) : laptopClaim}
          <div className="ke-home-laptop-only" data-ke="home-laptop-recent">
            <RecentlyViewedRow items={recentPublic} cards />
          </div>
          <div className="ke-classic-only">
            <RecentlyViewedRow items={recentPublic} cards />
          </div>
          {/* Phones and tablets (approved mock-up, 3 Dec 2026): the promo cards, then the
              "Based on your <city> search" row. styles.css shows them under 900px only. */}
          <div data-ke="home-promos" className="ke-home-promos">
            {chrome.role === "parent" || chrome.role === "provider" || chrome.ownedSlugs.length > 0 ? null : (
              <a href={localePath("/claim", locale)} className="ke-home-promo" data-ke="home-promo-claim">
                <span className="ke-home-promo-text">
                  <span className="ke-home-promo-title">{t("homePromoClaim")}</span>
                  <span className="ke-home-promo-cta">{t("homePromoClaimCta")}</span>
                </span>
                <img src="/photos/care-icons/KidEase_Centres.png" alt="" width={104} height={104} loading="lazy" decoding="async" />
              </a>
            )}
            <SmartMatchEntry promo />
          </div>
          {basedOnCity && featuredReady ? (
            <div data-ke="home-based-on" className="ke-home-based-on">
              <ListingRail
                title={t("homeRowBasedOn").replace("{city}", basedOnCity)}
                items={(liveClaimed ? claimedLive : shown).slice(0, 8)}
                eagerThumbs={false}
                visual
                wide
                showFees={false}
              />
            </div>
          ) : null}
          {chrome.role === "parent" || chrome.role === "provider" || chrome.ownedSlugs.length > 0 ? null : (
            <div data-ke="home-claim-strip-lower">
              <HeroClaimStrip lower />
            </div>
          )}
        </section>
      </div>
      {/* The website's lower half (a laptop or desktop browser with a mouse): how KidEase
          works with the video, the sign-up chooser, why families trust it, what people
          say, and the last call to sign up. It had been hidden since the home page became
          a desk page at every width (30 Nov 2026); Kyle asked for it back on 3 Dec.
          styles.css (ke-website-bottom) shows it on the website only. */}
      <div data-ke="home-web-bottom" className="ke-home-web-bottom w-full">
        <section id="how" aria-labelledby="how-kidease-heading" className="ke-gutter mx-auto w-full py-10 md:py-16">
          <h2 id="how-kidease-heading" className="text-center text-xl tracking-[-0.03em] text-fg md:text-2xl">
            {t("howVideoTitle")}
          </h2>
          <Suspense fallback={null}>
            <HomeHowVideo />
          </Suspense>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <Step
              n="1"
              icon={MapPin}
              title={t("how1t")}
              body={t("how1")}
              photo="/photos/cottage.jpg"
            />
            <Step
              n="2"
              icon={ListChecks}
              title={t("how2t")}
              body={t("how2")}
              photo="/photos/playroom.jpg"
            />
            <Step
              n="3"
              icon={MessageCircle}
              title={t("how3t")}
              body={t("how3")}
              photo="/photos/kitchen.jpg"
            />
          </div>
        </section>

        <section className="bg-surface">
          <div className="ke-gutter mx-auto w-full py-16">
            <div id="enroll">
              <Suspense fallback={<div className="min-h-64" aria-hidden="true" />}>
                <RoleEnrollChooser
                  heading="h2"
                  className="rounded-xl bg-bg p-5 ring-1 ring-border sm:p-8"
                />
              </Suspense>
            </div>

          </div>
        </section>

        <section className="ke-gutter mx-auto w-full py-16">
          <h2 className="text-3xl md:text-4xl">{t("trustWhyTitle")}</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            <Why icon={BadgeCheck} text={t("trustWhy1")} />
            <Why icon={Camera} text={t("trustWhy2")} />
            <Why icon={ListChecks} text={t("trustWhy3")} />
            <Why icon={Lock} text={t("trustWhy4")} />
          </ul>
          <p className="mt-8 max-w-2xl text-muted">{t("trustWhyLocal")}</p>
        </section>

        <section className="bg-surface">
          <div className="ke-gutter mx-auto w-full py-16">
            <h2 className="text-3xl md:text-4xl">{t("quotesTitle")}</h2>
            <p className="mt-4 max-w-2xl text-muted">{t("quotesLead")}</p>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              <Quote body={t("quote1")} by={t("quote1By")} />
              <Quote body={t("quote2")} by={t("quote2By")} />
              <Quote body={t("quote3")} by={t("quote3By")} />
            </div>
          </div>
        </section>

        <section className="bg-primary text-primary-fg">
          <div className="ke-gutter mx-auto max-w-3xl py-16 text-center">
            <h2 className="text-3xl text-primary-fg md:text-4xl">{t("finalCtaTitle")}</h2>
            <p className="mx-auto mt-4 max-w-xl text-primary-fg/90">{t("finalCtaBody")}</p>
            <Button
              size="lg"
              variant="secondary"
              className="mt-8 h-14 min-h-14 px-7 text-base"
              onClick={() => {
                setEnrollOpen(true);
                document
                  .getElementById("enroll")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {t("enrollNow")}
            </Button>
          </div>
        </section>
      </div>
      </div>
      </main>

      <Suspense fallback={null}>
        <RoleEnrollDialog open={enrollOpen} onClose={() => setEnrollOpen(false)} />
      </Suspense>
    </Shell>
  );
}

function Step({
  n: _n,
  icon: Icon,
  title,
  body,
  photo,
}: {
  n: string;
  icon: typeof MapPin;
  title: string;
  body: string;
  photo: string;
}) {
  return (
    <div className="overflow-hidden rounded-xl bg-surface shadow-card ring-1 ring-border">
      <FeelPhoto src={photo} sizes={STEP_SIZES} className="aspect-[16/9] w-full object-cover" />
      <div className="p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
            <Icon className="size-5" />
          </span>
        </div>
        <h3 className="mt-4 text-xl">{title}</h3>
        <p className="mt-2 text-sm text-muted">{body}</p>
      </div>
    </div>
  );
}

function Why({ icon: Icon, text }: { icon: typeof MapPin; text: string }) {
  return (
    <li className="flex gap-3 rounded-xl bg-surface p-4 ring-1 ring-border">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-5" />
      </span>
      <p className="text-sm leading-6 text-fg">{text}</p>
    </li>
  );
}

function Quote({ body, by }: { body: string; by: string }) {
  return (
    <blockquote className="rounded-xl bg-bg p-6 shadow-card ring-1 ring-border">
      <p className="text-sm leading-6 text-fg">“{body}”</p>
      <footer className="mt-4 text-xs font-medium text-muted">{by}</footer>
    </blockquote>
  );
}
