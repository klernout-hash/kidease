import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("spanned Duo rules keep Menu and Account panes left and hide the bottom bar", () => {
  const css = readFileSync(new URL("../src/components/duo-hinge.css", import.meta.url), "utf8");
  const chrome = readFileSync(
    new URL("../src/components/role-chrome.tsx", import.meta.url),
    "utf8",
  );

  assert.match(chrome, /import "\.\/duo-hinge\.css";/);
  assert.match(css, /^@media \(horizontal-viewport-segments: 2\) \{/);
  assert.match(css, /env\(viewport-segment-width 0 0, 540px\)/);
  assert.match(css, /\[data-ke="app-menu"\] > section\[data-ke="phone-menu-groups"\]/);
  assert.match(css, /\[data-ke="menu-content"\] > \.ke-account-column/);
  assert.match(css, /\+ \[data-ke="app-tab-bar"\]\[data-bar\]\s*\{\s*display: none !important;/);
});
