import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { navFormFactor, SIDE_NAV_QUERY } from "../src/lib/nav-form-factor.ts";

const STOREFRONT_MIN_PX = 1024;

function resolveChannel({ native, widthPx }) {
  if (native) return "app";
  return widthPx >= STOREFRONT_MIN_PX ? "website" : "app";
}

/** Mirrors resolveChannel in src/lib/runtime.ts (which imports app aliases node cannot load). */
function runtimeResolveChannel({ native, widthPx, heightPx, microsoftStore }) {
  if (native) return "app";
  if (widthPx < STOREFRONT_MIN_PX) return "app";
  if (!microsoftStore && heightPx !== undefined && widthPx <= heightPx) return "app";
  return "website";
}

test("storefront is wide browser only; Capacitor is always the compact app", () => {
  assert.equal(resolveChannel({ native: false, widthPx: 1440 }), "website");
  assert.equal(resolveChannel({ native: false, widthPx: 1024 }), "website");
  assert.equal(resolveChannel({ native: false, widthPx: 1023 }), "app");
  assert.equal(resolveChannel({ native: false, widthPx: 390 }), "app");
  assert.equal(resolveChannel({ native: true, widthPx: 1440 }), "app");
  assert.equal(resolveChannel({ native: true, widthPx: 390 }), "app");
});

test("N-47: portrait windows 1024+ keep the tabs channel; landscape 1024+ is the sidebar", () => {
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1280, heightPx: 800 }), "website");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1920, heightPx: 1200 }), "website");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1080, heightPx: 960 }), "website");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1180, heightPx: 820 }), "website");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1200, heightPx: 1920 }), "app");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 820, heightPx: 1180 }), "app");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 960, heightPx: 1080, microsoftStore: true }), "app");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1080, heightPx: 1920, microsoftStore: true }), "website");
  assert.equal(navFormFactor(1080, 1920, true), "side");
  assert.equal(runtimeResolveChannel({ native: false, widthPx: 1440 }), "website");
  assert.equal(runtimeResolveChannel({ native: true, widthPx: 1180, heightPx: 820 }), "app");
  for (const [w, h, form] of [[390, 844, "tabs"], [820, 1180, "tabs"], [1180, 820, "side"], [1920, 1200, "side"], [1280, 800, "side"], [1200, 1920, "tabs"], [844, 390, "tabs"], [1024, 1024, "tabs"], [1080, 960, "side"], [1440, 900, "side"]]) {
    assert.equal(navFormFactor(w, h), form, `${w}x${h}`);
  }
  assert.equal(SIDE_NAV_QUERY, "(min-width: 1024px) and (aspect-ratio > 1/1)");
  const runtime = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src/lib/runtime.ts"), "utf8");
  assert.match(runtime, /!input\.microsoftStore && input\.heightPx !== undefined && input\.widthPx <= input\.heightPx\) return "app"/);
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src/styles.css"), "utf8");
  assert.match(css, /@custom-variant ke-side \{\s*@media \(min-width: 1024px\) and \(aspect-ratio > 1\/1\)/);
  const boot = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "public/channel-boot.js"), "utf8");
  assert.match(boot, /w < 1024 \|\| \(store !== "microsoft" && w <= h\)/);
});

test("runtime.ts documents the same lg / Capacitor split", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const src = readFileSync(join(root, "src/lib/runtime.ts"), "utf8");
  const boot = readFileSync(join(root, "public/channel-boot.js"), "utf8");
  const rootHtml = readFileSync(join(root, "src/routes/__root.tsx"), "utf8");
  assert.match(src, /STOREFRONT_MIN_PX = 1024/);
  assert.match(src, /if \(input\.forceApp \|\| input\.native\) return "app"/);
  assert.match(boot, /w < 1024/);
  assert.doesNotMatch(boot, /w < 1280/);
  assert.doesNotMatch(src, /STOREFRONT_MIN_PX = 1280/);
  assert.match(rootHtml, /src="\/channel-boot\.js\?v=11"/);
  assert.doesNotMatch(rootHtml, /dangerouslySetInnerHTML=\{\{ __html: CHANNEL_BOOT_SCRIPT \}\}/);
});
