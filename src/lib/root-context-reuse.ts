/**
 * Desk tab switches (Today -> Calendar) only change the search on the same
 * path. The root beforeLoad made seven server calls on every one of them, and
 * the old page stayed on screen until all seven came back (2 s or more on a
 * phone). A search-only change on the same path now reuses the root context
 * the last full load returned, so the next desk paints at once.
 *
 * Always loads again: a new path, the same URL again (reload or
 * router.invalidate), a language or store signal in the URL, a degraded
 * session read, and anything older than ten minutes.
 */
export type RootReuseEntry<T> = { pathname: string; search: string; at: number; value: T };

export const ROOT_REUSE_MS = 10 * 60 * 1000;

const URL_SIGNALS = /(?:^|[?&#])(?:lang|ke_store|store|channel)=/i;

export function canReuseRootContext<T>(
  prev: RootReuseEntry<T> | null | undefined,
  pathname: string,
  search: string,
  now: number,
  ttlMs: number = ROOT_REUSE_MS,
): prev is RootReuseEntry<T> {
  if (!prev) return false;
  if (prev.pathname !== pathname) return false;
  if (prev.search === search) return false;
  if (URL_SIGNALS.test(search) || URL_SIGNALS.test(prev.search)) return false;
  const age = now - prev.at;
  return age >= 0 && age < ttlMs;
}
