import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { storeGapCopy } from "../src/lib/copy-store-gaps.ts";
import { evaluateFeatureFlag } from "../src/lib/flags.ts";
import { homeWidgetSnapshot } from "../src/lib/home-widget.ts";
import { petalMapTiles } from "../src/lib/petal-map.ts";

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Huawei raster preview requires a key and valid public coordinates", () => {
  const options = { lat: 49.89, lng: -97.14, width: 420, height: 192, language: "fr" };
  assert.equal(petalMapTiles({ ...options, key: " " }), null);
  assert.equal(petalMapTiles({ ...options, lat: NaN, key: "test" }), null);
  const point = petalMapTiles({ ...options, key: "key+/" });
  const area = petalMapTiles({ ...options, key: "key+/", radiusM: 800 });
  assert.equal(point.diameter, 0);
  assert.ok(area.diameter > 0 && area.diameter <= options.height * 0.76);
  for (const { src: href } of area.tiles) {
    const { searchParams, hostname } = new URL(href);
    assert.equal(hostname, "mapapi.cloud.huawei.com");
    assert.deepEqual([...searchParams.keys()], ["key", "x", "y", "z", "language"]);
    assert.equal(searchParams.get("key"), "key+/");
  }
  const listing = src("src/components/listing-map.tsx");
  assert.match(listing, /channel === "huawei".*HuaweiListingMap/);
  assert.match(listing, /return <GoogleListingMap/);
  assert.match(listing, /listing\?\.publicMapPoint/);
  assert.match(
    src("src/lib/server/daycares.ts"),
    /isPublicListing\(found\) \? sealHomeRecords\(previewDaycare\)/,
  );
  assert.match(src("src/components/petal-listing-map.tsx"), /© Petal Maps/);
});

test("Microsoft card and platform copy share the live product URL gate", () => {
  const link = src("src/components/microsoft-store-link.tsx");
  assert.match(src("src/lib/use-microsoft-store-href.ts"), /storeLinkAllowed\("microsoft"\) &&\s+/);
  assert.match(link, /if \(!href\) return null/);
  assert.match(link, /<AppStoreCard/);
  assert.match(
    src("src/routes/get-app.tsx"),
    /microsoftHref\s*\? storeGapCopy\(locale\).platforms/,
  );
  assert.match(src("src/routes/fr.get-app.tsx"), /<GetAppScreen/);
  assert.equal(storeGapCopy("en").microsoftSubtitle, "Windows 10 and 11");
  assert.equal(storeGapCopy("fr").microsoftSubtitle, "Windows 10 et 11");
});

test("widget snapshots omit empty fields and use a verified, rate-limited owner read", () => {
  assert.deepEqual(homeWidgetSnapshot(undefined, 0, 0), {});
  assert.deepEqual(homeWidgetSnapshot(undefined, 0, 2), { openSpotAlerts: 2 });
  const tour = { startAt: "2026-12-07T14:00:00.000Z", centreName: "Test centre" };
  assert.deepEqual(homeWidgetSnapshot(tour, 3, 0), { nextTour: tour, savedCentres: 3 });
  const handler = src("src/lib/server/home-widget.ts");
  assert.match(handler, /getVerifiedAuthSession\(\)/);
  assert.match(handler, /if \(!session\) return empty/);
  assert.match(handler, /private, no-store/);
  assert.match(handler, /native-home:user/);
  assert.match(handler, /deleted_at is null/);
  assert.match(
    handler,
    /where t.user_id = \$\{session.id\} and t.status in \('accepted', 'confirmed'\)/,
  );
  assert.match(handler, /saved_daycares where user_id = \$\{session.id\}/);
  assert.match(handler, /where user_id = \$\{session.id\} and read_at is null/);
});

test("native personalization is opt-in, clearable, and tour scheduling is local", () => {
  for (const flag of [
    "FEATURE_ANDROID_HOME_WIDGET",
    "FEATURE_APPLE_HOME_WIDGET",
    "FEATURE_TOUR_DAY_CARD",
    "FEATURE_APPLE_LIVE_ACTIVITIES",
  ]) {
    assert.equal(evaluateFeatureFlag(flag, {}), false);
  }
  assert.match(
    src("src/lib/auth/client.ts"),
    /async function signOut[\s\S]*?await clearNativeHome\(\)/,
  );
  assert.match(src("src/components/native-boot.tsx"), /addListener\("resume", sync\)/);
  assert.match(src("src/lib/server/home-widget.ts"), /tourDay && tour/);
  const android = "android/app/src/main/java/ca/kidease/app/";
  assert.match(src(android + "TourDayReceiver.java"), /areNotificationsEnabled/);
  assert.doesNotMatch(src(android + "TourDayReceiver.java"), /requestPermissions/);
  assert.match(src(android + "TourDayReceiver.java"), /if \(start <= 0 .*?end <= now/);
  assert.match(src(android + "KidEaseHomeWidget.java"), /!upcoming && saved <= 0 && spots <= 0/);
  assert.match(
    src("ios/App/KidEaseWidget/KidEaseHomeWidget.swift"),
    /Text\(centre\).*privacySensitive/,
  );
  assert.match(src("ios/App/KidEaseWidget/TourDayLiveActivity.swift"), /Link\("Message"/);
  assert.doesNotMatch(
    src("ios/App/App.xcodeproj/project.pbxproj"),
    /TourDayLiveActivity\.swift|KidEaseHomeWidget\.swift/,
  );
});

test("Duo avoids the viewport hinge through scoped CSS", () => {
  const css = src("src/styles/hinge.css");
  assert.match(css, /^@media \(horizontal-viewport-segments: 2\)/);
  assert.match(css, /env\(viewport-segment-left 0 0\)/);
  assert.match(css, /env\(viewport-segment-width 0 0\)/);
  assert.match(css, /env\(viewport-segment-right 0 0\)/);
  assert.match(src("src/components/native-boot.tsx"), /import "@\/styles\/hinge.css"/);
});
