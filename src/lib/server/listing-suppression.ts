import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { requireAdmin } from "@/lib/server/roles";
import { cleanSuppressionListingId } from "@/lib/listing-suppression";

export type SuppressedListingRow = {
  listingId: string;
  reason: string;
  source: string;
  note: string | null;
  decidedAt: string;
  liftedAt: string | null;
  name: string | null;
  slug: string | null;
  city: string | null;
  province: string | null;
};

function iso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

async function clearCatalogCaches() {
  const { resetNeonCatalogCache } = await import("@/lib/server/catalog-neon");
  resetNeonCatalogCache();
}

/** Admin list: hidden rows first, with the reason. Lifted rows stay as the audit trail. */
export const listListingSuppressions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const rows = await sql<{
      listing_id: string;
      reason: string;
      source: string;
      note: string | null;
      decided_at: string | Date;
      lifted_at: string | Date | null;
      name: string | null;
      slug: string | null;
      city: string | null;
      province: string | null;
    }>`
      select s.listing_id, s.reason, s.source, s.note, s.decided_at, s.lifted_at,
             d.name, d.slug, d.city, d.province
      from listing_suppression s
      left join daycares d on d.id = s.listing_id
      order by (s.lifted_at is null) desc, d.province nulls last, s.reason, s.listing_id
      limit 2000
    `;
    return rows.map(
      (row): SuppressedListingRow => ({
        listingId: row.listing_id,
        reason: row.reason,
        source: row.source,
        note: row.note,
        decidedAt: iso(row.decided_at) ?? "",
        liftedAt: iso(row.lifted_at),
        name: row.name,
        slug: row.slug,
        city: row.city,
        province: row.province,
      }),
    );
  });

/** Un-hide: the listing is public again on the next catalogue read. The row is kept. */
export const liftListingSuppression = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { listingId?: string }) => ({ listingId: cleanSuppressionListingId(input?.listingId) }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.userId);
    if (!data.listingId) throw new Error("Missing listing.");
    const sql = await getSql();
    const rows = await sql<{ listing_id: string }>`
      update listing_suppression
      set lifted_at = now(), lifted_by = ${context.userId}
      where listing_id = ${data.listingId} and lifted_at is null
      returning listing_id
    `;
    await clearCatalogCaches();
    return { ok: rows.length > 0 };
  });

/** Hide again after an un-hide, with the original reason. */
export const restoreListingSuppression = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { listingId?: string }) => ({ listingId: cleanSuppressionListingId(input?.listingId) }))
  .handler(async ({ context, data }) => {
    await requireAdmin(context.userId);
    if (!data.listingId) throw new Error("Missing listing.");
    const sql = await getSql();
    const rows = await sql<{ listing_id: string }>`
      update listing_suppression
      set lifted_at = null, lifted_by = null, decided_by = ${context.userId}, decided_at = now()
      where listing_id = ${data.listingId} and lifted_at is not null
      returning listing_id
    `;
    await clearCatalogCaches();
    return { ok: rows.length > 0 };
  });
