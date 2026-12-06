import { Suspense, startTransition, useEffect, useState, type ReactNode } from "react";
import { lazyNamed } from "@/lib/lazy-retry";
import { keepLangParam, type LangSearch } from "@/lib/locale-search";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  redirect,
  Scripts,
  useRouterState,
  type ParsedLocation,
} from "@tanstack/react-router";
import { canReuseRootContext, type RootReuseEntry } from "@/lib/root-context-reuse";
import { isRtl, localeTag } from "@/lib/languages";
import { pathLocale } from "@/lib/locale-path";
import { getVisitorLocale, readFrAuthQc, readFrCaEnabled } from "@/lib/locale-choice";
import { readServerStoreChannel, type ServerStoreRead } from "@/lib/store-channel-request";
import { FrCaDeviceBoot } from "@/components/fr-ca-boot";
import { oldWebViewGuardScript } from "@/lib/old-webview-guard";
import { LocaleChoiceSync } from "@/components/language-select";
import { isDeskShellPath } from "@/lib/desk-shell-path";
import { CopyProvider, useCopy } from "@/lib/use-copy";
import { AuthProvider } from "@/lib/auth/provider";
import { SsrSessionUserProvider, usesSsrSessionUser } from "@/lib/auth/use-current-user";
import { ViewAsProvider } from "@/components/view-as-banner";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { NativeBoot } from "@/components/native-boot";
import { NativeFeelBoot } from "@/components/native-feel-boot";
const NativeCommerceStrip = lazyNamed(() => import("@/components/native-commerce-strip"), "NativeCommerceStrip");
const PushRegistrationBoot = lazyNamed(() => import("@/components/push-explain"), "PushRegistrationBoot");
const GetAlertsPrompt = lazyNamed(() => import("@/components/get-alerts-prompt"), "GetAlertsPrompt");
import { ThemeBoot } from "@/components/theme-boot";
import { CookieConsentBanner } from "@/components/cookie-consent-banner";
import { RouteBack } from "@/components/menu-leaf-back";
import { ScreenHistoryRecorder } from "@/components/history-back";
import { RouteProgress } from "@/components/route-progress";
import { PostHogBoot } from "@/components/posthog-boot";
import { AdultConfirmBoot } from "@/components/adult-confirm-boot";
import { RoleBoot } from "@/components/role-boot";
const KidEaseToaster = lazyNamed(() => import("@/components/kidease-toaster"), "KidEaseToaster");
const TabRoutePrefetch = lazyNamed(() => import("@/components/tab-route-prefetch"), "TabRoutePrefetch");
const OfflineBoot = lazyNamed(() => import("@/components/offline-banner"), "OfflineBoot");
const TimeZoneBoot = lazyNamed(() => import("@/components/time-zone-boot"), "TimeZoneBoot");
const IncomingCallListener = lazyNamed(() => import("@/components/incoming-call-listener"), "IncomingCallListener");
const IncomingVideoAlert = lazyNamed(() => import("@/components/incoming-video-alert"), "IncomingVideoAlert");
const SuccessConfirmHost = lazyNamed(() => import("@/components/success-confirm"), "SuccessConfirmHost");
import { SafeRouteError } from "@/components/safe-error-boundary";
import { installStaleChunkReload, safeErrorCopy } from "@/lib/safe-error";
import { getRoleChrome } from "@/lib/server/role-route";
import { readRuntimeSwitches } from "@/lib/server/runtime-switches";
import { runtimeSwitchSnapshot } from "@/lib/runtime-switches";
import { automationLiveEnv, automationMode } from "@/lib/automations";
import { airbnbUiEnabled, posthogErrorsEnabled } from "@/lib/features";
import { readAirbnbUi } from "@/lib/airbnb-ui-flag";
import { STYLE_NONCE_BOOT } from "@/lib/style-nonce-boot";
import { ensureFrenchCopy } from "@/lib/copy-runtime";
import { SUPPORT_INBOX_EMAIL } from "@/lib/support";
import {
  isAccessProtectedPath,
  nativeAccessPathOutcome,
  nativeAdminNotePathFor,
  nativeShellHidesAdminNow,
} from "@/lib/native-admin";
import {
  microsoftStoreCookieHeader,
  shellBlocksCommerce,
  storeChannelFromSignals,
  type StoreChannel,
} from "@/lib/native-entitlements";
import { a11yPassEnabled } from "@/lib/a11y-pass";
import { SkipLink } from "@/components/skip-link";
import { LiveChatSlot } from "@/components/help-launcher-shell";
import appCss from "../styles.css?url";
import { indiaScreenShown } from "@/lib/india/surface";

const APP_NAME = "KidEase";
const ICON_VER = "20";
const APP_ICON = `/icon-512.png?v=${ICON_VER}`;

function manifestHref(channel: StoreChannel | undefined, dynamicMicrosoft = false): string {
  const file =
    channel === "microsoft" && dynamicMicrosoft
      ? "/api/microsoft-manifest"
      : channel === "microsoft"
        ? "/manifest.microsoft.webmanifest"
        : "/manifest.webmanifest";
  return `${file}?v=${ICON_VER}`;
}

/** Warm the map host. Huawei keeps the static fallback and skips this. */
function mapDnsPrefetch(channel: StoreChannel | undefined, pathname?: string): { rel: "dns-prefetch"; href: string }[] {
  if (channel === "huawei") return [];
  if (pathname === "/" || pathname === "/fr") return [];
  const hosts = ["https://maps.googleapis.com", "https://maps.gstatic.com"];
  return hosts.map((href) => ({ rel: "dns-prefetch" as const, href }));
}

const GUEST_LOCALE = {
  locale: "en" as const,
  explicit: false,
  source: "default" as const,
  suppressGeo: false,
  redirectTo: null as string | null,
};

async function loadRootContext(location: ParsedLocation) {
  const frenchDoc = location.pathname === "/fr" || location.pathname.startsWith("/fr/");
  const frenchPack = frenchDoc ? ensureFrenchCopy() : Promise.resolve();
  const barePath =
    location.pathname.length > 1 && location.pathname.endsWith("/")
      ? location.pathname.slice(0, -1)
      : location.pathname;
  if (barePath === "/account/delete") {
    throw redirect({ href: "/delete-account", statusCode: 301 });
  }
  if (barePath === "/fr/account/delete") {
    throw redirect({ href: "/fr/delete-account", statusCode: 301 });
  }
  const search = `${location.searchStr || ""}${location.hash || ""}`;
  const [, roleChrome, visitorLocale, frCa, frAuthQc, storeRead, airbnbUi, switches] = await Promise.all([
    frenchPack,
    getRoleChrome().catch(() => ({
      signedIn: true,
      role: null as null,
      paid: false,
      planLabel: null,
      renewsOn: null,
      ownedSlugs: [] as string[],
      e2e: false,
      degraded: true,
      subscriptionsEnabled: false,
      govPortalLink: false,
      bgCheckGuide: false,
      sessionUser: null,
    })),
    getVisitorLocale({ data: { pathname: location.pathname, search } }).catch(() => GUEST_LOCALE),
    readFrCaEnabled().catch(() => false),
    readFrAuthQc().catch(() => false),
    readRequestStoreChannel(location.searchStr || ""),
    readAirbnbUi().catch(() => airbnbUiEnabled()),
    readRuntimeSwitches().catch(() => runtimeSwitchSnapshot()),
  ]);
  if (!frenchDoc && visitorLocale.locale === "fr") await ensureFrenchCopy();
  if (visitorLocale.redirectTo) {
    throw redirect({ href: visitorLocale.redirectTo, statusCode: 302 });
  }
  const storeChannel = storeRead.channel;
  const nativeShell = shellBlocksCommerce(storeChannel);
  const hideAdmin = storeRead.hideAdmin;
  // N-27: everyone but the admin account falls through to the route's plain 404.
  if (hideAdmin && isAccessProtectedPath(location.pathname) && nativeAccessPathOutcome(roleChrome.role) === "note") {
    throw redirect({ href: nativeAdminNotePathFor(location.pathname), statusCode: 302 });
  }
  return {
    roleChrome,
    visitorLocale,
    nativeShell,
    storeChannel,
    hideAdmin,
    microsoftSetCookie: storeRead.setCookie,
    a11yPass: a11yPassEnabled(),
    posthogErrors:
      automationMode(posthogErrorsEnabled(), process.env[automationLiveEnv("FEATURE_POSTHOG_ERRORS")]) ===
      "live",
    frCa: frCa === true,
    frAuthQc: frAuthQc === true,
    airbnbUi,
    switches,
    ...(storeRead.appleLiveActivities ? { appleLiveActivities: true as const } : {}),
    ...(storeRead.appleShortcuts ? { appleShortcuts: true as const } : {}),
    ...(storeRead.appleHomeWidget ? { appleHomeWidget: true as const } : {}),
    ...(storeRead.playUpdates ? { playUpdates: true as const } : {}),
    ...(storeRead.playShortcuts ? { playShortcuts: true as const } : {}),
    ...(storeRead.playIntegrity ? { playIntegrity: true as const } : {}),
    ...(storeRead.msShareTarget ? { msShareTarget: true as const } : {}),
    ...(storeRead.msProtocol ? { msProtocol: true as const } : {}),
    ...(storeRead.msWidgets ? { msWidgets: true as const } : {}),
    ...(storeRead.msShortcuts ? { msShortcuts: true as const } : {}),
    ...(storeRead.msBadging ? { msBadging: true as const } : {}),
    ...(storeRead.msStoreUrl ? { msStoreUrl: storeRead.msStoreUrl } : {}),
    ...(storeRead.samsungStore ? { samsungStore: true as const } : {}),
    ...(storeRead.samsungPush ? { samsungPush: true as const } : {}),
    ...(storeRead.huaweiAlertPush ? { huaweiAlertPush: true as const } : {}),
    ...(storeRead.huaweiAppLinking ? { huaweiAppLinking: true as const } : {}),
    ...(storeRead.huaweiReview ? { huaweiReview: true as const } : {}),
    ...(storeRead.huaweiGallery ? { huaweiGallery: true as const } : {}),
    ...(storeRead.amazonDeepLink ? { amazonDeepLink: true as const } : {}),
  };
}

let rootReuse: RootReuseEntry<RootContext> | null = null;

type RootContext = Awaited<ReturnType<typeof loadRootContext>>;

function seedRootReuse(value: Partial<RootContext> | null | undefined, pathname: string, search: string) {
  if (rootReuse || typeof window === "undefined" || !value) return;
  const chrome = value.roleChrome;
  if (!chrome || typeof chrome.signedIn !== "boolean" || chrome.degraded) return;
  if (!value.visitorLocale || !value.switches) return;
  rootReuse = {
    pathname,
    search,
    at: Date.now(),
    value: value as RootContext,
  };
}

export const Route = createRootRoute({
  beforeLoad: async ({ location }) => {
    if (typeof window === "undefined") return loadRootContext(location);
    const search = `${location.searchStr || ""}${location.hash || ""}`;
    // Only a signed-in desk context is reused: a sign-in that only changes the
    // search (login steps) must never keep the signed-out chrome.
    if (rootReuse?.value.roleChrome.signedIn === true && canReuseRootContext(rootReuse, location.pathname, search, Date.now())) {
      rootReuse = { ...rootReuse, search };
      return rootReuse.value;
    }
    const value = await loadRootContext(location);
    rootReuse = value.roleChrome.degraded ? null : { pathname: location.pathname, search, at: Date.now(), value };
    return value;
  },
  errorComponent: (props) => {
    const path = typeof window !== "undefined" ? window.location.pathname : "";
    const copy = safeErrorCopy(path);
    return (
      <SafeRouteError
        {...props}
        links={
          <>
            <a href="/search">{copy.explore}</a>
            <a href="/">{copy.home}</a>
            <a href={`mailto:${SUPPORT_INBOX_EMAIL}`}>{copy.support}</a>
          </>
        }
      />
    );
  },
  headers: ({ match }) => {
    const setCookie = match.context.microsoftSetCookie;
    if (!setCookie) return undefined;
    return { "set-cookie": setCookie };
  },
  // Keep ?lang=fr on every in-app link (inbox threads, sidebar, menu).
  search: {
    middlewares: [({ search, next }) => keepLangParam(search as LangSearch, next(search) as LangSearch) as typeof search],
  },
  head: ({ match }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover, shrink-to-fit=no" },
      { name: "theme-color", content: "#1A3790" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: APP_NAME },
      { name: "application-name", content: APP_NAME },
      ...(match.context.storeChannel === "microsoft"
        ? [
            { name: "msapplication-TileColor", content: "#1A3790" },
            { name: "msapplication-TileImage", content: APP_ICON },
          ]
        : []),
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: `/favicon.svg?v=${ICON_VER}` },
      { rel: "icon", type: "image/png", sizes: "16x16", href: `/favicon-16.png?v=${ICON_VER}` },
      { rel: "icon", type: "image/png", sizes: "32x32", href: `/favicon-32.png?v=${ICON_VER}` },
      { rel: "icon", type: "image/x-icon", href: `/favicon.ico?v=${ICON_VER}` },
      {
        rel: "icon",
        type: "image/png",
        sizes: "192x192",
        href: `/icons/icon-192.png?v=${ICON_VER}`,
      },
      { rel: "icon", type: "image/png", sizes: "512x512", href: APP_ICON },
      { rel: "stylesheet", href: appCss },
      {
        rel: "manifest",
        href: manifestHref(
          match.context.storeChannel,
          match.context.msShareTarget === true ||
            match.context.msProtocol === true ||
            match.context.msWidgets === true ||
            match.context.msShortcuts === true,
        ),
      },
      { rel: "apple-touch-icon", sizes: "180x180", href: `/apple-touch-icon.png?v=${ICON_VER}` },
      { rel: "apple-touch-icon", sizes: "512x512", href: APP_ICON },
      { rel: "apple-touch-icon", href: APP_ICON },
      { rel: "apple-touch-icon-precomposed", href: APP_ICON },
      {
        rel: "preload",
        href: "/fonts/plus-jakarta-sans-latin.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "preload", href: "/logo-transparent.svg?v=17", as: "image", type: "image/svg+xml" },
      ...mapDnsPrefetch(match.context.storeChannel, (match as { pathname?: string }).pathname),
    ],
  }),
  component: RootDocument,
});

/** Call chunks wait until a tap or a few seconds, so they miss the first paint. */
function AfterFirstPaint({ children }: { children: ReactNode }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let open = false;
    const start = () => {
      if (open) return;
      open = true;
      startTransition(() => setShow(true));
    };
    // Mount them after the tap has painted, as a low-priority update, so the tap
    // itself stays quick (INP).
    const afterPaint = () => requestAnimationFrame(() => window.setTimeout(start, 0));
    const opts = { once: true, passive: true } as const;
    window.addEventListener("pointerdown", afterPaint, opts);
    window.addEventListener("keydown", afterPaint, opts);
    const idle =
      typeof requestIdleCallback === "function" ? requestIdleCallback(start, { timeout: 4000 }) : undefined;
    const timer = window.setTimeout(start, 4000);
    return () => {
      window.removeEventListener("pointerdown", afterPaint);
      window.removeEventListener("keydown", afterPaint);
      if (idle !== undefined) cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, []);
  if (!show) return null;
  return <Suspense fallback={null}>{children}</Suspense>;
}

async function readRequestStoreChannel(search: string): Promise<ServerStoreRead> {
  if (typeof window !== "undefined") {
    const signals = {
      userAgent: window.navigator.userAgent,
      search: window.location.search || search,
      cookie: document.cookie,
    };
    return {
      channel: storeChannelFromSignals(signals),
      setCookie: microsoftStoreCookieHeader(signals, { secure: window.location.protocol === "https:" }),
      hideAdmin: nativeShellHidesAdminNow(),
    };
  }
  return readServerStoreChannel({ data: { search } }).catch(() => ({
    channel: storeChannelFromSignals({ search }),
    setCookie: null,
    hideAdmin: false,
  }));
}

function RootDocument() {
  useEffect(() => installStaleChunkReload(), []);
  // The first tab switch after a cold load can reuse the context it loaded with.
  const loadedContext = Route.useRouteContext({ select: (s) => s as Partial<RootContext> });
  const loadedPath = useRouterState({ select: (s) => s.location.pathname });
  const loadedSearch = useRouterState({ select: (s) => `${s.location.searchStr || ""}${s.location.hash || ""}` });
  useEffect(() => seedRootReuse(loadedContext, loadedPath, loadedSearch), [loadedContext, loadedPath, loadedSearch]);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const nativeShell = Route.useRouteContext({ select: (s) => Boolean(s.nativeShell) });
  const hideAdmin = Route.useRouteContext({ select: (s) => Boolean(s.hideAdmin) });
  const storeChannel = Route.useRouteContext({ select: (s) => s.storeChannel ?? "web" });
  const a11yPass = Route.useRouteContext({ select: (s) => Boolean(s.a11yPass) });
  const posthogErrors = Route.useRouteContext({ select: (s) => Boolean(s.posthogErrors) });
  const airbnbUi = Route.useRouteContext({ select: (s) => s.airbnbUi === true });
  const huaweiReview = Route.useRouteContext({ select: (s) => s.huaweiReview === true });
  // The signed-in account the server saw for this request: desks paint on the first render.
  const sessionUser = Route.useRouteContext({ select: (s) => s.roleChrome?.sessionUser ?? null });
  const guestView = Route.useRouteContext({
    select: (s) => Boolean(s.roleChrome && "guestView" in s.roleChrome && s.roleChrome.guestView === true),
  });
  const copy = useCopy();
  const { locale, t } = copy;
  const deskShell = isDeskShellPath(pathname);
  // India screens (closed pilot): none of the Canadian boots below mount there.
  // False for every Canadian page, and for the 404 at /in while India is off.
  const indiaScreen = useRouterState({ select: (s) => indiaScreenShown(s.matches) });
  const lang =
    pathLocale(pathname) === "fr" || locale === "fr" ? "fr-CA" : locale === "en" ? "en-CA" : localeTag(locale);
  return (
    <html
      lang={lang}
      dir={pathLocale(pathname) !== "fr" && isRtl(locale) ? "rtl" : "ltr"}
      className="antialiased"
      data-channel={deskShell ? "app" : "website"}
      data-desk={deskShell ? "1" : "0"}
      data-native={hideAdmin ? "1" : undefined}
      data-runtime={nativeShell ? "native" : "web"}
      data-store={storeChannel}
      data-theme="light"
      data-resolved-theme="light"
      data-ui={airbnbUi ? "airbnb-v1" : undefined}
      data-huawei-review={huaweiReview ? "1" : undefined}
      suppressHydrationWarning
    >
      <head>
        {/* Very first: an engine below the bundle's minimum (WebView 69, 83) gets an update screen before any app JS. */}
        <script
          dangerouslySetInnerHTML={{
            // Server-only: the script already ran from the HTML and React keeps
            // that text on hydration. import.meta.env.SSR is false in the client
            // build, so the builder is not shipped in the client bundle.
            __html: import.meta.env.SSR
              ? oldWebViewGuardScript({
                  title: t("webviewUpdateTitle"),
                  body: t("webviewUpdateBody"),
                  action: t("webviewUpdateAction"),
                  deviceTitle: t("webviewUpdateDeviceTitle"),
                  deviceBody: t("webviewUpdateDeviceBody"),
                })
              : "",
          }}
        />
        {/* First: shims for old engines (Fire OS / Chrome 91 WebView). */}
        <script src="/legacy-boot.js?v=3" />
        <script
          data-ke-style-nonce=""
          dangerouslySetInnerHTML={{ __html: STYLE_NONCE_BOOT }}
        />
        <style
          dangerouslySetInnerHTML={{
            __html:
              "html,body{margin:0;background:#f6f8fd;color:#0d1433}" +
              "html[data-ke-launch-hold] [data-ke=home-discovery-surface]{display:none!important}" +
              "[data-ke=launch-shell]{display:none}" +
              "html[data-ke-launch-hold] [data-ke=launch-shell]{display:flex!important;min-height:70dvh;align-items:center;justify-content:center;padding:24px}" +
              'html[data-resolved-theme="dark"],html[data-resolved-theme="dark"] body{background:#101218;color:#f4f1ea}' +
              ".ke-skel{border-radius:14px;background:#ececef}" +
              'html[data-resolved-theme="dark"] .ke-skel{background:#272d3a}' +
              "img.ke-photo{background-color:#ececef}" +
              "[data-ke-mark]{display:inline-flex;flex-direction:column}" +
              "[data-ke-mark] img{display:block;object-fit:contain;max-width:80px;max-height:80px}" +
              "[data-ke-mark=sm] img{width:36px;height:36px}" +
              "[data-ke-mark=md] img{width:64px;height:64px}" +
              "[data-ke-mark=lg] img{width:80px;height:80px}" +
              'html[data-native="1"] a[href="/admin"],html[data-native="1"] a[href^="/admin?"],html[data-native="1"] a[href^="/admin/"],html[data-native="1"] a[href^="/admin-"],html[data-native="1"] [data-desk="admin"],html[data-native="1"] [data-ke="admin-desk"],html[data-native="1"] [data-ke="admin-guest-view"]{display:none!important}',
          }}
        />
        <link rel="preload" href={appCss} as="style" />
        <link rel="preconnect" href="https://media.kidease.ca" />
        {/* Route preloads (home hero) start before the blocking boot scripts. */}
        {/* Before route modules, so a missing chunk can reload once. */}
        <script src="/asset-recover.js?v=2" />
        <HeadContent />
        <script src="/channel-boot.js?v=11" />
        {/* Bump v when theme-boot.js changes (edge keeps boot scripts a long time). */}
        <script src="/theme-boot.js?v=3" />
        {/* Versioned: the edge keeps boot scripts for a long time. Bump v when look-boot.js changes. */}
        <script src="/look-boot.js?v=2" />
        {/* iOS / Android / web conventions (message bubbles, status wording). Bump v when ui-platform-boot.js changes. */}
        <script src="/ui-platform-boot.js?v=1" />
      </head>
      <body className="flex min-h-[100dvh] w-full min-w-0 flex-col overflow-x-clip">
        <SkipLink enabled={a11yPass && !nativeShell} />
        <PreviewHostBridge />
        <CopyProvider value={copy}>
        <SsrSessionUserProvider user={usesSsrSessionUser(pathname) ? sessionUser : null} guestView={guestView}>
        <AuthProvider>
          <ViewAsProvider>
          <ThemeBoot />
          {indiaScreen ? null : <LocaleChoiceSync />}
          {indiaScreen ? null : <FrCaDeviceBoot />}
          <NativeBoot />
          <NativeFeelBoot />
          <Suspense fallback={null}>
            {indiaScreen ? null : <NativeCommerceStrip />}
            {indiaScreen ? null : <PushRegistrationBoot />}
            {indiaScreen ? null : nativeShell ? null : <GetAlertsPrompt />}
          </Suspense>
          {indiaScreen ? null : <PostHogBoot captureExceptions={posthogErrors} />}
          {indiaScreen ? null : <RoleBoot />}
          {indiaScreen ? null : <AdultConfirmBoot />}
          <RouteProgress />
          <ScreenHistoryRecorder />
          <div id="main-content" tabIndex={-1} className="flex w-full min-w-0 flex-1 flex-col outline-none">
            <div className="ke-standalone-back ke-gutter mx-auto w-full max-w-6xl"><RouteBack placement="standalone" /></div>
            {indiaScreen ? null : <CookieConsentBanner />}
            <Outlet />
          </div>
          {indiaScreen ? null : <LiveChatSlot />}
          {indiaScreen ? null : (
          <AfterFirstPaint>
            <TimeZoneBoot />
            <OfflineBoot />
            <TabRoutePrefetch />
            <IncomingCallListener />
            <IncomingVideoAlert />
          </AfterFirstPaint>
          )}
          </ViewAsProvider>
          <Suspense fallback={null}>
            <KidEaseToaster />
            <SuccessConfirmHost />
          </Suspense>
        </AuthProvider>
        </SsrSessionUserProvider>
        </CopyProvider>
        <Scripts />
      </body>
    </html>
  );
}
