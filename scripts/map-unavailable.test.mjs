import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { mapUnavailableCopy } from "../src/lib/map-unavailable-copy.ts";
import { mapsPlatformFromSignals, openInMapsHref } from "../src/lib/open-in-maps.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function mapUnavailable(locale) {
  const module = { exports: {} };
  const compiled = ts.transpileModule(src("src/components/map-unavailable.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const deps = {
    "@/lib/map-unavailable-copy": { mapUnavailableCopy },
    "@/lib/open-in-maps": { mapsPlatformFromSignals, openInMapsHref },
    "@/lib/use-copy": { useCopy: () => ({ locale }) },
    "@/lib/use-native-shell": { useStoreChannel: () => "web" },
  };
  new vm.Script(compiled).runInNewContext({
    module,
    exports: module.exports,
    require: (name) => deps[name] ?? require(name),
  });
  return module.exports.MapUnavailable;
}

test("map not available: calm EN and FR wording, list stays the way forward", () => {
  assert.deepEqual(mapUnavailableCopy("en"), {
    title: "The map is not available right now.",
    listNote: "The list below has every centre.",
    openInMaps: "Open in Maps",
  });
  assert.equal(mapUnavailableCopy("fr").title, "La carte n’est pas disponible pour le moment.");
  assert.equal(mapUnavailableCopy("fr").listNote, "La liste ci-dessous contient toutes les garderies.");
  assert.equal(mapUnavailableCopy(undefined).title, mapUnavailableCopy("en").title);

  for (const locale of ["en", "fr"]) {
    const copy = mapUnavailableCopy(locale);
    const MapUnavailable = mapUnavailable(locale);
    const search = renderToStaticMarkup(createElement(MapUnavailable, { address: "Winnipeg", lat: 49.9, lng: -97.1 }));
    assert.match(search, /role="status"/);
    assert.match(search, /data-ke="map-unavailable"/);
    assert.ok(search.includes(copy.title), search);
    assert.ok(search.includes(copy.listNote), "search map points to the list");
    assert.match(search, /data-ke="open-in-maps"/);
    // The note never names a second map or a provider.
    assert.doesNotMatch(search, /OpenStreetMap|OpenFreeMap|Google/i);

    // A listing page has no list of centres, so the compact note does not promise one.
    const listing = renderToStaticMarkup(createElement(MapUnavailable, { compact: true, address: "1 Main St", lat: 49.9, lng: -97.1 }));
    assert.ok(listing.includes(copy.title));
    assert.ok(!listing.includes(copy.listNote));
  }
});

test("a failed Google map shows the note; no second map is created", () => {
  const loader = src("src/lib/osm-map.ts");
  const google = src("src/lib/google-map.ts");
  // createKidEaseMap tries Google once and lets the error reach the caller.
  assert.doesNotMatch(loader, /catch \(err\)[\s\S]*createOsmKidEaseMap|forceMapProvider/);
  assert.match(loader, /const created = await createGoogleKidEaseMap\(el, input\);/);
  // gm_authFailure after paint tears the map down, no provider switch.
  assert.match(google, /onLate = \(\) => \{\s*destroy\(\);\s*input\.onAuthFailure\?\.\(\);/);
  // Search and listing render the note on failure; the gov desk keeps its own note.
  assert.match(src("src/components/map-view.tsx"), /\{loadError \? \([\s\S]*<MapUnavailable /);
  assert.match(src("src/components/listing-map.tsx"), /if \(failed\) \{\s*return <MapUnavailable compact/);
  assert.match(src("src/components/gov/gov-map.tsx"), /data-ke="gov-map-failed"/);
  // No console noise from our map code when Google fails.
  for (const file of ["src/lib/osm-map.ts", "src/lib/google-map.ts", "src/components/map-view.tsx", "src/components/listing-map.tsx", "src/components/gov/gov-map.tsx", "src/components/qc-area-map.tsx"]) {
    assert.doesNotMatch(src(file), /console\.(warn|error|log)\(/, file);
  }
});
