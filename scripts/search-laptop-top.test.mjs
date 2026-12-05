import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const search = readFileSync(new URL("../src/routes/search.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("laptop search shares the home hero, search component and category tiles", () => {
  assert.match(search, /<section data-ke="home-search-hero" className="ke-home-laptop-only">[\s\S]*?<MobileSearchHome[\s\S]*?<\/section>/);
  assert.match(search, /<HomeLaptopCategories[\s\S]*?searchFor=\{/);
  assert.match(search, /search: \{ \.\.\.params, \.\.\.compactSearchRadius\(\{ km \}\) \}/);
  assert.match(css, /@media \(min-width: 1024px\) \{[\s\S]*?:is\(\[data-ke="home-discovery-surface"\], \[data-ke="search-page"\]\)/);
});

test("laptop search hides the floating location card; no ExploreCategoryChips or legacy search bar", () => {
  assert.equal((search.match(/<LocationPrompt\b/g) ?? []).length, 2);
  assert.match(search, /<LocationPrompt\s+inline\b/);
  // The floating card stays for phones and tablets only, inside a wrapper hidden on laptops.
  assert.match(search, /<div className="ke-search-mobile-location" data-ke="search-mobile-location">\s*<LocationPrompt\s+bootSource=/);
  assert.match(css, /\.ke-search-mobile-title, \.ke-search-mobile-location\) \{\s*display: none !important;/);
  assert.doesNotMatch(search, /ExploreCategoryChips|where-when-name|where-field|where-controls|when-calendar|data-ke="(?:srch3[^"]*|search-pill|search-submit)"/);
});
