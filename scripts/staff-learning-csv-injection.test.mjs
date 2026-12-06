/**
 * Staff learning CSV formula injection.
 *
 * These tests fail while a saved staff name, course, or provider that starts
 * with = + - or @ is written into staff-learning.csv as a spreadsheet formula.
 * They pass once that download neutralizes those cells (a leading apostrophe,
 * as the QuickBooks and payroll downloads on the same desk already do, or a
 * leading tab). The text of the saved row stays in the file.
 *
 * Run:
 *   node --experimental-strip-types --test scripts/staff-learning-csv-injection.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformWithOxc, build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import { canWrite } from "../src/lib/centre-roles.ts";
import { areaForWriteAction } from "../src/lib/staff-permissions.ts";
import { readFileSync } from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const hyperlink = '=HYPERLINK("http://example.invalid/x","n")';
const plusCourse = "+2+3";
const atProvider = "@SUM(A1)";
const breakoutCourse = '=1+2";=1+2';
const minusProvider = "-2+3+cmd|' /C calc'!A0";
const benignName = 'Ada, "Lovelace"';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
          continue;
        }
        quoted = false;
        continue;
      }
      field += c;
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
    if (c === "\r") continue;
    field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** A formula-safe cell keeps the original text and does not start with = + - or @. */
function assertNeutralized(cell, original) {
  assert.ok(
    cell === `'${original}` || cell === `\t${original}`,
    `expected a neutralized cell for ${JSON.stringify(original)}, got ${JSON.stringify(cell)}`,
  );
  assert.equal(/^[=+\-@]/.test(cell), false);
}

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`missing ${name}`);
  const open = source.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (let i = open; i < source.length; i++) {
    const c = source[i];
    if (c === "'" || c === '"' || c === "`") {
      i++;
      while (i < source.length) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === c) break;
        i++;
      }
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  return source.slice(start, end);
}

async function loadCleanPayload() {
  const source = readFileSync(path.join(root, "src/lib/server/centre-tools.ts"), "utf8");
  const fn = extractFunction(source, "cleanPayload");
  const transformed = await transformWithOxc(
    `${fn}\nexport { cleanPayload };\n`,
    "clean-payload.ts",
    { lang: "ts" },
  );
  const href = `data:text/javascript;charset=utf-8,${encodeURIComponent(transformed.code)}`;
  const mod = await import(href);
  return mod.cleanPayload;
}

test("csv parser keeps a quoted leading equals inside one cell", () => {
  const parsed = parseCsv('"=1+1","Ada, ""Lovelace"""\n');
  assert.deepEqual(parsed, [["=1+1", 'Ada, "Lovelace"']]);
});

test("staff can save a learning row and a read-only login cannot", () => {
  assert.equal(areaForWriteAction("meal_plan"), null);
  assert.equal(canWrite("staff", "meal_plan"), true);
  assert.equal(canWrite("manager", "meal_plan"), true);
  assert.equal(canWrite("owner", "meal_plan"), true);
  assert.equal(canWrite("read_only", "meal_plan"), false);
  assert.equal(canWrite(null, "meal_plan"), false);
});

test("saved learning text keeps formula characters", async () => {
  const cleanPayload = await loadCleanPayload();
  const cleaned = cleanPayload({
    staffName: hyperlink,
    course: plusCourse,
    provider: atProvider,
    hours: 4,
    date: "2026-04-01",
    photo: "data:image/png;base64,abc",
  });
  assert.equal(cleaned.staffName, hyperlink);
  assert.equal(cleaned.course, plusCourse);
  assert.equal(cleaned.provider, atProvider);
  assert.equal(cleaned.hours, 4);
  assert.equal(cleaned.date, "2026-04-01");
  assert.equal("photo" in cleaned, false);
  const stored = JSON.parse(JSON.stringify(cleaned));
  assert.equal(stored.staffName, hyperlink);
});

test("staff learning csv download neutralizes formula cells", async () => {
  const cleanPayload = await loadCleanPayload();
  const stored = [
    JSON.parse(
      JSON.stringify(
        cleanPayload({
          staffName: hyperlink,
          course: plusCourse,
          provider: atProvider,
          hours: 4,
          date: "2026-04-01",
        }),
      ),
    ),
    JSON.parse(
      JSON.stringify(
        cleanPayload({
          staffName: benignName,
          course: breakoutCourse,
          provider: minusProvider,
          hours: 2,
          date: "2026-04-03",
        }),
      ),
    ),
  ];
  const listing = {
    tools: ["pd"],
    centres: [{ id: "centre-1", name: "Harbour Centre" }],
    daycareId: "centre-1",
    roster: [],
    records: stored.map((payload, index) => ({
      id: `ctr_${index}`,
      kind: "pd",
      bookingId: null,
      payload,
      createdAt: "2026-04-03T12:00:00.000Z",
      daycareName: "Harbour Centre",
    })),
    attendance: {},
    terminalConfigured: false,
  };

  const built = await build({
    configFile: false,
    root,
    plugins: [react(), mockPlugin()],
    resolve: {
      alias: [{ find: /^@\//, replacement: `${path.join(root, "src")}/` }],
    },
    build: {
      write: false,
      minify: false,
      emptyOutDir: false,
      target: "es2022",
      lib: {
        entry: path.join(root, "scripts/staff-learning-csv-harness.tsx"),
        formats: ["iife"],
        name: "StaffLearningCsvHarness",
        fileName: () => "harness.js",
      },
    },
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    logLevel: "error",
  });
  const output = Array.isArray(built) ? built[0] : built;
  const chunk = output.output.find((file) => file.type === "chunk" && file.isEntry);
  assert.ok(chunk && chunk.type === "chunk");
  const js = chunk.code.replace(/<\/script/gi, "<\\/script");
  const listingJson = JSON.stringify(listing).replace(/</g, "\\u003c");
  const html = `<!doctype html><html><body><div id="root"></div>
<script>
window.__LISTING = ${listingJson};
window.__SAVES = [];
window.process = window.process || { env: { NODE_ENV: "production" } };
const origCreate = URL.createObjectURL.bind(URL);
URL.createObjectURL = function (blob) {
  window.__lastBlob = blob;
  return origCreate(blob);
};
HTMLAnchorElement.prototype.click = function () {
  window.__downloadName = this.download;
};
</script>
<script>${js}</script>
</body></html>`;

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.stack || String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.setContent(html, { waitUntil: "load" });
    try {
      await page.getByTestId("tool-pd").waitFor({ timeout: 10000 });
    } catch (err) {
      const body = await page.locator("body").innerText();
      assert.fail(`${err}\nBODY:\n${body}\nERRORS:\n${errors.join("\n")}`);
    }
    if (errors.length) assert.fail(errors.join("\n"));

    await page.getByRole("textbox", { name: "Staff name" }).fill("=1+1");
    await page.getByRole("textbox", { name: "Course" }).fill("First aid");
    await page.getByRole("spinbutton", { name: "Hours", exact: true }).fill("2");
    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForFunction(() => window.__SAVES.length > 0);
    const saved = await page.evaluate(() => window.__SAVES);
    assert.equal(saved[0].data.kind, "pd");
    assert.equal(saved[0].data.daycareId, "centre-1");
    assert.equal(saved[0].data.payload.staffName, "=1+1");
    assert.equal(saved[0].data.payload.course, "First aid");
    assert.equal(saved[0].data.payload.hours, 2);

    const exportButton = page.getByRole("button", { name: "Export CSV" });
    await exportButton.click();
    await page.waitForFunction(() => window.__lastBlob);
    const downloaded = await page.evaluate(async () => ({
      name: window.__downloadName,
      csv: await window.__lastBlob.text(),
    }));
    assert.equal(downloaded.name, "staff-learning.csv");

    const table = parseCsv(downloaded.csv);
    assert.deepEqual(table[0], ["Staff", "Course", "OfferedBy", "Hours", "Date"]);
    const byDate = new Map(table.slice(1).map((cells) => [cells[4], cells]));
    const first = byDate.get("2026-04-01");
    const second = byDate.get("2026-04-03");
    assert.ok(first, downloaded.csv);
    assert.ok(second, downloaded.csv);
    assertNeutralized(first[0], hyperlink);
    assertNeutralized(first[1], plusCourse);
    assertNeutralized(first[2], atProvider);
    assert.equal(first[3], "4");
    assert.equal(second[0], benignName);
    assertNeutralized(second[1], breakoutCourse);
    assertNeutralized(second[2], minusProvider);
    assert.equal(second[3], "2");
  } finally {
    await browser.close();
  }
});

function mockPlugin() {
  const files = {
    "\0mock-server": `
      export async function listCentreTools() {
        return window.__LISTING;
      }
      export async function saveCentreToolRecord(input) {
        window.__SAVES.push(input);
        return { ok: true, id: "ctr_test" };
      }
    `,
    "\0mock-checkin": `
      export async function listDoorRoster() { return { children: [] }; }
      export async function recordChildCheck() { return { ok: true }; }
    `,
    "\0mock-copy": `
      export function useCopy() { return { locale: "en", t: (key) => key }; }
    `,
    "\0mock-write": `
      export function useCentreWrite() { return true; }
    `,
    "\0mock-ai": `
      export function AiSuitePanel() { return null; }
    `,
    "\0mock-toast": `
      export const toast = { success() {}, error() {} };
    `,
  };
  const bySuffix = [
    ["/src/lib/server/centre-tools", "\0mock-server"],
    ["/src/lib/server/child-checkin", "\0mock-checkin"],
    ["/src/lib/use-copy", "\0mock-copy"],
    ["/src/lib/use-centre-write", "\0mock-write"],
    ["/src/components/ai-suite-panel", "\0mock-ai"],
  ];
  return {
    name: "staff-learning-csv-mocks",
    enforce: "pre",
    resolveId(id) {
      const bare = id.split("?")[0];
      if (bare === "sonner") return "\0mock-toast";
      const normalized = bare.replace(/\\/g, "/").replace(/\.(tsx?|jsx?)$/, "");
      for (const [suffix, virtualId] of bySuffix) {
        const specifier = `@${suffix.slice("/src".length)}`;
        if (normalized === specifier || normalized.endsWith(suffix)) return virtualId;
      }
      return null;
    },
    load(id) {
      return files[id] ?? null;
    },
  };
}

async function launchBrowser() {
  const args = ["--no-sandbox", "--disable-dev-shm-usage"];
  try {
    return await chromium.launch({ args });
  } catch {
    return await chromium.launch({
      args,
      executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable",
    });
  }
}
