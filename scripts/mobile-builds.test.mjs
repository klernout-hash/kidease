import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CAP_APP_ID,
  CAP_APP_NAME,
  CAP_PROD_HOSTNAME,
  CAP_PROD_SERVER_URL,
  LOCATION_WHEN_IN_USE_EN,
  LOCATION_WHEN_IN_USE_FR,
} from "./native-permissions.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("Capacitor production config", () => {
  it("defaults the native WebView to https://www.kidease.ca", () => {
    const cap = read("capacitor.config.ts");
    assert.match(cap, /appId:\s*CAP_APP_ID|appId:\s*"ca\.kidease\.app"/);
    assert.match(cap, /appName:\s*CAP_APP_NAME|appName:\s*"KidEase"/);
    assert.match(cap, /https:\/\/www\.kidease\.ca/);
    assert.match(cap, /www\.kidease\.ca/);
    assert.doesNotMatch(cap, /hostname:\s*"kidease\.app"/);
    assert.match(cap, /CAP_SERVER_URL/);
    assert.match(cap, /allowMixedContent:\s*remote\.startsWith\("http:\/\/"\)/);
    assert.doesNotMatch(cap, /ACCESS_BACKGROUND_LOCATION|NSLocationAlways/);
    assert.equal(CAP_APP_ID, "ca.kidease.app");
    assert.equal(CAP_APP_NAME, "KidEase");
    assert.equal(CAP_PROD_SERVER_URL, "https://www.kidease.ca");
    assert.equal(CAP_PROD_HOSTNAME, "www.kidease.ca");
  });

  it("exposes prepare scripts and does not invent store secrets", () => {
    const pkg = JSON.parse(read("package.json"));
    assert.equal(pkg.scripts["cap:sync"], "npx cap sync");
    assert.equal(pkg.scripts["cap:assets"], "node scripts/sync-native-assets.mjs");
    assert.equal(pkg.scripts["cap:permissions"], "node scripts/patch-native-permissions.mjs");
    assert.match(read(".env.example"), /CAP_SERVER_URL=/);
    assert.doesNotMatch(read(".env.example"), /CAP_SERVER_URL=http\S+/);
    const gitignore = read(".gitignore");
    assert.match(gitignore, /android\/key\.properties/);
    assert.doesNotMatch(gitignore, /^android$/m);
    assert.doesNotMatch(gitignore, /^ios$/m);
    assert.doesNotMatch(gitignore, /^native-www$/m);
  });
});

describe("when-in-use location purpose", () => {
  it("names the parent daycare finder and forbids background tracking", () => {
    assert.match(LOCATION_WHEN_IN_USE_EN, /licensed daycares near you/i);
    assert.match(LOCATION_WHEN_IN_USE_EN, /not used in the background/i);
    assert.match(LOCATION_WHEN_IN_USE_FR, /garderies/i);
    assert.doesNotMatch(LOCATION_WHEN_IN_USE_EN, /always|background tracking/i);
    const patch = read("scripts/patch-native-permissions.mjs");
    assert.match(patch, /NSLocationWhenInUseUsageDescription/);
    assert.match(patch, /ACCESS_FINE_LOCATION/);
    assert.match(patch, /ACCESS_COARSE_LOCATION/);
    assert.match(patch, /HOLD_CALL_AND_PUSH_PERMISSIONS = true/);
    assert.match(patch, /applyCallAndPushPermissions/);
    assert.match(patch, /POST_NOTIFICATIONS/);
    assert.match(patch, /USE_FULL_SCREEN_INTENT/);
    assert.match(patch, /RECORD_AUDIO/);
    assert.match(patch, /NSCameraUsageDescription/);
    assert.match(patch, /NSMicrophoneUsageDescription/);
    assert.match(
      patch,
      /Strip every UIBackgroundModes array, including voip, audio, remote-notification, and location/,
    );
    assert.doesNotMatch(patch, /keeps voip/);
    assert.match(patch, /stripAndroidPermission[\s\S]*ACCESS_BACKGROUND_LOCATION/);
    assert.match(patch, /stripPlistKey[\s\S]*NSLocationAlways/);
    assert.match(patch, /ensureAndroidAppLinks|autoVerify/);
    assert.match(patch, /App\.entitlements/);
  });
});

describe("native project scaffolding", () => {
  it("keeps a fallback webDir and generated resources", () => {
    assert.equal(existsSync(join(root, "native-www/index.html")), true);
    assert.match(read("native-www/index.html"), /https:\/\/www\.kidease\.ca/);
    const icon = join(root, "resources/icon.png");
    const splash = join(root, "resources/splash.png");
    assert.equal(existsSync(icon), true, "resources/icon.png");
    assert.equal(existsSync(splash), true, "resources/splash.png");
    assert.ok(statSync(icon).size > 500);
    assert.deepEqual(readFileSync(icon).subarray(0, 4), PNG_MAGIC);
    assert.ok(statSync(splash).size > 500);
  });

  it("checks in ios + android projects with when-in-use permission strings", () => {
    const info = read("ios/App/App/Info.plist");
    assert.match(info, /NSLocationWhenInUseUsageDescription/);
    assert.match(info, /licensed daycares near you/);
    // ITMS-90683: the Always keys must be present when a linked SDK references them,
    // but the strings must stay foreground-only and no background location mode is declared.
    for (const key of [
      "NSLocationAlwaysAndWhenInUseUsageDescription",
      "NSLocationAlwaysUsageDescription",
    ]) {
      const m = info.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`));
      if (m) assert.match(m[1], /only while you search/);
    }
    assert.doesNotMatch(info, /<string>location<\/string>/);
    // Push, VoIP, and background audio are held. Apple 2.5.4 rejects unused modes.
    assert.doesNotMatch(info, /<key>UIBackgroundModes<\/key>/);
    assert.doesNotMatch(info, /<string>voip<\/string>/);
    assert.doesNotMatch(info, /<string>audio<\/string>/);
    assert.doesNotMatch(info, /<string>remote-notification<\/string>/);
    assert.match(info, /NSCameraUsageDescription/);
    assert.match(info, /NSMicrophoneUsageDescription/);

    const manifest = read("android/app/src/main/AndroidManifest.xml");
    assert.match(manifest, /ACCESS_COARSE_LOCATION/);
    assert.match(manifest, /ACCESS_FINE_LOCATION/);
    assert.doesNotMatch(manifest, /POST_NOTIFICATIONS/);
    assert.doesNotMatch(manifest, /USE_FULL_SCREEN_INTENT/);
    assert.doesNotMatch(manifest, /android.permission.CAMERA/);
    assert.doesNotMatch(manifest, /RECORD_AUDIO/);
    assert.doesNotMatch(manifest, /MODIFY_AUDIO_SETTINGS/);
    assert.doesNotMatch(manifest, /android.hardware.camera/);
    assert.doesNotMatch(manifest, /android.hardware.microphone/);
    assert.doesNotMatch(manifest, /ACCESS_BACKGROUND_LOCATION/);
    assert.match(manifest, /android:autoVerify="true"/);
    assert.match(manifest, /android:host="www\.kidease\.ca"/);
    assert.match(manifest, /android:host="kidease\.ca"/);
    assert.match(manifest, /android:scheme="KidEase"/);
    assert.match(manifest, /android:allowBackup="false"/);

    const entitlements = read("ios/App/App/App.entitlements");
    assert.match(entitlements, /applinks:www\.kidease\.ca/);
    assert.match(entitlements, /applinks:kidease\.ca/);
    assert.match(entitlements, /webcredentials:www\.kidease\.ca/);
    assert.doesNotMatch(entitlements, /aps-environment/);
    assert.match(entitlements, /com\.apple\.developer\.applesignin/);
    const storeConfig = read("ios/App/App/Store.xcconfig");
    assert.match(storeConfig, /^CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements$/m);
    assert.match(
      storeConfig,
      /\/\/ INFOPLIST_KEY_UIBackgroundModes = voip audio remote-notification/,
    );
    assert.match(storeConfig, /\/\/ INFOPLIST_KEY_KIDEASEPushCalling = YES/);
    assert.match(storeConfig, /\/\/ CODE_SIGN_ENTITLEMENTS = App\/App\.push\.entitlements/);
    assert.doesNotMatch(storeConfig, /^INFOPLIST_KEY_UIBackgroundModes/m);
    assert.doesNotMatch(storeConfig, /^INFOPLIST_KEY_KIDEASEPushCalling/m);
    assert.match(read("ios/debug.xcconfig"), /App\/App\/Store\.xcconfig/);
    assert.match(read("ios/App/App.xcodeproj/project.pbxproj"), /Store\.xcconfig/);
    assert.doesNotMatch(read("ios/App/App.xcodeproj/project.pbxproj"), /CODE_SIGN_ENTITLEMENTS = /);
    assert.match(read("ios/App/App/App.push.entitlements"), /<key>aps-environment<\/key>/);
    assert.match(read("ios/App/App/CallKitVoipPlugin.swift"), /KIDEASEPushCalling/);
    assert.match(read("ios/App/App/CallKitVoipPlugin.swift"), /PKPushRegistry/);
    assert.doesNotMatch(
      read("ios/App/App.xcodeproj/project.pbxproj"),
      /DEVELOPMENT_TEAM = [A-Z0-9]{10}/,
    );

    const strings = read("android/app/src/main/res/values/strings.xml");
    assert.match(strings, /location_permission_rationale/);
    assert.match(strings, /licensed daycares near you/);
    assert.match(read("android/app/src/main/res/values-fr/strings.xml"), /garderies/);
    assert.match(
      read("ios/App/App/en.lproj/InfoPlist.strings"),
      /NSLocationWhenInUseUsageDescription/,
    );
    assert.match(read("ios/App/App/fr.lproj/InfoPlist.strings"), /garderies/);

    const gradle = read("android/app/build.gradle");
    assert.match(gradle, /ca\.kidease\.app|applicationId/);
    assert.match(gradle, /key\.properties/);
    assert.match(read("ios/App/App.xcodeproj/project.pbxproj"), /ca\.kidease\.app/);
    assert.match(read("ios/App/App/capacitor.config.json"), /https:\/\/www\.kidease\.ca/);
    assert.match(
      read("android/app/src/main/assets/capacitor.config.json"),
      /https:\/\/www\.kidease\.ca/,
    );
  });
});

describe("mobile build docs stay honest", () => {
  it("documents cap sync, Archive, bundleRelease, and a device smoke list", () => {
    const doc = read("docs/mobile-builds.md");
    assert.match(doc, /npx cap sync|npm run cap:sync/);
    assert.match(doc, /Product → Archive/);
    assert.match(doc, /TestFlight/);
    assert.match(doc, /bundleRelease/);
    assert.match(doc, /Play internal|Internal testing/);
    assert.match(doc, /Physical device smoke checklist/);
    assert.match(doc, /https:\/\/www\.kidease\.ca/);
    assert.match(doc, /ca\.kidease\.app/);
    assert.match(doc, /ANDROID_KEYSTORE_BASE64/);
    assert.match(doc, /ANDROID_KEYSTORE_PASSWORD/);
    assert.match(doc, /ANDROID_KEY_ALIAS/);
    assert.match(doc, /ANDROID_KEY_PASSWORD/);
    assert.match(doc, /android-release\.yml/);
    assert.match(read(".github/workflows/android-release.yml"), /bundleRelease/);
    assert.doesNotMatch(doc, /store listing is live|listed on the App Store/i);
    assert.match(doc, /not\*\* live|are \*\*not\*\* live/);
    assert.match(doc, /store-readiness\.md/);
    assert.match(doc, /ios\/App\/App\/Store\.xcconfig/);
    assert.match(doc, /INFOPLIST_KEY_UIBackgroundModes = voip audio remote-notification/);
    assert.match(doc, /App\.push\.entitlements/);
    assert.match(doc, /STORE-LAUNCH\.md/);
    assert.doesNotMatch(doc, /-----BEGIN|AuthKey_|sk_live_|AIza[0-9A-Za-z_-]{20,}/);
  });

  it("keeps the Kyle-approved store-readiness checklist", () => {
    const checklist = read("docs/store-readiness.md");
    assert.match(checklist, /# KidEase — App Store & Google Play readiness checklist/);
    assert.match(checklist, /ca\.kidease\.app/);
    assert.match(checklist, /https:\/\/www\.kidease\.ca/);
    assert.match(checklist, /\[ \] Public store listings live/);
    assert.match(checklist, /\[ \] Apple Developer Program enrolled/);
    assert.match(checklist, /\[x\] Get-app page shows App Store \/ Play as Coming soon/);
    assert.match(checklist, /apple-app-site-association/);
    assert.match(checklist, /assetlinks\.json/);
    assert.match(checklist, /STORE-LAUNCH\.md/);
  });

  it("keeps the Nov 1 Canada launch checklist honest about accounts", () => {
    const launch = read("docs/STORE-LAUNCH.md");
    assert.match(launch, /1 Nov 2026|1 November 2026/);
    assert.match(launch, /ca\.kidease\.app/);
    assert.match(launch, /GAUC28WJXZ/);
    assert.match(launch, /6827660912/);
    assert.doesNotMatch(launch, /XXXXXXXXXX/);
    assert.match(launch, /APPLE_TEAM_ID/);
    assert.match(launch, /ANDROID_CERT_SHA256S/);
    assert.match(launch, /TestFlight/);
    assert.doesNotMatch(launch, /submitted to (the )?App Store|uploaded to (TestFlight|Play)/i);
    assert.doesNotMatch(launch, /APPLE_TEAM_ID=[A-Z0-9]{10}/);
    assert.doesNotMatch(launch, /sha256_cert_fingerprints": \["[0-9A-F:]{10,}/);
  });
});
