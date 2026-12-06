import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = "ios/App/App";

function read(file) {
  return readFileSync(join(root, file), "utf8");
}

function readPlist(file) {
  // Repeat until stable so nested or overlapping comment markers cannot survive.
  let text = read(`${app}/${file}`);
  for (let prev = ""; prev !== text;) {
    prev = text;
    text = text.replace(/<!--[\s\S]*?-->/g, "");
  }
  return text;
}

function plistString(plist, key) {
  return plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1].trim();
}

describe("iOS store preflight", () => {
  it("keeps the App target version, bundle ID and deployment target aligned", () => {
    const project = read("ios/App/App.xcodeproj/project.pbxproj");
    const settings = (key) =>
      [
        ...project.matchAll(
          new RegExp(`^\\s*"?${key}(?:\\[[^;"\\n]+\\])?"?\\s*=\\s*([^;]+);`, "gm"),
        ),
      ].map(([, value]) => value.trim().replace(/^"(.*)"$/, "$1"));

    const builds = settings("CURRENT_PROJECT_VERSION");
    assert.equal(builds.length, 2, "Debug and Release must both set the build number");
    assert.equal(builds[0], builds[1]);
    assert.match(builds[0], /^\d+$/);
    assert.ok(Number.isSafeInteger(Number(builds[0])) && Number(builds[0]) >= 6);
    assert.deepEqual(settings("MARKETING_VERSION"), ["1.0.0", "1.0.0"]);
    assert.deepEqual(settings("PRODUCT_BUNDLE_IDENTIFIER"), ["ca.kidease.app", "ca.kidease.app"]);
    const targets = settings("IPHONEOS_DEPLOYMENT_TARGET");
    assert.ok(targets.length >= 2 && targets.every((target) => target === "15.0"));
  });

  it("keeps foreground-only location purpose strings and store privacy settings", () => {
    const info = readPlist("Info.plist");
    for (const key of [
      "NSLocationWhenInUseUsageDescription",
      "NSCameraUsageDescription",
      "NSMicrophoneUsageDescription",
    ]) {
      assert.ok(plistString(info, key), `${key} needs a purpose string`);
    }
    const alwaysKeys = [...info.matchAll(/<key>(NSLocationAlways\w*)<\/key>/g)].map(
      ([, key]) => key,
    );
    // ITMS-90683: the linked Geolocation SDK references both Always keys.
    assert.ok(alwaysKeys.includes("NSLocationAlwaysUsageDescription"));
    assert.ok(alwaysKeys.includes("NSLocationAlwaysAndWhenInUseUsageDescription"));
    for (const key of alwaysKeys) {
      assert.match(plistString(info, key) ?? "", /only while you search/, key);
    }
    assert.doesNotMatch(
      info,
      /<key>\s*(?:UIBackgroundModes|NSUserTrackingUsageDescription)\s*<\/key>/,
    );
    assert.match(info, /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\s*\/>/);
  });

  it("signs with Apple sign-in and associated domains, with push disabled", () => {
    const config = read(`${app}/Store.xcconfig`).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    const signing = [...config.matchAll(/^\s*CODE_SIGN_ENTITLEMENTS[^=\n]*=([^\n]*)/gm)].map(
      ([, value]) => value.trim(),
    );
    assert.deepEqual(signing, ["App/App.entitlements"]);
    assert.doesNotMatch(
      config,
      /^\s*[^=\n]*(?:INFOPLIST_KEY_UIBackgroundModes|KIDEASE_BACKGROUND_MODE|KIDEASEPushCalling)[^=\n]*=/m,
    );

    const entitlements = readPlist("App.entitlements");
    assert.match(
      entitlements,
      /<key>com\.apple\.developer\.applesignin<\/key>\s*<array>\s*<string>Default<\/string>/,
    );
    const domains =
      entitlements.match(
        /<key>com\.apple\.developer\.associated-domains<\/key>\s*<array>([\s\S]*?)<\/array>/,
      )?.[1] ?? "";
    assert.match(domains, /<string>applinks:www\.kidease\.ca<\/string>/);
    assert.match(domains, /<string>applinks:kidease\.ca<\/string>/);
    assert.doesNotMatch(entitlements, /<key>\s*aps-environment\s*<\/key>/);
  });

  it("declares required-reason APIs and ships the SDK privacy package", () => {
    const privacy = readPlist("PrivacyInfo.xcprivacy");
    assert.match(privacy, /<key>NSPrivacyTracking<\/key>\s*<false\s*\/>/);
    for (const category of ["UserDefaults", "FileTimestamp", "DiskSpace"]) {
      assert.match(
        privacy,
        new RegExp(
          `<key>NSPrivacyAccessedAPIType</key>\\s*<string>NSPrivacyAccessedAPICategory${category}</string>\\s*` +
            "<key>NSPrivacyAccessedAPITypeReasons</key>\\s*<array>\\s*<string>[^<]+</string>",
        ),
      );
    }
    assert.ok(statSync(join(root, "ios/App/SdkPrivacy/Package.swift")).isFile());
    assert.ok(statSync(join(root, "ios/App/SdkPrivacy/Sources")).isDirectory());
  });

  it("keeps digital sales and upgrade links disabled in NATIVE_V1", () => {
    const policy = read("src/lib/native-entitlements.ts").match(
      /const NATIVE_V1: NativeCommercePolicy = \{([\s\S]*?)^\};/m,
    )?.[1];
    assert.ok(policy, "NATIVE_V1 policy is missing");
    for (const flag of [
      "sellDigitalGoods",
      "showParentPlus",
      "showPrices",
      "showUpgrade",
      "showCheckout",
      "showStripeLinks",
      "showSubscribeOnWeb",
    ]) {
      const values = [...policy.matchAll(new RegExp(`^\\s*${flag}:\\s*([^,]+),`, "gm"))].map(
        ([, value]) => value.trim(),
      );
      assert.deepEqual(values, ["false"], flag);
    }
  });

  it("uses an opaque 1024×1024 PNG for the AppIcon", () => {
    const folder = `${app}/Assets.xcassets/AppIcon.appiconset`;
    const { images } = JSON.parse(read(`${folder}/Contents.json`));
    const icon = images.find(({ platform, size }) => platform === "ios" && size === "1024x1024");
    assert.ok(icon?.filename, "1024×1024 iOS icon is missing");
    const png = readFileSync(join(root, folder, icon.filename));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.toString("ascii", 12, 16), "IHDR");
    assert.equal(png.readUInt32BE(16), 1024);
    assert.equal(png.readUInt32BE(20), 1024);
    const colorType = png[25];
    assert.ok(colorType === 2 || colorType === 6, "AppIcon must be RGB or RGBA");

    const data = [];
    for (let offset = 8; offset + 12 <= png.length;) {
      const length = png.readUInt32BE(offset);
      const type = png.toString("ascii", offset + 4, offset + 8);
      assert.notEqual(type, "tRNS", "AppIcon has a transparent color");
      if (type === "IDAT") data.push(png.subarray(offset + 8, offset + 8 + length));
      offset += length + 12;
    }
    if (colorType === 2) return;

    assert.equal(png[24], 8, "RGBA AppIcon must use 8-bit channels");
    assert.equal(png[28], 0, "RGBA AppIcon must be non-interlaced");
    const rowLength = 1 + 1024 * 4;
    const pixels = inflateSync(Buffer.concat(data), { maxOutputLength: 1024 * rowLength });
    assert.equal(pixels.length, 1024 * rowLength);
    for (let row = 0; row < pixels.length; row += rowLength) {
      const filter = pixels[row];
      assert.ok(filter <= 4, "Invalid PNG row filter");
      // Each earlier alpha passed, so its decoded value is 255. Outside the
      // image it is zero. In these cases Paeth selects the larger neighbor.
      const up = row === 0 ? 0 : 255;
      const firstPredictors = [0, 0, up, up >> 1, up];
      const restPredictors = [0, 255, up, (255 + up) >> 1, 255];
      for (let column = 4; column < rowLength; column += 4) {
        const predictor = column === 4 ? firstPredictors[filter] : restPredictors[filter];
        if (((pixels[row + column] + predictor) & 255) !== 255) {
          assert.fail(`Transparent AppIcon pixel at ${column / 4 - 1}, ${row / rowLength}`);
        }
      }
    }
  });
});
