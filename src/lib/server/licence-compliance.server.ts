/**
 * Licence compliance lists for Admin and the government desk.
 * Server only. Read only: nothing here changes a listing or sends a message.
 */
import { getSql } from "@/lib/db";
import { isProvinceCode } from "@/lib/gov/places";
import {
  LICENCE_TIME_ZONE,
  LICENCE_WARN_MONTHS,
  countLicenceStates,
  emptyLicenceCounts,
  licenceCompliance,
  sortLicenceRows,
  type LicenceComplianceReport,
  type LicenceComplianceRow,
} from "@/lib/licence-compliance";
import { PUBLIC_LISTING_SQL, isAdminOnlyListing } from "@/lib/listing-visibility";

export const LICENCE_COMPLIANCE_LIMIT = 500;

type Row = {
  id: string;
  slug: string | null;
  name: string | null;
  city: string | null;
  province: string | null;
  license_number: string | null;
  status: string | null;
  expiry: string | null;
  visibility: string | null;
  is_test: number | boolean | null;
  is_demo: number | boolean | null;
  live: boolean | null;
  claimed: boolean | null;
};

/**
 * Listings that are real centres: not merged away, not a test, a demo or an import fault,
 * and not hidden as closed, a duplicate or not child care (listing_suppression, migration 0239).
 * A listing hidden for a licence reason (reason starts with "licence_") stays, so it can be tracked.
 */
const REAL_LISTING_SQL = `(
  merged_into is null
  and import_fault is null
  and coalesce(is_test, 0) = 0
  and coalesce(is_demo, 0) = 0
  and coalesce(visibility, 'public') <> 'admin_only'
  and not exists (
    select 1 from listing_suppression ls
    where ls.listing_id = daycares.id and ls.lifted_at is null and ls.reason not like 'licence\\_%'
  )
)`;

const CLAIMED_SQL = `exists (select 1 from provider_daycares p where p.daycare_id = daycares.id)`;

function scopeOf(province: string | null | undefined): string | null {
  const code = String(province || "ALL").trim().toUpperCase();
  if (code === "ALL") return "ALL";
  return isProvinceCode(code) ? code : null;
}

function emptyReport(province: string, available: boolean): LicenceComplianceReport {
  return {
    available,
    generatedAt: new Date().toISOString(),
    province,
    rows: [],
    counts: emptyLicenceCounts(),
    listings: 0,
    datesOnFile: 0,
    truncated: false,
  };
}

/**
 * Centres whose licence is expired, suspended, revoked or due within 2 months.
 * `includeNoDate` adds claimed centres with no expiry date (Admin follows those up).
 * A listing stays in this list after it is taken off search, so it can still be tracked.
 */
export async function loadLicenceCompliance(input: {
  province?: string | null;
  includeNoDate?: boolean;
  now?: Date;
}): Promise<LicenceComplianceReport> {
  const province = scopeOf(input.province);
  if (!province) return emptyReport(String(input.province || ""), false);
  const now = input.now ?? new Date();
  const sql = await getSql();
  const noDate = input.includeNoDate === true;
  try {
    const found = await sql.query<Row>(
      `
      select id, slug, name, btrim(coalesce(city, '')) as city,
        upper(btrim(coalesce(province, ''))) as province,
        license_number, lower(btrim(coalesce(license_status, ''))) as status,
        license_expiry::text as expiry, visibility, is_test, is_demo,
        ${PUBLIC_LISTING_SQL} as live,
        ${CLAIMED_SQL} as claimed
      from daycares
      where ${REAL_LISTING_SQL}
        and ($1 = 'ALL' or upper(btrim(coalesce(province, ''))) = $1)
        and (
          lower(btrim(coalesce(license_status, ''))) in ('expired', 'suspended', 'revoked')
          or (license_expiry is not null and license_expiry <= ((now() at time zone '${LICENCE_TIME_ZONE}')::date + interval '${LICENCE_WARN_MONTHS} months')::date + 1)
          or ($2::boolean and license_expiry is null and ${CLAIMED_SQL})
        )
      order by license_expiry asc nulls last, name
      limit ${LICENCE_COMPLIANCE_LIMIT + 1}
      `,
      [province, noDate],
    );
    const totals = await sql.query<{ listings: number; dated: number }>(
      `
      select count(*)::int as listings,
        count(*) filter (where license_expiry is not null)::int as dated
      from daycares
      where ${REAL_LISTING_SQL}
        and ($1 = 'ALL' or upper(btrim(coalesce(province, ''))) = $1)
      `,
      [province],
    );
    const rows: LicenceComplianceRow[] = [];
    for (const row of found.slice(0, LICENCE_COMPLIANCE_LIMIT)) {
      const name = String(row.name || "").trim();
      const slug = String(row.slug || "").trim();
      if (!name || !slug) continue;
      // QA rows that were never flagged is_test still stay off these lists.
      if (isAdminOnlyListing({ name, slug, visibility: row.visibility, isTest: row.is_test, isDemo: row.is_demo })) continue;
      const result = licenceCompliance({ licenseStatus: row.status, licenseExpiry: row.expiry }, now);
      if (result.state === "ok") continue;
      if (result.state === "no_date" && !(noDate && row.claimed)) continue;
      rows.push({
        id: row.id,
        slug,
        name,
        city: String(row.city || "").trim(),
        province: String(row.province || "").trim(),
        licenseNumber: String(row.license_number || "").trim() || null,
        state: result.state,
        expiry: result.expiry,
        offLiveOn: result.offLiveOn,
        live: row.live === true,
        claimed: row.claimed === true,
      });
    }
    return {
      available: true,
      generatedAt: now.toISOString(),
      province,
      rows: sortLicenceRows(rows),
      counts: countLicenceStates(rows),
      listings: Number(totals[0]?.listings ?? 0) || 0,
      datesOnFile: Number(totals[0]?.dated ?? 0) || 0,
      truncated: found.length > LICENCE_COMPLIANCE_LIMIT,
    };
  } catch (error) {
    console.error("[licence-compliance] list failed", error instanceof Error ? error.message : "unknown");
    return emptyReport(province, false);
  }
}
