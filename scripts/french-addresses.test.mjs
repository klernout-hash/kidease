// French pages get French web addresses (3 Dec 2026): /fr/recherche, not /fr/search.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  FRENCH_PUBLIC_SLUGS,
  absoluteUrl,
  frenchSlugRedirect,
  hreflangLinks,
  pathLocale,
  publicFrenchPath,
  routeFrenchPath,
  stripLocalePrefix,
} from "../src/lib/locale-path.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the six main public pages have French addresses", () => {
  assert.deepEqual(FRENCH_PUBLIC_SLUGS, {
    "/search": "/recherche",
    "/claim": "/revendiquer",
    "/help": "/aide",
    "/about": "/a-propos",
    "/compare": "/comparer",
    "/get-app": "/application",
  });
});

test("route and public paths map both ways, keeping the rest of the address", () => {
  assert.equal(publicFrenchPath("/fr/search"), "/fr/recherche");
  assert.equal(publicFrenchPath("/fr/search?q=winnipeg#map"), "/fr/recherche?q=winnipeg#map");
  assert.equal(publicFrenchPath("/fr/help/articles"), "/fr/aide/articles");
  assert.equal(routeFrenchPath("/fr/aide/articles"), "/fr/help/articles");
  assert.equal(routeFrenchPath("/fr/recherche?q=a"), "/fr/search?q=a");
  // English pages, listings and unknown pages are never touched.
  assert.equal(publicFrenchPath("/search"), "/search");
  assert.equal(publicFrenchPath("/fr/daycare/sample-centre-1"), "/fr/daycare/sample-centre-1");
  assert.equal(publicFrenchPath("/fr/searching"), "/fr/searching");
  assert.equal(publicFrenchPath("/fr"), "/fr");
});

test("old English-named French addresses redirect, French ones do not", () => {
  assert.equal(frenchSlugRedirect("/fr/search"), "/fr/recherche");
  assert.equal(frenchSlugRedirect("/fr/search/"), "/fr/recherche");
  assert.equal(frenchSlugRedirect("/fr/claim"), "/fr/revendiquer");
  assert.equal(frenchSlugRedirect("/fr/for-daycares"), "/fr/revendiquer");
  assert.equal(frenchSlugRedirect("/fr/help/articles"), "/fr/aide/articles");
  assert.equal(frenchSlugRedirect("/fr/recherche"), null);
  assert.equal(frenchSlugRedirect("/search"), null);
  assert.equal(frenchSlugRedirect("/fr/daycare/sample-centre-1"), null);
});

test("language, hreflang and canonical use the French address", () => {
  assert.equal(pathLocale("/fr/recherche"), "fr");
  assert.equal(stripLocalePrefix("/fr/recherche"), "/search");
  assert.equal(stripLocalePrefix("/fr/search"), "/search");
  assert.equal(absoluteUrl("/fr/search"), "https://www.kidease.ca/fr/recherche");
  const links = hreflangLinks("/fr/recherche");
  assert.equal(links.find((l) => l.hrefLang === "fr")?.href, "https://www.kidease.ca/fr/recherche");
  assert.equal(links.find((l) => l.hrefLang === "en")?.href, "https://www.kidease.ca/search");
});

test("the server redirects, the router rewrites, and the sitemap and canonical use French", () => {
  assert.match(src("src/server.ts"), /frenchAddressRedirect\(request\)/);
  assert.match(src("src/server.ts"), /Response\.redirect\(url, 301\)/);
  const router = src("src/router.tsx");
  assert.match(router, /rewrite: \{/);
  assert.match(router, /routeFrenchPath\(url\.pathname\)/);
  assert.match(router, /publicFrenchPath\(url\.pathname\)/);
  assert.match(src("src/lib/sitemap.ts"), /publicFrenchPath\(/);
  assert.match(src("src/lib/page-seo.ts"), /pageCanonicalUrl[\s\S]{0,120}publicFrenchPath\(/);
});
