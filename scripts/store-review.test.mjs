import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  STORE_REVIEW_COOLDOWN_MS,
  STORE_REVIEW_LAST_KEY,
  appleAppStoreId,
  appleStoreListingUrl,
  appleWriteReviewUrl,
  isAssignedAppleAppStoreId,
  isHappyMomentReason,
  isPlayPackageName,
  inAppReviewAllowed,
  playListingAllowed,
  playPackageName,
  playStoreListingUrl,
  playWriteReviewUrl,
  parseReviewTimestamp,
  reviewCooldownElapsed,
  writeReviewUrlForPlatform,
  reviewUrlsForChannel,
} from "../src/lib/store-review.ts";
import { STORE } from "../src/lib/store-listing.ts";
import { FOOTER_KIDEASE } from "../src/lib/site-footer-nav.ts";
import { tx } from "../src/lib/copy.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("store review IDs stay placeholders", () => {
  it("uses the assigned App Store id and still treats an empty override as unset", () => {
    const previous = process.env.VITE_APPLE_APP_STORE_ID;
    delete process.env.VITE_APPLE_APP_STORE_ID;
    try {
      assert.equal(STORE.appleAppStoreId, "6827660912");
      assert.equal(appleAppStoreId(), "6827660912");
      assert.equal(appleStoreListingUrl(), "https://apps.apple.com/app/id6827660912");
      assert.equal(
        writeReviewUrlForPlatform("ios"),
        "https://apps.apple.com/app/id6827660912?action=write-review",
      );
    } finally {
      if (previous === undefined) delete process.env.VITE_APPLE_APP_STORE_ID;
      else process.env.VITE_APPLE_APP_STORE_ID = previous;
    }
    process.env.VITE_APPLE_APP_STORE_ID = "1234567890";
    try {
      assert.equal(appleAppStoreId(), "1234567890");
    } finally {
      if (previous === undefined) delete process.env.VITE_APPLE_APP_STORE_ID;
      else process.env.VITE_APPLE_APP_STORE_ID = previous;
    }
    assert.equal(isAssignedAppleAppStoreId(""), false);
    assert.equal(isAssignedAppleAppStoreId("APPLE_APP_STORE_ID"), false);
    assert.equal(isAssignedAppleAppStoreId("12345"), false);
    assert.equal(appleStoreListingUrl(""), null);
    assert.equal(appleWriteReviewUrl(""), null);
    assert.equal(appleWriteReviewUrl("id1234567890"), null);
    assert.match(src("src/lib/store-listing.ts"), /appleAppStoreId:\s*"6827660912"/);
    assert.match(src(".env.example"), /VITE_APPLE_APP_STORE_ID=6827660912/);
  });

  it("builds Play write-review from the real Capacitor package, not a fake listing id", () => {
    assert.equal(STORE.playPackageName, "ca.kidease.app");
    assert.equal(playPackageName(), "ca.kidease.app");
    assert.equal(isPlayPackageName("ca.kidease.app"), true);
    assert.equal(isPlayPackageName(""), false);
    assert.equal(isPlayPackageName("not-a-package"), false);
    assert.equal(playStoreListingUrl(), null);
    assert.equal(
      playWriteReviewUrl(),
      "https://play.google.com/store/apps/details?id=ca.kidease.app",
    );
    assert.equal(writeReviewUrlForPlatform("android"), playWriteReviewUrl());
    assert.equal(writeReviewUrlForPlatform("web"), null);
  });

  it("builds an Apple write-review URL only for a real numeric id", () => {
    assert.equal(isAssignedAppleAppStoreId("1234567890"), true);
    assert.equal(appleStoreListingUrl("1234567890"), "https://apps.apple.com/app/id1234567890");
    assert.equal(
      appleWriteReviewUrl("1234567890"),
      "https://apps.apple.com/app/id1234567890?action=write-review",
    );
  });
});

describe("review cooldown and happy moments", () => {
  it("requires 90 days between automatic prompts and never treats launch as a reason", () => {
    assert.equal(STORE_REVIEW_COOLDOWN_MS, 90 * 24 * 60 * 60 * 1000);
    assert.equal(STORE_REVIEW_LAST_KEY, "kidease-store-review-last");
    assert.equal(reviewCooldownElapsed(null, 1_000), true);
    assert.equal(reviewCooldownElapsed(1_000, 1_000 + STORE_REVIEW_COOLDOWN_MS - 1), false);
    assert.equal(reviewCooldownElapsed(1_000, 1_000 + STORE_REVIEW_COOLDOWN_MS), true);
    assert.equal(isHappyMomentReason("saved_search"), true);
    assert.equal(isHappyMomentReason("share"), true);
    assert.equal(isHappyMomentReason("booking"), true);
    assert.equal(isHappyMomentReason("launch"), false);
    assert.equal(parseReviewTimestamp("1700000000000"), 1_700_000_000_000);
    assert.equal(parseReviewTimestamp(""), null);
  });
});

describe("plugin wiring and honest copy", () => {
  it("depends on the Capacitor 8 in-app review plugin and syncs it into native projects", () => {
    const pkg = JSON.parse(src("package.json"));
    assert.equal(pkg.dependencies["@capacitor-community/in-app-review"], "^8.0.0");
    assert.match(src("android/capacitor.settings.gradle"), /capacitor-community-in-app-review/);
    assert.match(src("android/app/capacitor.build.gradle"), /capacitor-community-in-app-review/);
    assert.match(src("ios/App/CapApp-SPM/Package.swift"), /CapacitorCommunityInAppReview/);
    assert.match(src("ios/App/App/capacitor.config.json"), /InAppReviewPlugin/);
    assert.match(src("src/lib/store-review.ts"), /@capacitor-community\/in-app-review/);
    assert.match(src("src/lib/store-review.ts"), /InAppReview\.requestReview/);
    assert.match(
      src("src/lib/store-review.ts"),
      /inAppReviewAllowed\(readClientStoreChannel\(\)\)/,
    );
    assert.equal(inAppReviewAllowed("apple"), true);
    assert.equal(inAppReviewAllowed("google"), true);
    assert.equal(inAppReviewAllowed("samsung"), false);
    assert.equal(inAppReviewAllowed("huawei"), false);
    assert.equal(inAppReviewAllowed("microsoft"), false);
    assert.equal(inAppReviewAllowed("web"), false);
    assert.equal(playListingAllowed("google"), true);
    assert.equal(playListingAllowed("apple"), true);
    assert.equal(playListingAllowed("samsung"), false);
    assert.equal(playListingAllowed("huawei"), false);
    assert.equal(playListingAllowed("amazon"), false);
    assert.doesNotMatch(src("src/lib/store-review.ts"), /type=["']range["']|star-picker|fakeStars/);
  });

  it("prompts only after happy moments and never from NativeBoot", () => {
    const boot = src("src/components/native-boot.tsx");
    assert.doesNotMatch(boot, /noteHappyMoment|requestInAppReview|InAppReview/);
    assert.match(src("src/routes/search.tsx"), /noteHappyMoment\("saved_search"\)/);
    assert.match(src("src/components/request-spot.tsx"), /noteHappyMoment\("booking"\)/);
    assert.match(src("src/routes/book.$slug.tsx"), /noteHappyMoment\("booking"\)/);
    assert.match(src("src/components/share-button.tsx"), /noteHappyMoment\("share"\)/);
    assert.match(src("src/lib/store-review.ts"), /noteHappyMoment\("share"\)/);
  });

  it("keeps Rate KidEase off guest home, menu, and account until store links exist", () => {
    const home = src("src/routes/index.tsx");
    const rate = src("src/components/rate-kidease.tsx");
    assert.doesNotMatch(src("src/routes/menu.tsx"), /RateKidEaseMenuRow/);
    assert.doesNotMatch(src("src/routes/account.tsx"), /RateKidEasePrompt/);
    assert.doesNotMatch(home, /RateKidEasePrompt/);
    assert.doesNotMatch(home, /Guest www homepage/);
    assert.ok(!FOOTER_KIDEASE.some((link) => link.labelKey === "rateKidEase"));
    assert.doesNotMatch(src("src/components/nav-drawer.tsx"), /RateKidEaseControl/);
    assert.doesNotMatch(src("src/components/shell.tsx"), /RateKidEaseControl/);
    assert.match(rate, /to: "\/get-app"/);
    assert.match(rate, /search: \{ dev: undefined \}/);
    assert.match(rate, /not Account-only/);
    assert.match(src("src/lib/store-review.ts"), /return "get-app"/);
    assert.match(src("src/lib/store-review.ts"), /not Account-only/);
    assert.doesNotMatch(home, /apps\.apple\.com|play\.google\.com|InAppReview/);
    assert.doesNotMatch(rate, /apps\.apple\.com|play\.google\.com/);
    assert.doesNotMatch(home, /CookieConsentBanner|cookie-consent/);
    assert.match(
      src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts"),
      /rateKidEase: "Rate KidEase"/,
    );
    assert.match(
      src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts"),
      /rateKidEase: "Évaluer KidEase"/,
    );
    assert.match(
      src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts"),
      /writeStoreReview: "Write a review"/,
    );
    assert.match(src("docs/store-review.md"), /90-day/);
    assert.match(src("docs/store-review.md"), /Do \*\*not\*\*/);
    assert.match(src("docs/store-review.md"), /guest home/);
    assert.match(src("docs/mobile-builds.md"), /store-review\.md/);
    assert.match(src(".env.example"), /VITE_APPLE_APP_STORE_ID=6827660912/);
    assert.match(src(".env.example"), /VITE_PLAY_STORE_URL=/);
    assert.doesNotMatch(src(".env.example"), /VITE_PLAY_STORE_URL=https:/);
    assert.match(src("src/routes/get-app.tsx"), /AMAZON_APPSTORE_URL/);
    assert.match(src("src/components/store-badges.tsx"), /storeComingSoon/);
    assert.equal(tx("en", "storeComingSoon"), "Download unavailable");
    assert.doesNotMatch(tx("en", "storeComingSoon"), /coming soon|launch|test/i);
    assert.doesNotMatch(src("src/routes/get-app.tsx"), /apps\.apple\.com/);
    assert.doesNotMatch(
      src("src/components/store-badges.tsx"),
      /apps\.apple\.com|play\.google\.com\/store/,
    );
    assert.match(src(".env.example"), /# NEXT_PUBLIC_AMAZON_APPSTORE_URL=/);
    assert.doesNotMatch(src(".env.example"), /^NEXT_PUBLIC_AMAZON_APPSTORE_URL=https:/m);
  });
});

it("routes each store's review action to its own listing", () => {
  assert.deepEqual(reviewUrlsForChannel("web"), []);
  assert.deepEqual(reviewUrlsForChannel("google"), [playWriteReviewUrl()]);
  assert.deepEqual(reviewUrlsForChannel("huawei"), [
    "appmarket://details?id=ca.kidease.app",
    "https://appgallery.huawei.com/app/C119648761",
  ]);
  assert.deepEqual(reviewUrlsForChannel("samsung"), [
    "samsungapps://ProductDetail/ca.kidease.app",
    "https://galaxystore.samsung.com/detail/ca.kidease.app",
  ]);
  assert.deepEqual(reviewUrlsForChannel("amazon"), [
    "amzn://apps/android?p=ca.kidease.app",
    "https://www.amazon.com/gp/mas/dl/android?p=ca.kidease.app",
  ]);
  assert.deepEqual(reviewUrlsForChannel("microsoft"), [
    "ms-windows-store://review/?ProductId=9NHJ4F478220",
  ]);
});
