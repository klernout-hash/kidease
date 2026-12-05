/**
 * Cells with fewer than K records are hidden.
 * A single hidden cell can be worked out from the total, so a neighbour
 * cell is hidden too until the hidden sum is at least K and at least two
 * cells are hidden.
 */

export const K_ANONYMITY = 5;

export function suppressCount(n: number, k = K_ANONYMITY): number | null {
  if (!Number.isFinite(n) || n < 0) return null;
  const whole = Math.floor(n);
  if (whole === 0) return 0;
  if (whole < k) return null;
  return whole;
}

export type CountRow = { n: number };

export type SuppressedRow<T> = T & { n: number | null; suppressed: boolean };

/**
 * Hide small groups. Does not rename them. Callers must drop the label
 * when `suppressed` is true if the label itself would identify the group.
 */
export function suppressRows<T extends CountRow>(rows: readonly T[], k = K_ANONYMITY): SuppressedRow<T>[] {
  const hidden = new Set<T>();
  const bySize = [...rows].sort((a, b) => a.n - b.n);
  for (const row of bySize) {
    if (row.n > 0 && row.n < k) hidden.add(row);
  }
  let hiddenSum = 0;
  for (const row of hidden) hiddenSum += row.n;
  if (hidden.size > 0 && (hidden.size < 2 || hiddenSum < k)) {
    for (const row of bySize) {
      if (hidden.has(row) || row.n <= 0) continue;
      hidden.add(row);
      hiddenSum += row.n;
      if (hidden.size >= 2 && hiddenSum >= k) break;
    }
  }
  return rows.map((row) =>
    hidden.has(row) ? { ...row, n: null, suppressed: true } : { ...row, n: row.n, suppressed: false },
  );
}

/**
 * A total printed next to its cells lets a reader subtract the visible
 * cells and recover the hidden ones. Neighbour suppression does not stop
 * that: a hidden cell is at least 1, so five hidden cells that total 5 are
 * each 1. Release the total only when every cell is shown and the part the
 * cells do not explain is 0 or at least K.
 */
export function releasedTotal(
  total: number,
  cells: readonly { n: number | null; suppressed?: boolean }[],
  k = K_ANONYMITY,
): number | null {
  const released = suppressCount(total, k);
  if (released == null) return null;
  let shown = 0;
  for (const cell of cells) {
    if (cell.n == null || cell.suppressed) return null;
    shown += cell.n;
  }
  const rest = Math.abs(released - shown);
  if (rest > 0 && rest < k) return null;
  return released;
}

/** A count the server may already have removed. Null stays hidden. */
export function releasedCount(n: number | null | undefined, k = K_ANONYMITY): number | null {
  if (n == null) return null;
  return suppressCount(n, k);
}

/**
 * Render rows for a government desk.
 * If the server already removed a small number, keep that decision.
 * Do not put the small number back by subtracting the rows that remain.
 */
export function releasedRows<T extends { n: number | null }>(
  rows: readonly T[],
  k = K_ANONYMITY,
): Array<T & { n: number | null; suppressed: boolean }> {
  if (rows.some((row) => row.n == null)) {
    return rows.map((row) => ({ ...row, suppressed: row.n == null }));
  }
  return suppressRows(rows as readonly (T & CountRow)[], k);
}
export function isSuppressedValue(n: number | null | undefined, k = K_ANONYMITY): boolean {
  if (n == null) return true;
  return n > 0 && n < k;
}
