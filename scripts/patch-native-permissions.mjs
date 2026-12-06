/**
 * Idempotent permission-string patch for generated Capacitor ios/ + android/.
 * When-in-use location only. Never adds background / always-on location.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CAP_APP_ID,
  CAP_ASSOCIATED_HOSTS,
  CAP_CUSTOM_URL_SCHEMES,
  LOCATION_WHEN_IN_USE_EN,
  LOCATION_WHEN_IN_USE_FR,
} from "./native-permissions.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function pathExists(path) {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

function upsertPlistString(plist, key, value) {
  const block = `\t<key>${key}</key>\n\t<string>${escapeXml(value)}</string>`;
  const re = new RegExp(`\\t<key>${key}</key>\\s*<string>[\\s\\S]*?</string>`);
  if (re.test(plist)) return plist.replace(re, block);
  if (plist.includes(`<key>${key}</key>`)) {
    return plist.replace(
      new RegExp(`<key>${key}</key>\\s*<string>[\\s\\S]*?</string>`),
      `<key>${key}</key>\n\t<string>${escapeXml(value)}</string>`,
    );
  }
  return plist.replace("</dict>\n</plist>", `${block}\n</dict>\n</plist>`);
}

function stripPlistKey(plist, key) {
  return plist.replace(new RegExp(`\\s*<key>${key}</key>\\s*<string>[\\s\\S]*?</string>`), "");
}

function ensurePlistString(plist, key, value) {
  if (plist.includes(`<key>${key}</key>`)) return plist;
  return plist.replace(
    "<key>ITSAppUsesNonExemptEncryption</key>",
    `<key>${key}</key>\n\t<string>${escapeXml(value)}</string>\n\t<key>ITSAppUsesNonExemptEncryption</key>`,
  );
}

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function ensureAndroidPermission(manifest, name) {
  if (manifest.includes(`android:name="${name}"`)) return manifest;
  return manifest.replace(
    "<application",
    `    <uses-permission android:name="${name}" />\n\n    <application`,
  );
}

function stripAndroidPermission(manifest, name) {
  return manifest.replace(
    new RegExp(`\\s*<uses-permission[^>]*android:name="${name}"[^>]*/>`, "g"),
    "",
  );
}

function stripAndroidFeature(manifest, name) {
  return manifest.replace(
    new RegExp(`\\s*<uses-feature[^>]*android:name="${name}"[^>]*/>`, "g"),
    "",
  );
}

// Keep call permissions held. Store flavour manifests declare POST_NOTIFICATIONS.
// Set this to false, then run `npm run cap:permissions`, when those features ship.
const HOLD_CALL_PERMISSIONS = true;

const CALL_AND_PUSH_PERMISSIONS = [
  "android.permission.USE_FULL_SCREEN_INTENT",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
];

/**
 * PREPARED, NOT RELEASED. Video and voice calls in the Android store app need
 * camera + microphone, without waiting for push to ship. Only a build run with
 * KIDEASE_ANDROID_CALL_MEDIA=1 declares these three (features stay optional,
 * so devices without a camera can still install). Default builds are unchanged.
 * MainActivity adds the KidEaseCallMedia UA token only when the package really
 * declares CAMERA + RECORD_AUDIO, so the web shows call buttons only then.
 */
export const CALL_MEDIA_PERMISSIONS = [
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
];

export function androidCallMediaRequested(env = process.env) {
  return String(env.KIDEASE_ANDROID_CALL_MEDIA || "").trim() === "1";
}

function ensureOptionalFeatures(manifest) {
  for (const feature of ["android.hardware.camera", "android.hardware.microphone"]) {
    if (!manifest.includes(`android:name="${feature}"`)) {
      manifest = manifest.replace(
        "<application",
        `    <uses-feature android:name="${feature}" android:required="false" />\n\n    <application`,
      );
    }
  }
  return manifest;
}

export function applyCallAndPushPermissions(
  manifest,
  { callMedia = androidCallMediaRequested() } = {},
) {
  if (HOLD_CALL_PERMISSIONS) {
    for (const name of CALL_AND_PUSH_PERMISSIONS) {
      manifest = stripAndroidPermission(manifest, name);
    }
    manifest = stripAndroidFeature(manifest, "android.hardware.camera");
    manifest = stripAndroidFeature(manifest, "android.hardware.microphone");
    if (!callMedia) return manifest;
    for (const name of CALL_MEDIA_PERMISSIONS) {
      manifest = ensureAndroidPermission(manifest, name);
    }
    return ensureOptionalFeatures(manifest);
  }
  for (const name of CALL_AND_PUSH_PERMISSIONS) {
    manifest = ensureAndroidPermission(manifest, name);
  }
  return ensureOptionalFeatures(manifest);
}

function upsertXmlString(xml, name, value) {
  const tag = `<string name="${name}">${escapeXml(value)}</string>`;
  const re = new RegExp(`<string name="${name}">[\\s\\S]*?</string>`);
  if (re.test(xml)) return xml.replace(re, tag);
  return xml.replace("</resources>", `    ${tag}\n</resources>`);
}

function appLinksHttpsFilter() {
  const hosts = CAP_ASSOCIATED_HOSTS.map(
    (host) => `                <data android:scheme="https" android:host="${host}" />`,
  ).join("\n");
  return `            <!-- KidEase App Links (www + apex). Fingerprints stay empty until Play App Signing. -->
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
${hosts}
            </intent-filter>`;
}

function customSchemeFilter() {
  const schemes = CAP_CUSTOM_URL_SCHEMES.map(
    (scheme) => `                <data android:scheme="${scheme}" />`,
  ).join("\n");
  return `            <!-- Custom schemes. KidEase:// matches iOS; ${CAP_APP_ID}:// is the Capacitor appId. -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
${schemes}
            </intent-filter>`;
}

export function ensureAndroidAppLinks(manifest) {
  let next = manifest;
  if (!next.includes('android:autoVerify="true"')) {
    next = next.replace(
      /<\/intent-filter>\s*<\/activity>/,
      `</intent-filter>\n\n${appLinksHttpsFilter()}\n\n        </activity>`,
    );
  }
  const missingScheme = CAP_CUSTOM_URL_SCHEMES.some(
    (scheme) => !next.includes(`android:scheme="${scheme}"`),
  );
  if (missingScheme) {
    next = next.replace(
      /android:autoVerify="true">[\s\S]*?<\/intent-filter>/,
      (block) => `${block}\n\n${customSchemeFilter()}`,
    );
  }
  return next;
}

function associatedDomainsEntitlementsXml(includePush) {
  const domains = CAP_ASSOCIATED_HOSTS.flatMap((host) => [
    `\t\t<string>applinks:${host}</string>`,
    `\t\t<string>webcredentials:${host}</string>`,
  ]).join("\n");
  const push = includePush ? `\t<key>aps-environment</key>\n\t<string>production</string>\n` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${push}	<key>com.apple.developer.applesignin</key>
	<array>
		<string>Default</string>
	</array>
	<key>com.apple.developer.associated-domains</key>
	<array>
${domains}
	</array>
</dict>
</plist>
`;
}

async function writeIosAssociatedDomainsEntitlements() {
  const entitlements = join(root, "ios/App/App/App.entitlements");
  const pushEntitlements = join(root, "ios/App/App/App.push.entitlements");
  await writeFile(entitlements, associatedDomainsEntitlementsXml(false));
  await writeFile(pushEntitlements, associatedDomainsEntitlementsXml(true));
  console.log("[native-permissions] wrote App.entitlements (no push) and App.push.entitlements");
}

async function ensurePbxEntitlements() {
  const pbxPath = join(root, "ios/App/App.xcodeproj/project.pbxproj");
  if (!(await pathExists(pbxPath))) return;
  let pbx = await readFile(pbxPath, "utf8");
  // Store.xcconfig selects the entitlements file. A target-level
  // CODE_SIGN_ENTITLEMENTS overrides that switch, so do not write one here.
  const next = pbx.replace(/\r?\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g, "");
  if (next !== pbx) {
    await writeFile(pbxPath, next);
    console.log("[native-permissions] left CODE_SIGN_ENTITLEMENTS to Store.xcconfig");
  }
}

export async function patchNativePermissions() {
  const infoPlist = join(root, "ios/App/App/Info.plist");
  if (await pathExists(infoPlist)) {
    let plist = await readFile(infoPlist, "utf8");
    plist = upsertPlistString(
      plist,
      "NSLocationWhenInUseUsageDescription",
      LOCATION_WHEN_IN_USE_EN,
    );
    if (!plist.includes("ITSAppUsesNonExemptEncryption")) {
      plist = plist.replace(
        "</dict>\n</plist>",
        "\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>",
      );
    }
    if (!plist.includes("CFBundleURLTypes")) {
      const schemes = CAP_CUSTOM_URL_SCHEMES.map(
        (scheme) => `\t\t\t\t<string>${scheme}</string>`,
      ).join("\n");
      plist = plist.replace(
        "</dict>\n</plist>",
        `\t<key>CFBundleURLTypes</key>
	<array>
		<dict>
			<key>CFBundleURLName</key>
			<string>${CAP_APP_ID}</string>
			<key>CFBundleURLSchemes</key>
			<array>
${schemes}
			</array>
		</dict>
	</array>
</dict>
</plist>`,
      );
    } else {
      for (const scheme of CAP_CUSTOM_URL_SCHEMES) {
        if (!plist.includes(`<string>${scheme}</string>`)) {
          plist = plist.replace(
            /<key>CFBundleURLSchemes<\/key>\s*<array>/,
            `<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${scheme}</string>`,
          );
        }
      }
    }
    // Plugin binaries may mention always-on APIs; do not request background location.
    plist = ensurePlistString(
      plist,
      "NSCameraUsageDescription",
      "KidEase uses the camera during a video call with a daycare. The camera is not used in the background.",
    );
    plist = ensurePlistString(
      plist,
      "NSMicrophoneUsageDescription",
      "KidEase uses the microphone during a voice or video call. The microphone is not used in the background.",
    );
    plist = stripPlistKey(plist, "NSLocationAlwaysUsageDescription");
    plist = stripPlistKey(plist, "NSLocationAlwaysAndWhenInUseUsageDescription");
    // The store configuration supplies remote-notification at build time.
    // Use an array in the source plist so Xcode preserves the property's type.
    plist = plist.replace(/\s*<key>UIBackgroundModes<\/key>\s*<array>[\s\S]*?<\/array>/g, "");
    plist = plist.replace(
      /<\/dict>\s*<\/plist>\s*$/,
      `
	<key>UIBackgroundModes</key>
	<array>
		<string>$(KIDEASE_BACKGROUND_MODE)</string>
	</array>
</dict>
</plist>
`,
    );
    await writeFile(infoPlist, plist);
    console.log("[native-permissions] patched ios Info.plist");

    await writeIosAssociatedDomainsEntitlements();
    await ensurePbxEntitlements();

    const enDir = join(root, "ios/App/App/en.lproj");
    const frDir = join(root, "ios/App/App/fr.lproj");
    await mkdir(enDir, { recursive: true });
    await mkdir(frDir, { recursive: true });
    await writeFile(
      join(enDir, "InfoPlist.strings"),
      `"NSLocationWhenInUseUsageDescription" = "${LOCATION_WHEN_IN_USE_EN.replaceAll('"', '\\"')}";
"NSCameraUsageDescription" = "KidEase uses the camera during a video call with a daycare. The camera is not used in the background.";
"NSMicrophoneUsageDescription" = "KidEase uses the microphone during a voice or video call. The microphone is not used in the background.";
`,
    );
    await writeFile(
      join(frDir, "InfoPlist.strings"),
      `"NSLocationWhenInUseUsageDescription" = "${LOCATION_WHEN_IN_USE_FR.replaceAll('"', '\\"')}";
"NSCameraUsageDescription" = "KidEase utilise la caméra pendant une visite vidéo avec une garderie. La caméra n’est pas utilisée en arrière-plan.";
"NSMicrophoneUsageDescription" = "KidEase utilise le microphone pendant un appel ou une visite vidéo. Le microphone n’est pas utilisé en arrière-plan.";
`,
    );
  }

  const manifestPath = join(root, "android/app/src/main/AndroidManifest.xml");
  if (await pathExists(manifestPath)) {
    let manifest = await readFile(manifestPath, "utf8");
    manifest = ensureAndroidPermission(manifest, "android.permission.ACCESS_COARSE_LOCATION");
    manifest = ensureAndroidPermission(manifest, "android.permission.ACCESS_FINE_LOCATION");
    manifest = applyCallAndPushPermissions(manifest);
    manifest = stripAndroidPermission(manifest, "android.permission.POST_NOTIFICATIONS");
    manifest = stripAndroidPermission(manifest, "android.permission.ACCESS_BACKGROUND_LOCATION");
    manifest = ensureAndroidAppLinks(manifest);
    if (!manifest.includes("android.hardware.location.gps")) {
      manifest = manifest.replace(
        "<application",
        `    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n\n    <application`,
      );
    }
    await writeFile(manifestPath, manifest);
    console.log("[native-permissions] patched AndroidManifest.xml");
  }

  for (const flavor of ["play", "samsung", "huawei", "amazon"]) {
    const flavorManifest = join(root, `android/app/src/${flavor}/AndroidManifest.xml`);
    if (!(await pathExists(flavorManifest))) continue;
    let manifest = await readFile(flavorManifest, "utf8");
    manifest = ensureAndroidPermission(manifest, "android.permission.POST_NOTIFICATIONS");
    await writeFile(flavorManifest, manifest);
    console.log(`[native-permissions] patched ${flavor} AndroidManifest.xml`);
  }

  const stringsEn = join(root, "android/app/src/main/res/values/strings.xml");
  if (await pathExists(stringsEn)) {
    let xml = await readFile(stringsEn, "utf8");
    xml = upsertXmlString(xml, "location_permission_rationale", LOCATION_WHEN_IN_USE_EN);
    await writeFile(stringsEn, xml);
    const frDir = join(root, "android/app/src/main/res/values-fr");
    await mkdir(frDir, { recursive: true });
    await writeFile(
      join(frDir, "strings.xml"),
      `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">KidEase</string>
    <string name="title_activity_main">KidEase</string>
    <string name="location_permission_rationale">${escapeXml(LOCATION_WHEN_IN_USE_FR)}</string>
</resources>
`,
    );
    console.log("[native-permissions] patched Android strings");
  }
}

const invokedDirectly =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  patchNativePermissions().catch((err) => {
    console.error("[native-permissions] failed", err);
    process.exit(1);
  });
}
