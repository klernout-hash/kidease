import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STORE } from "../src/lib/store-listing.ts";
import { test } from "node:test";
import { bumpPbxproj, parseBumpArgs } from "./bump-native-version.mjs";

test("bump writes the same version into release metadata and Xcode", () => {
  assert.deepEqual(parseBumpArgs(["--version", "1.0.1", "--build", "2"]), { version: "1.0.1", build: "2" });
  const versionFile = new URL("../src/lib/native-version.json", import.meta.url);
  const release = JSON.parse(readFileSync(versionFile, "utf8"));
  const gradle = readFileSync(new URL("../android/app/build.gradle", import.meta.url), "utf8");
  assert.match(gradle, /src\/lib\/native-version\.json/);
  assert.match(gradle, /versionCode Integer\.parseInt\(releaseVersion\.build\)/);
  assert.match(gradle, /versionName releaseVersion\.version/);
  assert.deepEqual({version: STORE.version, build: STORE.build}, release);
  const pbx = bumpPbxproj("MARKETING_VERSION = 1.0.0;\nCURRENT_PROJECT_VERSION = 1;\n", "1.0.1", "2");
  assert.match(pbx, /MARKETING_VERSION = 1.0.1;/);
  assert.match(pbx, /CURRENT_PROJECT_VERSION = 2;/);
});
