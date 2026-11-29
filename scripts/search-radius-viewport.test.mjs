import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

test("the shared panel exposes a touch-sized radius picker and smoke checks its labels", () => {
  const panel = src("src/components/mobile-search-sheet.tsx");
  const smoke = src("scripts/e2e-smoke.mjs");
  assert.match(panel, /data-ke="msv2-radius"[\s\S]*?min-h-11/);
  assert.match(smoke, /RADIUS_LABEL_WIDTHS = \[320,[^\]]*1280\]/);
  assert.match(smoke, /await openSearchPanel\(page\)/);
  assert.match(smoke, /record\("radius-labels"/);
});
