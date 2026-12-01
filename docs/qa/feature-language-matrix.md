# Features × languages: the language matrix

Kyle's rule: test every language and every feature from now on. Two checks do that.

| Check | Where | Speed | Blocks a merge? |
| --- | --- | --- | --- |
| Pack check (no browser) | `scripts/i18n-packs.test.mjs`, part of `npm test` | about 1 s | Yes (CI `check` job) |
| Language matrix (browser) | `.github/workflows/lang-matrix.yml`, `scripts/lang-matrix.mjs` | about 10 to 20 min per run | No, report-only for now |

Both read the language list from `SHIPPED_LOCALES` in `src/lib/languages.ts`. Nobody edits a language list in the checks: when a language ships, it is checked on the next run.

## Every new feature adds its desk route

A feature is not done until the matrix loads it in every language.

1. Open `e2e/lang-matrix.routes.json`.
2. Add one row per main screen the feature adds or changes:

   ```json
   { "id": "parent-subsidy", "desk": "parent", "path": "/parent?tab=subsidy", "feature": "Subsidy helper" }
   ```

   - `id`: kebab-case, unique. Start it with the desk (`guest-`, `parent-`, `daycare-`, `staff-`, `admin-`, `gov-`).
   - `desk`: `guest`, `parent`, `daycare`, `staff`, `admin` or `government`. Signed-in desks use the loopback role fixture (`/api/e2e-seed`, `E2E_ROLE_FIXTURE=1`). Guest is signed out.
   - `path`: the URL without `lang=`. The matrix adds `?lang=<code>`.
   - `feature`: the feature name, in plain words.
   - `ready` (optional): a CSS selector that only shows once real content is there, for a screen that loads in steps.
   - `allowEnglish` (optional): regex sources for stored data that stays as written (a daycare name from the fixture). Never use it for UI copy.
3. If the screen needs data the fixture does not create yet, extend the seed in `src/routes/api/e2e-seed.ts` (loopback only) in the same PR.
4. Put every new string in `src/lib/copy-en.ts` and every shipped pack (`src/lib/copy-fr.ts`, `src/lib/i18n/<code>.json`). Hardcoded English in JSX is what the matrix finds most often.
5. Run the matrix for your route locally (below) in at least `en`, `fr`, `ar` and one Indian language, and look at the 390 px screenshots.
6. Tick the language-matrix line in the PR template.

`scripts/lang-matrix.test.mjs` fails if the table is malformed or a desk loses its last route.

## What the matrix checks

For each shipped locale × each route × 390 px and 1280 px:

| Problem | Fails the cell | Meaning |
| --- | --- | --- |
| `lang-mismatch` | yes | `<html lang>` is not the locale's tag from `languages.ts` (for example `zh-Hans-CA`). |
| `dir-mismatch` | yes | `dir` is not `rtl` for `ar`, `ur`, `ks`, `sd`, or not `ltr` for everything else (also checks the body's computed direction). |
| `english-leak` | yes | Visible text equals a `copy-en` value (or fills a `copy-en` template) that this locale translates differently: the screen rendered English copy or the wrong key. |
| `untranslated` | yes | Visible text equals a `copy-en` value the pack still keeps in English (listed under `todo` in the allowlist). |
| `raw-key` | yes | A copy key (`deskNavToday`, `copy.x`) is shown instead of text. |
| `placeholder` | yes | A `{placeholder}` is visible (text, `placeholder`, `aria-label`, `title`, `alt`). |
| `horizontal-overflow` | yes | The page scrolls sideways. |
| `clipped-text` | yes | A button, link, tab, label, summary or select (or a text box inside it) has `scrollWidth > clientWidth` with no ellipsis. |
| `tofu` | yes | A letter on the page, or one of the locale's sample glyphs (the letters of its own name, `ਪੰਜਾਬੀ`, `ᱥᱟᱱᱛᱟᱲᱤ`, …), draws the same bitmap as the missing-glyph box (canvas test against U+10FFFD). |
| `console-errors` | yes | Console errors or uncaught page errors. Requests the runner blocks on purpose (anything not on 127.0.0.1) are not counted. |
| `still-loading` | yes | A skeleton (`.ke-skel`, `animate-pulse`, `aria-busy`) is still up after 15 s on a desk (8 s for guest pages), or the page has almost no text. |
| `error-text`, `http-error`, `capture-error` | yes | "Page not found", a 4xx/5xx, or the page could not load. |
| `ellipsized` | note | Text cut with `…`. Shown in the index; check that the full label is still reachable. |
| `english-like` | note | Non-Latin locales only: a run of 3+ Latin words with English function words that is not in `copy-en` (likely hardcoded JSX or stored data). |

Brand, product and unit terms (`KidEase`, `Apple Pay`, `km`, store names, all-caps acronyms) are allowed everywhere: `scripts/i18n-allowlist/_global.json`.

Waiting for real content: load, wait for `<html lang>` to match, wait for the route's `ready` selector, wait for skeletons to go, a short network idle, then `document.fonts.ready`.

## The pack check

`scripts/i18n-packs.test.mjs`, for every shipped locale:

- 100% of `copy-en` keys, no empty value, no extra (stale) keys, `app` is `KidEase`.
- Same `{placeholders}` as English (one documented exception: `kmAway` may take `{n}`).
- No value identical to English unless it is a global term or listed in `scripts/i18n-allowlist/<code>.json`:
  - `same`: reviewed; the word really is spelled the same in that language (German `Name`, French province names).
  - `todo`: not translated yet. Passes the pack check, but the matrix reports it on screen as `untranslated`.
- An allowlist entry that is now translated, or whose English changed, fails too, so the list only shrinks.

Regenerate after translating: `node --experimental-strip-types scripts/i18n-allowlist.mjs --write <code>` (it keeps your `same` entries). A new language ships with its own allowlist file in the same PR; move entries from `todo` to `same` only after a native speaker confirms them.

## Running it

```sh
npm run build
# One or two locales, every route
node --experimental-strip-types scripts/lang-matrix.mjs --start-preview --locales=ar,hi
# One desk or route
node --experimental-strip-types scripts/lang-matrix.mjs --start-preview --locales=fr --routes=parent
# Index (locale × desk) from whatever shards are in the folder
node --experimental-strip-types scripts/lang-matrix-report.mjs --dir=artifacts/lang-matrix --sha=local
# CI shard plan
node --experimental-strip-types scripts/lang-matrix.mjs --plan
```

Safety: the runner refuses any base that is not 127.0.0.1/localhost before it seeds, opens a browser or starts a server, never uses a real database (PGLite in memory), sends no mail/SMS/push (no provider keys reach the preview), and aborts every browser request that leaves the machine. It never seeds or signs in to a hosted preview.

## In CI

- Runs on every pull request that touches copy, packs, the language list, components, routes or styles (see the `paths` list in the workflow), on main pushes to those paths, and by hand (`workflow_dispatch` with `locales`, `routes`, `blocking`).
- One shard per locale; above 12 locales they are packed (32 locales = 11 shards of 3) so the shard count stays flat.
- Each shard installs the Noto fonts Android ships (`fonts-noto-core`, `fonts-noto-cjk`) so `tofu` reflects a phone, boots its own preview, seeds the five desks and takes 20 screenshots per locale.
- The `verdict` job merges the shards, writes the summary to the job page, and publishes to the `desk-screens` branch:
  - `langs/<sha>/index.md` (locale × desk table, then every issue with detail), `langs/<sha>/index.json`
  - `langs/<sha>/<locale>/<route>-<390|1280>.jpg`
  - `langs/latest/` (newest run) and `langs/runs.txt`; the newest 5 runs are kept (`LANG_MATRIX_KEEP`).
  - Everything else on the branch is left as it is; the desk-screens final squash keeps `langs/` (`KEEP_ALWAYS`).
- Report-only today: shards are `continue-on-error` and the verdict job passes. To make it blocking, set the repository variable `LANG_MATRIX_BLOCKING=1` (or dispatch with `blocking: true`). Then add `verdict` to the required checks.

Time: a shard is about 6 to 9 minutes (npm ci and fonts 2 to 3, preview and seed 1, 20 screens at 3 at a time 3 to 5). With the build cached, a run takes about 10 to 12 minutes of wall time; an uncached build adds about 8. Runner time is about 1 to 1.5 hours with 11 locales and about 2.5 to 3 hours once all 32 languages ship.
