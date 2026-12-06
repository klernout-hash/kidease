import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canEditTimesheetEntry,
  planClockIn,
  planTimesheetEdit,
  timesheetCsv,
  timesheetTeamAccess,
  weeklyTotals,
} from "../src/lib/timesheet.ts";

/**
 * Staff hours CSV formula injection.
 * These tests fail while a clock-in name that starts like a spreadsheet
 * formula is written into the hours file as a live formula. They pass once
 * the hours CSV writer prefixes those names before joining columns.
 * Clock-in and edit still accept the name. Only an owner or manager can
 * download the whole-centre file.
 */

const AT = new Date("2026-11-02T13:00:00.000Z");
const OUT = "2026-11-02T21:00:00.000Z";
const WEEK = { startMs: Date.parse("2026-11-02T05:00:00.000Z"), endMs: Date.parse("2026-11-09T05:00:00.000Z") };
const OTHER = { id: "tim_other", staffName: "Sam Lee", clockIn: AT.toISOString(), clockOut: OUT };

const FORMULA_START = /^[=+\-@\t\r]/;
const WEAK_SPACE = /^\s+[=+\-@\t\r]/;

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
          continue;
        }
        quoted = false;
        continue;
      }
      cell += char;
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    if (char === "\r") continue;
    cell += char;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function staffNameCells(csv) {
  const cells = [];
  for (const row of parseCsv(csv)) {
    const name = row[0] ?? "";
    if (!name || name === "Staff" || name === "Personnel") continue;
    cells.push(name);
  }
  return cells;
}

function clock(staffName) {
  const planned = planClockIn({ staffName, at: AT, openNames: [] });
  assert.equal(planned.ok, true, `clock-in rejected ${JSON.stringify(staffName)}`);
  return planned.staffName;
}

function hoursFile(staffName, locale) {
  const entry = { id: "tim_formula", staffName, clockIn: AT.toISOString(), clockOut: OUT };
  const entries = [entry, OTHER];
  return timesheetCsv({ entries, totals: weeklyTotals(entries, WEEK), locale });
}

function assertFormulaNeutralized(csv, storedName) {
  const names = staffNameCells(csv);
  const hits = names.filter((cell) => cell.endsWith(storedName));
  assert.equal(hits.length, 2, `shift row and week total must both keep the name\n${csv}`);
  for (const cell of hits) {
    assert.notEqual(cell, storedName, `formula name was written unchanged: ${cell}`);
    assert.equal(FORMULA_START.test(cell), false, `spreadsheet still treats this name as a formula: ${JSON.stringify(cell)}`);
    assert.equal(WEAK_SPACE.test(cell), false, `a leading space does not stop the formula: ${JSON.stringify(cell)}`);
    assert.ok(cell.length > storedName.length);
  }
  assert.equal(names.filter((cell) => cell === "Sam Lee").length, 2);
  assert.match(csv, /Sam Lee,2026-11-02 08:00,2026-11-02 16:00,8\.0/);
  assert.match(csv, /Sam Lee,8\.0/);
}

test("a staff clock-in name that starts with = + - or @ is text in the hours CSV", () => {
  assert.equal(timesheetTeamAccess("staff"), false);
  assert.equal(timesheetTeamAccess("read_only"), false);
  assert.equal(timesheetTeamAccess("owner"), true);
  assert.equal(timesheetTeamAccess("manager"), true);
  assert.equal(timesheetTeamAccess(null, true), true);

  const payloads = [
    "=1+1",
    "+1+1",
    "-2+3",
    "@SUM(A2:D4)",
    '=HYPERLINK("http://127.0.0.1/h?d="&A2&B2,"x")',
  ];
  for (const payload of payloads) {
    const stored = clock(payload);
    assert.equal(stored, payload);
    for (const locale of ["en", "fr"]) {
      assertFormulaNeutralized(hoursFile(stored, locale), stored);
    }
  }
});

test("whitespace and the 80 character cap still leave a formula name for the hours CSV", () => {
  const padded = clock(" \t=1+1 \n");
  assert.equal(padded, "=1+1");
  assertFormulaNeutralized(hoursFile(padded, "en"), padded);

  const long = clock(`=${"B".repeat(200)}`);
  assert.equal(long.length, 80);
  assert.equal(long.startsWith("="), true);
  assertFormulaNeutralized(hoursFile(long, "en"), long);
});

test("a formula name that needs CSV quotes is still text in the shift row and the week total", () => {
  const payloads = ['=1+1,"x"', '=1+"a"', "=1+1,'x'"];
  for (const payload of payloads) {
    const stored = clock(payload);
    assert.equal(stored, payload);
    const csv = hoursFile(stored, "en");
    assert.match(csv, /"/);
    assertFormulaNeutralized(csv, stored);
  }
});

test("editing your own shift to a formula name does not put a live formula in the hours CSV", () => {
  assert.equal(
    canEditTimesheetEntry({ team: false, createdBy: "user_staff", userId: "user_staff" }),
    true,
  );
  assert.equal(
    canEditTimesheetEntry({ team: false, createdBy: "user_other", userId: "user_staff" }),
    false,
  );
  const entry = { id: "tim_own", staffName: "Ada K", clockIn: AT.toISOString(), clockOut: OUT };
  const edited = planTimesheetEdit({
    entry,
    staffName: '=HYPERLINK("http://127.0.0.1/h?d="&A3&B3,"x")',
    note: "Name on the sheet",
  });
  assert.equal(edited.ok, true);
  assert.equal(edited.changes[0].field, "staff_name");
  assert.equal(edited.changes[0].after, '=HYPERLINK("http://127.0.0.1/h?d="&A3&B3,"x")');
  assertFormulaNeutralized(hoursFile(edited.next.staffName, "fr"), edited.next.staffName);
});

test("ordinary staff names stay unchanged in the hours CSV", () => {
  const plain = ["Ada K", "Anne-Marie", "O'Brien", "Li, Mei"];
  for (const name of plain) {
    const stored = clock(name);
    assert.equal(stored, name);
    const csv = hoursFile(stored, "en");
    const names = staffNameCells(csv);
    assert.equal(names.filter((cell) => cell === name).length, 2, csv);
  }
  const csv = hoursFile("Ada K", "en");
  assert.match(csv, /^Staff,Clock in,Clock out,Hours/);
  assert.match(csv, /Ada K,2026-11-02 08:00,2026-11-02 16:00,8\.0/);
  assert.doesNotMatch(csv, /\$|USD|payroll|wage/i);
});
