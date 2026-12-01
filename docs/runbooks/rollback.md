# Rollback runbook

Who: **Kyle** (owner). Bots and agents do not roll production back, add `VERCEL_TOKEN`, or change Vercel settings. They stop and report.

Use the smallest lever that stops the harm, in this order:

1. A feature flag or outbound switch (seconds to minutes, no deploy).
2. Vercel Instant Rollback (about a minute, no rebuild).
3. Halt a store staged rollout (native apps only).
4. A normal fix PR with full CI (never a hotfix pushed straight to `main`).

Write each step and its time (America/Winnipeg) in the incident note as you go. For a privacy incident also follow [docs/privacy/incident-runbook.md](../privacy/incident-runbook.md).

## 0. Decide (2 minutes)

- Open https://www.kidease.ca/api/health. Note `ok`, the git sha, `database`, and `catalogCount`.
- Open Sentry → Issues, filtered to the release (the git sha). New issue or spike on that release? It points at the deploy.
- A Cloudflare challenge (HTTP 403 "Just a moment") on `live-smoke` is **not** a reason to roll back. See `scripts/live-smoke.mjs`.
- One screen broken, the rest fine → step 1. Whole site broken, sign-in broken, or data written wrongly → step 2.

## 1. Flags as kill switches (no deploy)

| Lever | Where | Takes effect |
| --- | --- | --- |
| Outbound master switches (all texts, all automated email, all push, government features, paid services) | Admin → Outbound safety (`/admin/outbound`). Stored in the database, audited. | Next request. Essential mail (sign-in codes, resets, verify email) still sends. |
| Outbound **test mode** | Same page. Reroutes non-essential mail and texts to the test address. | Next request. |
| Runtime kill switches `FEATURE_PUBLIC_MAP`, `FEATURE_INBOX`, `FEATURE_TOUR_BOOKING`, `FEATURE_WAITLIST_SPOTS`, `FEATURE_CLAIM_LISTING`, `FEATURE_VACANCY_INDEX`, `FEATURE_JOB_INTEREST` | Vercel → project `kidease-git` → Settings → Environment Variables, set to `0`. | Vercel applies env changes to **new** deployments: redeploy the current production deployment (Deployments → ⋯ → Redeploy, "use existing build cache"). |
| PostHog web session replay | PostHog flag `session-replay-web` off. | Next page load. |
| Branded email layout | `BRANDED_EMAILS=0` (emergency only; sends the sender's plain body). | Next deployment. |

The full list is in [docs/flags.md](../flags.md). A paused screen tells people what is off and offers search.

## 2. Vercel Instant Rollback (Kyle, dashboard)

1. Vercel → team → project **kidease-git** → **Deployments**.
2. Find the last deployment marked **Production** that was healthy (check its commit sha against the last green health check).
3. ⋯ → **Instant Rollback** → confirm. The `www.kidease.ca` and `kidease.ca` aliases move to that build. No rebuild, no migration run.
4. Check https://www.kidease.ca/api/health shows the older sha and `ok`. Check `/` and `/login` return 200 in a normal browser.
5. Vercel pauses auto-assigning new production deployments after an Instant Rollback. When the fix is merged and healthy, use **Promote** (or "Undo rollback") on the new deployment so `main` deploys normally again.

Database migrations are additive only (`scripts/migrate.mjs`), so an older build keeps working on the newer schema. Do **not** reverse a migration by hand. If a migration wrote bad data, stop and plan a restore with [restore-drill.md](restore-drill.md) as a separate, approved change.

Do not: use `--admin` merges, push a revert straight to `main`, add `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` / `VERCEL_ORG_ID` to GitHub to make `live-smoke` roll back, or change aliases, protection or env beyond the switches above.

## 3. Native apps: halt a staged rollout

The web layer above also fixes the apps when the problem is in web code (the shells load the site). Halt a store rollout only when the native build itself is bad.

- **Google Play**: Play Console → KidEase → Release → Production → the release in progress → **Halt rollout**. Users who already updated keep it. Resume or replace with a fixed build later.
- **Apple App Store**: App Store Connect → KidEase → the version → Phased Release for Automatic Updates → **Pause Phased Release** (up to 30 days in total). For a severe bug, Remove from Sale is Kyle's call only.
- **Amazon, Samsung, Huawei AppGallery, Microsoft Store**: these do not offer a staged halt the same way. Pause or unpublish the update in each console only with Kyle's OK. Each store build has only its own code (store isolation), so check the right flavour.

Do not submit a new iOS build without showing Kyle the plan. Never resubmit iOS build 4.

## 4. After

- Leave the rollback in place until a fix PR is green on the exact sha (check, coverage, e2e shards, signed-in-e2e, desktop-visual, merge-gate, CodeQL) and merged normally.
- In Sentry, mark the issue resolved in the fixed release so a return shows as a regression.
- Write a short note: what broke, when it was noticed, which lever, time to recover.
