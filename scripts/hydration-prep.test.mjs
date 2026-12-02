import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dropInjectedHeadNodes } from "../src/lib/hydration-prep.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

/** The few DOM calls the helper makes, over a plain list of head child nodes. */
function fakeHead(nodes) {
  const head = {
    childNodes: [...nodes],
    querySelectorAll(selector) {
      assert.equal(selector, 'script[type="text/javascript"]:not([src])');
      return head.childNodes.filter((el) => el.nodeType === 1 && el.tag === "script" && el.type === "text/javascript" && !el.src);
    },
    removeChild(node) {
      head.childNodes = head.childNodes.filter((child) => child !== node);
    },
  };
  for (const node of head.childNodes) node.parentNode = head;
  return head;
}
const el = (tag, extra = {}) => ({ nodeType: 1, nodeValue: null, tag, ...extra });
const text = (value) => ({ nodeType: 3, nodeValue: value });
const comment = (value) => ({ nodeType: 8, nodeValue: value });

test("what an old Android WebView writes into <head> is removed before hydration, and nothing of ours is", () => {
  // Capacitor on WebView 91: "<head>\n<script type=text/javascript>…</script>\n" then the page's own head.
  const head = fakeHead([
    text("\n"),
    el("script", { type: "text/javascript" }),
    text("\n"),
    comment("email_off"),
    el("meta"),
    el("script"), // old-WebView guard
    el("script", { src: "/legacy-boot.js?v=3" }),
    el("script", { type: "application/ld+json" }),
    el("script", { type: "text/javascript", src: "https://example.test/x.js" }),
    el("style"),
  ]);
  assert.equal(dropInjectedHeadNodes({ head }), 3);
  assert.deepEqual(
    head.childNodes.map((node) => (node.nodeType === 1 ? `${node.tag}:${node.type || ""}:${node.src || ""}` : `#${node.nodeType}`)),
    ["#8", "meta::", "script::", "script::/legacy-boot.js?v=3", "script:application/ld+json:", "script:text/javascript:https://example.test/x.js", "style::"],
  );
  // A modern WebView or a browser has nothing to remove.
  assert.equal(dropInjectedHeadNodes({ head }), 0);
  assert.equal(dropInjectedHeadNodes({ head: null }), 0);
  assert.equal(dropInjectedHeadNodes({}), 0);
});

test("real text in <head> is never deleted", () => {
  const head = fakeHead([text("  not ours  "), el("title")]);
  assert.equal(dropInjectedHeadNodes({ head }), 0);
  assert.equal(head.childNodes.length, 2);
});

test("the app tidies <head> before hydrateRoot, and no head script of ours carries type=text/javascript", () => {
  const client = src("src/client.tsx");
  assert.ok(client.indexOf("dropInjectedHeadNodes(document)") > 0);
  assert.ok(client.indexOf("dropInjectedHeadNodes(document)") < client.indexOf("hydrateRoot("));
  // Hydration mismatches are logged as errors so device runs can see them.
  assert.match(client, /console\.error\(`\[ke-hydration\]/);
  const rootDoc = src("src/routes/__root.tsx");
  assert.doesNotMatch(rootDoc, /<script[^>]*type="text\/javascript"/);
});
