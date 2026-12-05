import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { englishAliasPath } from "../src/lib/locale-path.ts";

const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Arabic is marked beta in both language pickers, from copy in every pack", () => {
  assert.match(source("src/components/language-select.tsx"), /lang\.code === "ar" \? ` \(\$\{t\("languageBeta"\)\}\)` : ""/);
  const screen = source("src/components/airbnb-screens.tsx");
  assert.match(screen, /const beta = ` \(\$\{t\("languageBeta"\)\}\)`;/);
  assert.match(screen, /current\.code === "ar" \? beta : ""/);
  assert.match(screen, /lang\.code === "ar" \? beta : ""/);
  assert.match(source("src/lib/copy-en.ts"), /languageBeta: "beta"/);
  assert.match(source("src/lib/copy-fr.ts"), /languageBeta: "bêta"/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    assert.equal(typeof JSON.parse(source(`src/lib/i18n/${lang}.json`)).languageBeta, "string", lang);
  }
});

test("English aliases strip only the leading English prefix", () => {
  assert.equal(englishAliasPath("/en"), "/");
  assert.equal(englishAliasPath("/en/"), "/");
  assert.equal(englishAliasPath("/en//search"), "/search");
  assert.equal(englishAliasPath("/en/daycare/example"), "/daycare/example");
  assert.equal(englishAliasPath("/enrolment"), null);
  assert.equal(englishAliasPath("/fr/en"), null);
  assert.match(source("src/server.ts"), /englishAliasRedirect\(request\) \?\? frenchAddressRedirect\(request\) \?\? signinRedirect\(request\)/);
  assert.match(source("src/server.ts"), /Response\.redirect\(url, 301\)/);
});

test("store download panel is hidden in every native runtime", () => {
  const css = source("src/styles.css");
  for (const runtime of ["ios", "android", "native"]) {
    assert.ok(css.includes(`html[data-runtime="${runtime}"] [data-ke="app-store-status"]`), runtime);
  }
});

test("biometric wording per platform comes from #1250 (no second copy)", () => {
  assert.match(source("src/lib/copy-en.ts"), /passkeySignIn: "Sign in with \{biometric\}"/);
  assert.match(source("src/lib/copy-en.ts"), /passkeyBiometricAndroid: "fingerprint or face unlock"/);
  assert.match(source("src/routes/login.tsx"), /\{pk\("passkeySignIn"\)\}/);
});
