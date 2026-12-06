/**
 * Room ratios on the government desk labels a headcount under 5 as "Under 5",
 * then still returns the staff count, the statutory ratio, and pass or fail.
 * These tests fail while that response identifies one exact headcount.
 */
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import { suppressedCsv } from "../src/lib/gov/desk.ts";
import { rosterRatio } from "../src/lib/staff-scheduling.ts";

await register(new URL("./room-ratio-attendance-loader.mjs", import.meta.url), import.meta.url);

process.env.FEATURE_RATIO_MONITOR = "1";
delete process.env.FEATURE_RATIO_MONITOR_LIVE;

const { ratiosPage } = await import("../src/lib/server/gov-desk.ts");

const BANDS = ["infant", "toddler", "preschool", "school-age"];
const BAND_LABELS = {
  Infant: "infant",
  Poupons: "infant",
  Toddler: "toddler",
  Bambins: "toddler",
  Preschool: "preschool",
  Préscolaire: "preschool",
  "School age": "school-age",
  "Âge scolaire": "school-age",
};
const RESULT_TEXT = new Map([
  ["Fail", "fail"],
  ["Non conforme", "fail"],
  ["Pass (at limit)", "near"],
  ["Conforme (à la limite)", "near"],
  ["Pass", "pass"],
  ["Conforme", "pass"],
  ["No verified rule", "unknown"],
  ["Aucune règle vérifiée", "unknown"],
]);

function bandOf(row) {
  const id = String(row.id ?? "");
  const suffix = id.slice(id.lastIndexOf(":") + 1);
  if (BANDS.includes(suffix)) return suffix;
  return BAND_LABELS[row.cells?.[2]] ?? null;
}

function shownStaff(cell) {
  if (typeof cell === "number" && Number.isInteger(cell) && cell >= 0 && cell <= 80) return cell;
  if (typeof cell === "string" && /^\d+$/.test(cell)) return Number(cell);
  return null;
}

function shownRule(cell) {
  const match = typeof cell === "string" ? /^1:(\d+)$/.exec(cell) : null;
  return match ? Number(match[1]) : null;
}

function bucket(status) {
  if (status === "out") return "fail";
  if (status === "unknown") return "unknown";
  if (status === "near") return "near";
  return "pass";
}

function explicitVerdict(row) {
  const text = RESULT_TEXT.get(row.cells?.[6]);
  if (text) return text;
  if (row.tone === "bad") return "fail";
  if (row.tone === "warn") return "near";
  return null;
}

function recomputedVerdict(row, province) {
  const kids = typeof row.cells?.[3] === "number" ? row.cells[3] : null;
  const staff = shownStaff(row.cells?.[4]);
  const band = bandOf(row);
  if (kids == null || kids < 5 || staff == null || !band) return null;
  return bucket(rosterRatio({ province, band, childrenPresent: kids, staffOnShift: staff }).status);
}

function statBucket(verdict) {
  return verdict === "near" || verdict === "pass" ? "pass" : verdict;
}

function verdictFor(page, row, province) {
  const direct = explicitVerdict(row);
  if (direct) return direct;
  const rows = page.table?.rows ?? [];
  const stats = Object.fromEntries((page.stats ?? []).map((entry) => [entry.key, Number(entry.value ?? 0)]));
  if (!["fail", "pass", "unknown"].every((key) => key in stats)) return null;
  const open = [];
  const used = { fail: 0, pass: 0, unknown: 0 };
  for (const other of rows) {
    const known = explicitVerdict(other) ?? recomputedVerdict(other, province);
    if (!known) open.push(other);
    else used[statBucket(known)] += 1;
  }
  if (open.length !== 1 || open[0] !== row) return null;
  const left = {
    fail: stats.fail - used.fail,
    pass: stats.pass - used.pass,
    unknown: stats.unknown - used.unknown,
  };
  const keys = ["fail", "pass", "unknown"].filter((key) => left[key] !== 0);
  if (keys.length !== 1 || left[keys[0]] !== 1) return null;
  return keys[0] === "pass" ? "pass-or-near" : keys[0];
}

function matches(province, band, staff, verdict, rule) {
  const hits = [];
  for (let n = 1; n <= 4; n += 1) {
    const result = rosterRatio({ province, band, childrenPresent: n, staffOnShift: staff });
    if (rule != null && result.staffToChildren !== rule) continue;
    const got = bucket(result.status);
    const same = verdict === "pass-or-near" ? got === "pass" || got === "near" : got === verdict;
    if (same) hits.push(n);
  }
  return hits;
}

/** The headcount a reader can recover from one desk response. Null when they cannot. */
function disclosedHeadcount(page, province) {
  for (const row of page.table?.rows ?? []) {
    const band = bandOf(row);
    if (!band) continue;
    const kids = row.cells[3];
    if (typeof kids === "number" && kids > 0 && kids < 5) return kids;
    if (typeof kids === "string" && /^[1-4]$/.test(kids.trim())) return Number(kids);
    const staff = shownStaff(row.cells[4]);
    const verdict = verdictFor(page, row, province);
    if (staff == null || verdict == null) continue;
    const hits = matches(province, band, staff, verdict, shownRule(row.cells[5]));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

function sqlFor(rooms) {
  const centres = [];
  const present = [];
  const shifts = [];
  const seen = new Set();
  const start = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const end = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  for (const room of rooms) {
    if (!seen.has(room.centreId)) {
      seen.add(room.centreId);
      centres.push({
        id: room.centreId,
        name: room.centreName,
        city: room.city ?? "Ottawa",
        slug: room.slug,
        visibility: "public",
        is_test: 0,
        is_demo: 0,
      });
    }
    const parts = room.parts ?? (room.children > 0 ? [{ n: room.children, band: room.band }] : []);
    for (const part of parts) {
      const n = typeof part === "number" ? part : part.n;
      const band = typeof part === "number" ? room.band : part.band;
      present.push({ daycare_id: room.centreId, band, n });
    }
    for (let i = 0; i < room.staff; i += 1) {
      shifts.push({ daycare_id: room.centreId, room_band: room.band, starts_at: start, ends_at: end });
    }
  }
  return (strings) => {
    const text = strings.join(" ");
    if (text.includes("from daycares")) return Promise.resolve(centres);
    if (text.includes("from attendance")) return Promise.resolve(present);
    if (text.includes("from staff_shifts")) return Promise.resolve(shifts);
    if (text.includes("ratio_checks")) return Promise.resolve([{ n: 0 }]);
    return Promise.resolve([]);
  };
}

async function ratios(province, locale, rooms) {
  const page = {
    leaf: "ratios",
    locale,
    province,
    orgName: "Province desk",
    readOnly: true,
    demo: false,
    generatedAt: "2026-12-06T15:00:00.000Z",
    state: "live",
    source: "",
    notes: [],
    stats: [],
    table: null,
    extra: {},
  };
  await ratiosPage(sqlFor(rooms), page);
  return page;
}

function centre(children, staff, extra = {}) {
  return {
    centreId: "centre-harbour",
    centreName: "Harbour Infants",
    slug: "harbour-infants",
    band: "infant",
    children,
    staff,
    ...extra,
  };
}

function assertHidden(page, province, secret) {
  const recovered = disclosedHeadcount(page, province);
  assert.equal(
    recovered,
    null,
    `room ratios disclosed ${recovered} children checked in; the withheld count was ${secret}`,
  );
}

test("five or more children stay on the row, so the desk path is the live one", async () => {
  const page = await ratios("ON", "en", [centre(6, 1)]);
  assert.equal(page.state, "live");
  const row = page.table?.rows?.find((item) => String(item.id).endsWith(":infant"));
  assert.ok(row, "expected the infant room on the ratios table");
  assert.equal(row.cells[0], "Harbour Infants");
  assert.equal(row.cells[3], 6);
  assert.equal(row.cells[4], 1);
  assert.equal(row.cells[5], "1:3");
  assert.equal(row.cells[6], "Fail");
});

for (const province of ["ON", "AB", "SK", "NB", "PE"]) {
  for (const locale of ["en", "fr"]) {
    test(`${province} ${locale}: one staff member and a failing under-five infant room does not reveal four children`, async () => {
      const page = await ratios(province, locale, [centre(4, 1)]);
      assert.equal(page.state, "live");
      const csv = suppressedCsv(
        page.table.headers,
        page.table.rows.map((row) => row.cells),
        page.table.countColumns,
      );
      const pageCount = disclosedHeadcount(page, province);
      const csvCount = disclosedHeadcount(csvPage(csv), province);
      assert.deepEqual(
        { page: pageCount, csv: csvCount },
        { page: null, csv: null },
        `${province} ${locale} disclosed page=${pageCount} csv=${csvCount}; the withheld count was 4`,
      );
    });
  }
}

test("two attendance groups that add up to four are still one withheld headcount", async () => {
  const page = await ratios("ON", "en", [
    centre(4, 1, {
      parts: [
        { n: 2, band: "infant" },
        { n: 2, band: "infants" },
      ],
    }),
  ]);
  assert.equal(page.state, "live");
  assertHidden(page, "ON", 4);
});

test("a passing under-five room stays hidden when several headcounts share that result", async () => {
  const page = await ratios("ON", "en", [centre(2, 1)]);
  assert.equal(page.state, "live");
  const row = page.table.rows.find((item) => String(item.id).endsWith(":infant"));
  assert.equal(row.cells[3], "Under 5");
  assertHidden(page, "ON", 2);
});

test("zero staff failing every under-five count does not pick one headcount", async () => {
  const page = await ratios("ON", "en", [centre(4, 0)]);
  assertHidden(page, "ON", 4);
});

test("clearing the fail word still leaves the headcount in the room stat and the staff cell", async () => {
  const page = await ratios("ON", "en", [centre(4, 1)]);
  for (const row of page.table.rows) {
    row.cells[6] = "Hidden";
    row.tone = undefined;
  }
  assertHidden(page, "ON", 4);
});

test("a visible passing room lets the failing-room stat identify the withheld infant count", async () => {
  const page = await ratios("ON", "en", [
    centre(4, 1),
    {
      centreId: "centre-harbour",
      centreName: "Harbour Infants",
      slug: "harbour-infants",
      band: "toddler",
      children: 10,
      staff: 2,
    },
  ]);
  for (const row of page.table.rows) {
    row.cells[6] = "Hidden";
    row.tone = undefined;
  }
  assertHidden(page, "ON", 4);
});

function csvPage(csv) {
  const lines = csv.replace(/^\uFEFF/, "").trim().split("\n");
  const rows = lines.slice(1).filter(Boolean).map((line) => ({
    id: "csv",
    cells: line.split(","),
    tone: undefined,
  }));
  return { table: { rows }, stats: [] };
}
