/**
 * Loading placeholders must settle. A fetch that hangs or fails becomes an
 * error state with "Try again" within LOADER_WATCHDOG_MS, never a spinner forever.
 * Pure apart from the capture call, so scripts/loader-settle.test.mjs loads it in Node.
 */
import { capturePostHogEvent } from "./posthog.ts";
import { exceptionTypeName, sanitizeExceptionMessage } from "./posthog-errors.ts";
import { reportError } from "./observe.ts";

/** The longest a parent waits before a stuck placeholder turns into "Try again". */
export const LOADER_WATCHDOG_MS = 10_000;

export type LoaderSurface = "search" | "parent-explore" | "parent-children" | "parent-extras";

export type LoaderOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "timeout" | "error"; error: Error };

function asError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error;
  return new Error(typeof error === "string" && error ? error : fallback);
}

/** Resolve once: the value, or an error / timeout outcome. Never rejects, never hangs. */
export function settleLoader<T>(promise: Promise<T>, ms = LOADER_WATCHDOG_MS): Promise<LoaderOutcome<T>> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, reason: "timeout", error: new Error("loader-timeout") });
    }, ms);
    promise.then(
      (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ ok: true, value });
      },
      (error: unknown) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ ok: false, reason: "error", error: asError(error, "loader-error") });
      },
    );
  });
}

/**
 * Run once more after a short pause when the first try fails (a cold function
 * or a dropped phone connection). `canRetry` stops it when the page moved on.
 */
export async function retryOnce<T>(run: () => Promise<T>, canRetry: () => boolean = () => true, delayMs = 600): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!canRetry()) throw error;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (!canRetry()) throw error;
    return run();
  }
}

/** A slow network is expected. Sentry hears about a timeout only when it repeats. */
export const LOADER_TIMEOUT_REPORT_AFTER = 2;
export const LOADER_TIMEOUT_WINDOW_MS = 10 * 60_000;

const timeoutLog = new Map<LoaderSurface, number[]>();

/** True for a watchdog timeout or an aborted / timed-out fetch, not a real bug. */
export function isLoaderTimeout(error: unknown, reason: "timeout" | "error"): boolean {
  if (reason === "timeout") return true;
  if (!(error instanceof Error)) return false;
  return error.name === "AbortError" || error.name === "TimeoutError" || /\b(search|loader)-timeout\b/.test(error.message);
}

/**
 * Count a timeout for this surface and say whether it should reach Sentry:
 * the second one within LOADER_TIMEOUT_WINDOW_MS does (KIDEASE-8). Exported for tests.
 */
export function shouldReportLoaderTimeout(
  surface: LoaderSurface,
  now = Date.now(),
  log: Map<LoaderSurface, number[]> = timeoutLog,
): boolean {
  const recent = (log.get(surface) ?? []).filter((at) => now - at < LOADER_TIMEOUT_WINDOW_MS);
  recent.push(now);
  log.set(surface, recent);
  return recent.length >= LOADER_TIMEOUT_REPORT_AFTER;
}

/**
 * One $exception per failed loader, tagged with the page surface. A single
 * timeout is not reported to Sentry: the page already shows "Try again".
 */
export function captureLoaderFailure(surface: LoaderSurface, error: unknown, reason: "timeout" | "error" = "error"): void {
  const err = asError(error, `${surface}-${reason}`);
  try {
    const timeout = isLoaderTimeout(err, reason);
    if (!timeout || shouldReportLoaderTimeout(surface)) {
      reportError(err, { route: surface, extra: { surface, reason: timeout ? "timeout" : reason, repeated: timeout } });
    }
    capturePostHogEvent("$exception", {
      $exception_type: exceptionTypeName(err),
      $exception_message: sanitizeExceptionMessage(err),
      $exception_source: surface,
      surface,
      reason,
    });
  } catch {
    /* telemetry never breaks the page */
  }
}
