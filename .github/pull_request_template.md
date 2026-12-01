## What changed

<!-- One or two lines. What a parent, daycare or admin will notice. -->

## Screenshots

<!-- 390 px and 1280 px. -->

## Checklist

- [ ] Typecheck, lint, `npm test` and the e2e smoke pass locally
- [ ] New or changed UI text is in `src/lib/copy-en.ts` and every shipped pack (no hardcoded English); `scripts/i18n-packs.test.mjs` passes
- [ ] Language matrix: every new or changed desk screen has a row in `e2e/lang-matrix.routes.json`, and I checked it in at least en, fr, ar and one Indian language ([docs/qa/feature-language-matrix.md](../docs/qa/feature-language-matrix.md))
- [ ] Fits at 390 px with no clipping in French, German and the longest Indian pack
