// One centre, one map pin (Kyle, 4 Dec 2026). Made-up centres only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { register } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
await register(new URL("./alias-loader.mjs", import.meta.url), import.meta.url);
const { uniqueCentres } = await import("../src/lib/same-centre.ts");
const { projectSearchMapPins } = await import("../src/lib/search-result-filters.ts");
const { sliceSearchPage } = await import("../src/lib/search-page.ts");

const card = (id, extra = {}) => ({
  id,
  slug: `centre-${id}`,
  name: `Centre ${id}`,
  nameFr: "",
  lat: 49.8 + Number(id.replace(/\D/g, "") || 0) / 1000,
  lng: -97.1,
  address: `${id} Test Street`,
  city: "Testville",
  province: "MB",
  postalCode: `A1A ${id.replace(/\D/g, "").padStart(3, "0").slice(-3)}`,
  ...extra,
});

// The same made-up centre as a registry row and as its approved, live listing.
const registry = card("reg-7", { name: "Pretend Pines Early Learning", postalCode: "Z9Z 9Z9", live: false });
const listing = card("live-7", { name: "Pretend-Pines  Early Learning ", postalCode: "z9z9z9", live: true, claimed: true, phone: "x" });
// Two more under a shared licence id in one province.
const licA = card("lic-a", { name: "Make Believe Kids", postalCode: "", licenseNumber: "FAKE-0101" });
const licB = card("lic-b", { name: "Make Believe Kids Inc", postalCode: "", licenseNumber: "fake 0101", live: true });

test("the search map draws one pin per centre and keeps the live record", () => {
  const matched = [card("1"), registry, card("2"), listing, licA, card("3"), licB, card("1")];
  const pins = projectSearchMapPins(uniqueCentres(matched));
  assert.deepEqual(pins.map((p) => p.id), ["1", "live-7", "2", "lic-b", "3"]);
});

test("every pin has a card in the list and every card has a pin", () => {
  const matched = uniqueCentres([registry, card("1"), listing, card("2"), licB, licA]);
  const list = sliceSearchPage(matched, 1).items.map((r) => r.id);
  const pins = projectSearchMapPins(matched).map((p) => p.id);
  assert.deepEqual(pins, list);
  assert.equal(sliceSearchPage(matched, 1).total, pins.length, "the count is centres, not records");
});

test("pins that arrive twice (slim map pins: id, name, postal code) collapse to one", () => {
  const slim = projectSearchMapPins([registry, card("1"), listing]);
  assert.equal(slim.length, 3);
  assert.deepEqual(uniqueCentres(slim).map((p) => p.id), ["reg-7", "1"], "first record keeps its slot");
});

test("two different centres with the same name in different postal codes keep two pins", () => {
  const a = card("a", { name: "Same Name Daycare", postalCode: "A1A 1A1" });
  const b = card("b", { name: "Same Name Daycare", postalCode: "B2B 2B2" });
  assert.equal(projectSearchMapPins(uniqueCentres([a, b])).length, 2);
});

test("the search list and map read one de-duplicated set on the server", () => {
  const server = src("src/lib/server/daycares.ts");
  assert.match(server, /return withSearchRows\(found, uniqueCentres\(filterSearchResults\(all, \{/);
  assert.match(server, /const matched = await filteredSearchRows\(\{ \.\.\.data, countDemand: false \}\);/);
});

test("the map view runs search pins and card pins through uniqueCentres", () => {
  const view = src("src/components/map-view.tsx");
  assert.match(view, /import \{ uniqueCentres \} from "@\/lib\/same-centre";/);
  assert.match(view, /for \(const item of uniqueCentres\(items\)\)/);
  assert.match(view, /searchPins: searchPinsIn,/);
  assert.match(view, /uniqueCentres\(searchPinsIn\)/);
});
