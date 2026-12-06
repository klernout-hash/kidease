/**
 * Government CSV downloads must keep centre-controlled text as text.
 * A centre name, city, or licence saved with a leading formula character
 * has to be prefixed with a single quote before comma quoting, in every
 * column. These tests fail while that guard is missing.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { filteredTableCsv } from "../src/lib/gov/filtered-export.ts";
import { dashboardCsv } from "../src/lib/gov/csv.ts";
import { buildProvinceCsv } from "../src/lib/province-reports.ts";
import { orgOccupancyCsv } from "../src/lib/org-occupancy-csv.ts";

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Centre name a listing save keeps: updateListing stores the trimmed name. */
const ATTACK_NAME = '=HYPERLINK("https://example.invalid/x","n")';
const ATTACK_WITH_COMMA = '=HYPERLINK("https://example.invalid/a,b")';
const ATTACK_PLUS = "+1+cmd|'/C calc'!A0";
const ATTACK_AT = "@SUM(A2:C9)";
const ATTACK_TAB = "\t=1+1";
const ATTACK_CR = "\r=1+1";
const ATTACK_MINUS = "-2+3+cmd|'/C calc'!A0";

const VICTIM_NAME = "Harbour View";
const VICTIM_CITY = "Winnipeg";
const VICTIM_LICENCE = "MB-200200";

function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (ch === "\n") {
      if (field.length === 0 && row.length === 0) continue;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function assertTextCell(cell, original) {
  assert.equal(typeof cell, "string");
  assert.equal(cell, `'${original}`);
  assert.equal(FORMULA_PREFIX.test(cell), false);
}

function centresRows(name, city = VICTIM_CITY, licensed = "yes") {
  return [name, city, licensed];
}

function complianceRows(name, city, licence) {
  return [name, city, licence, "Due soon", "2026-12-20", "2026-12-21", "yes"];
}

test("centre directory CSV keeps a formula name as text and still lists the other centre", () => {
  const csv = filteredTableCsv(
    ["Name", "City", "Licensed"],
    [centresRows(ATTACK_NAME.trim()), centresRows(VICTIM_NAME, VICTIM_CITY, "yes")],
  );
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], ["Name", "City", "Licensed"]);
  assertTextCell(rows[1][0], ATTACK_NAME.trim());
  assert.equal(rows[1][1], VICTIM_CITY);
  assert.equal(rows[1][2], "yes");
  assert.equal(rows[2][0], VICTIM_NAME);
  assert.equal(rows[2][1], VICTIM_CITY);
  assert.equal(rows[2][2], "yes");
});

test("licence table CSV guards the name, city, and licence columns", () => {
  const csv = filteredTableCsv(
    ["Centre", "City", "Licence number", "Status", "Expiry", "Off live", "Live"],
    [
      complianceRows(ATTACK_NAME, VICTIM_CITY, VICTIM_LICENCE),
      complianceRows(VICTIM_NAME, ATTACK_WITH_COMMA, ATTACK_MINUS),
    ],
  );
  const rows = parseCsv(csv);
  assertTextCell(rows[1][0], ATTACK_NAME);
  assert.equal(rows[1][2], VICTIM_LICENCE);
  assert.equal(rows[2][0], VICTIM_NAME);
  assertTextCell(rows[2][1], ATTACK_WITH_COMMA);
  assertTextCell(rows[2][2], ATTACK_MINUS);
  assert.equal(rows[1][2], VICTIM_LICENCE);
});

test("every formula starter is prefixed in whichever column the centre saved it", () => {
  const starters = [ATTACK_PLUS, ATTACK_AT, ATTACK_TAB, ATTACK_CR, ATTACK_MINUS, ATTACK_WITH_COMMA];
  for (const starter of starters) {
    for (const column of [0, 1, 2]) {
      const row = ["Harbour View", "Winnipeg", "MB-100100"];
      row[column] = starter;
      const csv = filteredTableCsv(["Name", "City", "Licensed"], [row, centresRows(VICTIM_NAME)]);
      const parsed = parseCsv(csv);
      assertTextCell(parsed[1][column], starter);
      assert.equal(parsed[2][0], VICTIM_NAME);
    }
  }
});

test("a plain centre name and a count are unchanged", () => {
  const csv = filteredTableCsv(
    ["Name", "City", "Licensed"],
    [
      ["Maple House", "Brandon", ""],
      ["St. John's", "St. John's", "yes"],
    ],
  );
  const rows = parseCsv(csv);
  assert.equal(rows[1][0], "Maple House");
  assert.equal(rows[1][1], "Brandon");
  assert.equal(rows[1][2], "");
  assert.equal(rows[2][0], "St. John's");
  assert.equal(rows[2][1], "St. John's");
});

test("flagged licence rows and numeric city counts stay data, not formulas", () => {
  const flagged = filteredTableCsv(
    ["Name", "City", "Status"],
    [
      [ATTACK_NAME, "Brandon", "expired"],
      [VICTIM_NAME, VICTIM_CITY, "suspended"],
    ],
  );
  const flaggedRows = parseCsv(flagged);
  assertTextCell(flaggedRows[1][0], ATTACK_NAME);
  assert.equal(flaggedRows[2][0], VICTIM_NAME);
  assert.equal(flaggedRows[2][2], "suspended");

  const cities = filteredTableCsv(
    ["City", "Licensed", "Capacity", "Spots"],
    [
      [ATTACK_NAME, 6, 40, 2],
      ["Winnipeg", 12, 80, 0],
    ],
  );
  const cityRows = parseCsv(cities);
  assertTextCell(cityRows[1][0], ATTACK_NAME);
  assert.equal(cityRows[1][1], "6");
  assert.equal(cityRows[2][0], "Winnipeg");
  assert.equal(cityRows[2][3], "0");
});

test("org occupancy CSV uses the same guard for a centre name", () => {
  const csv = orgOccupancyCsv(
    {
      sites: [
        {
          name: ATTACK_NAME,
          city: "Winnipeg",
          province: "MB",
          licensedCapacity: 20,
          enrolled: 10,
          openSpots: 2,
          occupancyPercent: 50,
          requests: 1,
          staff: 3,
        },
        {
          name: VICTIM_NAME,
          city: VICTIM_CITY,
          province: "MB",
          licensedCapacity: 30,
          enrolled: 20,
          openSpots: 4,
          occupancyPercent: 60,
        },
      ],
      totals: { sites: 2, ready: 2, occupancyPercent: 55, requests: 1, staff: 3, openSpots: 6 },
    },
    "en",
  );
  const rows = parseCsv(csv);
  assert.equal(rows[1][0], `'${ATTACK_NAME}\nWinnipeg, MB`);
  assert.equal(FORMULA_PREFIX.test(rows[1][0]), false);
  assert.equal(rows[2][0], `${VICTIM_NAME}\nWinnipeg, MB`);
});

test("province licensing CSV guards facility name, city, and licence", () => {
  const csv = buildProvinceCsv(
    "MB",
    [
      { licence: ATTACK_MINUS, name: ATTACK_NAME, city: "Winnipeg", postal: "R3C 0A1", openSpots: 2 },
      { licence: VICTIM_LICENCE, name: VICTIM_NAME, city: ATTACK_WITH_COMMA, postal: "R2C 0A1", openSpots: 1 },
    ],
    "2026-12-06",
  );
  const rows = parseCsv(csv);
  assert.equal(rows[0][0], "Licence number");
  assert.equal(rows[0][1], "Facility name");
  assertTextCell(rows[1][0], ATTACK_MINUS);
  assertTextCell(rows[1][1], ATTACK_NAME);
  assert.equal(rows[1][2], "Winnipeg");
  assert.equal(rows[2][0], VICTIM_LICENCE);
  assert.equal(rows[2][1], VICTIM_NAME);
  assertTextCell(rows[2][2], ATTACK_WITH_COMMA);
});

test("directory summary CSV guards a city label a centre saved", () => {
  const csv = dashboardCsv({
    placeLabel: "Manitoba",
    generatedAt: "2026-12-06T00:00:00.000Z",
    k: 5,
    kpis: {
      licensedCentres: 6,
      directoryCentres: 6,
      capacity: 40,
      capacityKnownCentres: 6,
      vacancyReporters: 0,
      vacancyFresh30: 0,
      openSpots: 2,
      avgFillDays: null,
      cwelccKnown: 0,
      cwelccUnknown: 6,
      frenchCentres: 0,
      englishCentres: 6,
      inclusionCentres: 0,
      jobPosts: 0,
      feesConfirmedCentres: 0,
      feesUncitedCentres: 0,
      feesNoneCentres: 6,
    },
    desert: { population: null, perSpace: null, source: null },
    cities: [{ label: ATTACK_NAME, centres: 6, capacity: 40, openSpots: 2, suppressed: false }],
    fees: [],
    waitlist: [],
    trends: [],
    coverage: [],
  });
  const rows = parseCsv(csv);
  const city = rows.find((row) => row[0] === "city");
  assert.ok(city, "city row missing");
  assertTextCell(city[1], ATTACK_NAME);
  assert.equal(city[2], "6");
});
