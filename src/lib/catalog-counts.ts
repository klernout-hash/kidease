/**
 * Read-only public catalogue totals for /api/health.
 * Ages stay the existing confirmed-flag count. Photos and fees follow the
 * same honesty rules as the listing cards: no placeholder, logo, or the
 * catalogue fee guess of 218. Fees count only when listing-level and cited
 * (see cited-fee.ts); city, provincial and program defaults do not.
 */
import { cityHubPlaceKeys, cityHubDefBySlug } from "./city-hubs.ts";
import { CITED_LISTING_FEE_SQL, REAL_LISTING_FEE_AMOUNT_SQL } from "./cited-fee.ts";
import { CITY_SEARCH_KEY_EXPR } from "./city-search-key.ts";
import { PUBLIC_LISTING_SQL } from "./listing-visibility.ts";

/** Same city keys as the Winnipeg hub, including Wpg and the Winnpeg spelling. */
export function winnipegHubCityKeys(): string[] {
  const hub = cityHubDefBySlug("winnipeg");
  return hub ? cityHubPlaceKeys(hub) : ["winnipeg"];
}

const WINNIPEG_CITY_SQL = winnipegHubCityKeys()
  .map((key) => `'${key.replace(/'/g, "")}'`)
  .join(", ");

export const CATALOG_COUNT_TTL_MS = 60_000;

/**
 * A listing counts as "has photos" only when the centre uploaded at least one of its own
 * (same rule as isOwnerUploadedPhoto in listing-photo.ts). Collected street views and
 * building photos (/photos/buildings/, /photos/wpg/), KidEase pictures (/photos/demo/),
 * placeholders and logos do not count: since 3 Dec 2026 parents no longer see them.
 * The photos column is a comma-separated list; a data: image counts by its first part.
 */
export const OWNER_UPLOADED_PHOTO_SQL = `exists (
        select 1 from regexp_split_to_table(photos, ',') as ph(u)
        where btrim(ph.u) <> ''
          and btrim(ph.u) !~* 'placeholder'
          and btrim(ph.u) !~* '-logo'
          and btrim(ph.u) !~* '/photos/(buildings|wpg|demo)/'
          and btrim(ph.u) !~* 'photos%2f(buildings|wpg|demo)%2f'
          and (btrim(ph.u) ~* '^data:image' or btrim(ph.u) ~* '^https?://' or (btrim(ph.u) ~ '^/[^/]' and btrim(ph.u) !~ '[.][.]'))
      )`;

/** Listings hidden from the public, by reason (listing_suppression, migration 0239). Counts only. */
export const HIDDEN_LISTING_COUNT_SQL = `
select
  case when reason like 'duplicate_of:%' then 'duplicate' else reason end as reason,
  count(*)::int as n
from listing_suppression
where lifted_at is null
group by 1
`;

export type HiddenListingCounts = { total: number; byReason: Record<string, number> };

export function hiddenCountsFromRows(rows: readonly Record<string, unknown>[] | null | undefined): HiddenListingCounts | null {
  if (!rows) return null;
  const byReason: Record<string, number> = {};
  let total = 0;
  for (const row of rows) {
    const reason = String(row.reason ?? "").trim();
    const n = Number(row.n);
    if (!/^[a-z_]{1,40}$/.test(reason) || !Number.isFinite(n) || n < 0) continue;
    byReason[reason] = (byReason[reason] ?? 0) + n;
    total += n;
  }
  return { total, byReason };
}

export const CATALOG_COUNT_SQL = `
select
  count(*) filter (where ${PUBLIC_LISTING_SQL})::int as listings_total,
  count(distinct lower(btrim(slug))) filter (
    where ${PUBLIC_LISTING_SQL}
      and lower(btrim(coalesce(slug, ''))) not in ('', 'null', 'undefined')
      and length(btrim(coalesce(name, ''))) > 0
      and upper(btrim(coalesce(province, ''))) in ('MB', 'MANITOBA')
      and ${CITY_SEARCH_KEY_EXPR} in (${WINNIPEG_CITY_SQL})
  )::int as winnipeg_total,
  count(*) filter (
    where ${PUBLIC_LISTING_SQL}
      and photos is not null
      and length(btrim(photos)) > 2
      and ${OWNER_UPLOADED_PHOTO_SQL}
  )::int as photos_confirmed,
  count(*) filter (
    where ${PUBLIC_LISTING_SQL}
      and ${REAL_LISTING_FEE_AMOUNT_SQL}
      and ${CITED_LISTING_FEE_SQL}
  )::int as fees_confirmed,
  count(*) filter (where ${PUBLIC_LISTING_SQL} and coalesce(ages_confirmed, 0) = 1)::int as ages_confirmed
from daycares
`;

export type CatalogCounts = {
  catalogCount: number;
  listingsTotal: number;
  winnipegTotal: number;
  photosConfirmed: number;
  feesConfirmed: number;
  agesConfirmed: number;
};

export function catalogCountsFromRow(row: Record<string, unknown> | null | undefined): CatalogCounts | null {
  if (!row) return null;
  const num = (key: string) => {
    const value = Number(row[key]);
    return Number.isFinite(value) ? value : null;
  };
  const listingsTotal = num("listings_total");
  const winnipegTotal = num("winnipeg_total");
  const photosConfirmed = num("photos_confirmed");
  const feesConfirmed = num("fees_confirmed");
  const agesConfirmed = num("ages_confirmed");
  if (
    listingsTotal == null ||
    winnipegTotal == null ||
    photosConfirmed == null ||
    feesConfirmed == null ||
    agesConfirmed == null
  ) {
    return null;
  }
  return {
    catalogCount: listingsTotal,
    listingsTotal,
    winnipegTotal,
    photosConfirmed,
    feesConfirmed,
    agesConfirmed,
  };
}
