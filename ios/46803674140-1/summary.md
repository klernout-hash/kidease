# iOS simulator desks: run 46803674140-1 (26e01dd)

Real KidEase iOS app (Debug, simulator) on the closest simulator models the runner has. WKWebView on the CI job's loopback preview with the E2E role fixture; no real accounts. Report only, manual runs only.

**Cost:** 205 billed macOS minutes x $0.062 = **$12.71** (plus 2 Linux minutes; this report job still running is not counted).

## Devices used

| Profile | Simulator used | iOS | Exact model? | Points | Tap tool |
|---|---|---|---|---|---|
| iPhone SE size (4.7") | iPhone SE (3rd generation) | iOS 26.5 | yes | ? | idb |
| iPhone 16e | iPhone 16e | iOS 26.5 | yes | ? | idb |
| iPhone 17e | iPhone 17e | iOS 26.5 | yes | ? | idb |
| iPhone 17 | iPhone 17 | iOS 26.5 | yes | ? | idb |
| iPhone 17 Pro | iPhone 17 Pro | iOS 26.5 | yes | ? | idb |
| iPhone 17 Pro Max | iPhone 17 Pro Max | iOS 26.5 | yes | ? | idb |
| iPhone Air | - | - | not run | ? | - |
| iPhone 18 Pro | - | - | not run | ? | - |
| iPhone 18 Pro Max | - | - | not run | ? | - |
| Duo / foldable (unfolded) | iPad mini (A17 Pro) | iOS 26.5 | closest | ? | idb |
| iPad mini | iPad mini (A17 Pro) | iOS 26.5 | yes | ? | idb |
| iPad Air 11" | iPad Air 11-inch (M3) | iOS 26.5 | yes | ? | idb |
| iPad Pro 12.9" | iPad Pro (12.9-inch) (6th generation) | iOS 26.5 | yes | ? | idb |
| iPad Pro 13" | iPad Pro 13-inch (M5) | iOS 26.5 | yes | 1032x1376@2x | idb |

## App Store x device x desk

### English

| Device | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|
| iPhone SE size (4.7") | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPhone 17e | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPhone 17 | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPhone 17 Pro | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| Duo / foldable (unfolded) | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad mini | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad Air 11" | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad Pro 12.9" | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad Pro 13" | 7 (low-contrast, black-box); js 1 | 2 (black-box, keyboard-not-shown) | 1 (keyboard-not-shown) | 1 (keyboard-not-shown) | 8 (low-contrast, black-box, clipped-text, keyboard-not-shown) | pass |

### French

| Device | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|
| iPhone SE size (4.7") | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPhone 17e | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPhone 17 | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| Duo / foldable (unfolded) | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad mini | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad Pro 12.9" | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |
| iPad Pro 13" | launch failed | launch failed | launch failed | launch failed | launch failed | launch failed |

## Run notes

- iphone-se: launch failed: page did not load (no harness hello)
- iphone-se: launch failed: Command failed: xcrun simctl launch 56F63A7B-813D-42E7-A0A2-D21773770BD7 ca.kidease.app

- iphone-16e: run failed: Command failed: xcrun simctl keychain 92A31259-7E44-4EF3-B46B-368F24F2C94D add-root-cert ../tls/ca.pem

- iphone-17e: time budget reached before pass en-xxxl
- iphone-17e: launch failed: Command failed: xcrun simctl launch 48E5070C-0BCD-4166-9A12-F5F2B1C0DFFE ca.kidease.app

- iphone-17e: launch failed: Command failed: xcrun simctl install 48E5070C-0BCD-4166-9A12-F5F2B1C0DFFE /tmp/ke-ios/48E5070C-0BCD-4166-9A12-F5F2B1C0DFFE/App.app

- iphone-17: launch failed: page did not load (no harness hello)
- iphone-17: launch failed: page did not load (no harness hello)
- iphone-17-pro: launch failed: Command failed: xcrun simctl install 14A77404-61E5-416F-8F59-4EC8670DD27B /tmp/ke-ios/14A77404-61E5-416F-8F59-4EC8670DD27B/App.app

- iphone-17-pro-max: run failed: Command failed: xcrun simctl bootstatus 59BEAF3A-AFDA-4514-B3B2-DE2D6680A501 -b

- iphone-fold: launch failed: page did not load (no harness hello)
- iphone-fold: launch failed: Command failed: xcrun simctl launch 8AF8B000-9285-4695-B667-F6EFB3B5190A ca.kidease.app

- ipad-mini: launch failed: Command failed: xcrun simctl install 9ED29F1D-5ED6-4B01-823A-4CB8867E0534 /tmp/ke-ios/9ED29F1D-5ED6-4B01-823A-4CB8867E0534/App.app

- ipad-mini: launch failed: page did not load (no harness hello)
- ipad-air-11: launch failed: Command failed: xcrun simctl install C261DC2B-9682-49B0-8B66-09B8CE956F21 /tmp/ke-ios/C261DC2B-9682-49B0-8B66-09B8CE956F21/App.app

- ipad-pro-12-9: launch failed: page did not load (no harness hello)
- ipad-pro-12-9: launch failed: page did not load (no harness hello)
- ipad-pro-13: launch failed: harness eval timed out

## Issues by desk

### guest (8)

- **low-contrast** `/` on 1 (ipad-pro-13 en): span.pointer-events-none.absolute "Licensed · MB" 2.88:1 (rgb(75, 86, 117) on rgb(1,0,0)), span.pointer-events-none.absolute "Licensed · MB" 2.88:1 (rgb(75, 86, 117) on rgb(1,0,0)), span.pointer-events-none.absolute "Licensed · MB" 2.88:1 (rgb(75, 86, 117) on  [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/home.jpg)
- **black-box** `/` on 1 (ipad-pro-13 en): div.sticky.top-[var(--ke-header-h,3.5rem)] "Find child care near youFind l" 637x78 bg color(srgb 0.964706 0.972549 0.992157 / 0.94) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/home.jpg)
- **low-contrast** `/search?q=Winnipeg` on 1 (ipad-pro-13 en): span.pointer-events-none.absolute "Licensed · MB" 2.88:1 (rgb(75, 86, 117) on rgb(1,0,0)), p.text-sm.font-medium "Loading map…" 2.88:1 (rgb(75, 86, 117) on rgb(0.942864,0.000757,0.012086)) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/search-q-winnipeg.jpg)
- **black-box** `/search?q=Winnipeg` on 1 (ipad-pro-13 en): div.sticky.top-[var(--ke-header-h,3.5rem)] "‹Child care in WinnipegOpen no" 988x51 bg color(srgb 0.964706 0.972549 0.992157 / 0.94), div.ke-map-skel.pointer-events-none "Loading map…" 458x1182 bg oklab(0.942864 -0.000757 -0.012086) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/search-q-winnipeg.jpg)
- **js-error** `/search?q=Winnipeg` on 1 (ipad-pro-13 en): resource: https://media.kidease.ca/photos/buildings/mb-103205.jpg [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/search-q-winnipeg.jpg)
- **low-contrast** `/daycare/e2e-qa-centre` on 1 (ipad-pro-13 en): span.truncate "Search" 1.16:1 (rgb(13, 20, 51) on rgb(1,0,0)), p.min-w-10.px-1 "1/1" 2.88:1 (rgb(75, 86, 117) on rgb(1,0,0)) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/daycare-e2e-qa-centre.jpg)
- **black-box** `/daycare/e2e-qa-centre` on 1 (ipad-pro-13 en): a.inline-flex.min-h-11 "Back to Explore" 79x44 bg oklab(1 0 0 / 0.95), div.ke-safe-x.fixed "Request a tourRequest infoRequ" 1011x72 bg oklab(1 0 0 / 0.95) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/daycare-e2e-qa-centre.jpg)
- **low-contrast** `/login` on 1 (ipad-pro-13 en): p.absolute.bottom-6 "Find licensed daycare near you" 1.06:1 (rgb(255, 255, 255) on rgb(246,248,253)) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/guest/login.jpg)

### parent (2)

- **black-box** `/parent?tab=explore` on 1 (ipad-pro-13 en): div.sticky.top-[var(--ke-header-h,3.5rem)] "Find child care near youFind l" 637x78 bg color(srgb 0.964706 0.972549 0.992157 / 0.94) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/parent/parent-tab-explore.jpg)
- **keyboard-not-shown** `/parent?tab=saved` on 1 (ipad-pro-13 en): tap on the field did not raise the keyboard [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/parent/keyboard.jpg)

### daycare (1)

- **keyboard-not-shown** `/provider?desk=today` on 1 (ipad-pro-13 en): tap on the field did not raise the keyboard [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/daycare/keyboard.jpg)

### staff (1)

- **keyboard-not-shown** `/menu?screen=account` on 1 (ipad-pro-13 en): tap on the field did not raise the keyboard [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/staff/keyboard.jpg)

### admin (8)

- **low-contrast** `/admin?tab=queue` on 1 (ipad-pro-13 en): span.max-w-full.font-sans "KidEase" 1.98:1 (rgb(26, 55, 144) on rgb(0.964706,0.972549,0.992157)) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/admin-tab-queue.jpg)
- **black-box** `/admin?tab=queue` on 1 (ipad-pro-13 en): header.ke-site-header.sticky "KidEaseLanguageEnglishFrançais" 1032x89 bg color(srgb 0.964706 0.972549 0.992157 / 0.86) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/admin-tab-queue.jpg)
- **low-contrast** `/admin?tab=daycares` on 1 (ipad-pro-13 en): span.max-w-full.font-sans "KidEase" 1.98:1 (rgb(26, 55, 144) on rgb(0.964706,0.972549,0.992157)) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/admin-tab-daycares.jpg)
- **black-box** `/admin?tab=daycares` on 1 (ipad-pro-13 en): header.ke-site-header.sticky "KidEaseLanguageEnglishFrançais" 1032x89 bg color(srgb 0.964706 0.972549 0.992157 / 0.86) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/admin-tab-daycares.jpg)
- **low-contrast** `/admin?tab=people` on 1 (ipad-pro-13 en): span.max-w-full.font-sans "KidEase" 1.98:1 (rgb(26, 55, 144) on rgb(0.964706,0.972549,0.992157)) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/admin-tab-people.jpg)
- **black-box** `/admin?tab=people` on 1 (ipad-pro-13 en): header.ke-site-header.sticky "KidEaseLanguageEnglishFrançais" 1032x89 bg color(srgb 0.964706 0.972549 0.992157 / 0.86) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/admin-tab-people.jpg)
- **clipped-text** `/support` on 1 (ipad-pro-13 en): a.flex.min-h-11 "Parent view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto ", a.flex.min-h-11 "Daycare view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto " [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/support.jpg)
- **keyboard-not-shown** `/support` on 1 (ipad-pro-13 en): tap on the field did not raise the keyboard [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/ios/46803674140-1/ipad-pro-13/en/admin/keyboard.jpg)

### government (0)

No issues.

