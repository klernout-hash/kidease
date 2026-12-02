# Ops alerts

This page says how to turn monitoring on. It does not change a production flag, send a message, or take a payment.

The jobs already exist. The safe order is in [docs/automations.md](automations.md). Each flag defaults **off**. `FEATURE_NAME=1` without `FEATURE_NAME_LIVE=1` is a dry run. Mail and heartbeats start only after the matching `_LIVE` flag is also on.

## Flags Kyle can turn on

Leave these off until you want that signal. Set them in the host. Do not commit the values.

| Flag | Live switch | What it does when both are on |
| --- | --- | --- |
| `FEATURE_CRON_HEARTBEATS` | `FEATURE_CRON_HEARTBEATS_LIVE` | After a successful cron, GET the Better Stack URL in `BETTERSTACK_HEARTBEAT_<JOB>`. A missing URL does nothing. |
| `FEATURE_POSTHOG_ERRORS` | `FEATURE_POSTHOG_ERRORS_LIVE` | Send `$exception` events from the site and the server. Bots and WebDriver are dropped. |
| `FEATURE_OPS_ALERTS` | `FEATURE_OPS_ALERTS_LIVE` | Email kyle@kidease.ca. Immediate when a cron fails or server errors reach 25 in an hour (`OPS_CRITICAL_ERROR_COUNT`). A daily digest at 8:00 America/Winnipeg. |

`/api/health` stays public either way. It reports `ok`, `service: kidease`, and the app and database checks. It does not include secrets.

## Suggested order

1. `FEATURE_CRON_HEARTBEATS`, then `_LIVE`, after the Better Stack heartbeat URLs exist.
2. `FEATURE_POSTHOG_ERRORS`, then `_LIVE`.
3. `FEATURE_OPS_ALERTS`, then `_LIVE`. Confirm the digest arrives before turning on parent or daycare mail.

Parent and daycare mail flags (`FEATURE_INVOICE_REMINDERS`, `FEATURE_PAYMENT_DUNNING`, and the others in `docs/automations.md`) are separate. This page does not turn them on.

## Sentry: releases, source maps, and alert rules

### What the code already does

- **Release = git sha.** The server sets `release` from `VERCEL_GIT_COMMIT_SHA` (`src/lib/sentry.server.ts`). The browser gets the same sha at build time through the Vite define `import.meta.env.VITE_RELEASE_SHA` (`vite.config.ts`, read in `src/lib/sentry.client.ts`). The sha is public, not a secret.
- **Source maps.** `npm run build` runs `scripts/upload-sentry-sourcemaps.mjs`. It uploads only when `SENTRY_UPLOAD_SOURCEMAPS=1` and `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` are set in the host, tags the upload with the same sha (`--release`), then deletes the `.map` files so they are never served. With the switch unset the build skips the upload. No token is in the repo; names only in `.env.example`.
- **PII scrub.** Both SDKs call `scrubSentryEvent` in `beforeSend` and `scrubSentrySpan` in `beforeSendSpan` (`src/lib/sentry-shared.ts`): emails, phone numbers, tokens, cookies, `Authorization` headers, and keys that look like names or health fields become `[Filtered]`.
- **Consent.** The browser SDK (web and app) starts only after Allow analytics. Server errors are reported from our own servers without that choice, after the same scrub.

### Alert rules Kyle should set (Sentry dashboard)

The repo has no Sentry alerts-as-code config, so set these by hand once. Sentry → Alerts → Create Alert, project KidEase, environment `production`. Send each to email `kyle@kidease.ca` (add Slack later if wanted).

| Name | Type | Settings |
| --- | --- | --- |
| New issue | Issue alert | **When**: "A new issue is created". **If**: environment is `production`; issue category is Error. **Then**: notify kyle@kidease.ca. Action interval: 5 minutes. |
| Regression | Issue alert | **When**: "The issue changes state from resolved to unresolved" (regression). **If**: environment is `production`. **Then**: notify kyle@kidease.ca. Action interval: 5 minutes. Resolve issues "in the next release" so a return is caught. |
| Error spike | Issue alert | **When**: "The issue is seen more than **50** times in **1 hour**" **or** "seen by more than **20** users in **1 hour**". **If**: environment is `production`. **Then**: notify kyle@kidease.ca. Action interval: 1 hour. |
| Error volume spike | Metric alert | Dataset Errors, `count()` over 5 minutes, environment `production`. **Critical**: above 3× the same time last week (percent change, +200%), or above 100 per 5 minutes if Anomaly/percent is not on the plan. **Resolve**: below 50. |
| Crash-free sessions | Metric alert (release health) | Metric "Crash free session rate", 1 hour window, environment `production`. **Critical**: below **99.5%**. **Warning**: below 99.8%. **Resolve**: above 99.7%. Needs session tracking (on by default in `@sentry/react`, and in the native app once Allow analytics is tapped). |

Also turn on: Settings → Projects → KidEase → **Security & Privacy → Data Scrubber** and "Use Default Scrubbers" (belt and braces), and **Prevent Storing of IP Addresses**.

Check each rule with the admin-only test endpoint `/api/admin/sentry-test` on production after you sign in as admin. It sends one test event; do not loop it.
