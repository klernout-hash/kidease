/** Shared settle/reject timers so boot, auth, and ranking cannot hang forever. */

export const BOOT_SETTLE_MS = 8000;
export const SESSION_SETTLE_MS = 8000;
export const SQL_SETTLE_MS = 6000;
export const LOADER_SETTLE_MS = 6000;
/**
 * /provider server render only. The daycare desk's first HTML waits at most
 * this long for its data, then sends the shell and the browser loads Today
 * through the same server functions. At 6 s (plus the page around it) the
 * document took 12 s or more on production (Dec 4).
 */
export const PROVIDER_FIRST_PAINT_MS = 2500;
/**
 * SSR must flush the shell before catalogue / SQL settle. A warm query still
 * lands in the document; a slow one does not hold the white screen.
 */
export const PAINT_BUDGET_MS = 450;
/**
 * Home `/` only. A warm catalogue still lands in the first HTML. A slow query
 * must not hold the hero — the live chips stay blank until the real count arrives.
 */
/** Keep the first listing photo in the HTML. 200 ms often painted an empty home. */
export const HOME_PAINT_BUDGET_MS = 800;
/** Header geo is sync in practice. Cap it so a stuck server fn cannot blank the document. */
export const ORIGIN_BUDGET_MS = 300;

export function rejectAfter(ms: number, message: string): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error(message)), ms);
  });
}

export function resolveAfter<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(value), ms);
  });
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function withTimeoutFallback<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return withTimeout(promise, ms, "timeout").catch(() => fallback);
}

/**
 * Resolve when `promise` settles, or `{ ready: false }` when the paint budget
 * expires. The underlying work is not cancelled — callers must not await it
 * past this budget if it sits on the SSR critical path.
 */
export function withPaintBudget<T>(
  promise: Promise<T>,
  ms = PAINT_BUDGET_MS,
): Promise<{ value: T | null; ready: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ value: null, ready: false });
    }, ms);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ value, ready: true });
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ value: null, ready: true });
      },
    );
  });
}
