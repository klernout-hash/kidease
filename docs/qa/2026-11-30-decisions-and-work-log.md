# KidEase decisions and work log — from 30 Nov 2026

Running log so we can come back to it. Newest entries at the bottom of each section. Findings themselves live in `2026-11-30-desk-scan.md`.

## Kyle's decisions (30 Nov 2026)

| # | Decision | Where it's recorded |
|---|---|---|
| 1 | Approved UI reference screenshots are the standard for all 6 desks and pages; same UI, colour-coded, across web, tablet and phone | UI PR brief |
| 2 | Colour code: orange act now · amber due soon/waiting · green good/open/paid · blue info/action · grey closed; always word + icon | Desk scan ledger |
| 3 | Dark mode: proper dark theme with the mild blue-to-dark fade we used to have (373104cb recipe), not forced light | UI PR |
| 4 | Staff accounts show "Welcome, {first name}" and a "Staff · {centre}" badge; staff badge in the header | UI PR |
| 5 | Personal, warm app: first-name greetings, child-centred copy, friendly empty states, small celebration moments (no modal) | UI PR |
| 6 | Cursor agent is out of usage; Claude owns item 1 (header Menu button + polish) | — |
| 7 | Next client demo: Monday 7 Dec 2026. Demo path first | — |
| 8 | Demo accounts: new, cleanly named, realistic data (Maple Grove Early Learning Centre; Sarah Thompson owner; Jordan Lee staff; Maya Chen parent of Leo). Kyle signs them up; Claude never handles passwords | Demo workspace PR |
| 9 | Every desk gets demo examples for every feature; failing features get queued fixes | — |
| 10 | Testing: every device for all 6 app stores × all 6 desks × every screen × light/dark × 10 languages, automated in CI with built-in test logins; real devices for a final check | Desk-screens PR |
| 11 | Notification blueprint approved: 4 tiers, safety alerts can't be turned off, quiet hours 9 PM–7 AM for tiers 3–4 | Blueprint doc |
| 12 | Tour requests go to owner AND named staff who manage tours | Blueprint doc |
| 13 | Parents get a check-in push every day | Blueprint doc |
| 14 | Reply SLA: nudge owner at 24 h, flag admin at 48 h | Blueprint doc |
| 15 | Parent↔daycare messaging in the app; GHL is the company CRM only (onboarding, lead data); no SMS bridge for now | Blueprint doc |
| 16 | Messages encrypted in transit and at rest; admin opens a thread only when reported, every open audit-logged; not end-to-end | Blueprint doc, security PR |
| 17 | Government: weekly aggregate digest only until a provincial agreement exists | Blueprint doc |
| 18 | Analytics: PostHog inside the app (fix zero events) + GA4 on public pages only; LOW priority (no advertising yet) | Queued |
| 19 | Security is the top priority after the demo path: sensitive family and child data must be protected | Security PR |
| 20 | Admin password reset by Kyle (old one was exposed in a screenshot) | Done |
| 21 | No credentials in chat, spreadsheets or Drive; Claude never types passwords or codes | Standing rule |
| 22 | Web fixes ship as soon as green + approved (apps load the live site, so Play/Amazon/Huawei users get them instantly); new store builds only for native changes | — |
| 23 | Store launch/upload goes LAST, after UI, function, cleanliness and notifications are 100% | — |
| 25 | Languages: perfect the current 10 first; after launch add Hindi, Urdu (RTL) and Korean, then Persian; professional + native-speaker review; long-term goal: every language | Queued |
| 26 | Before adding or cutting any feature/flow, Claude sends Kyle a recommendation first; bug fixes proceed | Standing rule |
| 27 | Babysitters: not licensed in Canada — not added for now (keeps "licensed only" promise); any future unlicensed section needs Kyle + legal review | — |
| 28 | Catalogue Master v2 (registry-led rebuild with provenance) goes LAST, only if usage remains; app quality first. Paused; branch claude/catalogue-master-v2 may hold partial work | Queued last |
| 29 | Source plan for v2: registries lead; centre websites for enrichment; Google Places only after pricing + Kyle OK; never add rows from Kijiji/directories/social media | Proposed |
| 30 | 3% platform fee: DAYCARES pay it (taken from the payout; parents pay exactly the bill). Replaces the 8/11 Nov "passed to parents" decision. Code already does this | Decided 9:21 PM |
| 31 | Language default: English, except automatic French for visitors in Québec; a saved choice always wins | Decided 9:21 PM, #1215 |
| 24 | Nothing left out of this build: existing security PRs, KID-32 queue, payments E2E, onboarding, performance, screen readers, offline, email branding, error alerting, legal/consent all included | — |

## Work in flight

| Item | Branch / PR | Status |
|---|---|---|
| Live smoke: Cloudflare challenge = warning, never rollback | #1213 | Merged 30 Nov |
| Public Save / Winnipeg search / French persistence | #1216 | CI green, waiting for Kyle's look |
| Findings ledger + this log | #1217 | Open (docs only) |
| UI: Menu button, all desk fixes, dark mode, phone fixes, shared kit, personalisation | claude/ui-menu-polish | Building |
| CI desk screens: every store device × 6 desks × screens × themes × 10 languages + cross-desk + alerts | claude/desk-screens | Building |
| Notifications routed to the approved blueprint | claude/notification-routing | Building |
| Admin demo workspace (load/reset demo data on flagged demo accounts) | claude/demo-workspace | Building |
| Security hardening: XSS, RLS role prep, message encryption at rest, role isolation tests, MFA flag, PII scrubbing, rate limits | #1219 claude/security-hardening | Building |
| Existing security fix PRs #1205–#1212 + KID-32 queue (#1157, #1148, #1144, #1133, #1137, #1136, #1153, #1142, #1135, #1132): update onto main, get green | existing PRs | In progress |
| Flows: payments E2E (QA steps 4–9, Stripe mocked), 3% fee check, first-run onboarding (daycare + parent), performance budgets (step 13), offline check-in/notes (flag off) | claude/flows-pay-onboard-perf | Building |
| Polish: branded emails EN/FR, accessibility (axe all desks + screen-reader script), legal/consent accuracy, Sentry alerting, rollback + restore runbooks | claude/polish-email-a11y-legal | Building |

## Waiting on Kyle

- Sign up 3 demo accounts (demo-daycare@, demo-staff@, demo-parent@kidease.ca) and send the emails only.
- OK on before/after screenshots before the UI PR ships.
- Security settings (with the security PR): enforce_admins on main, delete 37 preview env vars, firewall log→block, repo private (cost), data residency + Law 25 assessment, DMARC ~Dec 4, HSTS preload, switch app to least-privilege DB role, turn on MFA for all desks, 2FA on every provider account, pen test before provincial roll-outs.
- Real-device checks: push, Google/Apple sign-in, store builds; Android via Android Studio or Grok bot.
- Later: GA4 property → measurement ID.
- Approve the parent category/filter taxonomy from the coverage study.

## Reference docs (30 Nov)

- Notification blueprint (approved) — Claude Docs "KidEase notification blueprint"
- Golden-standard playbook and 52-item gap list — Claude Docs "KidEase golden-standard playbook and gap list"
- UI upgrade drafts — design canvas "KidEase UI upgrade drafts"
- Notification map + 223-feature test chart (code reading) — notification-map.csv, feature-test-chart.csv, summary.md
