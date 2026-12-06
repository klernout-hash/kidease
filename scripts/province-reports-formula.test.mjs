/**
 * Licensing report spreadsheet formulas.
 *
 * A centre owner or manager saves the public listing name, city, postal code,
 * and licence number from the listing form. Those strings are stored as typed.
 * When province reports are on, an admin download copies them into the CSV.
 * A cell that starts with = + - @ tab or carriage return is a formula when a
 * spreadsheet opens the file, and it can read the other centres in that export.
 *
 * The safe form is the same guard already used for government count CSVs:
 * keep the original text, with one leading apostrophe when the cell would
 * otherwise be a formula. These tests fail until the licensing CSV does that.
 *
 * PDF text is not asserted here. A PDF does not run spreadsheet formulas.
 * The province column is not asserted: the export only returns rows whose
 * stored province equals the two-letter code the admin asked for.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProvinceReport } from "../src/lib/province-reports.ts";

const FORMULA_START = /^[=+\-@\t\r]/;

const PAYLOADS = [
  "=F3",
  "=1+1",
  "+1+1",
  "-2+3",
  "@SUM(A2:A3)",
  "\t=1+1",
  "\r=1+1",
  '=HYPERLINK("https://example.invalid/x","centre")',
  "=1,2",
  "=1+1\n2",
];

const FIELDS = [
  { key: "licence", headers: ["Licence number", "Licence"] },
  { key: "name", headers: ["Facility name", "Program name", "Name"] },
  { key: "city", headers: ["City", "Municipality"] },
  { key: "postal", headers: ["Postal code"] },
];

const PROVINCES = ["MB", "ON", "BC"];

function safeCell(value) {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

function parseCsv(text) {
  const src = String(text).replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      quoted = true;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    field += c;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function columnIndex(headers, names) {
  const index = headers.findIndex((header) => names.includes(header));
  assert.notEqual(index, -1, `missing ${names.join(" / ")} in ${headers.join("|")}`);
  return index;
}

function reportRows(payload, fieldKey) {
  const attacker = {
    licence: "MB-100",
    name: "Plain Centre",
    city: "Winnipeg",
    postal: "R3C 0A1",
    province: "MB",
    licensedSpaces: 40,
    openSpots: 2,
  };
  attacker[fieldKey] = payload;
  const neighbour = {
    licence: "MB-200",
    name: "Neighbour Centre",
    city: "Brandon",
    postal: "R7A 0A1",
    province: "MB",
    licensedSpaces: 12,
    openSpots: 7,
  };
  return [attacker, neighbour];
}

function csvBody(province, rows) {
  const built = buildProvinceReport({
    province,
    rows,
    format: "csv",
    reportDate: "2026-12-06",
    enabled: true,
  });
  assert.equal(built.ok, true);
  if (!built.ok) return "";
  assert.equal(built.contentType, "text/csv; charset=utf-8");
  assert.equal(built.filename, `kidease-${province.toLowerCase()}-licensing.csv`);
  return built.body;
}

test("licensing csv keeps formula-like centre fields as text", () => {
  for (const province of PROVINCES) {
    for (const field of FIELDS) {
      for (const payload of PAYLOADS) {
        const body = csvBody(province, reportRows(payload, field.key));
        const table = parseCsv(body);
        assert.ok(table.length >= 3, body);
        const headers = table[0];
        const index = columnIndex(headers, field.headers);
        const actual = table[1][index];
        const expected = safeCell(payload);
        assert.equal(
          actual,
          expected,
          `${province} ${field.key} is still a formula cell (${JSON.stringify(actual)})`,
        );
        assert.equal(FORMULA_START.test(actual), false);
        const neighbourName = columnIndex(headers, ["Facility name", "Program name", "Name"]);
        const neighbourPostal = columnIndex(headers, ["Postal code"]);
        assert.equal(table[2][neighbourName], "Neighbour Centre");
        assert.equal(table[2][neighbourPostal], "R7A 0A1");
      }
    }
  }
});

test("licensing csv leaves ordinary centre text unchanged", () => {
  const rows = [
    {
      licence: "MB-100",
      name: "O'Brien Centre",
      city: "A+ City",
      postal: "R3C 0A1",
      province: "MB",
      licensedSpaces: 40,
      openSpots: 2,
    },
    {
      licence: "'kept",
      name: "Centre = home",
      city: "care@example.invalid",
      postal: "R7A 0A1",
      province: "MB",
      licensedSpaces: null,
      openSpots: null,
    },
  ];
  for (const province of PROVINCES) {
    const table = parseCsv(csvBody(province, rows));
    const headers = table[0];
    const licence = columnIndex(headers, ["Licence number", "Licence"]);
    const name = columnIndex(headers, ["Facility name", "Program name", "Name"]);
    const city = columnIndex(headers, ["City", "Municipality"]);
    const postal = columnIndex(headers, ["Postal code"]);
    assert.equal(table[1][licence], "MB-100");
    assert.equal(table[1][name], "O'Brien Centre");
    assert.equal(table[1][city], "A+ City");
    assert.equal(table[1][postal], "R3C 0A1");
    assert.equal(table[2][licence], "'kept");
    assert.equal(table[2][name], "Centre = home");
    assert.equal(table[2][city], "care@example.invalid");
    assert.ok(table[1].includes("2"), `${province} dropped the neighbour open-spot count`);
    if (province !== "BC") assert.ok(table[1].includes("40"));
  }
});

test("licensing csv is not built while province reports are off", () => {
  const built = buildProvinceReport({
    province: "MB",
    rows: reportRows("=F3", "name"),
    format: "csv",
    reportDate: "2026-12-06",
    enabled: false,
  });
  assert.deepEqual(built, { ok: false, reason: "off" });
});
