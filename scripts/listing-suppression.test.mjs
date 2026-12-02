import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  hideListingFromPublicPage,
  isPublicListing,
  LISTING_SUPPRESSION_REASON_SQL,
  PUBLIC_LISTING_SQL,
  SUPPRESSED_CATALOG_SQL,
} from "../src/lib/listing-visibility.ts";
import { filterSuppressedCatalogRows, chooseCatalogListing, isSeedSuppressedCatalogRow } from "../src/lib/catalog-fallback.ts";
import { parseCsvRecords } from "../src/lib/catalog-master.ts";
import { cleanSuppressionListingId, parseSuppressionReason, suppressionReasonLabel } from "../src/lib/listing-suppression.ts";
import seed from "../src/lib/data/listing-suppression-seed.json" with { type: "json" };

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const UP = read("migrations/0239_listing_suppression.sql");
const DOWN = read("migrations/down/0239_listing_suppression.sql");

const DOG = "AB-00033";
const CLOSED = "nb-2026040";
const CLAIMED = "nb-2022107";

async function catalogue() {
  const pg = new PGlite();
  await pg.exec(`
    create table daycares (
      id text primary key, slug text, name text, city text, province text, address text,
      license_number text, merged_into text, import_fault text, listing_active int, is_test int, is_demo int,
      visibility text, claim_status text, claimed_at timestamptz, fact_source text,
      license_status text, license_expiry date
    );
    insert into daycares (id, slug, name, city, province) values
      ('${DOG}', 'posh-pooch', 'Posh Pooch Hotel and Daycare', 'Edmonton', 'AB'),
      ('${CLOSED}', 'totally-kids', 'Totally Kids Early Learning', 'Moncton', 'NB'),
      ('${CLAIMED}', 'boys-and-girls', 'Boys and Girls Club', 'St. Stephen', 'NB'),
      ('keep-1', 'open-centre', 'Open Centre', 'Moncton', 'NB');
    update daycares set claimed_at = now(), claim_status = 'approved' where id = '${CLAIMED}';
  `);
  return pg;
}

const publicIds = async (pg) =>
  (await pg.query(`select id from daycares where ${PUBLIC_LISTING_SQL} order by id`)).rows.map((r) => r.id);

test("0239 rehearsal: hides only the listed rows, skips claimed ones, is idempotent and reversible", async () => {
  const pg = await catalogue();
  // Before 0239 the table does not exist, so the public predicate cannot run yet.
  await assert.rejects(publicIds(pg), /listing_suppression/);
  await pg.exec(UP);
  const values = (UP.match(/^\s+\('/gm) || []).length;
  const stored = (await pg.query("select count(*)::int as n from listing_suppression")).rows[0].n;
  assert.equal(stored, values - 1, "the claimed listing is not hidden");
  assert.deepEqual(await publicIds(pg), [CLAIMED, "keep-1"].sort());
  const hidden = (await pg.query(`select id from daycares where ${SUPPRESSED_CATALOG_SQL} order by id`)).rows.map((r) => r.id);
  assert.deepEqual(hidden, [CLOSED, DOG].sort());
  const reasons = (await pg.query(`select id, ${LISTING_SUPPRESSION_REASON_SQL} as reason from daycares d order by id`)).rows;
  assert.equal(reasons.find((r) => r.id === DOG).reason, "not_childcare");
  assert.equal(reasons.find((r) => r.id === CLOSED).reason, "closed_or_historic");
  assert.equal(reasons.find((r) => r.id === "keep-1").reason, null);

  // Nothing in daycares changed.
  const rows = (await pg.query("select count(*)::int as n from daycares")).rows[0].n;
  assert.equal(rows, 4);

  // Admin un-hide survives a second run of the data step.
  await pg.query("update listing_suppression set lifted_at = now(), lifted_by = 'admin' where listing_id = $1", [DOG]);
  await pg.exec(UP);
  assert.equal((await pg.query("select count(*)::int as n from listing_suppression")).rows[0].n, stored);
  assert.ok((await publicIds(pg)).includes(DOG));

  await assert.rejects(pg.query("insert into listing_suppression (listing_id, reason, source) values ('x', 'because', 'test')"));
  await pg.query("insert into listing_suppression (listing_id, reason, source) values ('x', 'duplicate_of:keep-1', 'test')");

  await pg.exec(DOWN);
  assert.equal((await pg.query("select to_regclass('listing_suppression') as t")).rows[0].t, null);
  assert.equal((await pg.query("select count(*)::int as n from daycares")).rows[0].n, 4);
  await pg.close();
});

test("0239 data step matches the audit CSV and only uses known reasons", () => {
  const csv = parseCsvRecords(read("docs/data/review/suppressed-high-confidence-2026-11-30.csv"));
  const ids = csv.slice(1).map((row) => row[0]);
  const values = [...UP.matchAll(/^\s+\('([^']+)', '([^']+)'/gm)];
  assert.equal(values.length, ids.length);
  assert.deepEqual(values.map((m) => m[1]).sort(), [...ids].sort());
  for (const [, , reason] of values) assert.ok(parseSuppressionReason(reason), reason);
  assert.match(UP, /set local lock_timeout/);
  assert.match(UP, /on conflict \(listing_id\) do nothing/);
  assert.doesNotMatch(UP, /\b(delete from|update daycares|drop table|truncate)\b/i);
  assert.match(DOWN, /drop table if exists listing_suppression/);
  for (const id of seed.ids) assert.ok(ids.includes(id), id);
});

test("a suppressed row is hidden from parents and test accounts but open to admin", () => {
  const row = { id: DOG, slug: "posh-pooch", name: "Posh Pooch", province: "AB", suppressionReason: "not_childcare" };
  assert.equal(isPublicListing(row), false);
  assert.equal(hideListingFromPublicPage(row), true);
  assert.equal(hideListingFromPublicPage(row, { testAccount: true }), true);
  assert.equal(hideListingFromPublicPage(row, { admin: true }), false);
  assert.equal(isPublicListing({ ...row, suppressionReason: null }), true);
});

test("the bundled copy cannot bring a seeded suppression back when the database is down", () => {
  assert.ok(seed.ids.length > 0);
  const hidden = { id: seed.ids[0], slug: seed.slugs[0] };
  const open = { id: "open-centre", slug: "open-centre" };
  assert.equal(isSeedSuppressedCatalogRow(hidden), true);
  assert.deepEqual(filterSuppressedCatalogRows([hidden, open], null), [open]);
  assert.equal(chooseCatalogListing({ dbState: "unreachable", db: null, bundle: { id: seed.ids[0] } }), null);
  assert.deepEqual(chooseCatalogListing({ dbState: "unreachable", db: null, bundle: open }), open);
  // When the database answers, its keys decide (an admin un-hide wins).
  assert.deepEqual(filterSuppressedCatalogRows([hidden, open], { ids: new Set(), slugs: new Set() }), [hidden, open]);
});

test("reason tokens and admin labels", () => {
  assert.deepEqual(parseSuppressionReason("duplicate_of:qc-1"), { code: "duplicate_of", keeperId: "qc-1" });
  assert.equal(parseSuppressionReason("closed"), null);
  assert.match(suppressionReasonLabel("duplicate_of:qc-1"), /Duplicate.*qc-1/);
  assert.match(suppressionReasonLabel("not_childcare", "fr"), /Pas un service de garde/);
  assert.equal(cleanSuppressionListingId(" AB-00033 "), "AB-00033");
  assert.equal(cleanSuppressionListingId("x' or 1=1"), "");
});

test("public surfaces share the suppression predicate", () => {
  assert.match(PUBLIC_LISTING_SQL, /not exists \(\s*select 1 from listing_suppression ls/);
  assert.match(SUPPRESSED_CATALOG_SQL, /or exists \(\s*select 1 from listing_suppression ls/);
  const neon = read("src/lib/server/catalog-neon.ts");
  assert.match(neon, /LISTING_SUPPRESSION_REASON_SQL\} as suppression_reason/);
  assert.match(neon, /from listing_suppression where lifted_at is null/);
  assert.match(read("server/middleware/sitemap.ts"), /isSeedSuppressedCatalogRow/);
  assert.match(read("src/lib/server/listing-suppression.ts"), /requireAdmin/);
});
