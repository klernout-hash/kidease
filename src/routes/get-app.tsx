import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Download, Laptop, MapPinned, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { BrandMark } from "@/components/brand-mark";
import { FeelBanner } from "@/components/building-photo";
import { Button } from "@/components/ui/button";
import { ShotHome, ShotListing, ShotLogin, ShotSearch } from "@/components/app-shots";
import {
  hasInstallPrompt,
  isIosBrowser,
  isMac,
  isStandalone,
  onInstallChange,
  promptInstall,
} from "@/lib/native";
import { STORE } from "@/lib/store-listing";
import { AMAZON_APPSTORE_URL, isAmazonDevice } from "@/lib/amazon-appstore";
import { amazonListingHref } from "@/lib/amazon/store-link";
import { huaweiGalleryUrl } from "@/lib/huawei/platform";
import { featPayBodyKey } from "@/lib/copy-keys";
import { useRoleChrome } from "@/components/role-chrome";
import { localePath } from "@/lib/locale-path";
import { showStoreComingSoon } from "@/lib/store-placeholders";
import { useCopy } from "@/lib/use-copy";
import { useInNativeShell, useNativeHidesAdmin as useCapacitorShell, useStoreChannel } from "@/lib/use-native-shell";
import { HomeScreenGuide } from "@/components/home-screen-guide";
import { AppStoreStatus } from "@/components/app-store-status";
import { storeGapCopy } from "@/lib/copy-store-gaps";
import { MicrosoftStoreLink } from "@/components/microsoft-store-link";
import { useMicrosoftStoreHref } from "@/lib/use-microsoft-store-href";
import { APP_STORES, appPlatformsLabel, storeLinkAllowed } from "@/lib/app-stores";
import { SamsungStoreLink } from "@/components/samsung-store-link";
import { StoreBadges } from "@/components/store-badges";
import { JsonLd } from "@/components/json-ld";
import { MARKETING_PAGE_SEO, organizationGraphJsonLdScript, pageSeoHead } from "@/lib/page-seo";

export function getAppValidateSearch(s: Record<string, unknown>) {
  return {
    dev: s.dev === "1" || s.dev === 1 || s.dev === true ? ("1" as const) : undefined,
  };
}

export const Route = createFileRoute("/get-app")({
  validateSearch: getAppValidateSearch,
  head: () => pageSeoHead(MARKETING_PAGE_SEO.getApp),
  component: GetApp,
});

const NON_WINDOWS_STORES = APP_STORES.filter((store) => store.id !== "microsoft");

const SHOTS: {
  key: "shotCapHome" | "shotCapSearch" | "shotCapListing" | "shotCapLogin";
  device: "iphone" | "android";
  screen: ReactNode;
}[] = [
  { key: "shotCapHome", device: "iphone", screen: <ShotHome /> },
  { key: "shotCapSearch", device: "iphone", screen: <ShotSearch /> },
  { key: "shotCapListing", device: "android", screen: <ShotListing /> },
  { key: "shotCapLogin", device: "android", screen: <ShotLogin /> },
];

export function GetApp() {
  const { dev } = Route.useSearch();
  return <GetAppScreen dev={dev} />;
}

export function GetAppScreen({ dev }: { dev?: "1" }) {
  const { t, locale } = useCopy();
  const hideCommerce = useInNativeShell();
  const plansOn = useRoleChrome().subscriptionsEnabled === true;
  const storeChannel = useStoreChannel();
  const native = useCapacitorShell();
  const showStores = !native && showStoreComingSoon(storeChannel);
  const huaweiGallery = useRouterState({
    select: (state) => state.matches.some((match) => (match.context as { huaweiGallery?: boolean }).huaweiGallery === true),
  });
  const huaweiHref = huaweiGalleryUrl(huaweiGallery);
  const amazonDeepLink = useRouterState({
    select: (state) => state.matches.some((match) => (match.context as { amazonDeepLink?: boolean }).amazonDeepLink === true),
  });
  const amazonUrl = amazonListingHref(amazonDeepLink, AMAZON_APPSTORE_URL());
  const showDev = dev === "1";
  const [canPrompt, setCanPrompt] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [mac, setMac] = useState(false);
  // Android defaults to Google Play. Amazon leads only on Fire / Silk / KF
  // devices or with the ke_store=amazon cookie. Read after mount (no SSR UA).
  const [amazonDevice, setAmazonDevice] = useState(false);

  useEffect(() => {
    setAmazonDevice(isAmazonDevice(navigator.userAgent, document.cookie));
    setCanPrompt(hasInstallPrompt());
    setInstalled(isStandalone());
    setIos(isIosBrowser());
    setMac(isMac());
    return onInstallChange(() => setCanPrompt(hasInstallPrompt()));
  }, []);

  async function install() {
    const ok = await promptInstall();
    if (ok) setInstalled(true);
  }

  const desc = locale === "fr" ? STORE.descriptionFr : STORE.description;
  // Only name platforms with a live store (APP_STORES). Other languages keep
  // their translated kicker only once the App Store is live too.
  const microsoftHref = useMicrosoftStoreHref();
  const kicker = microsoftHref
    ? storeGapCopy(locale).platforms
    : locale === "en" || locale === "fr"
      ? appPlatformsLabel(locale, NON_WINDOWS_STORES)
      : storeLinkAllowed("apple")
        ? t("getAppKicker")
        : null;
  const amazonFirst = Boolean(amazonUrl) && amazonDevice;
  const installVariant = amazonFirst && showStores ? "secondary" : "primary";

  return (
    <Shell>
      <JsonLd json={organizationGraphJsonLdScript()} />
      <main className="ke-gutter mx-auto max-w-6xl pb-16 pt-8">
        <section
          data-duo-get-app
          className="grid items-center gap-10 md:grid-cols-[1fr_minmax(16rem,20rem)]"
        >
          <div>
            <BrandMark size="md" align="start" />
            {kicker ? <p className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-muted">{kicker}</p> : null}
            <h1 className="mt-3 font-display text-4xl md:text-5xl">{t("getApp")}</h1>
            <p className="mt-4 max-w-md text-muted">{t("getAppLead")}</p>
            <SamsungStoreLink />
            <AppStoreStatus>
              {microsoftHref ? <MicrosoftStoreLink href={microsoftHref} /> : null}
            </AppStoreStatus>
            {showStores && amazonFirst ? (
              <div data-ke="store-coming-soon">
                <StoreBadges
                  huaweiHref={huaweiHref}
                  amazonHref={amazonUrl}
                  lead="amazon"
                  hideMicrosoft
                />
              </div>
            ) : null}
            <div className="mt-6 flex flex-wrap items-center gap-3 max-[430px]:pr-[4.75rem]">
              {installed ? (
                <p className="rounded-md bg-surface px-4 py-3 text-sm ring-1 ring-border">{t("installed")}</p>
              ) : canPrompt ? (
                <Button size="lg" variant={installVariant} onClick={() => void install()}>
                  <Smartphone className="size-4" />
                  {t("installThisDevice")}
                </Button>
              ) : ios ? (
                <p className="max-w-sm text-sm text-muted">{t("installIosHint")}</p>
              ) : mac ? (
                <p className="max-w-sm text-sm text-muted">{t("installMacHint")}</p>
              ) : (
                <Button size="lg" variant={installVariant} asChild>
                  <a href="#add-to-home">
                    <Smartphone className="size-4" />
                    {t("installThisDevice")}
                  </a>
                </Button>
              )}
              <Button size="lg" variant="secondary" asChild>
                <Link to={localePath("/search", locale)}>
                  <MapPinned className="size-4" />
                  {t("getAppBrowse")}
                </Link>
              </Button>
            </div>
            {showStores && !amazonFirst ? (
              <div data-ke="store-coming-soon">
                <StoreBadges
                  huaweiHref={huaweiHref}
                  amazonHref={amazonUrl}
                  lead="play"
                  hideMicrosoft
                />
              </div>
            ) : null}
            {!showStores ? (
              <p className="mt-5 max-w-md text-sm text-muted" data-ke="store-already-in-app">
                {t("storeAlreadyInApp")}
              </p>
            ) : null}
          </div>
          <DeviceFrame device="iphone">
            <ShotSearch />
          </DeviceFrame>
        </section>

        <FeelBanner src="/photos/community.jpg" className="mt-14" photoClassName="aspect-[21/9] max-md:aspect-[16/9]" />

        {mac ? (
          <section className="mt-10 rounded-xl bg-surface p-6 ring-1 ring-border md:p-8">
            <span className="grid size-10 place-items-center rounded-md bg-bg ring-1 ring-border">
              <Laptop className="size-5" strokeWidth={1.6} />
            </span>
            <h2 className="mt-3 font-display text-2xl">{t("addToDock")}</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted">
              <li>{t("dockStep1")}</li>
              <li>{t("dockStep2")}</li>
              <li>{t("dockStep3")}</li>
            </ol>
          </section>
        ) : null}

        {showDev ? (
          <section className="mt-10 rounded-xl bg-surface p-6 ring-1 ring-border md:p-8">
            <span className="grid size-10 place-items-center rounded-md bg-bg ring-1 ring-border">
              <Download className="size-5" strokeWidth={1.6} />
            </span>
            <h2 className="mt-3 font-display text-2xl">{t("xcodeTitle")}</h2>
            <p className="mt-3 text-sm text-muted">{t("xcodeBody")}</p>
            <Button asChild className="mt-5">
              <a href="/store/KidEase-iOS.zip" download>
                <Download className="size-4" />
                {t("downloadXcode")}
              </a>
            </Button>
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
              <Meta k="Bundle ID" v={STORE.bundleId} />
              <Meta k="Version" v={`${STORE.version} (${STORE.build})`} />
            </dl>
          </section>
        ) : null}

        <section className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Feat icon={MapPinned} title={t("featGps")} body={t("featGpsBody")} />
          <Feat icon={Check} title={t("featCentres")} body={t("featCentresBody")} />
          {hideCommerce ? null : <Feat icon={Wallet} title={t("featPay")} body={t(featPayBodyKey(plansOn))} />}
          <Feat icon={ShieldCheck} title={t("featSafe")} body={t("featSafeBody")} />
        </section>

        <section className="mt-14 overflow-hidden rounded-xl bg-primary px-4 py-10 text-primary-fg sm:px-8 md:px-10 md:py-14">
          <h2 className="font-display text-2xl text-primary-fg md:text-3xl">{t("onYourPhone")}</h2>
          <p className="mt-2 max-w-xl text-sm text-primary-fg/80">{t("getAppPhoneLead")}</p>
          <ul className="mt-10 grid grid-cols-2 items-center gap-5 lg:grid-cols-4 lg:gap-8">
            {SHOTS.map((s) => (
              <li key={s.key} className="min-w-0">
                <DeviceFrame device={s.device}>{s.screen}</DeviceFrame>
                <p className="mt-4 text-center text-xs font-medium tracking-wide text-primary-fg/75">{t(s.key)}</p>
              </li>
            ))}
          </ul>
        </section>

        {showDev ? (
          <section id="store-ready" className="mt-14 rounded-xl bg-surface p-6 ring-1 ring-border md:p-8">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Meta k="Bundle ID" v={STORE.bundleId} />
              <Meta k="Version" v={`${STORE.version} (${STORE.build})`} />
              <Meta k={locale === "fr" ? "Cat\u00e9gorie" : "Category"} v={`${STORE.category} / ${STORE.secondaryCategory}`} />
              <Meta k={locale === "fr" ? "Classification" : "Age rating"} v={STORE.ageRating} />
            </dl>
            <pre className="mt-6 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-bg p-4 text-xs text-muted">
              {desc.split("\n").slice(0, 8).join("\n")}
            </pre>
          </section>
        ) : null}

        <nav aria-label={t("helpTitle")} className="mt-10 flex max-[430px]:pr-[4.75rem] flex-wrap gap-x-4 gap-y-2 text-sm">
          <Link to={localePath("/privacy", locale)} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {t("privacy")}
          </Link>
          <Link to={localePath("/terms", locale)} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {t("terms")}
          </Link>
          <Link to={localePath("/cookies", locale)} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {t("cookies")}
          </Link>
          <Link to={localePath("/help", locale)} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {t("helpTitle")}
          </Link>
        </nav>

        <HomeScreenGuide />
      </main>
    </Shell>
  );
}

function Feat({ icon: Icon, title, body }: { icon: typeof MapPinned; title: string; body: string }) {
  return (
    <div className="rounded-xl bg-surface p-5 ring-1 ring-border">
      <span className="grid size-10 place-items-center rounded-md bg-bg ring-1 ring-border">
        <Icon className="size-5" strokeWidth={1.6} />
      </span>
      <h3 className="mt-3 font-display text-lg">{title}</h3>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  );
}

function Meta({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-subtle">{k}</dt>
      <dd className="mt-1 font-medium">{v}</dd>
    </div>
  );
}

function DeviceFrame({ device, children }: { device: "iphone" | "android"; children: ReactNode }) {
  const uid = useId().replace(/:/g, "");
  const iphone = device === "iphone";
  const outerR = iphone ? 32 : 22;
  const bezel = 4;
  const innerR = outerR - bezel;
  return (
    <div className="relative mx-auto w-full max-w-[220px] select-none drop-shadow-[0_14px_18px_rgba(8,16,40,0.28)]">
      <div className={iphone ? "relative aspect-[9/19.5] w-full" : "relative aspect-[9/19.4] w-full"}>
        {iphone ? (
          <>
            <span className="absolute left-[-3px] top-[15.5%] z-20 h-[14px] w-[3px] rounded-l-[2px] bg-[#8a8f99]" />
            <span className="absolute left-[-3px] top-[22.5%] z-20 h-[30px] w-[3px] rounded-l-[2px] bg-[#8a8f99]" />
            <span className="absolute left-[-3px] top-[33%] z-20 h-[30px] w-[3px] rounded-l-[2px] bg-[#8a8f99]" />
            <span className="absolute right-[-3px] top-[27%] z-20 h-[50px] w-[3px] rounded-r-[2px] bg-[#8a8f99]" />
          </>
        ) : (
          <>
            <span className="absolute right-[-3px] top-[19%] z-20 h-[36px] w-[3px] rounded-r-[2px] bg-[#9aa0aa]" />
            <span className="absolute right-[-3px] top-[33%] z-20 h-[54px] w-[3px] rounded-r-[2px] bg-[#9aa0aa]" />
          </>
        )}
        <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible" viewBox="0 0 220 476" aria-hidden>
          <defs>
            <linearGradient id={`${uid}-shell`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#d5d8de" />
              <stop offset="0.1" stopColor="#7a7f8a" />
              <stop offset="0.42" stopColor="#2c3038" />
              <stop offset="0.72" stopColor="#14161b" />
              <stop offset="1" stopColor="#4a4e58" />
            </linearGradient>
            <linearGradient id={`${uid}-shine`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
              <stop offset="0.14" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`${uid}-bezel`} maskUnits="userSpaceOnUse">
              <rect width="220" height="476" fill="#fff" />
              <rect x={bezel} y={bezel} width={220 - bezel * 2} height={476 - bezel * 2} rx={innerR} fill="#000" />
            </mask>
          </defs>
          <rect
            x="0.5"
            y="0.5"
            width="219"
            height="475"
            rx={outerR}
            fill={`url(#${uid}-shell)`}
            stroke="#d7dae0"
            strokeWidth="1.15"
            mask={`url(#${uid}-bezel)`}
          />
          <rect x="0.5" y="0.5" width="219" height="475" rx={outerR} fill={`url(#${uid}-shine)`} mask={`url(#${uid}-bezel)`} />
          <rect
            x={bezel}
            y={bezel}
            width={220 - bezel * 2}
            height={476 - bezel * 2}
            rx={innerR}
            fill="none"
            stroke="#050608"
            strokeWidth="1"
          />
        </svg>
        <div
          className={
            iphone
              ? "absolute inset-0 overflow-hidden rounded-[32px] bg-[#f7f7f8]"
              : "absolute inset-0 overflow-hidden rounded-[22px] bg-[#f7f7f8]"
          }
        >
          {children}
          {iphone ? (
            <span className="pointer-events-none absolute left-1/2 top-[8px] z-20 flex h-[21px] w-[78px] -translate-x-1/2 items-center justify-end rounded-full bg-[#0b0c0f] pr-[8px]">
              <span className="ke-device-lens ke-device-lens-ios size-[7px] rounded-full" />
            </span>
          ) : (
            <span className="ke-device-lens ke-device-lens-android pointer-events-none absolute left-1/2 top-[8px] z-20 size-[8px] -translate-x-1/2 rounded-full" />
          )}
          <span
            className={
              iphone
                ? "pointer-events-none absolute bottom-[7px] left-1/2 z-20 h-[3.5px] w-[86px] -translate-x-1/2 rounded-full bg-[#1c2438]/32"
                : "pointer-events-none absolute bottom-[7px] left-1/2 z-20 h-[3px] w-[70px] -translate-x-1/2 rounded-full bg-[#1c2438]/24"
            }
          />
        </div>
      </div>
    </div>
  );
}
