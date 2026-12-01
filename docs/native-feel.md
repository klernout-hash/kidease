# Native feel: iOS and Android conventions

Kyle's goal: KidEase should feel like the phone people use every day, down to texting and calls. The iOS and Android apps load www.kidease.ca live, so everything below marked **web** ships with a normal deploy. Anything marked **store build** needs native code or config, so it waits for the next App Store / Play build.

## How the platform is detected

`src/lib/ui-platform.ts` → `detectUiPlatform()`, in this order:

1. The Capacitor bridge (`Capacitor.getPlatform()` is `ios` or `android`). This covers all 6 store apps.
2. The user agent: iPhone / iPad / iPod → `ios`; Android → `android`. iPadOS 13+ reports a Mac user agent, so a Mac user agent *with touch points* counts as `ios`.
3. Anything else → `web`.

`public/ui-platform-boot.js` runs the same rules before the app starts (deferred, so it never blocks first paint) and sets `html[data-ui-platform]`. `scripts/native-feel.test.mjs` runs the boot script in a sandbox and checks that it matches `detectUiPlatform()` for every case. CSS keys off the attribute (`src/native-feel.css`). Components read it with `documentUiPlatform()`.

## Conventions per platform

| Area | iOS (Apple HIG) | Android (Material 3) | Web (desktop) |
| --- | --- | --- | --- |
| Body font | Plus Jakarta Sans (brand), same size and weight as the website | same | same |
| Headings | KidEase display face on all platforms | same | same |
| Text size | Follows Settings › Text Size (Dynamic Type) in the app, capped at 150% | Store build (see below) | Browser zoom |
| Dark mode | Light by default (Kyle, 28 Nov 2026). Dark and System stay a choice in Appearance. Saved choices are never changed. | same | same |
| Bubbles | iMessage: 18 px round, one small corner on the last bubble of a run | Google Messages: 20 px round, the sender side squares off where bubbles join | iMessage shape |
| Sent status | "Delivered", then "Read 3:41 PM" | "Sent", then "Read" | "Sent", then "Read 3:41 PM" |
| Swipe to reply | Yes, toward the reading end | Yes, toward the reading end | No (mouse) |
| Back | Edge swipe (native, `allowsBackForwardNavigationGestures`) | System Back button (`App` `backButton`, `src/lib/android-back.ts`) | Browser back |
| Menus on rows | Press and hold → action sheet | Press and hold → bottom sheet | Right click → same sheet |
| Modals | Bottom sheet on a phone, centred card from `sm` up | same | Centred card |
| Share | Capacitor Share → iOS share sheet | Capacitor Share → Android sharesheet | Web Share where a real sheet appears, else copy link |
| Haptics | Light tap on send, save, check-in; selection tick on swipe-to-reply and long press | same | none |

All new layout uses logical properties (`ms-`, `ps-`, `start`, `end`, `rounded-ee`), so Arabic mirrors correctly. A test fails on `ml-` / `left-` / `rounded-br` in these modules.

## Messages (parent ⇄ daycare)

Files: `src/components/thread-chrome.tsx`, `src/lib/message-groups.ts`, `src/lib/use-thread-send.ts`, `src/components/swipe-reply.tsx`.

- **Groups.** Bubbles from one sender within 5 minutes form a run. Only the last bubble has the tail and the face; the name shows once, above the first.
- **Time stamps.** Centred, on a new day or after an hour's gap, not above every bubble. Each bubble still has its time for screen readers.
- **Status.** One line under your newest bubble only: Sending… → Delivered / Sent → Read. "Not sent. Tap to try again" when the network fails. Read comes from the existing read receipts, so it is real.
- **Typing indicator: not shown.** There is no real typing signal in the data. We do not fake one. Adding it needs a presence channel (see "Later").
- **Inline photos.** A link to a photo on `media.kidease.ca` shows the photo under the bubble. No other host loads (no tracking pixels). Sending photos from the composer is not built yet (needs an upload path and a privacy review).
- **Swipe to reply.** Swipe a bubble toward the reading end. The composer shows "Replying to …". The message is sent with a `> quote` first line, and the other side sees it as a quote block. Plain text, same server call.
- **Keyboard.** The composer is sticky above the keyboard (existing `KeyboardInset`, Capacitor Keyboard `resize: body`, visual viewport fallback). On focus, the newest bubble scrolls to just above the box, like Messages. `enterkeyhint="send"`, sentence caps and autocorrect on.
- **Haptic on send.** Light tap when the server accepts the message.
- **Data flow is unchanged.** Same `sendConnectedMessage` call, same body, same encryption at rest. Optimistic bubbles live only in memory.
- The old "Good Job" pop-up after each reply is gone in threads: the bubble status is the confirmation, as in Messages.

## Calls and texts

`src/lib/contact-links.ts`, `src/components/contact-actions.tsx`. KidEase opens the phone's own apps. There is no in-app dialer.

- **Call** → `tel:+12045550123`. Extensions ("ext.", "x", "poste", "#") dial after a pause: `tel:+12045550123,45`.
- **Text** → `sms:+12045550123`, with a prefilled first line where it helps ("Hi, I found Casa on KidEase."). iOS reads `&body=`, Android `?body=`; the link is set for the platform at tap time. No Text link for a number with an extension or a toll-free number (neither takes texts).
- **Email** → `mailto:` with `%20`-encoded subject and body.
- Display: English `(204) 555-0123 ext. 45`, French `204 555-0123, poste 45` (OQLF).
- Where: listing page (Call + new Text), staff applicant (Call / Text / Email), multi-apply "not accepting" rows, Quebec home listings. The listing Call link now uses the Canadian parser, which also fixes extensions that were glued onto the number.

These are links to the phone's Phone and Messages apps, not KidEase SMS. KidEase's own SMS stays "coming soon" (AGENTS.md).

## Native interactions

- **Back.** iOS: edge swipe is native in `KidEaseBridgeViewController.swift`. Android: `bindAndroidBack` (Back goes back; Home exits). Sheets close on Back first: the action sheet consumes the Escape that `android-back.ts` sends.
- **Pull to refresh** (`src/components/pull-to-refresh.tsx`): parent Messages list and the daycare inbox. Starts only at the top of the list, touch only.
- **Press and hold** (`src/lib/use-long-press.ts`, `src/components/action-sheet.tsx`): message rows open Open / Mark as unread / Star / Archive.
- **Bottom sheets.** Every full-screen modal sits at the bottom on a phone. A test fails if a new one is centred on a phone.
- **Share.** Existing `shareText()` (Capacitor Share, then Web Share where a real sheet appears).
- **Dates and times.** Every date and time field is a native `<input type="date|time">`, so iOS and Android show their own wheels and calendars. No custom picker.
- **Keyboards and autofill.** `src/lib/field-hints.ts`. Phone: `type="tel"` + `autocomplete="tel"`. Email: `type="email"` + `autocomplete`. Codes: `one-time-code` + `inputmode="numeric"` (the code from Messages appears above the keyboard). Postal code: `postal-code`, capitals, text keyboard (Canadian codes have letters). Search: `enterkeyhint="search"`. Someone else's details (doctor, emergency contact, admin "send to") use `autocomplete="off"` so your own card is not offered. `scripts/native-feel.test.mjs` scans every field in `src/`.
- **Haptics.** `hapticLight()` with every save / sent / check-in confirmation (`confirmSuccess`), on send, and on check-in. Guarded: native app, plugin present, and the person's Haptics setting on. Never on the website.

## Notifications with actions

`src/lib/notification-actions.ts`.

| Category | Who | Buttons | Tap goes to |
| --- | --- | --- | --- |
| `KE_MESSAGE` | anyone, any link to one thread | Reply | `/inbox/<id>?compose=1` (reply box focused) |
| `KE_TOUR_REQUEST` | daycare side only, passed explicitly | Approve tour, Reply | `/inbox/<id>?tour=<tourId>` (the tour card with Accept) |

No button acts silently: Approve opens the tour card, where the daycare taps Accept. A tour request is never guessed from a link, so a parent never sees "Approve".

Done in this PR (**web**):

- Web push payload carries `actions`; `public/sw.js` shows the buttons (Android Chrome, desktop) and routes the tap.
- APNs payload gets `aps.category` and `thread-id` (Messages-style grouping). FCM payload gets `data.category` and `data.actions`.
- `sendPushNotification` / `sendPushToDevices` / `sendWebPushToUser` take an optional `actionCategory`. Links to one thread get Reply automatically.
- The app's `pushNotificationActionPerformed` handler routes `reply` / `approve_tour` once the categories exist.

Still to wire (**web, follow-up**): the daycare-side tour request alert should pass `actionCategory: "tour_request"` and a `?tour=` link. That call site is in `alert-dispatch.ts` / `notification-routing.ts`, which PR #1220 is changing, so it is left for that PR.

## Face ID, fingerprint and passkeys

What exists: Better Auth + SimpleWebAuthn passkeys (`src/lib/passkey-client.ts`, `passkey-policy.ts`), RP ID `kidease.ca`, conditional UI on the sign-in email field (`autocomplete="username webauthn"`), `webcredentials` in `apple-app-site-association` and the iOS entitlements, Android `assetlinks.json` and a Credential Manager plugin (`PasskeyPlugin.java`). A passkey is Face ID / Touch ID / fingerprint / screen lock on the device, so the web side is done.

Gap: `nativeIosSkipsPasskey()` hides passkeys inside the iOS app, because WKWebView loses the tap before the system sheet. Fix needs a native `ASAuthorizationPlatformPublicKeyCredentialProvider` plugin (store build). Nothing changed here; it is not safe to turn on from the web side.

## Next store build (not in this PR)

No `capacitor.config.ts` or native project changes were made. For the next build:

1. **iOS notification categories.** Register `KE_MESSAGE` (Reply as `UNTextInputNotificationAction` for lock-screen replies) and `KE_TOUR_REQUEST` (Approve tour, Reply) in `AppDelegate.swift`. An inline text reply also needs a small authenticated "reply from notification" endpoint.
2. **Android notification actions.** In the FCM service, read `data.category` / `data.actions` and add `NotificationCompat.Action`s (`RemoteInput` for Reply) on the `MessageChannel` channel. Huawei / Amazon need the same in their push services.
3. **Android font scale.** `webView.getSettings().setTextZoom((int) (getResources().getConfiguration().fontScale * 100))` in `MainActivity.java`, re-applied on configuration change, so the Android app follows the system font size.
4. **iOS passkeys in the app.** Native ASAuthorization plugin, then drop `nativeIosSkipsPasskey()`.
5. **Typing indicator (later).** Needs a presence signal (for example a short-lived "typing" row or a realtime channel). Web work, but a backend change; not faked.

## Tests

`scripts/native-feel.test.mjs`: platform detection (and the boot script matching it), Dynamic Type scale, tel / sms / mailto for Canadian numbers and extensions, message grouping and status, swipe direction in RTL, reply quotes, inline-photo host filter, notification categories and payloads, copy in all 10 shipped languages with placeholders, RTL class scan, a scan of every form field for keyboard and autofill hints, and the phone-sheet rule.
