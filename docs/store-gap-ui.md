# Store UI setup

These drafts depend on PR #1396. Keep push Preview-first. The tour card uses
local scheduling and has its own flag.

## Huawei listing map

Create a browser API key for Huawei Map Kit's [Tile API](https://developer.huawei.com/consumer/en/doc/hmscore-references/tile-api-0000001059859346/).
Set `VITE_PETAL_MAPS_API_KEY` in the web build environment serving the Huawei
WebView. Use a public key restricted to the exact permitted web origins
(Preview first), with Map Kit enabled. Vite embeds this value in client code.
Verify tiles and attribution on a real AppGallery build before production.
See Huawei’s [map data copyright statement](https://developer.huawei.com/consumer/en/doc/hmscore-guides/map-data-copyright-statement-0000001050166543/).
The preview uses public listing tiles and keeps protected listings at the same
approximate radius. No key or a tile error shows the existing fallback.

## Windows download and widget

When the store is live, mark Microsoft live in `src/lib/app-stores.ts` and
set `FEATURE_MS_STORE_LINK` and the real Partner Center
`MICROSOFT_STORE_PRODUCT_ID` in the server environment. The validated store
URL gates both the card and the Windows kicker. The Windows widget from #1396
uses public search copy. It cannot personalize without sign-in. Windows
tour-day notifications are deferred because web push cannot schedule a local
notification independently of push and its present action contract.

## Apple setup on a Mac

Add a Widget Extension in Xcode, replace its generated widget sources with the
two Swift files from `ios/App/KidEaseWidget/`, and add
`group.ca.kidease.app` to both targets' App Groups and signing profiles.
Keep the widget sources in the extension target only. For the tour card, enable
Supports Live Activities (`NSSupportsLiveActivities`) in the app target's
Info configuration. Build with the iOS 26 SDK to enable future scheduling.
iOS 16.2 through 18 can start the card from the foreground during the tour-day
window. The end time makes the UI stale, and the parent app ends the activity
when it can run. iOS can retain a stale activity shell while the app is
suspended. Check scheduling, dismissals, action links, and privacy redaction
on-device before enabling. No push capability is needed for the local draft.

## Runtime flags

| Name                            | Where  | Effect                                                                                                                                |
| ------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `FEATURE_APPLE_HOME_WIDGET`     | Server | Writes the parent's snapshot to the Apple App Group.                                                                                  |
| `FEATURE_ANDROID_HOME_WIDGET`   | Server | Personalizes the widget across all four Android store builds. The launcher widget remains available with public search copy when off. |
| `FEATURE_APPLE_LIVE_ACTIVITIES` | Server | Enables the Apple side of the tour-day card when the local card flag is also on.                                                      |
| `FEATURE_TOUR_DAY_CARD`         | Server | Arms the local card for a booked tour independently of push.                                                                          |

Enable these flags first in Preview. Only the signed-in parent's accepted or
confirmed tours with a real calendar slot are eligible. The widget shows only
a future tour, total saved centres and unread open-spot notices. It omits empty
fields. Sign-out and account deletion clear the snapshot and the local card.
The web app refreshes on sign-in and resume. An offline device can retain a
previous same-account snapshot until the next successful sync.

Android posts no earlier than 8 a.m. in the tour's time zone (or the start
time for an earlier tour). Its inexact alarm can run late or be cleared by a
reboot, force stop, or system restrictions. Opening KidEase again refreshes
the schedule. Android 16 requests promotion for the progress notification,
subject to OS eligibility. Earlier Android versions use a standard ongoing
notification. Local scheduling never requests notification permission.
Use the existing Get alerts flow to grant permission on supported builds.
Directions opens the listing's location section, where the existing maps
actions enforce listing address privacy. Message opens the tour conversation.

## Surface Duo

On browsers exposing two horizontal viewport segments, the app uses the
first segment as its content area and keeps the hinge out of the layout.
Other viewports keep the existing responsive rules.
