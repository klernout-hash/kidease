import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const src = new URL("../src/", import.meta.url);
const removed =
  /ExploreSearchBar|explore-search-bar|where-field|where-controls|when-calendar|where-when-name|["'=](?:search-pill|search-radius|search-submit)["'\]]/;

test("the old segmented search component and its hooks stay out of src", () => {
  for (const file of readdirSync(src, { recursive: true }).filter((file) =>
    /\.(tsx?|css|json|jsx?)$/.test(file),
  )) {
    assert.doesNotMatch(
      file,
      /explore-search-bar|(?:segmented|compact|sticky|scrolled)-search-bar/i,
    );
    const source = readFileSync(new URL(file, src), "utf8");
    assert.doesNotMatch(
      source.replace(/(?:@\/lib\/|\.\/)search-radius(?=["'])/g, ""),
      removed,
      file,
    );
    if (file.startsWith("routes/")) {
      assert.doesNotMatch(
        source,
        /(?:\bfrom\s*|\bimport\s*\(\s*)["'][^"']*(?:segment[^"']*search|search[^"']*segment)/i,
        file,
      );
    }
  }
});

for (const [route, component] of [
  ["index", "MobileSearchHome"],
  ["search", "MobileSearchResults"],
  ["search", "MobileSearchHome"],
]) {
  test(`${route} renders one ${component} entry for its layout`, () => {
    const path = `routes/${route}.tsx`;
    const source = readFileSync(new URL(path, src), "utf8");
    assert.match(
      source,
      new RegExp(
        `import \\{[^}]*\\b${component}\\b[^}]*\\} from "@/components/mobile-search-sheet"`,
      ),
    );
    const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let count = 0;
    function visit(node) {
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === component) {
        count += 1;
        for (
          let parent = node.parent;
          parent && !ts.isFunctionLike(parent);
          parent = parent.parent
        ) {
          assert.ok(
            !ts.isConditionalExpression(parent) &&
              !ts.isBinaryExpression(parent) &&
              !ts.isIfStatement(parent),
          );
          if (ts.isJsxOpeningElement(parent) || ts.isJsxElement(parent)) {
            const opening = ts.isJsxElement(parent) ? parent.openingElement : parent;
            assert.doesNotMatch(opening.attributes.getText(ast), /(?:\bhidden\b|mobileSearchV2)/);
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    assert.equal(count, 1);
    if (route === "index") assert.equal(source.match(/\{featuredSearch\}/g)?.length, 1);
  });
}
