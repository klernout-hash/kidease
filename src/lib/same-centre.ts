/**
 * One centre, one card.
 *
 * The home page and search merge several lists (nearby registry rows, approved
 * city listings, pinned centres, claimed overlays). A centre can come back
 * from two of them under two records with different ids. These helpers treat
 * two records as the same centre when they share an id, a licence/registry id,
 * or the same normalised name and postal code.
 */

export type SameCentreInput = {
  id: string;
  name?: string | null;
  postalCode?: string | null;
  province?: string | null;
  licenseNumber?: string | null;
  live?: boolean | null;
  claimed?: boolean | null;
};

function normName(value: string | null | undefined): string {
  return (value || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|le|la|les|l)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normPostal(value: string | null | undefined): string {
  return (value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function normLicence(value: string | null | undefined): string {
  const v = (value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  // Placeholders such as "0", "NA" or "PENDING" are not an id.
  if (v.length < 3 || /^0+$/.test(v) || ["NONE", "PENDING", "UNKNOWN"].includes(v)) return "";
  return v;
}

/** Every key that identifies this centre. Two rows sharing any key are one centre. */
export function sameCentreKeys(row: SameCentreInput): string[] {
  const keys = [`id:${row.id}`];
  const lic = normLicence(row.licenseNumber);
  if (lic) keys.push(`lic:${(row.province || "").trim().toUpperCase()}:${lic}`);
  const name = normName(row.name);
  const postal = normPostal(row.postalCode);
  if (name && postal.length >= 6) keys.push(`np:${name}|${postal}`);
  return keys;
}

const DATA_FIELDS = [
  "phone",
  "hours",
  "description",
  "photoUrl",
  "photos",
  "fromPrice",
  "spotsTotal",
  "licenseNumber",
  "ageMinMonths",
  "website",
] as const;

function realDataScore(row: SameCentreInput): number {
  const r = row as Record<string, unknown>;
  let n = 0;
  for (const key of DATA_FIELDS) {
    const v = r[key];
    if (v == null || v === "" || v === 0 || v === false) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    n += 1;
  }
  return n;
}

/** Higher wins: claimed or live first, then the record with more real data. */
function rank(row: SameCentreInput): number {
  return (row.live ? 2000 : 0) + (row.claimed ? 1000 : 0) + realDataScore(row);
}

/**
 * Keep one record per centre. The kept record takes the slot of the first one
 * seen, so ranking and distance order do not shift.
 */
export function uniqueCentres<T extends SameCentreInput>(rows: readonly T[] | null | undefined): T[] {
  if (!Array.isArray(rows)) return [];
  const slotByKey = new Map<string, number>();
  const out: T[] = [];
  for (const row of rows) {
    if (!row || !row.id) continue;
    const keys = sameCentreKeys(row);
    const slot = keys.map((k) => slotByKey.get(k)).find((s) => s !== undefined);
    if (slot === undefined) {
      const at = out.length;
      out.push(row);
      for (const k of keys) slotByKey.set(k, at);
      continue;
    }
    if (rank(row) > rank(out[slot])) out[slot] = row;
    for (const k of keys) if (!slotByKey.has(k)) slotByKey.set(k, slot);
  }
  return out;
}

/**
 * Build home rows one after another. Each builder sees only centres no earlier
 * row has shown, so when a centre is taken the next one moves up and fills the
 * row. Builders keep their own filters, sort and cap; an empty result hides.
 */
export function planRowsOnce<T extends SameCentreInput, K extends string>(
  steps: ReadonlyArray<{ key: K; build: (available: (rows: readonly T[]) => T[]) => readonly T[] }>,
  used: Set<string> = new Set(),
): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  const available = (rows: readonly T[]) => withoutCentres(rows, used);
  for (const step of steps) {
    const rows = withoutCentres(step.build(available), used);
    for (const k of centreKeySet(rows)) used.add(k);
    out[step.key] = rows;
  }
  return out;
}

/** Drop rows that are already shown elsewhere (any shared key). */
export function withoutCentres<T extends SameCentreInput>(rows: readonly T[], used: Set<string>): T[] {
  return uniqueCentres(rows).filter((row) => !sameCentreKeys(row).some((k) => used.has(k)));
}

export function centreKeySet(rows: readonly SameCentreInput[]): Set<string> {
  const set = new Set<string>();
  for (const row of rows) for (const k of sameCentreKeys(row)) set.add(k);
  return set;
}
