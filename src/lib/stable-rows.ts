/**
 * Perf (search TBT): after hydration the search page re-reads the same page
 * from the server. The answer is usually identical, but every row is a new
 * object, so all memoized result cards (up to 96) rendered again in one long
 * task. This keeps the previous object for any row whose content is unchanged,
 * and the previous array when nothing changed, so React skips that work.
 * Changed, added, removed or reordered rows still come through as new.
 */
type Row = { id: string };

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function sameRow(a: Row, b: Row): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  const other = b as unknown as Record<string, unknown>;
  const own = a as unknown as Record<string, unknown>;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(other, key)) return false;
    if (!sameValue(own[key], other[key])) return false;
  }
  return true;
}

export function keepUnchangedRows<T extends Row>(previous: readonly T[] | null | undefined, next: T[]): T[] {
  if (!previous || previous.length === 0) return next;
  const byId = new Map<string, T>();
  for (const row of previous) byId.set(row.id, row);
  let changed = previous.length !== next.length;
  const out = next.map((row, index) => {
    const old = byId.get(row.id);
    const kept = old && sameRow(old, row) ? old : row;
    if (kept !== previous[index]) changed = true;
    return kept;
  });
  return changed ? out : (previous as T[]);
}
