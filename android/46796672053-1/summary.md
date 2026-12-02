# Android emulator desks: run 46796672053-1 (fbf1c30)

Real KidEase Android app (each store's debug APK) on emulators. WebView on the CI job's loopback preview with the E2E role fixture; no real accounts. Report only. No-GMS rows run an AOSP image without Google Play services.


### Google Play (`play` flavour)

| Device | Android / WebView | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|---|
| Small phone 360x640dp | no result | not run | not run | not run | not run | not run | not run |
| Pixel 4a | no result | not run | not run | not run | not run | not run | not run |
| Pixel 7 | 14 (API 34) / 113.0.5672.136 / 411x914dp | pass; logcat 2 | pass; logcat 1 | pass; logcat 1 | pass; logcat 1 | pass; logcat 1 | pass; logcat 1 |
| Pixel 9 Pro XL | no result | not run | not run | not run | not run | not run | not run |
| Galaxy-size 412x915dp, French (fr-CA) | no result | not run | not run | not run | not run | not run | not run |
| Pixel Fold (unfolded) | no result | not run | not run | not run | not run | not run | not run |
| 7" tablet 600x960dp (Nexus 7 size) | no result | not run | not run | not run | not run | not run | not run |
| Pixel Tablet 10" | no result | not run | not run | not run | not run | not run | not run |
| Pixel 3a, Android 9 (stock old WebView) | no result | not run | not run | not run | not run | not run | not run |
| Pixel 7, system dark mode | 15 (API 35) / 124.0.6367.219 / 411x914dp | pass | pass; logcat 1 | pass; logcat 1 | pass; logcat 1 | pass; logcat 1 | pass; logcat 1 |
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
| Huawei-size phone 1080x2340 @480dpi, GMS disabled | 14 (API 34) / 113.0.5672.136 / 360x780dp | pass; logcat 3 | pass; logcat 2 | pass; logcat 1 | pass | pass | 1 issue (desk-failed) |
| MatePad-size tablet 1600x2560, AOSP Android 12 (no GMS) | no result | not run | not run | not run | not run | not run | not run |

### Amazon Appstore (`amazon` flavour)

| Device | Android / WebView | guest | parent | daycare | staff | admin | government |
|---|---|---|---|---|---|---|---|
| Fire HD 8 size 800x1280 @189dpi, GMS disabled | no result | not run | not run | not run | not run | not run | not run |
| Fire HD 10 size 1200x1920 @224dpi, GMS disabled | no result | not run | not run | not run | not run | not run | not run |
| Fire-like phone 1080x1920, AOSP Android 11 (no GMS, WebView 83) | no result | not run | not run | not run | not run | not run | not run |

## Device facts

| Device | Screen | dpr | status bar / nav bar (px) | WebView bounds | root font px | dark | lang | status icons | store UA tokens |
|---|---|---|---|---|---|---|---|---|---|
| play/pixel-7-api34 | 1080x2400@420 | 2.625 | 136 / 2337 (dumpsys) | 136..2337 (uiautomator) | 14 | false/light | en-CA ltr | #626365 on #f6f8fd 5.66:1 | KidEaseNative |
| play/pixel-7-dark-api35 | 1080x2400@420 | 2.625 | 136 / 2337 (dumpsys) | 136..2337 (inferred-between-bars) | 14 | true/light | en-CA ltr | #636466 on #f6f8fd 5.58:1 | KidEaseNative |
| huawei/huawei-phone-api34 | 1080x2340@480 | 3 | 136 / 2268 (dumpsys) | 136..2268 (inferred-between-bars) | 14 | false/light | en-CA ltr | #626365 on #f6f8fd 5.66:1 | KidEaseNative KidEaseStoreHuawei KidEaseNoGms |

## Issues by desk

### guest (0)

No issues.

### parent (0)

No issues.

### daycare (0)

No issues.

### staff (0)

No issues.

### admin (0)

No issues.

### government (1)

- **desk-failed** `(desk)` on 1 device (huawei/huawei-phone-api34): CDP Network.clearBrowserCookies timed out

