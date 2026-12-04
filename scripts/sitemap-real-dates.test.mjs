// Scorecard 6a (3 Dec 2026): every sitemap URL said 2026-11-21. Listings now carry the real
// day they last changed (from the database) or no lastmod at all, never a made-up one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { listingLastmod, listingSitemapXmlForPath, renderSitemapXml } from "../src/lib/sitemap.ts";

const now = new Date("2026-12-03T12:00:00Z");

test("the newest real date wins; missing, junk and future dates are ignored", () => {
  assert.equal(listingLastmod(["2026-11-02T10:00:00Z", null, "2026-11-30T23:00:00Z", ""], now), "2026-11-30");
  assert.equal(listingLastmod([new Date("2026-10-01T00:00:00Z")], now), "2026-10-01");
  assert.equal(listingLastmod(["not a date", "2027-05-01T00:00:00Z"], now), null);
  assert.equal(listingLastmod([], now), null);
  assert.equal(listingLastmod(["1970-01-01T00:00:00Z"], now), null);
});

test("a listing without a known day is written without lastmod", () => {
  const xml = renderSitemapXml({
    paths: [],
    listingSlugs: ["sample-centre-1", "sample-centre-2"],
    lastmod: "2026-12-03",
    listingLastmods: new Map([["sample-centre-1", "2026-11-30"]]),
  });
  const urls = xml.split("<url>").slice(1);
  assert.match(urls[0], /<lastmod>2026-11-30<\/lastmod>/);
  assert.doesNotMatch(urls[1], /<lastmod>/);
  const paged = listingSitemapXmlForPath(["sample-centre-2"], "/sitemap-listings.xml", "2026-12-03", new Map());
  assert.doesNotMatch(paged, /<lastmod>/);
});

test("the static sitemap no longer stamps one frozen day on every URL", () => {
  const xml = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  assert.doesNotMatch(xml, /2026-11-21/);
  const mw = readFileSync(new URL("../server/middleware/sitemap.ts", import.meta.url), "utf8");
  assert.match(mw, /readListingLastmods/);
  assert.match(mw, /last_photo_updated_at/);
});
