# iOS build 5 resubmission checklist

Upload KidEase version **1.0.0, build 6**. Apple needs a build number higher
than every earlier upload for version 1.0.0. The repo already used build 5, so
this resubmission uses 6.

## Prepare and archive on a Mac

1. Start in a clean checkout. Run `git checkout main` and confirm `git rev-parse HEAD`
   matches the approved merge commit for this resubmission. If main has moved
   ahead, run `git checkout --detach <approved-merge-commit>` to use that exact commit.
2. Run `npm ci`, then `npm run cap:prepare`.
3. The permission script in `cap:prepare` removes the Always location strings.
   Restore the approved iOS plist and signing entitlements from the same commit,
   then run the preflight test at `scripts/ios-store-preflight.test.mjs`.

   ```sh
   git restore --source=HEAD --worktree -- ios/App/App/Info.plist ios/App/App/App.entitlements
   node --experimental-strip-types --test scripts/ios-store-preflight.test.mjs
   ```

4. Run `open ios/App/App.xcodeproj`. Use **Xcode 27.1 or later** with the
   **iOS 27.1 SDK**, as described in [Mobile builds](mobile-builds.md).
5. In the App target under **Signing & Capabilities**, confirm Team
   **GAUC28WJXZ** and bundle ID **ca.kidease.app**. Verify **Release** uses
   `Store.xcconfig` and the app shows version **1.0.0**, build **6**.
6. Run the [iPhone Duo simulator pass](mobile-builds.md#iphone-duo-simulator-pass-t1-before-every-archive).
   Check closed, partly open and open poses in both orientations. Resolve any
   failed check before archiving.
7. Select **Any iOS Device (arm64)**, then choose **Product > Archive**.
8. In Organizer, confirm the archive shows **1.0.0 (6)**. Choose
   **Distribute App > App Store Connect > Upload**.

## Keep the approved store settings

- Keep the push and calling lines in `Store.xcconfig` commented out.
- Keep `UIBackgroundModes` out of `Info.plist`. Keep both Always location
  keys with the words “only while you search”. The linked Geolocation SDK
  refers to both keys, and Apple checks for them (ITMS-90683).
- Keep `App.entitlements` as the signing file. It contains Sign in with Apple
  and associated domains. Leave the push entitlement (`aps-environment`) out.

**Keep PR #1396 out of the build 5 resubmission archive unless Kyle approves a
separate push build.** It changes iOS `Store.xcconfig`, `Info.plist` and
`AppDelegate.swift`. It enables the push entitlement and the
`remote-notification` background mode, and removes the Always location strings.

## After upload in App Store Connect

- Confirm build **6** appears under **TestFlight** as **Processing**. Wait for
  processing to finish, then select build **6** on the **1.0** App Store version.
- Paste the [App Review notes](store-review-notes.md) into **App Review Information**.
- Answer the age rating questions.
- Check that the **App Privacy** labels match [App Store privacy](app-store-privacy.md).
- Upload iPad screenshots. The App target supports iPad.
