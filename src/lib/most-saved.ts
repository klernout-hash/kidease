/**
 * "Most saved by parents" home row (Kyle, 3 Dec 2026: "most saved by parents in its city
 * over the last 90 days"). A small-count rule keeps anyone from working out who saved what:
 * a centre counts only when at least MIN_SAVERS different parents saved it, and the row
 * shows only when at least MIN_CENTRES centres qualify. Counts never leave the server.
 */
export const MOST_SAVED_DAYS = 90;
export const MOST_SAVED_MIN_SAVERS = 3;
export const MOST_SAVED_MIN_CENTRES = 3;
export const MOST_SAVED_MAX = 12;

export type SaverCount = { daycareId: string; savers: number };

/** Ids in order (most saved first), or [] when the small-count rule is not met. */
export function mostSavedIds(rows: readonly SaverCount[]): string[] {
  const qualifying = rows
    .filter((row) => typeof row.daycareId === "string" && row.daycareId && Number(row.savers) >= MOST_SAVED_MIN_SAVERS)
    .sort((a, b) => Number(b.savers) - Number(a.savers) || a.daycareId.localeCompare(b.daycareId));
  if (qualifying.length < MOST_SAVED_MIN_CENTRES) return [];
  return qualifying.slice(0, MOST_SAVED_MAX).map((row) => row.daycareId);
}

/** Keep the listings the page already has, in most-saved order. */
export function mostSavedRows<T extends { id: string }>(rows: readonly T[], ids: readonly string[]): T[] {
  if (ids.length < MOST_SAVED_MIN_CENTRES) return [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const out = ids.map((id) => byId.get(id)).filter((row): row is T => Boolean(row));
  return out.length >= MOST_SAVED_MIN_CENTRES ? out : [];
}
