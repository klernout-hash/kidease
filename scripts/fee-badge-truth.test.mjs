import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  confirmedFeeProgramBadge,
  isQcNonSubsidizedGarderie,
  listingSubsidy,
  subsidyCapsDailyFee,
  subsidyLabel,
} from "../src/lib/fee-program.ts";
import registryFlags from "../src/lib/data/subsidy-yes.json" with { type: "json" };

/**
 * One row per province and territory. Every pill comes from a data flag for that
 * listing: a stored fee-program code or the listing id on an official registry list.
 * A province, a name, a city, or a harvested amenity never earns one.
 */
const UNDER_SIX = { agesKnown: true, ageMinMonths: 0, ageMaxMonths: 60, facilityType: "child_care_centre" };
const HARVESTED = { amenities: "licensed,funded,ten-a-day", feeConfirmed: true };

const QC_CPE = "mx-01d705fd8d9a";
const QC_GS = "mx-20f3b172f63d";
const QC_GNS = "mx-03a2e82a2938";
const NT_LISTED = "mx-9e0cb9636c28";

const CASES = [
  // province, listing, expected badge, expected EN label, expected FR label
  ["BC", { id: "bc-1533", name: "Cornerstone Children's Centre", city: "Nelson" }, null],
  ["BC", { id: "bc-1533", feeProgram: "bc-10-day" }, "badgeTen", "CA$10 / Day", "10 $ CA / jour"],
  ["BC", { id: "bc-1533", feeProgram: "bc-ccfri" }, "badgeReduced", "Reduced fees", "Frais réduits"],
  ["BC", { id: "bc-1533", feeProgram: "ccfri authorized" }, null],
  ["QC", { id: QC_CPE }, "badgeQc965", "CA$9.65/day subsidized", "9,65 $ CA/jour subventionné"],
  ["QC", { id: QC_GS }, "badgeQc965", "CA$9.65/day subsidized", "9,65 $ CA/jour subventionné"],
  ["QC", { id: QC_GNS }, null],
  ["QC", { id: QC_GNS, feeProgram: "qc-9-65" }, null],
  ["QC", { id: "qc-not-on-the-registry" }, null],
  ["QC", { id: "qc-not-on-the-registry", feeProgram: "qc-9-65" }, "badgeQc965", "CA$9.65/day subsidized", "9,65 $ CA/jour subventionné"],
  ["NT", { id: NT_LISTED }, "badgeReduced", "Reduced fees", "Frais réduits"],
  ["NT", { id: "nt-not-listed" }, null],
  ["NT", { id: "nt-not-listed", feeProgram: "nt-reduced" }, "badgeReduced", "Reduced fees", "Frais réduits"],
  ["YT", { id: "yt-any" }, null],
  ["YT", { id: "yt-any", feeProgram: "yt-reduced" }, "badgeReduced", "Reduced fees", "Frais réduits"],
  ["YT", { id: "yt-any", feeProgram: "nt-reduced" }, null],
  ["MB", { id: "mb-any" }, null],
  ["MB", { id: "mb-any", feeProgram: "mb-10-day" }, "badgeTen", "CA$10 / Day", "10 $ CA / jour"],
  ["SK", { id: "sk-any" }, null],
  ["SK", { id: "sk-any", feeProgram: "sk-10-day" }, "badgeTen", "CA$10 / Day", "10 $ CA / jour"],
  ["PE", { id: "pe-any" }, null],
  ["PE", { id: "pe-any", feeProgram: "pe-10-day" }, "badgeTen", "CA$10 / Day", "10 $ CA / jour"],
  ["NL", { id: "nl-any" }, null],
  ["NL", { id: "nl-any", feeProgram: "nl-10-day" }, "badgeTen", "CA$10 / Day", "10 $ CA / jour"],
  ["NU", { id: "nu-any" }, null],
  ["NU", { id: "nu-any", feeProgram: "nu-10-day" }, "badgeTen", "CA$10 / Day", "10 $ CA / jour"],
  ["ON", { id: "on-any" }, null],
  ["ON", { id: "on-any", feeProgram: "mb-10-day" }, null],
  ["AB", { id: "ab-any" }, null],
  ["NB", { id: "nb-any" }, null],
  ["NS", { id: "ns-any" }, null],
];

for (const [province, listing, badge, en, fr] of CASES) {
  test(`${province} ${listing.feeProgram || "no code"} ${listing.id}: ${badge ?? "no pill"}`, () => {
    const row = { province, ...UNDER_SIX, ...HARVESTED, ...listing };
    assert.equal(confirmedFeeProgramBadge(row), badge);
    const subsidy = listingSubsidy(row);
    if (!badge) {
      assert.equal(subsidy, null);
      return;
    }
    assert.equal(subsidyLabel(subsidy, "en"), en);
    assert.equal(subsidyLabel(subsidy, "fr"), fr);
    assert.match(subsidy.subsidy_source, /^https:\/\/|Données Québec|NWT/);
  });
}

test("Reduced-fee pills never say $10 a day", () => {
  for (const row of [
    { province: "NT", id: NT_LISTED },
    { province: "YT", feeProgram: "yt-reduced" },
    { province: "BC", feeProgram: "bc-ccfri" },
  ]) {
    const subsidy = listingSubsidy(row);
    assert.equal(subsidy?.subsidy_type, "reduced");
    assert.doesNotMatch(subsidy.subsidy_label, /\$|10/);
    assert.doesNotMatch(subsidy.subsidy_label_fr, /\$|10/);
  }
});

test("BC CCFRI lowers the estimate without a CA$10 cap; $10 a Day keeps it", () => {
  assert.equal(subsidyCapsDailyFee(listingSubsidy({ province: "BC", feeProgram: "bc-ccfri" })), false);
  assert.equal(subsidyCapsDailyFee(listingSubsidy({ province: "BC", feeProgram: "bc-10-day" })), true);
  assert.equal(subsidyCapsDailyFee(null), false);
});

test("Registry flags are listing ids, and the BC lists stay empty until the official list is matched", () => {
  assert.equal(registryFlags.bcTenADay.length, 0);
  assert.equal(registryFlags.bcCcfri.length, 0);
  assert.ok(registryFlags.qcCpe.length > 1500);
  assert.ok(registryFlags.qcSubsidizedGarderie.length > 900);
  assert.ok(registryFlags.qcNonSubsidizedGarderie.length > 900);
  const subsidized = new Set([...registryFlags.qcCpe, ...registryFlags.qcSubsidizedGarderie]);
  for (const id of registryFlags.qcNonSubsidizedGarderie) {
    assert.equal(subsidized.has(id), false, id);
    assert.equal(isQcNonSubsidizedGarderie(id), true);
  }
  assert.equal("bc" in registryFlags || "qc" in registryFlags || "nt" in registryFlags, false, "no name|city lists");
});

test("the province-wide pin label never guesses a program fee", async () => {
  const { pinFeeLabel } = await import("../src/lib/licensing.ts");
  const money = (n) => `$${n}`;
  for (const province of ["QC", "AB", "MB", "SK", "PE", "NL", "YT", "NT", "NU", "BC", "ON"]) {
    assert.equal(pinFeeLabel(province, false, 0, "en", money), "—", province);
  }
  assert.equal(pinFeeLabel("MB", true, 900, "en", money), "$900");
});

test("the net-cost estimate never calls CCFRI $10 a day", () => {
  const engine = readFileSync(new URL("../src/lib/net-cost-engine.ts", import.meta.url), "utf8");
  assert.doesNotMatch(engine, /CCFRI \$10/);
  assert.doesNotMatch(engine, /\(CCFRI\)/);
  const page = readFileSync(new URL("../src/routes/daycare.$slug.tsx", import.meta.url), "utf8");
  assert.match(page, /participating=\{subsidyCapsDailyFee\(listingSubsidy\(d\)\)\}/);
});
