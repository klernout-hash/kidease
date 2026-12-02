import type { CapacitorConfig } from "@capacitor/cli";

/** Production WebView origin. Override with CAP_SERVER_URL for on-device live reload only. */
export const CAP_PROD_SERVER_URL = "https://www.kidease.ca";
export const CAP_PROD_HOSTNAME = "www.kidease.ca";
export const CAP_APP_ID = "ca.kidease.app";
export const CAP_APP_NAME = "KidEase";

/**
 * When-in-use only. Shown on the iOS / Android location prompt.
 * Parent daycare finder — never background / always-on location.
 */
export const LOCATION_WHEN_IN_USE_EN =
  "KidEase uses your location only while you search so we can show licensed daycares near you. Location is not used in the background.";
export const LOCATION_WHEN_IN_USE_FR =
  "KidEase utilise votre position uniquement pendant la recherche afin d’afficher les garderies autorisées près de vous. La position n’est pas utilisée en arrière-plan.";

function resolveRemoteUrl(): string {
  const override = process.env.CAP_SERVER_URL?.trim();
  return override || CAP_PROD_SERVER_URL;
}

function hostnameOf(url: string, fallback: string): string {
  try {
    return new URL(url).hostname || fallback;
  } catch {
    return fallback;
  }
}

const remote = resolveRemoteUrl();

const config: CapacitorConfig = {
  appId: CAP_APP_ID,
  appName: CAP_APP_NAME,
  webDir: "native-www",
  // Server-render native commerce hide before paint. Not a secret.
  appendUserAgent: "KidEaseNative",
  server: {
    androidScheme: "https",
    iosScheme: "https",
    hostname: hostnameOf(remote, CAP_PROD_HOSTNAME),
    url: remote,
    // Bundled native-www/index.html. Shown when the live site cannot load.
    errorPath: "index.html",
    cleartext: remote.startsWith("http://"),
  },
  plugins: {
    SplashScreen: {
      // Stay up until NativeBoot hides it after first paint. Auto-hide at 1.4s
      // revealed a white WebView while www.kidease.ca was still booting.
      launchShowDuration: 0,
      launchAutoHide: false,
      backgroundColor: "#F6F3EE",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      // LIGHT = dark icons, for the light app (DARK would paint white icons).
      style: "LIGHT",
      backgroundColor: "#F6F3EE",
    },
    Keyboard: {
      resize: "body",
    },
    Geolocation: {
      // When-in-use / precise only. Do not add background location permissions.
    },
    InAppReview: {
      // Native OS 1–5 sheet only. See docs/store-review.md. No launch prompt.
    },
  },
  android: {
    // Mixed content only for on-device http live reload. Store binaries stay https.
    allowMixedContent: remote.startsWith("http://"),
    backgroundColor: "#F6F3EE",
  },
  ios: {
    // CSS safe-area insets cover the notch, Dynamic Island, and home indicator.
    // "never" keeps UIKit from padding the webview a second time.
    contentInset: "never",
    backgroundColor: "#F6F3EE",
    preferredContentMode: "mobile",
    scheme: "KidEase",
  },
};

export default config;
