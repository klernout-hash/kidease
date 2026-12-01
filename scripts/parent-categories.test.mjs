import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  listingMatchesParentCategories,
  listingParentCategories,
  PARENT_CATEGORY_COPY,
  PARENT_CATEGORY_FILTERS,
  PARENT_CATEGORY_KEYS,
  parentCategoryParam,
  parseParentCategoryParam,
} from "../src/lib/parent-categories.ts";
import { en } from "../src/lib/copy-en.ts";
import { fr } from "../src/lib/copy-fr.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const VERIFIED = { claimStatus: "approved", live: true, claimedAt: "2026-10-01T00:00:00Z" };

test("the taxonomy has all 29 categories from the coverage study", () => {
  assert.equal(PARENT_CATEGORY_KEYS.length, 29);
  const csvKeys = [
    "licence_child_care_centre", "licence_cpe", "licence_garderie_subventionnee", "licence_garderie_non_subventionnee",
    "licence_family_home", "licence_home_agency", "licence_group_family", "licence_preschool", "licence_school_age",
    "licence_drop_in", "age_infant", "age_toddler", "age_preschool", "age_school_age", "tag_montessori", "tag_reggio",
    "tag_waldorf", "tag_nature_forest", "tag_french", "tag_bilingual", "tag_indigenous_led", "tag_faith_based",
    "tag_inclusive", "tag_extended_hours", "tag_overnight", "tag_part_time", "tag_reduced_fee", "tag_non_profit",
    "tag_seasonal_camp",
  ];
  assert.deepEqual([...PARENT_CATEGORY_KEYS].sort(), csvKeys.sort());
});

test("every category has English, French and all eight language packs", () => {
  const packs = ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"].map((code) => [code, JSON.parse(read(`src/lib/i18n/${code}.json`))]);
  for (const copyKey of [...Object.values(PARENT_CATEGORY_COPY), "catFilterLegend", "catFilterHint", "catChipsHeading"]) {
    assert.ok(en[copyKey], `en ${copyKey}`);
    assert.ok(fr[copyKey], `fr ${copyKey}`);
    for (const [code, pack] of packs) assert.ok(String(pack[copyKey] || "").trim(), `${code} ${copyKey}`);
  }
  assert.equal(en.catLicenceGns, "Non-subsidized daycare (Québec)");
  assert.equal(fr.catLicenceGns, "Garderie non subventionnée");
  assert.equal(fr.catTagReducedFee, "Frais réduits");
});

test("licence type comes from the registry: QC CPE / subsidized / non-subsidized by listing id", () => {
  const cpe = listingParentCategories({ id: "mx-01d705fd8d9a", province: "QC", name: "Centre De La Petite Enfance" });
  assert.deepEqual(cpe.public, ["licence_cpe", "tag_reduced_fee", "tag_non_profit"]);
  const gs = listingParentCategories({ id: "mx-20f3b172f63d", province: "QC" });
  assert.deepEqual(gs.public, ["licence_garderie_subventionnee", "tag_reduced_fee"]);
  const gns = listingParentCategories({ id: "mx-03a2e82a2938", province: "QC", feeProgram: "qc-9-65" });
  assert.deepEqual(gns.public, ["licence_garderie_non_subventionnee"], "never reduced fee");
  // A CPE-looking name alone is not a licence type.
  assert.deepEqual(listingParentCategories({ id: "unknown", province: "QC", name: "CPE Les Amis" }).public, []);
});

test("facility class from the registry column, never from the name", () => {
  assert.deepEqual(listingParentCategories({ facilityType: "nursery_preschool" }).public, ["licence_preschool", "tag_part_time"]);
  assert.deepEqual(listingParentCategories({ facilityType: "family_home" }).public, ["licence_family_home"]);
  assert.deepEqual(listingParentCategories({ name: "Sunny Preschool" }).public, []);
});

test("ages only from registry age capacity", () => {
  const registry = { agesKnown: true, ageMinMonths: 0, ageMaxMonths: 60, agesSource: "registry_open_data+regulation: PLACE_TOTAL_POUPON=5" };
  assert.deepEqual(listingParentCategories(registry).public, ["age_infant", "age_toddler", "age_preschool"]);
  assert.deepEqual(listingParentCategories({ ...registry, agesSource: "" }).public, []);
  assert.deepEqual(listingParentCategories({ ...registry, agesSource: "owner said so" }).public, []);
});

test("Montessori and Waldorf names stay unconfirmed until a verified owner declares them", () => {
  const named = { id: "on-1", province: "ON", name: "Little Oaks Montessori", amenities: "montessori" };
  assert.deepEqual(listingParentCategories(named), { public: [], unconfirmed: ["tag_montessori"] });
  assert.deepEqual(listingParentCategories({ ...named, name: "Steiner Waldorf School" }).unconfirmed, ["tag_waldorf"]);
  const pending = listingParentCategories({ ...named, claimStatus: "pending", claimedAt: "2026-10-01" });
  assert.deepEqual(pending.public, []);
  const verified = listingParentCategories({ ...named, ...VERIFIED });
  assert.deepEqual(verified, { public: ["tag_montessori"], unconfirmed: [] });
});

test("owner-declared tags only from claimed, verified centres", () => {
  const row = { amenities: "nature,inclusive,bilingual,extended,meals" };
  assert.deepEqual(listingParentCategories(row).public, []);
  assert.deepEqual(listingParentCategories({ ...row, ...VERIFIED }).public, [
    "tag_nature_forest", "tag_bilingual", "tag_inclusive", "tag_extended_hours",
  ]);
});

test("search filter: every selected tag must be public for the listing", () => {
  const cpe = { id: "mx-01d705fd8d9a", province: "QC" };
  assert.equal(listingMatchesParentCategories(cpe, ["licence_cpe", "tag_non_profit"]), true);
  assert.equal(listingMatchesParentCategories(cpe, ["tag_montessori"]), false);
  assert.equal(listingMatchesParentCategories({ name: "Montessori House" }, ["tag_montessori"]), false);
  assert.equal(listingMatchesParentCategories(cpe, []), true);
  for (const key of PARENT_CATEGORY_FILTERS) assert.ok(PARENT_CATEGORY_KEYS.includes(key));
});

test("?tags= parsing drops unknown tokens and dedupes", () => {
  assert.deepEqual(parseParentCategoryParam("tag_montessori,DROP TABLE,tag_montessori,licence_cpe"), ["tag_montessori", "licence_cpe"]);
  assert.equal(parentCategoryParam([]), undefined);
  assert.equal(parentCategoryParam(["licence_cpe"]), "licence_cpe");
});

test("filters live in the single search panel; listing page shows public chips only", () => {
  const search = read("src/routes/search.tsx");
  assert.match(search, /<ParentCategoryFilters selected=\{tagKeys\} onChange=\{writeTags\} \/>/);
  assert.match(search, /tags: parseParentCategoryParam\(searchRecord\.tags\)/);
  const component = read("src/components/parent-category-filters.tsx");
  assert.match(component, /listingParentCategories\(listing\)\.public/);
  assert.doesNotMatch(component, /unconfirmed/);
  assert.match(read("src/lib/search-result-filters.ts"), /listingMatchesParentCategories\(row, filters\.tags\)/);
  assert.match(read("src/routes/daycare.$slug.tsx"), /<ListingCategoryChips listing=\{d\} \/>/);
});
