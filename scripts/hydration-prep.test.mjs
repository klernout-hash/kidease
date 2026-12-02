import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dropInjectedHeadScripts } from "../src/lib/hydration-prep.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

/** The few DOM calls the helper makes, over a plain list of head children. */
function fakeHead(children) {
  const head = {
    children: [...children],
    querySelectorAll(selector) {
      assert.equal(selector, 'script[type="text/javascript"]:not([src])');
      return head.children.filter((el) => el.tag === "script" && el.type === "text/javascript" && !el.src);
    },
    removeChild(el) {
      head.children = head.children.filter((child) => child !== el);
    },
  };
  for (const el of head.children) el.parentNode = head;
  return head;
}

test("the bridge script an old Android WebView injects is removed before hydration, and nothing of ours is", () => {
  const head = fakeHead([
    { tag: "script", type: "text/javascript" }, // Capacitor bridge on WebView 91
    { tag: "meta" },
    { tag: "script" }, // old-WebView guard
    { tag: "script", src: "/legacy-boot.js?v=3" },
    { tag: "script", type: "application/ld+json" },
    { tag: "script", type: "text/javascript", src: "https://example.test/x.js" },
    { tag: "style" },
  ]);
  assert.equal(dropInjectedHeadScripts({ head }), 1);
  assert.deepEqual(
    head.children.map((el) => `${el.tag}:${el.type || ""}:${el.src || ""}`),
    ["meta::", "script::", "script::/legacy-boot.js?v=3", "script:application/ld+json:", "script:text/javascript:https://example.test/x.js", "style::"],
  );
  // A modern WebView or a browser has nothing to remove.
  assert.equal(dropInjectedHeadScripts({ head }), 0);
  assert.equal(dropInjectedHeadScripts({ head: null }), 0);
});

test("the app removes it before hydrateRoot, and no head script of ours carries type=text/javascript", () => {
  const client = src("src/client.tsx");
  assert.ok(client.indexOf("dropInjectedHeadScripts(document)") > 0);
  assert.ok(client.indexOf("dropInjectedHeadScripts(document)") < client.indexOf("hydrateRoot("));
  // Hydration mismatches are logged as errors so device runs can see them.
  assert.match(client, /console\.error\(`\[ke-hydration\]/);
  const rootDoc = src("src/routes/__root.tsx");
  assert.doesNotMatch(rootDoc, /<script[^>]*type="text\/javascript"/);
});
