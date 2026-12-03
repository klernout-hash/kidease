// Seen live on 3 Dec 2026: a home daycare card showed a street under the name. The row kept
// its street in the city field, and hiding a home address only cleared the address field.
// Every address in this file is made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { publicHomeCity, publicHomePlace } from "../src/lib/home-address-privacy.ts";
import { protectHomeRecord } from "../src/lib/home-address-seal.ts";

test("only the town is kept from a city field that carries a street", () => {
  assert.equal(publicHomeCity("12 Example Cres, Regina"), "Regina");
  assert.equal(publicHomeCity("Unit 4, 12 Example Cres, Regina, SK"), "Regina");
  assert.equal(publicHomeCity("12 Oak Street"), "");
  assert.equal(publicHomeCity("Regina"), "Regina");
  assert.equal(publicHomeCity("St. Vital, Winnipeg"), "St. Vital, Winnipeg");
  assert.equal(publicHomeCity("  Saint-Jean-sur-Richelieu "), "Saint-Jean-sur-Richelieu");
  assert.equal(publicHomeCity(null), "");
  assert.equal(publicHomePlace({ city: "12 Example Cres, Regina", postalCode: "S0S 0S0" }), "Regina · S0S");
});

test("a sealed home daycare carries no trace of its street", () => {
  const row = {
    id: "sample-home-1",
    name: "Sample Home",
    facilityType: "family_home",
    amenities: ["home"],
    address: "12 Example Cres",
    city: "12 Example Cres, Regina",
    postalCode: "S0S 0S0",
    lat: 50.45,
    lng: -104.6,
  };
  const sealed = protectHomeRecord(row, false);
  assert.equal(sealed.addressProtected, true, "the sample row must count as a home daycare");
  assert.equal(sealed.city, "Regina");
  assert.ok(!JSON.stringify(sealed).includes("Example Cres"));
  const open = protectHomeRecord(row, true);
  assert.equal(open.city, "12 Example Cres, Regina", "someone allowed to see the address still gets the row as stored");
});

test("the claim search hides it too", () => {
  const claims = readFileSync(new URL("../src/lib/server/claims.ts", import.meta.url), "utf8");
  assert.match(claims, /city: hideStreet \? publicHomeCity\(d\.city\) : d\.city/);
});
