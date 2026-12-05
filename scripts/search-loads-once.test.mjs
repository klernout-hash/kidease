// /search used to fetch the same results page twice on load: once on the server to paint
// it, then again on the first client run (audit item, 3 Dec 2026). The client now reuses
// the server page when nothing it adds could change the answer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = readFileSync(new URL("../src/routes/search.tsx", import.meta.url), "utf8");

test("the first client run reuses a complete server page instead of fetching it again", () => {
  assert.match(src, /const bootServedThisPage = useRef\(/);
  const effect = src.slice(src.indexOf("const keepBoot = keepBootRows.current;"), src.indexOf("if (cached) apply(cached);"));
  assert.match(effect, /bootServedThisPage\.current &&/);
  assert.match(effect, /!data\.lat2 &&/, "a work address changes the search");
  assert.match(effect, /!fitKey &&/, "a signed-in fit changes the ranking");
  assert.match(effect, /boot\.page === resultPage/);
  assert.match(effect, /writeSearchCache\(pageKey, response\);/);
  assert.match(effect, /return;\s*\}\s*bootServedThisPage\.current = false;/);
});

test("only a complete, non-empty server page counts", () => {
  const init = src.slice(src.indexOf("const bootServedThisPage = useRef("), src.indexOf("const bootServedThisPage = useRef(") + 400);
  assert.match(init, /boot\.itemsReady/);
  assert.match(init, /boot\.items\.length > 0/);
  assert.match(init, /status === "complete"/);
});
