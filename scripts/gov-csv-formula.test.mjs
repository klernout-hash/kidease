import assert from "node:assert/strict";
import test from "node:test";
import { buildGovDashboard, parseGovScope } from "../src/lib/gov/aggregate.ts";
import { dashboardCsv } from "../src/lib/gov/csv.ts";
import { govScopeProvince } from "../src/lib/gov/province-choice.ts";

const org = { orgName: "QA province", demo: true, readOnly: true };

function emptyFacts() {
  return {
    cities: [],
    fees: [],
    waitlist: [],
    trends: [],
    fill: { n: 0, avgDays: null },
    jobs: 0,
    generatedAt: "2026-11-12T00:00:00.000Z",
  };
}

/** Same query object the export route passes into the dashboard. */
function scopeFromExportQuery(officer, query) {
  const url = new URL("https://kidease.ca/api/gov/export");
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return parseGovScope({
    province: govScopeProvince(officer, url.searchParams.get("province")),
    region: url.searchParams.get("region"),
    city: url.searchParams.get("city"),
  });
}

function dashboardFor(officer, query, raw = emptyFacts()) {
  return buildGovDashboard(raw, scopeFromExportQuery(officer, query), "en", org);
}

/** RFC 4180 reader. Returns the cell text a spreadsheet parses, not the raw line. */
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
          i++;
          continue;
        }
        quoted = false;
        continue;
      }
      field += ch;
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
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    if (ch === "\r" && src[i + 1] === "\n") continue;
    field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function rowsOf(csv, section) {
  return parseCsv(csv).filter((row) => row[0] === section);
}

/**
 * Desk export keeps a formula-looking text cell as text by prefixing one quote.
 * The government download has to do the same, or a spreadsheet runs the cell.
 */
function assertTextCell(value, original) {
  assert.equal(value, `'${original}`, `spreadsheet would run ${JSON.stringify(value)}`);
}

test("a city filter that starts like a formula stays text in the government CSV", () => {
  const officer = { province: "MB", national: false };
  const payload = '=IFERROR(HYPERLINK("http://127.0.0.1/x","x")';
  const data = dashboardFor(officer, { format: "csv", province: "ON", city: payload });
  const place = rowsOf(dashboardCsv(data), "place")[0][1];
  assert.equal(data.placeLabel, `${payload}, Manitoba`);
  assertTextCell(place, data.placeLabel);
});

test("a region filter that starts like a formula stays text in the government CSV", () => {
  const officer = { province: "MB", national: false };
  const payload = "=IFERROR(2+2";
  const data = dashboardFor(officer, { region: payload, city: "ALL" });
  const place = rowsOf(dashboardCsv(data), "place")[0][1];
  assert.equal(data.placeLabel, `${payload}, Manitoba`);
  assertTextCell(place, data.placeLabel);
});

test("a national export keeps a formula city as text beside Canada", () => {
  const officer = { province: "ALL", national: true };
  const payload = "=IFERROR(2+2";
  const data = dashboardFor(officer, { city: payload });
  const place = rowsOf(dashboardCsv(data), "place")[0][1];
  assert.equal(data.placeLabel, `${payload}, Canada`);
  assertTextCell(place, data.placeLabel);
});

test("plus, minus, and at filters stay text, and a trimmed tab or return still cannot be a formula", () => {
  const officer = { province: "ON", national: false };
  const cases = ["+IFERROR(2+2", "-IFERROR(2+2", "@IFERROR(2+2", "\t=IFERROR(2+2", "\r=IFERROR(2+2"];
  for (const payload of cases) {
    const data = dashboardFor(officer, { city: payload });
    const place = rowsOf(dashboardCsv(data), "place")[0][1];
    assert.match(data.placeLabel, /^[=+\-@]/);
    assertTextCell(place, data.placeLabel);
  }
});

test("a formula city name, fee, waitlist, trend, source, and coverage note stay text", () => {
  const officer = { province: "MB", national: false };
  const raw = {
    ...emptyFacts(),
    cities: [
      {
        province: "MB",
        city: "=2+2",
        centres: 8,
        licensed: 8,
        capacity: 8,
        capacityKnown: 8,
        vacancyReporters: 8,
        vacancyFresh30: 8,
        openSpots: 8,
        cwelccKnown: 8,
        feesConfirmed: 8,
        feesUncited: 0,
        french: 8,
        english: 8,
        inclusion: 8,
        lat: 49.9,
        lng: -97.1,
      },
    ],
    fees: [{ bucket: "under_400", kind: "=1+1", n: 8 }],
    waitlist: [{ age: "=2+2", start: "", n: 8 }],
    trends: [{ month: "=2+2", listings: 8, vacancyUpdates: 8, jobs: 8 }],
  };
  const data = dashboardFor(officer, { province: "MB" }, raw);
  data.coverage = ["=2+2", "\t=2+2", "\r=2+2", ...data.coverage];
  data.desert = { ...data.desert, source: "=2+2" };
  const csv = dashboardCsv(data);
  assertTextCell(rowsOf(csv, "city")[0][1], "=2+2");
  assertTextCell(rowsOf(csv, "fee")[0][1], "=1+1:under_400");
  assertTextCell(rowsOf(csv, "waitlist")[0][1], "=2+2");
  assertTextCell(rowsOf(csv, "trend_listings")[0][1], "=2+2");
  assertTextCell(rowsOf(csv, "trend_vacancy_updates")[0][1], "=2+2");
  assertTextCell(rowsOf(csv, "trend_jobs")[0][1], "=2+2");
  assertTextCell(rowsOf(csv, "coverage")[0][3], "=2+2");
  assertTextCell(rowsOf(csv, "coverage")[1][3], "\t=2+2");
  assertTextCell(rowsOf(csv, "coverage")[2][3], "\r=2+2");
  const desert = rowsOf(csv, "desert")[0];
  assertTextCell(desert[3], "=2+2");
  assert.equal(
    rowsOf(csv, "coverage")[3][3].startsWith("These numbers come from public KidEase listings"),
    true,
  );
});

test("an ordinary place name and a negative count are not rewritten", () => {
  const officer = { province: "MB", national: false };
  const data = dashboardFor(officer, { city: "Winnipeg" });
  data.kpis.avgFillDays = -3;
  const csv = dashboardCsv(data);
  assert.equal(rowsOf(csv, "place")[0][1], "Winnipeg, Manitoba");
  const fill = rowsOf(csv, "kpi").find((row) => row[1] === "avg_days_to_fill");
  assert.equal(fill[2], "-3");
});
