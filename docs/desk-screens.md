# Desk screens

Automated screenshots of every main screen of the six desks (guest, parent, daycare owner, staff, admin, government) on the store device matrix, in light and dark, in all ten languages, plus cross-desk flows. Non-blocking: no required check depends on it.

## Safety

- Runs only against a local `vite preview` (127.0.0.1). `scripts/desk-screens.mjs` refuses any other host before it seeds, launches a browser or starts a server. `seedUrl()` throws for a non-loopback base.
- Signs in with the loopback role fixture (`POST /api/e2e-seed`, `E2E_ROLE_FIXTURE=1`), the same one `scripts/e2e-smoke.mjs` and `scripts/cross-desk-reload.mjs` use. No real credentials, no `DATABASE_URL` (PGLite in memory).
- Every browser request that leaves 127.0.0.1 is aborted (counted as `blockedExternal`, not as a failure). That includes listing photos on media.kidease.ca, so photos show as the branded placeholder.
- Mail, SMS and push are never sent: the preview gets no Resend/SendGrid/Twilio/push keys and `FEATURE_SMS` / `FEATURE_PUSH` stay off. The server then only logs `[kidease-mail] <to> <subject>` and `[kidease-outbound] blocked …`; the flows read those log lines.

## Run locally

Needs `npm ci`, `npx playwright install chromium` and a production build (`npm run build`).

```sh
# One desk, English only, the quick 4-device set
node --experimental-strip-types scripts/desk-screens.mjs --start-preview --role=parent --langs=en --devices=reduced

# Only some screens (substring of the path or slug)
node --experimental-strip-types scripts/desk-screens.mjs --start-preview --role=daycare --langs=en,fr --devices=iphone-se,win-1280 --screens=desk=today,inbox

# Cross-desk flows
node --experimental-strip-types scripts/desk-screens.mjs --start-preview --role=cross

# Merge shards into index.json, summary.md and contact sheets
node --experimental-strip-types scripts/desk-screens-report.mjs --dir=artifacts/desk-screens --sha=local

# The CI shard plan
node --experimental-strip-types scripts/desk-screens.mjs --plan
```

Options (flag or env): `--role` (`DESK_SCREENS_ROLE`), `--langs`, `--devices` (ids, families, or `reduced`), `--screens`, `--concurrency` (default 6), `--out` (default `artifacts/desk-screens`). `DESK_SCREENS_JPEG_QUALITY` (70), `DESK_SCREENS_MAX_HEIGHT` (3000 CSS px; taller pages are cut there and marked `capped`). The reduced set is for local runs only; CI captures every device.

## Matrix

- Screens come from the app's own nav tables: `DESK_NAV` (parent, daycare, admin), the staff filter (`visibleDeskNav` with staff grants), `GOV_PAGES`, `PARENT_URL_TABS`, provider `desk=` ids, admin `?tab=` ids, every `/menu?screen=` and `/menu?section=`, `/inbox` views, and the guest pages (`/`, `/search?q=Winnipeg`, a live listing, `/fr`, `/login`, `/claim`, `/help`). `scripts/desk-screens.test.mjs` parses `app-tab-bar.tsx`, `app-menu-screen.tsx`, `menu.tsx`, `desk-nav.ts` and `account-notify.ts` and fails if a tab or menu entry has no screen.
- Devices (`DEVICES` in `scripts/desk-screens-lib.mjs`), one family per store: Apple (iPhone SE, 15/16, Pro Max, iPhone Duo inner two-pane in both poses with the #1015 insets, iPhone 15 at 1.3× text, iPad mini, Air, Pro 13, landscape), Google (Pixel 7/8, Pixel Fold folded and unfolded, Pixel Tablet), Samsung (S24, S24 Ultra, Z Flip main screen, Z Fold folded and unfolded, Tab S9, Tab S9 at 1.3× text), Amazon (Fire 7, Fire HD 8 and HD 10 in both orientations), Huawei (P60/Mate, MatePad, HarmonyOS/EMUI user agent with `KidEaseNoGms`), Microsoft (Edge user agent plus the `KidEaseStoreMicrosoft` Store shell token: 1280×800, 1366×768, 1536×864 at 125%, 2560×1440 at 150% (1707×960 CSS), 1920×1080, snapped 1024×768 and 500×800, and a Surface Pro 1368×912 with touch). The Z Flip cover screen is skipped: the app does not run there. User agents carry the native store tokens (`KidEaseNative`, `KidEaseStore*`), so the web build picks the store channel; behaviour that only the native shell controls is noted in the record (for example `storeIsolation` on `/login`).
- Large text is emulated by scaling the root font size to 130% (the app uses rem), which is close to Android font scale and iOS Dynamic Type in a WebView.
- Languages: English and French on every device in light and dark. The other eight packs (`src/lib/i18n/*.json`: ar, de, es, it, pa, tl, yue, zh) in light on iPhone SE, Galaxy S24, Z Fold folded, iPad mini, Fire HD 8 and 1280 desktop, plus dark on iPhone SE. The locale is set the way the app reads it: the `kidease-locale` cookie and storage key, plus the `/fr` routes for French where they exist.
- The cookie banner is answered (analytics off) before each page loads, so it does not cover the screens. The first-visit banner itself is covered by the e2e smoke.
- Theme: the app's theme setting is set to System and the browser emulates `prefers-color-scheme` light or dark. An explicit Light/Dark guest choice would be saved to the shared fixture account on sign-in (`signInThemePlan`) and then win in every later context, so dark captures came out light; System is never saved. Any theme-save call that still happens is dropped (`themeSavesBlocked`).
- Checks run at the device's real pixel ratio. Screenshots are saved as JPEG (quality 70) at one image pixel per CSS pixel.

## Where screens land

- Actions artifacts: `desk-screens-<shard>` (screenshots + shard JSON), `desk-screens-cross`, `desk-screens-report` (index, summary, contact sheets).
- Branch `desk-screens` (orphan, one commit, rewritten by every finished run):
  - `<sha>/<role>/<lang>/<device>/<theme>/<screen-slug>.jpg`
  - `<sha>/shards/<shard>.json` full per-screen results
  - `<sha>/index.json` merged compact index, `<sha>/summary.md` every failure grouped desk → screen → problem → devices, `<sha>/cross.json`
  - `<sha>/contact/<role>/<slug>.jpg` one sheet per screen with every device (English, light then dark)
  - `<sha>/contact-langs/<role>/<slug>.jpg` one sheet per screen with all ten languages on iPhone SE
  - `compare/<spec>/<after-sha>/` BEFORE/AFTER side-by-sides (`index.md` lists them). Never pruned; `android/` (emulator results from #1227) is kept the same way. `langs/` (the language matrix, `.github/workflows/lang-matrix.yml`, see docs/qa/feature-language-matrix.md) is kept too; it prunes its own runs.
  - `latest/` is the newest finished run; `runs.txt` lists runs newest first. The newest 2 runs are kept (`keep` input). A full run is roughly 36,000 screenshots and about 2 GB, so raise `keep` with care: every extra run makes a full `git clone` of the repo (which fetches all branches) that much bigger. Use `git clone --single-branch` or the API to avoid downloading it.
- Read them with the API, e.g. `gh api repos/klernout-hash/kidease/contents/latest/summary.md?ref=desk-screens -H 'Accept: application/vnd.github.raw'`.

## What the checks mean

| Problem | Meaning |
| --- | --- |
| `horizontal-overflow` | The page scrolls sideways (`scrollWidth` > viewport). |
| `outside-viewport` | A leaf element or control sits past the left or right edge and no scroller clips it. |
| `clipped-text` | Text in an `overflow: hidden` box is wider than the box, with no ellipsis. Longer German and French text shows up here. |
| `fixed-bar-overlap` | Two fixed or sticky bars cover each other. |
| `small-tap-targets` | Controls under 44×44 px (inline links inside a sentence are exempt). |
| `duplicate-text` | The same visible line of 12+ characters appears more than once. |
| `empty-buttons` | A button or link with no text, label or title. |
| `error-text` | "Something went wrong", "Page not found" or a 404 is on screen. |
| `console-errors`, `failed-requests` | Browser console errors and loopback requests that failed or returned 4xx/5xx. |
| `theme-mismatch` | The resolved theme is not the one asked for. |
| `lang-not-applied` | `<html lang>` is not the language asked for. |
| `raw-copy-keys` | A copy key (`deskNavToday`, `copy.x`) is shown instead of text. |
| `english-fallback` | A sentence on a non-English page is identical to the English render of the same screen and device. |
| `tofu-glyphs` | Characters (CJK, Gurmukhi, Arabic) that measure like the missing-glyph box: no font for them. |
| `locale-format` | Money shaped unlike `Intl.NumberFormat(locale)` (symbol side, decimal comma) or English month names on a non-English page. |
| `rtl-*` | Arabic only: `dir` is not `rtl`, the first tab is not on the right, chevrons/arrows are not mirrored, physical `text-align: left`, or a marked element stays where it was in English instead of mirroring. |
| `keyboard-no-focus-ring` | Windows 1366, English, light: a control that took focus from Tab shows no outline or focus shadow. |
| `keyboard-trap` | Tab keeps cycling through two controls before the rest of the page is reached. |
| `keyboard-skips-region` | Tabbing from the top never reaches the header or the main content. |
| `keyboard-focus-hidden` | Tab lands on something with no size on screen. |
| `store-isolation` | Google sign-in is visible on a Huawei or Amazon (no Google Play services) profile. |
| `capture-error` | The page could not be loaded or captured. |

## Cross-desk flows

`scripts/desk-flows.json` is a table: one row per feature action, with `id`, `feature`, `actor` desk, `action` (`fixture` when the seed already did it, or `steps`), and `observers` (desk, optional `locale`, `ui` checks, `alert`, `outbound`). Add rows without code changes; `validateFlows` in `scripts/desk-flows.mjs` checks the table in the unit test.

- Steps: `{ "goto": "/path" }`, `{ "reload": true }`, `{ "click": "css", "text": "regex", "fallback": "css", "optional": true }`, `{ "fill": "css", "value": "{stamp}" }`, `{ "select": "css", "index": 0 }`, `{ "wait": 1500 }`, `{ "expectText": "regex" }`. `{stamp}` is a unique token per run.
- `ui`: steps, then `text` (regex on the page) or `selector` with `changes: true` (text differs from before the action).
- `alert`: `bell` (`increment`, `nonzero`, `any`) from the unread badge and unread rows on `/notifications`; `notifications.text` (a row must match; the page `lang` must match the observer locale; its `<time>` must be recent and labelled); `attention` (path + text inside "Needs your attention" / "Needs you now"); `markRead` (Mark all read clears the count).
- `outbound`: `email` (`to`, `subject` regex, `lang`) must appear as a `[kidease-mail]` log line or a gated email; `sms` / `push`: `held` means nothing was sent.

Each check is PASS/FAIL in `cross.json` and in the summary table.

## Before / after

Dispatch the workflow with `compare_spec` (a file in `scripts/desk-screens-compare/`, e.g. `ui-1215`), `before_ref` and `after_ref`. Each ref is built and captured with this branch's harness at the spec's widths in light and dark; the publish job writes one JPEG per screen × width × theme (BEFORE left, AFTER right) and `index.md` to `compare/<spec>/<after-sha>/` on the `desk-screens` branch. `index.md` also has time to content per page (navigation until the last loading skeleton clears; up to 12 s on /provider and /parent, 6 s elsewhere), skeletons still on screen at capture, the visible tab bar, and each side's console errors and failed requests; `before.json` / `after.json` hold the raw records.

```sh
gh workflow run desk-screens.yml --ref claude/desk-screens -f compare_spec=ui-1215 -f before_ref=main -f after_ref=claude/ui-menu-polish
```
