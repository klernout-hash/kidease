import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("auth surfaces size to content with the photo height reserved for wide login", () => {
  const css = source("styles.css");
  assert.doesNotMatch(css, /\.ke-auth-viewport\s*\{[^}]*min-height/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\[data-ke="login-split"\] \{\s*min-height:/);
  assert.doesNotMatch(source("routes/login.tsx"), /ke-auth-viewport|sm:py-10/);
  assert.doesNotMatch(source("components/parent-signup-form.tsx"), /ke-auth-viewport|sm:py-10/);
  assert.doesNotMatch(source("components/gov/gov-login.tsx"), /min-h-dvh|pb-16/);
  assert.match(css, /\.ke-page:not\(:where\(\[data-ke-compact\] \*\)\)::after/);
});

test("drawers and search sheets cap their height and reserve no overlay footer spacer", () => {
  const css = source("styles.css");
  const panel = source("components/mobile-search-sheet.tsx");
  assert.match(css, /dialog\.msv2-dialog\s*\{[^}]*max-height: calc\(100dvh - 2\.5rem\);/);
  assert.doesNotMatch(css, /dialog\.msv2-dialog\s*\{[^}]*\n\s+height:/);
  assert.match(panel, /min-h-0 space-y-3 overflow-y-auto px-4 pb-3/);
  assert.match(panel, /flex shrink-0 items-center justify-between gap-3 border-t/);
  assert.doesNotMatch(panel, /pb-28|absolute inset-x-0 bottom-0/);
  assert.match(source("components/nav-drawer.tsx"), /fixed right-0 top-0[^"\n]*max-h-dvh/);
});
