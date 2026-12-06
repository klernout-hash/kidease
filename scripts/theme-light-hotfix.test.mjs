import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { accountThemePreference, DARK_MODE_READY, shownThemePreference, signInThemePlan } from "../src/lib/theme.ts";
import { DARK_AUDIT_DESKS, DARK_AUDIT_WIDTHS, expectedAuditTheme, luminance, nearBlack } from "./dark-mode-audit-lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("an account 'system' nobody chose is Light; real choices are kept", () => {
  assert.equal(accountThemePreference("system", null), "light");
  assert.equal(accountThemePreference("system", undefined), "light");
  assert.equal(accountThemePreference("system", "2026-11-30T10:00:00Z"), "system");
  assert.equal(accountThemePreference("dark", null), "dark");
  assert.equal(accountThemePreference("light", null), "light");
  assert.equal(accountThemePreference(null, null), null);
  // Kyle's iPhone: account 'system' (0076 default), nothing saved on the device.
  assert.deepEqual(signInThemePlan(accountThemePreference("system", null), null), { theme: "light", save: false });
});

test("0242 changes the default and adds theme_chosen_at without rewriting rows", () => {
  const up = read("migrations/0242_theme_light_default.sql");
  assert.match(up, /alter table profiles add column if not exists theme_chosen_at timestamptz;/);
  assert.match(up, /alter table profiles alter column theme set default 'light';/);
  assert.doesNotMatch(up.replace(/--.*$/gm, ""), /\bupdate\b/i);
  const down = read("migrations/down/0242_theme_light_default.sql");
  assert.match(down, /set default 'system'/);
  assert.match(down, /drop column if exists theme_chosen_at/);
  const prefs = read("src/lib/server/account-prefs.ts");
  assert.match(prefs, /select theme, theme_chosen_at from profiles/);
  assert.match(prefs, /accountThemePreference\(rows\[0\]\?\.theme, rows\[0\]\?\.theme_chosen_at\)/);
  assert.match(prefs, /theme_chosen_at = now\(\)/);
});

test("desks outside Home and Account keep the light fallback", () => {
  assert.equal(DARK_MODE_READY, false);
  assert.equal(shownThemePreference("dark"), "light");
  assert.equal(shownThemePreference("system"), "light");
  const boot = read("public/theme-boot.js");
  assert.match(boot, /var DARK_READY = false;/);
  for (const [stored, osDark] of [["dark", true], ["system", true], ["dark", false], [null, true]]) {
    const rootEl = { dataset: {}, style: {} };
    runInNewContext(boot, {
      window: { matchMedia: () => ({ matches: osDark }), localStorage: { getItem: () => stored } },
      document: { documentElement: rootEl },
    });
    assert.deepEqual({ ...rootEl.dataset }, { theme: "light", resolvedTheme: "light" }, `stored=${stored} osDark=${osDark}`);
  }
  assert.match(read("src/components/theme-boot.tsx"), /applyTheme\(shownThemePreference\(pref\)\)/);
  assert.doesNotMatch(read("src/components/native-boot.tsx"), /applyTheme\(/);
  assert.match(read("src/lib/store.ts"), /applyTheme\(shownThemePreference\(theme\)\)/);
  const control = read("src/components/appearance-control.tsx");
  assert.match(control, /if \(!DARK_MODE_READY\) return null;/);
  assert.match(control, /\{DARK_MODE_READY \? \(/);
  assert.match(read("src/components/nav-drawer.tsx"), /\{DARK_MODE_READY \? \(\s*<div[^>]*>\s*<MenuGlyph id="appearance" \/>/);
  assert.doesNotMatch(read("ios/App/App/Info.plist"), /<key>UIUserInterfaceStyle<\/key>/);
});

test("dark-mode audit covers six desks, their menus, at 375 and 430, and runs in CI", () => {
  assert.deepEqual(DARK_AUDIT_WIDTHS, [375, 430]);
  assert.deepEqual(DARK_AUDIT_DESKS.map((d) => d.id), ["guest", "parent", "daycare", "staff", "admin", "government"]);
  for (const desk of DARK_AUDIT_DESKS) assert.ok(desk.paths.includes("/menu"), desk.id);
  assert.equal(nearBlack("rgb(0, 0, 0)"), true);
  assert.equal(nearBlack("rgb(16, 18, 24)"), true);
  assert.equal(nearBlack("rgba(16, 18, 24, 0.2)"), false);
  assert.equal(nearBlack("rgb(28, 37, 56)"), false);
  assert.ok(luminance("rgb(255, 255, 255)") > 0.99);
  assert.equal(luminance("rgba(0, 0, 0, 0)"), null);
  const audit = read("scripts/dark-mode-audit.mjs");
  assert.match(audit, /withRules\(\["color-contrast"\]\)/);
  assert.match(audit, /colorScheme: theme/);
  assert.match(read(".github/workflows/ci.yml"), /node scripts\/dark-mode-audit\.mjs/);
  assert.match(read("src/routes/api/e2e-seed.ts"), /theme_chosen_at = now\(\)/);
});

test("the dark-mode audit expects the device theme on Home, Account and Menu", () => {
  for (const path of ["/", "/account", "/menu", "/fr", "/fr/account", "/fr/menu", "/fr/menu/?from=home"]) {
    assert.equal(expectedAuditTheme(path, "dark"), "dark", path);
    assert.equal(expectedAuditTheme(path, "light"), "light", path);
  }
  for (const path of ["/search?q=Winnipeg", "/parent?tab=saved", "/fr/search", "/account/settings", "/menu-extra"]) {
    assert.equal(expectedAuditTheme(path, "dark"), DARK_MODE_READY ? "dark" : "light", path);
    assert.equal(expectedAuditTheme(path, "light"), "light", path);
  }
});
