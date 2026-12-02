import * as Sentry from "@sentry/react";
import { shouldStartTelemetry, type AnalyticsConsent } from "@/lib/analytics-consent";
import { isNative } from "@/lib/native";
import { registerErrorCapture, type ObserveContext } from "@/lib/observe";
import {
  SENTRY_DENY_URLS,
  SENTRY_IGNORE_ERRORS,
  SENTRY_PUBLIC_DSN_ENV,
  scrubSentryEvent,
  scrubSentrySpan,
  sentryDataCollection,
  sentryTracesSampleRate,
} from "@/lib/sentry-shared";

/** Static `import.meta.env.VITE_*` so Vite inlines the public DSN at build time. */
function publicDsn() {
  return String(import.meta.env[SENTRY_PUBLIC_DSN_ENV] ?? import.meta.env.VITE_PUBLIC_SENTRY_DSN ?? "").trim();
}

/** Git sha inlined at build (vite define). Matches the server release and the source-map upload. */
export function clientRelease(): string | undefined {
  const sha = String(import.meta.env.VITE_RELEASE_SHA ?? "").trim();
  return sha || undefined;
}

function clientEnvironment() {
  // Vercel's environment at build time (vite define): production, preview, or development.
  const deploy = String(import.meta.env.VITE_DEPLOY_ENV ?? "").trim();
  if (deploy) return deploy;
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  if (env?.PROD) return "production";
  return env?.MODE || "development";
}

export function sentryBrowserEnabled() {
  return Boolean(publicDsn() && Sentry.getClient());
}

/** Website and the native app both wait for Allow analytics. */
export function shouldStartSentryBrowser(input?: { native?: boolean; consent?: AnalyticsConsent }): boolean {
  if (input) return shouldStartTelemetry("sentry", input);
  if (typeof window === "undefined") return false;
  return shouldStartTelemetry("sentry", { native: isNative() });
}

/** Init once in the browser. No-op when the public DSN is unset or consent is missing. */
export function initSentryBrowser() {
  if (typeof window === "undefined") return false;
  if (Sentry.getClient()) return true;
  if (!shouldStartSentryBrowser()) return false;
  const dsn = publicDsn();
  if (!dsn) return false;

  const environment = clientEnvironment();
  Sentry.init({
    dsn,
    environment,
    release: clientRelease(),
    dataCollection: sentryDataCollection(),
    tracesSampleRate: sentryTracesSampleRate(environment),
    ignoreErrors: [...SENTRY_IGNORE_ERRORS],
    denyUrls: [...SENTRY_DENY_URLS],
    beforeSend(event) {
      return scrubSentryEvent(event);
    },
    beforeSendSpan(span) {
      return scrubSentrySpan(span);
    },
    integrations: [Sentry.browserTracingIntegration()],
  });

  registerErrorCapture((error, context) => {
    captureClientError(error, context);
  });
  return true;
}

export function captureClientError(error: Error, context: ObserveContext = {}) {
  if (!Sentry.getClient()) return;
  Sentry.captureException(error, {
    tags: { route: context.route || "app" },
    extra: context.extra,
  });
}
