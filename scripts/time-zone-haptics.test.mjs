import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  CANADA_TIME_ZONES,
  autoTimeZoneUpdate,
  canadaZoneOption,
  detectTimeZone,
  formatInViewerZone,
  isCanadaTimeZone,
  timeZoneName,
  timeZoneShortLabel,
} from "../src/lib/time-zone.ts";
import { parseDevicePref, readDevicePref, resetDevicePrefCache, writeDevicePref } from "../src/lib/device-prefs.ts";
import { deviceSettingsCopy } from "../src/lib/time-zone-copy.ts";
import { PROVINCE_TIMEZONES } from "../src/lib/province-timezone.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

test("device zone wins when it is Canadian", () => {
  assert.deepEqual(detectTimeZone({ deviceZone: "America/Toronto", province: "MB" }), {
    zone: "America/Toronto",
    source: "device",
  });
  assert.deepEqual(detectTimeZone({ deviceZone: "America/Moncton" }), { zone: "America/Moncton", source: "device" });
});

test("non-Canadian, UTC, junk or missing device zone falls back to province, then postal code", () => {
  for (const deviceZone of ["UTC", "Etc/UTC", "Europe/Paris", "America/New_York", "Not/AZone", "", null, undefined]) {
    assert.deepEqual(detectTimeZone({ deviceZone, province: "SK" }), { zone: "America/Regina", source: "province" });
  }
  assert.deepEqual(detectTimeZone({ deviceZone: "UTC", province: "ALL", postalCode: "A1C 5M2" }), {
    zone: "America/St_Johns",
    source: "postal",
  });
  assert.deepEqual(detectTimeZone({ deviceZone: null, postalCode: "v6b1a1" }), { zone: "America/Vancouver", source: "postal" });
  assert.deepEqual(detectTimeZone({ deviceZone: null, postalCode: "X0A 0H0" }), { zone: "America/Toronto", source: "postal" });
});

test("no signal means no zone: never a silent single-city default", () => {
  assert.equal(detectTimeZone({}), null);
  assert.equal(detectTimeZone({ deviceZone: "Asia/Tokyo", province: "", postalCode: "90210" }), null);
});

test("automatic update only when Automatic is on and the zone changed", () => {
  const detected = { zone: "America/Halifax", source: "device" };
  assert.equal(autoTimeZoneUpdate({ auto: true, saved: "America/Winnipeg", detected }), "America/Halifax");
  assert.equal(autoTimeZoneUpdate({ auto: true, saved: null, detected }), "America/Halifax");
  assert.equal(autoTimeZoneUpdate({ auto: true, saved: "America/Halifax", detected }), null);
  assert.equal(autoTimeZoneUpdate({ auto: false, saved: "America/Winnipeg", detected }), null);
  assert.equal(autoTimeZoneUpdate({ auto: true, saved: "America/Winnipeg", detected: null }), null);
});

test("manual picker is Canadian zones only, with Canada wording in EN and FR", () => {
  const zones = CANADA_TIME_ZONES.map((row) => row.zone);
  assert.deepEqual(zones, [
    "America/Vancouver",
    "America/Whitehorse",
    "America/Edmonton",
    "America/Regina",
    "America/Winnipeg",
    "America/Toronto",
    "America/Halifax",
    "America/St_Johns",
  ]);
  for (const row of CANADA_TIME_ZONES) {
    assert.ok(isCanadaTimeZone(row.zone), row.zone);
    assert.ok(row.en && row.fr, row.zone);
  }
  assert.equal(timeZoneName("America/Regina", "en"), "Saskatchewan – Regina (no DST)");
  assert.equal(timeZoneName("America/Winnipeg", "fr"), "Centre – Winnipeg");
  assert.equal(timeZoneName("America/St_Johns", "en"), "Newfoundland – St. John’s");
  // Every province zone maps to a picker row.
  for (const zone of Object.values(PROVINCE_TIMEZONES)) assert.ok(canadaZoneOption(zone), zone);
  for (const zone of ["America/New_York", "Europe/London", "UTC", "America/Chicago"]) {
    assert.equal(isCanadaTimeZone(zone), false, zone);
  }
});

test("server save refuses non-Canadian zones and only writes on change", () => {
  const api = src("src/lib/server/time-zone-api.ts");
  assert.match(api, /authMiddleware/);
  assert.match(api, /isCanadaTimeZone\(timeZone\)/);
  assert.match(api, /time_zone is distinct from/);
  assert.doesNotMatch(src("src/lib/time-zone-sync.ts"), /localStorage/);
});

test("short labels: Winnipeg is Central (CT) / Centre (HC)", () => {
  assert.equal(timeZoneShortLabel("America/Winnipeg", "en"), "Central (CT)");
  assert.equal(timeZoneShortLabel("America/Winnipeg", "fr"), "Centre (HC)");
  assert.equal(timeZoneShortLabel("America/Toronto", "en"), "Eastern (ET)");
  assert.equal(timeZoneShortLabel("America/Regina", "en"), "Saskatchewan (CST)");
  assert.equal(timeZoneShortLabel("America/Rainy_River", "en"), "Central (CT)");
});

test("viewer-zone times use CT / HC for Winnipeg after Nov 1 2026, never CDT", () => {
  const nov = "2026-11-25T16:01:00.000Z";
  const en = formatInViewerZone(nov, "America/Winnipeg", "en");
  const fr = formatInViewerZone(nov, "America/Winnipeg", "fr");
  assert.match(en, /11:01.*CT$/);
  assert.doesNotMatch(en, /CDT|CST/);
  assert.match(fr, /HC$/);
  assert.match(formatInViewerZone(nov, "America/Toronto", "en", { date: false }), /^11:01 a\.m\. EST$/);
  assert.equal(formatInViewerZone("not a date", "America/Winnipeg", "en"), "");
  assert.doesNotMatch(formatInViewerZone(nov, null, "en"), /CT|EST|UTC/);
});

test("device prefs default On and persist Off", () => {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  try {
    resetDevicePrefCache();
    assert.equal(parseDevicePref(null), true);
    assert.equal(parseDevicePref("0"), false);
    assert.equal(readDevicePref("haptics"), true);
    assert.equal(readDevicePref("tzAuto"), true);
    writeDevicePref("haptics", false);
    resetDevicePrefCache();
    assert.equal(readDevicePref("haptics"), false);
    assert.equal(store.get("kidease-haptics"), "0");
  } finally {
    delete globalThis.window;
    resetDevicePrefCache();
  }
});

test("haptics are a no-op on the web and when turned off", async () => {
  const native = await import("../src/lib/native.ts");
  assert.equal(native.hapticsAllowed({ native: false, pluginAvailable: true, enabled: true }), false);
  assert.equal(native.hapticsAllowed({ native: true, pluginAvailable: false, enabled: true }), false);
  assert.equal(native.hapticsAllowed({ native: true, pluginAvailable: true, enabled: false }), false);
  assert.equal(native.hapticsAllowed({ native: true, pluginAvailable: true, enabled: true }), true);
  // No window (SSR) and a plain browser: nothing runs, nothing throws.
  assert.equal(native.hapticsSupported(), false);
  await native.hapticLight();
  await native.hapticSuccess();
  await native.hapticError();
  await native.hapticSelection();
  const store = new Map([["kidease-haptics", "0"]]);
  globalThis.window = {
    navigator: { userAgent: "Mozilla/5.0 (iPhone)" },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      isPluginAvailable: (name) => name === "Haptics",
    },
  };
  try {
    resetDevicePrefCache();
    assert.equal(native.hapticsSupported(), true);
    // Turned off on this phone: every call returns before loading @capacitor/haptics.
    assert.equal(native.hapticsActive(), false);
    writeDevicePref("haptics", true);
    assert.equal(native.hapticsActive(), true);
  } finally {
    delete globalThis.window;
    resetDevicePrefCache();
  }
  for (const fn of ["hapticLight", "hapticSuccess", "hapticError", "hapticSelection"]) {
    assert.match(src("src/lib/native.ts"), new RegExp(`export (async )?function ${fn}\\b`));
  }
  assert.match(src("src/lib/native.ts"), /Haptics\.notification/);
});

test("menu and account show Time zone and Haptics rows, role-scoped and 44px", () => {
  const menu = src("src/components/app-menu-screen.tsx");
  assert.match(menu, /<TimeZoneSetting \/>/);
  assert.match(menu, /<HapticsSetting \/>/);
  const account = src("src/routes/account.tsx");
  assert.match(account, /\{user \? <TimeZoneSetting variant="card" \/> : null\}/);
  assert.match(account, /<HapticsSetting variant="card" \/>/);
  assert.match(account, /hapticSuccess\(\)/);
  assert.match(account, /hapticError\(\)/);

  const tz = src("src/components/time-zone-setting.tsx");
  // Signed-in accounts only (parent, daycare and admin alike): the zone lives on the account.
  assert.match(tz, /if \(!user\) return null;/);
  assert.doesNotMatch(tz, /role === "(parent|provider|admin)"/);
  assert.match(tz, /min-h-14/);
  assert.match(tz, /min-h-11/);
  assert.match(tz, /role="switch"/);
  assert.match(tz, /CANADA_TIME_ZONES\.map/);

  const haptics = src("src/components/haptics-setting.tsx");
  // Native app only, and only where Capacitor Haptics is built in.
  assert.match(haptics, /if \(!mounted \|\| !hapticsSupported\(\)\) return null;/);
  assert.match(haptics, /min-h-14/);
  assert.match(src("src/lib/native.ts"), /isPluginAvailable\("Haptics"\)/);
  // The shared switch is 2.75rem (44px) tall.
  assert.match(src("src/styles.css"), /\.ke-switch \{[^}]*height: 2\.75rem;/);

  // Automatic sync is mounted once for the whole app.
  assert.match(src("src/routes/__root.tsx"), /<TimeZoneBoot \/>/);
  const boot = src("src/components/time-zone-boot.tsx");
  assert.match(boot, /visibilitychange/);
  assert.match(boot, /appStateChange/);
});

test("parents see their own zone in the inbox; daycare times keep the centre zone", () => {
  assert.match(src("src/components/inbox-row.tsx"), /\(viewerIsParent && viewerZone\) \|\| undefined/);
  const thread = src("src/routes/inbox.$id.tsx");
  assert.match(thread, /timeZone=\{\(viewerRole === "parent" && viewerZone\) \|\| timeZone \|\| undefined\}/);
  // Tour cards stay on the centre zone.
  assert.match(thread, /<TourCard [^\n]*timeZone=\{timeZone \|\| undefined\}/);
});

test("settings copy exists in EN and Canadian French", () => {
  const en = deviceSettingsCopy("en");
  const fr = deviceSettingsCopy("fr");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  assert.equal(en.autoLabel, "Set time zone automatically");
  assert.equal(fr.autoLabel, "Régler le fuseau horaire automatiquement");
  assert.equal(fr.zoneLabel, "Fuseau horaire");
  for (const key of Object.keys(en)) assert.ok(fr[key], key);
});
