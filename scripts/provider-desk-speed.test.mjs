/**
 * /provider was slow (Dec 4: document 12 s+, Today 20-25 s). Locks the faster
 * structure: the desk read runs independent queries side by side, the stat
 * tiles are grouped queries (not five per centre), the server render waits a
 * short budget, and the service worker never answers a font with nothing.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

function getProviderSource() {
  const family = read("src/lib/server/family.ts");
  const start = family.indexOf("export const getProvider = createServerFn");
  const end = family.indexOf("export const createListing", start);
  assert.ok(start > 0 && end > start);
  return family.slice(start, end);
}

test("getProvider runs no query inside a per-centre loop and no unbounded inbox scan", () => {
  const body = getProviderSource();
  assert.doesNotMatch(body, /for \(const d of listings\)/);
  assert.doesNotMatch(body, /from daycare_views/);
  assert.match(body, /loadProviderStatRows\(sql, listingIds, since, weekSince\)/);
  // Independent first reads and the listing / inbox / request reads run together.
  assert.match(body, /const \[accessIds, entitlements, viewer, healthCentres, upgradeRows, healthGate\] = await Promise\.all\(/);
  assert.match(body, /const \[listings, inbox, requests\] = await Promise\.all\(\[loadListings\(\), loadInbox\(\), loadRequests\(\)\]\)/);
  // Centre filter by id (index friendly), not a per-row exists over every thread / booking.
  assert.doesNotMatch(body, /where exists \(/);
  assert.match(body, /where c\.daycare_id = any\(\$1::text\[\]\)/);
  assert.match(body, /where b\.daycare_id = any\(\$1::text\[\]\)/);
  assert.match(body, /limit \$\{PROVIDER_INBOX_LIMIT\}/);
  assert.match(read("src/lib/server/family.ts"), /const PROVIDER_INBOX_LIMIT = 80;/);
  // Same health rules as before (#1207-#1210).
  assert.match(body, /childHealthCentreIds\(sql, context\.userId\)/);
  assert.match(body, /healthAccessDecision\(context\.userId, "provider"\)/);
  assert.match(body, /healthGate\.redact \? hideHealthText\(row\) : row/);
});

test("centre access ids are owner rows plus active memberships (same rule as the old exists checks)", () => {
  const access = read("src/lib/server/centre-access.ts");
  assert.match(access, /select daycare_id from provider_daycares where user_id = \$\{userId\}/);
  assert.match(access, /where user_id = \$\{userId\} and status = 'active'/);
  assert.match(access, /export async function listAccessibleDaycareIds[\s\S]{0,200}listOwnedDaycareIds\(sql, userId\),\s*listMemberDaycareIds\(sql, userId\),/);
});

test("the pipeline feed runs its three reads side by side", () => {
  const pipeline = read("src/lib/server/crm-pipeline.ts");
  assert.match(pipeline, /const \[conversations, tours, bookings\] = await Promise\.all\(\[/);
});

test("the /provider server render waits a short budget, then the browser loads Today", async () => {
  const { PROVIDER_FIRST_PAINT_MS, LOADER_SETTLE_MS } = await import("../src/lib/timeout.ts");
  assert.ok(PROVIDER_FIRST_PAINT_MS <= 3000, "first HTML must not wait 6 s for the desk");
  assert.ok(PROVIDER_FIRST_PAINT_MS < LOADER_SETTLE_MS);
  const route = read("src/routes/provider.tsx");
  assert.match(route, /withTimeout\(getProviderFirstPaint\(\), PROVIDER_FIRST_PAINT_MS, "provider-ssr-first-paint"\)/);
  assert.doesNotMatch(route, /LOADER_SETTLE_MS/);
  const first = read("src/lib/server/provider-first-paint.ts");
  assert.match(first, /withTimeout\(work, PROVIDER_FIRST_PAINT_MS,/);
  assert.doesNotMatch(first, /LOADER_SETTLE_MS/);
  // Every feed still runs at once, and a slow one only drops itself.
  assert.match(first, /await Promise\.allSettled\(\[/);
});

test("grouped stat tiles match the old per-centre queries", async () => {
  const { loadProviderStatRows } = await import("../src/lib/server/provider-desk-stats.ts");
  const db = new PGlite();
  await db.exec(`
    create table daycare_views (daycare_id text not null, viewed_on text not null, count int not null default 0, primary key (daycare_id, viewed_on));
    create table conversations (id text primary key, daycare_id text not null, last_at timestamptz not null);
    create table bookings (id text primary key, daycare_id text not null, created_at timestamptz not null);
    insert into daycare_views values
      ('a', '2026-11-01', 5), ('a', '2026-11-30', 3), ('a', '2026-12-03', 2),
      ('b', '2026-10-01', 9), ('b', '2026-12-04', 1),
      ('z', '2026-12-04', 50);
    insert into conversations values
      ('c1', 'a', '2026-11-20T12:00:00Z'), ('c2', 'a', '2026-09-01T00:00:00Z'), ('c3', 'b', '2026-12-02T00:00:00Z'), ('c4', 'z', '2026-12-02T00:00:00Z');
    insert into bookings values
      ('b1', 'a', '2026-12-01T00:00:00Z'), ('b2', 'a', '2026-11-10T00:00:00Z'), ('b3', 'b', '2026-08-01T00:00:00Z'), ('b4', 'z', '2026-12-01T00:00:00Z');
  `);
  const sql = { query: async (text, params) => (await db.query(text, params)).rows };
  const one = async (text, params) => Number((await db.query(text, params)).rows[0].n);
  const ids = ["a", "b", "c"];
  for (const [since, weekSince] of [["2026-11-05", "2026-11-28"], ["2026-11-28", "2026-11-28"], ["2026-12-01", "2026-11-28"]]) {
    const rows = await loadProviderStatRows(sql, ids, since, weekSince);
    for (const id of ids) {
      const expected = {
        views: await one("select coalesce(sum(count),0)::int as n from daycare_views where daycare_id = $1 and viewed_on >= $2", [id, since]),
        inquiries: await one("select count(*)::int as n from conversations where daycare_id = $1 and last_at >= $2::timestamptz", [id, since]),
        requests: await one("select count(*)::int as n from bookings where daycare_id = $1 and created_at >= $2::timestamptz", [id, since]),
        weekViews: await one("select coalesce(sum(count),0)::int as n from daycare_views where daycare_id = $1 and viewed_on >= $2", [id, weekSince]),
        weekRequests: await one("select count(*)::int as n from bookings where daycare_id = $1 and created_at >= $2::timestamptz", [id, weekSince]),
      };
      const got = rows.get(id) ?? { views: 0, inquiries: 0, requests: 0, weekViews: 0, weekRequests: 0 };
      assert.deepEqual(got, expected, `${id} since ${since} week ${weekSince}`);
    }
    assert.equal(rows.has("z"), false, "another centre's numbers never leak in");
  }
  assert.equal((await loadProviderStatRows(sql, [], "2026-11-01", "2026-11-28")).size, 0);
  await db.close();
});

test("the service worker precaches both fonts and never answers a font with nothing", () => {
  const sw = read("public/sw.js");
  const css = read("src/styles.css");
  const fonts = [...css.matchAll(/url\("(\/fonts\/[^"]+\.woff2)"\)/g)].map((m) => m[1]);
  assert.deepEqual(fonts.sort(), ["/fonts/plus-jakarta-sans-latin-ext.woff2", "/fonts/plus-jakarta-sans-latin.woff2"]);
  const precache = sw.slice(sw.indexOf("const PRECACHE = ["), sw.indexOf("];", sw.indexOf("const PRECACHE = [")));
  for (const font of fonts) {
    assert.ok(precache.includes(`"${font}"`), `${font} precached`);
    readFileSync(new URL(`../public${font}`, import.meta.url));
  }
  assert.match(sw, /\.catch\(\(\) => caches\.match\(request\)\.then\(\(cached\) => cached \|\| fetch\(request\)\)\)/);
  assert.doesNotMatch(sw, /\.catch\(\(\) => caches\.match\(request\)\),/);
  // Fonts are same-origin 'self' in the CSP and get the long immutable cache header.
  assert.match(read("scripts/csp.mjs"), /"font-src 'self' data: https:\/\/fonts\.gstatic\.com"/);
  const vercel = JSON.parse(read("vercel.json"));
  const fontRule = vercel.headers.find((h) => h.source === "/fonts/(.*)");
  assert.ok(fontRule);
  for (const key of ["rewrites", "redirects"]) {
    for (const rule of vercel[key] ?? []) assert.doesNotMatch(String(rule.source), /^\/fonts/, `${key} must not touch /fonts`);
  }
});
