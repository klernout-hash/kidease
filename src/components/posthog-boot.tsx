import { isDemoWorkspaceEmail } from "@/lib/demo-account";
import { useEffect } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { isInternalQaTraffic } from "@/lib/internal-qa";
import { isStoreReviewerEmail } from "@/lib/reviewer-accounts";
import {
  identifyPostHogUser,
  quietPostHogForStoreReviewer,
  resetPostHogIdentity,
  resumePostHogAfterReviewer,
  startPostHog,
  syncInternalQa,
} from "@/lib/posthog";
import { captureRetentionTouch } from "@/lib/retention";

/**
 * Mount once in the root shell. Initializes PostHog on the client only after
 * Allow, including inside Capacitor. Pageviews, autocapture, privacy-masked
 * web session replay, feature flags. Identifies the Better Auth user by
 * account id when a real session is present.
 * Missing VITE_PUBLIC_POSTHOG_KEY is a no-op: the app still boots.
 */
export function PostHogBoot({ captureExceptions = false }: { captureExceptions?: boolean }) {
  const { user, isPending } = useCurrentUserState();

  useEffect(() => {
    // The product-events library stays off the first paint. A tap starts it
    // immediately. Otherwise it starts once the browser is idle, or after a
    // few seconds, so a landing pageview still records if they stay.
    // startPostHog still no-ops until Allow.
    // Exception capture stays off unless FEATURE_POSTHOG_ERRORS_LIVE is on.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      startPostHog({ captureExceptions });
      captureRetentionTouch();
    };
    // A tap must paint first: starting analytics inside the tap's own frame made the
    // very first tap on a page slow (INP). Start it just after the next paint instead.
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
  }, [captureExceptions]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    syncInternalQa(
      isInternalQaTraffic({
        email: user?.primaryEmail,
        search: window.location.search,
        cookie: document.cookie,
        webdriver: navigator.webdriver === true,
      }),
    );
  }, [user]);

  useEffect(() => {
    if (isPending) return;
    // Store-review and Admin > Demo workspace accounts stay out of product analytics.
    if (user && (isStoreReviewerEmail(user.primaryEmail) || isDemoWorkspaceEmail(user.primaryEmail))) {
      quietPostHogForStoreReviewer();
      return;
    }
    resumePostHogAfterReviewer();
    if (user && !user.isDevFallback) identifyPostHogUser(user.id);
    else resetPostHogIdentity();
  }, [user, isPending]);

  return null;
}
