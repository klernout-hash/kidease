import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadJsonCatalogFromDisk } from "../src/lib/catalog-hydrate.ts";

test("app files do not reference raw.githubusercontent.com", async () => {
  const matches = [];
  for (const directory of ["src", "server"]) {
    const root = fileURLToPath(new URL(`../${directory}/`, import.meta.url));
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const file = resolve(entry.parentPath, entry.name);
      if (/raw\.githubusercontent\.com/i.test(await readFile(file, "utf8"))) {
        matches.push(file);
      }
    }
  }
  assert.deepEqual(matches, []);
});

test("bundled catalogue, extras, and enrichment load without network", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected network access during catalogue fallback");
  });

  const rows = await loadJsonCatalogFromDisk();
  const byId = new Map(rows.map((row) => [row.id, row]));

  assert.ok(byId.has("bc-1"));
  assert.equal(byId.get("ke-test-ghost-001")?.visibility, "admin_only");
  assert.equal(byId.get("on-56753")?.ageMinMonths, 18);
  assert.equal(byId.get("mb-100141")?.photos[0], "/photos/buildings/mb-100141.jpg");
  assert.equal(byId.get("mb-2344")?.photos[0], "/photos/wpg/2344.jpg");
  assert.equal(fetch.mock.callCount(), 0);
});
