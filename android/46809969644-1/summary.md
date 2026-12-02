# Android emulator desks: run 46809969644-1 (cffa693)

Real KidEase Android app (each store's debug APK) on emulators. WebView on the CI job's loopback preview with the E2E role fixture; no real accounts. Report only. No-GMS rows run an AOSP image without Google Play services.


### Google Play (`play` flavour)

| Device | Android / WebView | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|---|
| Small phone 360x640dp | no result | not run | not run | not run | not run | not run | not run |
| Pixel 4a | 12 (API 31) / 91.0.4472.114 / 393x851dp | pass; js 4 | pass | pass; js 2, logcat 8 | pass; js 2, logcat 2 | pass; js 6, logcat 8 | pass |
| Pixel 7 | 14 (API 34) / 113.0.5672.136 / 411x914dp | pass | pass; logcat 1 | pass; logcat 2 | pass; logcat 1 | pass; logcat 2 | pass; logcat 2 |
| Pixel 9 Pro XL | no result | not run | not run | not run | not run | not run | not run |
| Galaxy-size 412x915dp, French (fr-CA) | no result | not run | not run | not run | not run | not run | not run |
| Pixel Fold (unfolded) | no result | not run | not run | not run | not run | not run | not run |
| 7" tablet 600x960dp (Nexus 7 size) | 12 (API 31) / 91.0.4472.114 / 600x960dp | pass; js 5, logcat 1 | pass | pass; js 2, logcat 7 | pass; js 2, logcat 2 | pass; js 6, logcat 8 | pass |
| Pixel Tablet 10" | no result | not run | not run | not run | not run | not run | not run |
| Pixel 3a, Android 9 (stock old WebView) | no result | not run | not run | not run | not run | not run | not run |
| Pixel 7, system dark mode | no result | not run | not run | not run | not run | not run | not run |
| Pixel 7, font scale 1.3 | no result | not run | not run | not run | not run | not run | not run |
| Pixel 7, Arabic (RTL) | no result | not run | not run | not run | not run | not run | not run |

### Samsung Galaxy Store (`samsung` flavour)

| Device | Android / WebView | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|---|
| Galaxy S size 1080x2340 @420dpi | no result | not run | not run | not run | not run | not run | not run |
| Galaxy Z Fold unfolded 1812x2176 @420dpi | no result | not run | not run | not run | not run | not run | not run |
| Galaxy Tab size 1600x2560 @320dpi | no result | not run | not run | not run | not run | not run | not run |

### Huawei AppGallery (`huawei` flavour)

| Device | Android / WebView | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|---|
| Huawei-size phone 1080x2340 @480dpi, GMS disabled | no result | not run | not run | not run | not run | not run | not run |
| MatePad-size tablet 1600x2560, AOSP Android 12 (no GMS) | 12 (API 31) / 91.0.4472.114 / 800x1280dp | pass; js 4, logcat 1 | pass | pass; js 2, logcat 2 | pass; js 2, logcat 2 | 4 issues (clipped-text); js 6, logcat 8 | pass |

### Amazon Appstore (`amazon` flavour)

| Device | Android / WebView | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|---|
| Fire HD 8 size 800x1280 @189dpi, GMS disabled | no result | not run | not run | not run | not run | not run | not run |
| Fire HD 10 size 1200x1920 @224dpi, GMS disabled | no result | not run | not run | not run | not run | not run | not run |
| Fire-like phone 1080x1920, AOSP Android 11 (no GMS, WebView 83) | no result | not run | not run | not run | not run | not run | not run |

## Device facts

| Device | Screen | dpr | status bar / nav bar (px) | WebView bounds | root font px | dark | lang | status icons | store UA tokens |
|---|---|---|---|---|---|---|---|---|---|
| play/pixel-4a-api31 | 1080x2340@440 | 2.75 | 136 / 2208 (dumpsys) | 136..2072 (uiautomator) | 14 | false/light | en-CA ltr | #646464 on #fafafa 5.67:1 | KidEaseNative |
| play/pixel-7-api34 | 1080x2400@420 | 2.625 | 136 / 2337 (dumpsys) | 136..2337 (uiautomator) | 14 | false/light | en-CA ltr | #656565 on #fafafa 5.55:1 | KidEaseNative |
| play/tablet-7in-api31 | 1200x1920@320 | 2 | 48 / 1824 (dumpsys) | 48..1824 (uiautomator) | 14 | false/light | en-CA ltr | #727272 on #fafafa 4.58:1 | KidEaseNative |
| huawei/huawei-matepad-aosp31 | 1600x2560@320 | 2 | 48 / 2464 (dumpsys) | 48..2464 (uiautomator) | 14 | false/light | en-CA ltr | #646464 on #fafafa 5.67:1 | KidEaseNative KidEaseStoreHuawei KidEaseNoGms |

## Issues by desk

### guest (13)

- **js-error** `/` on 6 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): network: Failed to load resource: the server responded with a status of 404 () (https://media.kidease.ca/photos/buildings/mb-103205.jpg) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/guest/home.jpg)
- **js-error** `/search?q=Winnipeg` on 6 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): network: Failed to load resource: the server responded with a status of 404 () (https://media.kidease.ca/photos/buildings/mb-103114.jpg) [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/guest/search-q-winnipeg.jpg)
- **js-error** `/daycare/e2e-qa-centre` on 1 device (play/tablet-7in-api31): console.error: Error: Worker failed to load. Check that the worker URL is correct. [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/tablet-7in-api31/guest/daycare-e2e-qa-centre.jpg)

### parent (0)

No issues.

### daycare (6)

- **js-error** `/provider?desk=today` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: Error: Minified React error #418; visit https://react.dev/errors/418?args[]=text&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings. [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/daycare/provider-desk-today.jpg)
- **js-error** `/provider?desk=today` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: [ke-hydration] /provider     at p (<anonymous>) <     at div (<anonymous>) <     at header (<anonymous>) <     at a (https://127.0.0.1:8443/assets/desk-kit-B_JaBWJH.js:1:265) <     at section (<anonym [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/daycare/provider-desk-today.jpg)

### staff (6)

- **js-error** `/provider?desk=today` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: Error: Minified React error #418; visit https://react.dev/errors/418?args[]=text&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings. [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/staff/provider-desk-today.jpg)
- **js-error** `/provider?desk=today` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: [ke-hydration] /provider     at p (<anonymous>) <     at div (<anonymous>) <     at header (<anonymous>) <     at a (https://127.0.0.1:8443/assets/desk-kit-B_JaBWJH.js:1:265) <     at section (<anonym [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/staff/provider-desk-today.jpg)

### admin (22)

- **js-error** `/admin?tab=queue` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: Error: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings. [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/admin/admin-tab-queue.jpg)
- **js-error** `/admin?tab=queue` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: [ke-hydration] /admin     at Suspense (<anonymous>) <     at https://127.0.0.1:8443/assets/index-BQnumqte.js:2:11902 <     at Suspense (<anonymous>) <     at https://127.0.0.1:8443/assets/index-BQnumq [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/admin/admin-tab-queue.jpg)
- **js-error** `/admin?tab=daycares` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: Error: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings. [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/admin/admin-tab-daycares.jpg)
- **js-error** `/admin?tab=daycares` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: [ke-hydration] /admin     at Suspense (<anonymous>) <     at https://127.0.0.1:8443/assets/index-BQnumqte.js:2:11902 <     at Suspense (<anonymous>) <     at https://127.0.0.1:8443/assets/index-BQnumq [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/admin/admin-tab-daycares.jpg)
- **js-error** `/admin?tab=people` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: Error: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors and additional helpful warnings. [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/admin/admin-tab-people.jpg)
- **js-error** `/admin?tab=people` on 3 devices (play/pixel-4a-api31, play/tablet-7in-api31, huawei/huawei-matepad-aosp31): console.error: [ke-hydration] /admin     at Suspense (<anonymous>) <     at https://127.0.0.1:8443/assets/index-BQnumqte.js:2:11902 <     at Suspense (<anonymous>) <     at https://127.0.0.1:8443/assets/index-BQnumq [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/play/pixel-4a-api31/admin/admin-tab-people.jpg)
- **clipped-text** `/admin?tab=queue` on 1 device (huawei/huawei-matepad-aosp31): a.flex.min-h-11 "Parent view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto ", a.flex.min-h-11 "Daycare view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto " [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/huawei/huawei-matepad-aosp31/admin/admin-tab-queue.jpg)
- **clipped-text** `/admin?tab=daycares` on 1 device (huawei/huawei-matepad-aosp31): a.flex.min-h-11 "Parent view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto ", a.flex.min-h-11 "Daycare view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto " [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/huawei/huawei-matepad-aosp31/admin/admin-tab-daycares.jpg)
- **clipped-text** `/admin?tab=people` on 1 device (huawei/huawei-matepad-aosp31): a.flex.min-h-11 "Parent view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto ", a.flex.min-h-11 "Daycare view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto " [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/huawei/huawei-matepad-aosp31/admin/admin-tab-people.jpg)
- **clipped-text** `/support` on 1 device (huawei/huawei-matepad-aosp31): a.flex.min-h-11 "Parent view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto ", a.flex.min-h-11 "Daycare view" runs 17px past aside.app-wide:w-52.md:overflow-y-auto " [screenshot](https://github.com/klernout-hash/kidease/blob/desk-screens/android/46809969644-1/huawei/huawei-matepad-aosp31/admin/support.jpg)

### government (0)

No issues.

