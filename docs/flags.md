# Feature flags (env + optional PostHog)

KidEase product gates (`FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, `FEATURE_AREA_WAITLIST_ALERTS`, `FEATURE_INSPECTION_HISTORY`, `FEATURE_PROVINCIAL_VACANCY_INDEX`, `FEATURE_REVIEW_REPORTS`, `FEATURE_TOUR_PIPELINE`, `FEATURE_NEED_CARE_FAST`, `FEATURE_INCLUSIVE_FILTERS`, `FEATURE_ECE_JOBS`, `FEATURE_DIGITAL_ATTENDANCE`, `FEATURE_STAFF_SCHEDULING`, `FEATURE_LEARNING_PORTFOLIOS`, `FEATURE_ORG_DASHBOARD`, `FEATURE_PRIVATE_PHOTO_FEED`, `FEATURE_PRODUCT_EVENTS`, `FEATURE_NCF_STREET`, `FEATURE_PRIVATE_MEDIA`, `FEATURE_QR_KIOSK`, `FEATURE_PROVINCE_REPORTS`, `FEATURE_GOV_SCOPES`, `FEATURE_FR_CA`) go through `src/lib/flags.ts`.

**Env is the safe fallback.** If remote is unset, down, or the flag does not exist in PostHog, behavior is exactly today’s `FEATURE_*=` env read.

`FEATURE_PUSH`, `FEATURE_SMS`, and `FEATURE_VIDEO` stay **off** unless you turn them on. This layer does not flip them.

## Production vs Preview

`src/lib/channel-readiness.ts` is the safe-enablement gate. `smsEnabled` / `pushEnabled` / `videoEnabled` still report the raw flag. Surfaces and register paths use **armed**:

| Runtime | `VERCEL_ENV` | Flag `1` without secrets | Flag `1` with secrets |
| --- | --- | --- | --- |
| Vercel Production (`www.kidease.ca`) | `production` | Treated as **off**. No parent chrome, no native prompt, no send. | Armed. Send still needs the vendor call + (SMS) CASL. |
| Vercel Preview / local | `preview` / unset | Override allowed for UI / lab. Send / mint still no-ops without secrets. | Armed. |

Do **not** set `FEATURE_SMS=1`, `FEATURE_PUSH=1`, or `FEATURE_VIDEO=1` on Vercel Production until the matching secrets exist on that same environment. Preview may set them to `1` to exercise Admin → Chat lab.

Parent inbox **Video** stays hidden until `VIDEO_SDK_WIRED` is true (Twilio Video JS SDK). Token mint is not a live call.

## Turned on in production

Set on Vercel **kidease-git** Production as `1` on 22 Nov 2026, on Kyle's instruction. To turn one off, set it to `0` (or delete it) and redeploy.

| Flag | What it shows |
| --- | --- |
| `FEATURE_BG_CHECK_GUIDE` | Public background-check guide at `/background-checks`, linked from the footer and Daycare requirements. |
| `FEATURE_BG_CHECK_RECORDS` | Centre record of checks it saw, with in-app reminders. No email or SMS. |
| `FEATURE_BG_CHECK_ATTESTATION` | Optional centre sentence on its listing. Not a "background checked" badge. |
| `FEATURE_STAFF_JOB_BOARD` | Staff job board on `/jobs` and `/jobs/post`. Match review requests go to Admin > Escalations; answer from privacy@kidease.ca within 30 days. |

## Inventory (gates)

| Flag | Default | Server send / mint | Client / UI | Honest off-state |
| --- | --- | --- | --- | --- |
| `FEATURE_SMS` | off | `sendSms` in `src/lib/server/sms.ts`. No-ops if flag off, secrets missing, or no CASL grant. Waitlist pulse + claim-status SMS. **Programmable SMS (Messages API), not Twilio Verify.** | Consent on profile / search alerts / Plus checkout always (capture before flip). Alerts show a stub until send is armed. | Chat lab + `alertSmsStub`. |
| `FEATURE_PUSH` | off | `dispatchCustomerAlert` sends FCM / APNs and, when the VAPID pair exists, website Web Push. Register `POST /api/push/register` uses **armed** (Production requires a secret). | Signed-in www may prompt only when armed and both VAPID keys exist. Unsigned visitors never prompt. Native Capacitor after `getPushClientStatus().enabled`. | Chat lab dry-run. If push cannot send, email and the in-app bell still run. |
| `FEATURE_VIDEO` | off | `createVideoRoom` / `createVideoAccessToken`. Admin `/video/lab` may mint to verify credentials. | Inbox Video icon only when `videoSurfaceEnabled` (flag armed **and** `VIDEO_SDK_WIRED`). `/video/$roomId` is honest when off / no secrets / SDK missing. | Coming-soon copy on `/video/$roomId`. |
| `FEATURE_INAPP_CHAT` | off | None. Composer refuses send. `askKidEase` stays gated on this flag. | Chat lab only. The parent helper bubble uses the `parent-helper` flag. Live parent ↔ centre threads stay on `/inbox`. | `docs/chat.md`. |
| `FEATURE_PROVIDER_SUBSCRIPTIONS` | **off** | Stripe checkout still needs live keys and `SUBSCRIPTIONS_ENABLED`. | Director Subscription and Promote. | Admin can preview when off. |
| `SHOW_PAY_CTAS` | **off** | Does not delete Stripe. Checkout still needs live keys, `SUBSCRIPTIONS_ENABLED`, and this flag (or admin). | Parent Plus, Upgrade, Subscribe, Pro / Network / promote pay buttons. | `/provider/subscription` stays honest: listing and claim stay free. Admin Stripe catalog stays. |
| `SUBSCRIPTIONS_ENABLED` | **off** | Checkout functions refuse every role, including admin. Stripe code, webhooks, and price tables stay. No charge is created. | Plans, pricing, and Upgrade stay hidden for parents and daycares: footer and guest menu `/plans`, parent Upgrade (sidebar, header menu, account, and `/parent?tab=subscription`), daycare Current plan, and “included on every plan”. Direct visits to `/plans`, `/fr/plans`, `/pricing`, and `/fr/pricing` redirect home. `/provider/subscription` redirects to Today. Daycare desk tools stay unlocked. Signed-in parents keep Parent Plus tools (compare 10, and video when `FEATURE_VIDEO` is on). SMS and push stay behind their own flags. Search pins are not given away. | Set `1` (env or PostHog) after the app stores approve KidEase. Those entry points come back. Compare returns to 5 on Free and 10 on Parent Plus. |
| `FOUNDING_BADGE_ENABLED` | **on** | None. | Founding member badge on listing cards, the listing page, and the daycare desk. | Badge hides. `daycares.founding_member` stays so a later discount can be honoured. No percent and no end date are stored. |
| `FEATURE_OPEN_SPOT_ALERTS` | off | Vacancy emails in `runSearchAlertJob`. Sends only when the flag is on and CASL allows the email. | Parents can still save a search (city and child age). In-app notices for a new centre stay. | Email about a newly posted open spot stays off. |
| `FEATURE_SPOT_OFFER_MAIL` | **off** | `sendTransactionalMail` for a 48-hour spot offer. No send when off. | Offer still appears on `/parent/spot-offers`. Desk says email is off. | Families answer in the account or by signed link. |
| `FEATURE_OPEN_SPOTS_CHECKIN_MAIL` | off | Weekly email to claimed daycares. No-ops while off. | Signed link page `/spots/$token`. | No email goes out. |
| `FEATURE_OPEN_SPOTS_CHECKIN_SMS` | off | Weekly SMS. Also needs `FEATURE_SMS`, consent, and Twilio. The toll-free sender is approved. | Same signed link. | No SMS goes out while this flag is off. |
| `FEATURE_QC_HOME_DAYCARES` | off | None. No email or SMS to these providers. | `/milieux-familiaux` when on. Area circle, not a street pin. | Page says the list is not published yet. |
| `FEATURE_AREA_WAITLIST_ALERTS` | off | Area-waitlist email in `runAreaWaitlistAlerts`. Kyle approved the wording. No send while this is off. | Parents can join an area waitlist. The in-app bell still records a match. | Email stays off. Area texts need `FEATURE_SMS` and CASL, not `plus_plan=alerts`. Saved-search SMS still needs that plan. Push stays on `FEATURE_PUSH`. |
| `FEATURE_INSPECTION_HISTORY` | off | Read cached `listing_inspections` rows for Ontario, British Columbia, and Alberta. | Listing shows the date, outcome, and a link to the public page. | Hidden. The official registry link stays. |
| `FEATURE_PROVINCIAL_VACANCY_INDEX` | off | Confirm history rows and `spots_updated_at` on a real confirm or spot-count change. | Per-province pages on `/vacancy-index?province=mb` (and `/fr`). Freshness bands and the province file total. | National `/vacancy-index` stays. No email or SMS. |
| `FEATURE_CURRICULUM_PACK` | off | Province goals, story notes, plans, and coverage. | Learning desk on `/provider?desk=learning`. | Hidden. Listing is unchanged. |
| `FEATURE_CURRICULUM_PACK_LIVE` | off | Show a published story to the enrolled parent. | Parent timeline and replies. | Publish is written to the log only. |
| `FEATURE_STORY_CORNER` | off | Read Global Digital Library CC BY books stored on disk. StoryWeaver stays off. Unite for Literacy is a link out. | Story corner inside the learning desk. | Shelf hidden. No remote book file is loaded. |
| `FEATURE_COPARENT_LINK` | off | In-app invite link for one other parent. They share the main parent's children, tours, waitlists, messages, and bills. Access is full or view only. The main parent can remove them. | Parent desk → Share family. | Hidden. No email. No SMS. |
| `FEATURE_CHILD_PORTFOLIO_GATE` | off | A daycare cannot approve a request until the child file is complete. | Parent sees Action required. Daycare sees Portfolio incomplete and Approve is off. | Hidden. Requests still work. |
| `FEATURE_COPARENT_EMAIL` | off | Email invite. The other parent must accept. The daycare confirms them before pickup or the child file. Custody notes stay with that daycare. | Parent desk → Share family. Daycare request card. | Hidden. No email in preview or tests. |
| `FEATURE_CARE_REMINDERS` | off | Drop-off and pick-up times per child. Each parent sets their own. | Parent desk → Children. | Hidden. No SMS. Phone alerts stay behind FEATURE_PUSH. |

Automation-pack flags (`FEATURE_POSTHOG_ERRORS`, `FEATURE_OPS_ALERTS`, `FEATURE_CRON_HEARTBEATS`, `FEATURE_INVOICE_REMINDERS`, `FEATURE_PAYMENT_DUNNING`, `FEATURE_MISSING_INFO_REMINDERS`, `FEATURE_DAYCARE_ONBOARDING`, `FEATURE_CLAIM_LISTING_REMINDERS`, `FEATURE_STALE_OPEN_SPOTS`, `FEATURE_POST_TOUR_FOLLOWUP`, `FEATURE_ENROLMENT_REVIEW`, `FEATURE_NEON_BACKUP`) default **off**. Turning one on is dry-run until `FEATURE_*_LIVE=1`. See `docs/automations.md`. Do not turn on `SUBSCRIPTIONS_ENABLED`, `SHOW_PAY_CTAS`, or in-app purchases.
| `FEATURE_REVIEW_REPORTS` | off | `reportListingReview` writes a safety-queue row for one published review. | Report button on the listing. Search cards, the profile, and compare can show a rating from the first review. | Three-review summaries stay. No email or SMS. |
| `FEATURE_TOUR_PIPELINE` | off | Moves the tour reminder when the time changes. Adds a calendar file to the booking email. Allows a no-show mark. | No-show button on the tour card. | Booking, confirm, decline, and the browser .ics download stay. Texts still need `FEATURE_SMS` and CASL. |
| `FEATURE_NEED_CARE_FAST` | off | Sort the urgent list by open spots, then distance. | The page says spots come first and that maps are not Google. | Closest-first stays. Fresh 7-day spots stay. No SMS. |
| `FEATURE_INCLUSIVE_FILTERS` | off | None. | Halal, kosher, nut-free, vegetarian, and extra support on the centre form, in English and French. | Search chips stay. Centres cannot add those words until this is on. |
| `FEATURE_ECE_JOBS` | off | Insert a role and an application. No Stripe call. | Job list on /jobs, apply on the listing, applicant list for the centre. | The interest form stays. No charge. Subscriptions stay off. |
| `FEATURE_AUTO_MONTHLY_BILLS` | no | Default **off**. Monthly bills job (`/api/auto-bills`, daily). Off: the job returns 204 and does nothing. On without `_LIVE`: dry run, it only logs what it would bill. One-off Stripe Connect invoices, never a subscription. See [auto-monthly-bills.md](./auto-monthly-bills.md). |
| `FEATURE_AUTO_MONTHLY_BILLS_LIVE` | no | Default **off**. With `FEATURE_AUTO_MONTHLY_BILLS` on, lets the job create and send real bills. Also needs `AUTO_BILLS_ONLY_DAYCARE_IDS` (centre ids, or `*` for every centre). |
| `FEATURE_DIGITAL_ATTENDANCE` | off | `saveAttendance` from the check-in page. | Arrival and pickup form. No camera. | The camera preview stays. Daily care on the parent desk stays. No SMS. |
| `FEATURE_STAFF_SCHEDULING` | off | Save shifts and ECE certificates. Email the centre when a certificate is inside 60 days of expiry. | Daycare desk → Employees → Staff shifts. | The page says the tool is off. |
| `FEATURE_STAFF_TIMESHEETS` | off | Clock in, clock out, an edit note, weekly hours, and a CSV file. The week starts Monday. | Daycare desk → Hours. | The page says the tool is off. KidEase does not pay wages. No email. No SMS. |
| `FEATURE_LEARNING_PORTFOLIOS` | off | Save a private learning story for an enrolled child. | Daycare desk and the parent's Stories link. | The page says the tool is off. Nothing is public. |
| `FEATURE_ORG_DASHBOARD` | off | Read capacity, enrolled bookings, and confirmed open spots for centres you run. Also requests and staff on file, and a switch between centres. | Daycare desk → Your centres. | The page says the tool is off. |
| `FEATURE_WAITLIST_TOOLS` | off | Save a rank on the centre waitlist. The parent sees that place. | Move up and move down on the daycare requests desk. | Sign-up order stays. Offer, accept, and decline stay. No fee. |
| `FEATURE_AGE_OPEN_SPOTS` | off | Save an age-group spot count and tell matching saved or waitlisted parents through the existing mail and push path. | Listings desk posts infant, toddler, or preschool spots and can offer the next family. | Hidden. Mail still needs `FEATURE_OPEN_SPOT_ALERTS`. Push still needs `FEATURE_PUSH`. |
| `FEATURE_CHILD_CHECKIN` | off | Write an arrival or pickup time for an enrolled child. Pickup name is checked only when the parent already listed people. | Daycare today desk, and the parent's daily care history. | Hidden. No photo. The camera check-in stays on its own flag. |
| `FEATURE_HOST_LISTING` | off | Save one calendar day and optional family-guide notes. Today's spots also update the public open-spot counts. | Daycare desk: Today, listing editor, Calendar. | The current daycare desk stays. Home addresses stay protected. |
| `FEATURE_PRIVATE_PHOTO_FEED` | off | Classroom photo posts require an enrolled booking and photo consent. Parent feed requires an active enrolment. | Consent card on the daily feed. | The feed page stays. Photos are not public. No SMS. The thread email does not attach the photo. |
| `FEATURE_GOV_PORTAL` | off | Government desk at a direct address. Public footer and menus do not link to it. | A direct visit to /gov and /gov/login when this is on. | Those paths send people home. Public pages still do not link to them. |
| `FEATURE_PRODUCT_EVENTS` | off | Server capture for enrolment, invoice paid, and area waitlist. | Browser events for signup, search, listing view, waitlist, enrolment, and claim. | No new event names are sent. |
| `FEATURE_NCF_STREET` | off | Geocode a street address with OpenStreetMap Nominatim and keep centres inside 15 km. Results are cached by a hash of the address. | Need care fast accepts a street address when this is on. | City search only. No call to Nominatim. |
| `FEATURE_NCF_POINT_DISTANCE` | off | Sort Need care fast by the listing pin versus a postal code or device location. Home daycares use a coarse pin. No street is returned. | Closer centres when this is on. | City-centre distance stays. Does not turn on street search or spots-first sort. |
| `FEATURE_PRIVATE_MEDIA` | off | Daily-log and learning-story photos are returned as a short-lived R2 link. Public URLs are dropped. | The feed shows the signed photo or nothing. | Saved photo values stay as they are today. |
| `FEATURE_QR_KIOSK` | off | Mint and redeem a rotating check-in code. Writes attendance only after a valid scan for an enrolled child. | Daycare daily desk shows the code. Parent daily feed can scan it. | The screen stays hidden. |
| `FEATURE_PROVINCE_REPORTS` | off | Build a CSV or PDF from saved listings. Manitoba and Ontario columns differ. | Admin registries page offers a download when this is on. | The download stays hidden. |
| `FEATURE_GOV_SCOPES` | off | Legacy provincial summary API for an authenticated, active government member with a valid organization province. SQL and response filtering use that verified organization scope; national scopes are unsupported. | No Account card is mounted, and no new dashboard placement is added. A successful empty query reports zero; a failed query reports unavailable without totals. | The API returns an off state without totals. Login and sessions are unchanged. |
| `FEATURE_FR_CA` | off | French subjects on parent request email and SMS when the saved locale is French. Quebec and New Brunswick location, plus the browser or device language, choose French when nobody saved a choice. | Language toggle shows Français (Canada). Admin, government, parent, and daycare gap strings use fr-CA. | Today's rules: Quebec only, browser language ignored, email and SMS subjects stay English. |

## Why PostHog

PostHog is already wired (`posthog-js`, `VITE_PUBLIC_POSTHOG_KEY` / `POSTHOG_HOST` on Vercel **kidease-git**, legal copy, `isPostHogFlagEnabled` on the client). A thin `POST /flags?v=2` call on the server needs **no extra SDK** and **no personal API key**.

Vercel Flags, Flagsmith, and LaunchDarkly would add another vendor and another secret. Skip them unless we drop PostHog.

Do **not** use these flags for auth or Turnstile. Those stay their own env-gated helpers.

`SUBSCRIPTIONS_ENABLED` is the one switch for whether paid plans are offered. It does not hold a Stripe secret. Turning it on does not invent a price. Checkout still needs `stripeChargesLive()` and the matching `STRIPE_PRICE_*` id. Leave it unset (or `0`) on Production during the free founding period. Set `1` when Kyle wants paid extras. PostHog key `SUBSCRIPTIONS_ENABLED` flips it without a redeploy once `POSTHOG_FLAGS_KEY` is set.

## How Kyle flips a flag (no redeploy)

1. Confirm credentials for that channel exist (Twilio / FCM / APNs). Flags do not invent keys. SMS also needs CASL consent + STOP — see `docs/sms.md`.
2. On Vercel **kidease-git** (Production + Preview), set `POSTHOG_FLAGS_KEY` to the **same public project key** already used as `VITE_PUBLIC_POSTHOG_KEY` (`phc_…`). Optional: `POSTHOG_FLAGS_HOST` if ingest is not `https://us.i.posthog.com`. Redeploy **once** so the server can call PostHog. Leave the key unset to stay env-only.
3. In [PostHog](https://us.posthog.com) → KidEase → **Feature flags** → **New feature flag**.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, `FEATURE_AREA_WAITLIST_ALERTS`, `FEATURE_INSPECTION_HISTORY`, `FEATURE_PROVINCIAL_VACANCY_INDEX`, or `FEATURE_REVIEW_REPORTS`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, or `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_TOUR_PIPELINE`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, or `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_NEED_CARE_FAST`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, or `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_INCLUSIVE_FILTERS`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, or `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_ECE_JOBS`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, or `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_DIGITAL_ATTENDANCE`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_STAFF_SCHEDULING`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_LEARNING_PORTFOLIOS`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_ORG_DASHBOARD`.
   - Key must match the env name exactly: `FEATURE_SMS`, `FEATURE_PUSH`, `FEATURE_VIDEO`, `FEATURE_INAPP_CHAT`, `FEATURE_PROVIDER_SUBSCRIPTIONS`, `SHOW_PAY_CTAS`, `SUBSCRIPTIONS_ENABLED`, `FOUNDING_BADGE_ENABLED`, `FEATURE_OPEN_SPOT_ALERTS`, `FEATURE_SPOT_OFFER_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_MAIL`, `FEATURE_OPEN_SPOTS_CHECKIN_SMS`, `FEATURE_QC_HOME_DAYCARES`, or `FEATURE_AREA_WAITLIST_ALERTS`, or `FEATURE_PRIVATE_PHOTO_FEED`.
   - Create the flag **disabled**. Boolean release toggle (not a % experiment). The server evaluates as distinct id `kidease-server`.
4. Enable or disable the flag in PostHog. Within ~30s the app picks it up (in-memory TTL). No Vercel redeploy.
5. Confirm Admin → Chat lab (`/admin-chat`): source reads **PostHog**, value on/off. Secret values are never shown.

To go back to env-only: disable or delete the PostHog flag (missing key → env), or unset `POSTHOG_FLAGS_KEY` and redeploy.

Env still works as a fallback when PostHog is down (last successful overlay is kept; if none, env). You can also set `FEATURE_*=1` or `0` on Vercel the old way — that needs a redeploy.

## Vercel env

| Name | Required | Notes |
| --- | --- | --- |
| `FEATURE_SMS` | no | Default **off**. Leave `0` until Twilio + CASL are ready. |
| `FEATURE_PUSH` | no | Default **off**. Production stays disarmed until FCM, APNs, or the VAPID pair exists, and you set the flag. |
| `FEATURE_VIDEO` | no | Default **off**. Leave `0` until Twilio Video credentials exist. |
| `FEATURE_INAPP_CHAT` | no | Default **off**. Chat lab only. The parent helper bubble is a separate PostHog flag. Do not flip this to enable parent ↔ centre `/inbox` — that path is already live. |
| `FEATURE_PROVIDER_SUBSCRIPTIONS` | no | Default **off** when unset. Set `1` with `SUBSCRIPTIONS_ENABLED=1` to show Subscription and Promote. |
| `SHOW_PAY_CTAS` | no | Default **off**. Leave `0` on Production. Set `1` to restore Upgrade / Subscribe chrome after `SUBSCRIPTIONS_ENABLED=1`. Does not flip SMS / Push / Video. |
| `SUBSCRIPTIONS_ENABLED` | no | Default **off**. Leave unset during the free founding period. Set `1` to restore paid plans and checkout. Does not set a price. |
| `FOUNDING_BADGE_ENABLED` | no | Default **on**. Set `0` to hide the Founding member badge. The database marker stays. |
| `FEATURE_OPEN_SPOT_ALERTS` | no | Default **off**. Leave `0` until Kyle wants email when a saved search matches a newly posted open spot. |
| `FEATURE_SPOT_OFFER_MAIL` | no | Default **off**. Leave `0` until you want offer emails. The waitlist still works. |
| `FEATURE_OPEN_SPOTS_CHECKIN_MAIL` | no | Default **off**. Leave `0` until you want the weekly open-spots email. |
| `FEATURE_OPEN_SPOTS_CHECKIN_SMS` | no | Default **off**. Leave `0` until you want the weekly text. The toll-free sender is approved. Also needs `FEATURE_SMS` and consent. |
| `FEATURE_QC_HOME_DAYCARES` | no | Default **off**. Leave `0` until Kyle publishes Quebec recognized home daycares. No email or SMS to those providers. |
| `FEATURE_AREA_WAITLIST_ALERTS` | no | Default **off**. Kyle approved the wording. Set `1` to send the area email. Joining a waitlist and the in-app bell still work. |
| `FEATURE_INSPECTION_HISTORY` | no | Default **off**. Set `1` to show cached public inspection rows. Does not turn on subscriptions. |
| `FEATURE_PROVINCIAL_VACANCY_INDEX` | no | Default **off**. Set `1` to show a page per province, confirm history, and freshness bands. The national index stays either way. |
| `FEATURE_CURRICULUM_PACK` | no | Default **off**. Province learning pack. Does not turn on subscriptions, SMS, or push. |
| `FEATURE_CURRICULUM_PACK_LIVE` | no | Default **off**. Parents see published stories only when this is also on. |
| `FEATURE_STORY_CORNER` | no | Default **off**. Local Global Digital Library books. StoryWeaver stays off until a token exists, and this build does not call it. Unite for Literacy is a link out. |
| `FEATURE_COPARENT_LINK` | no | Default **off**. Set `1` to let a main parent share children, tours, waitlists, messages, and bills with one other login. The invite is a link in the app. No email or SMS. |
| `FEATURE_STAFF_TIMESHEETS` | no | Default **off**. Set `1` to open staff hours on the daycare desk. Not payroll. No email or SMS. Does not turn on subscriptions. |
| `FEATURE_GOOGLE_MAPS` | no | Unused for the map. Google sign-in is `GOOGLE_SIGNIN_ENABLED`. Leave this `0`. |
| `FEATURE_REVIEW_REPORTS` | no | Default **off**. Set `1` to let a signed-in person report a published review and to show a rating from the first review. |
| `FEATURE_TOUR_PIPELINE` | no | Default **off**. Set `1` for no-show, moved reminders, and a calendar file in the tour email. |
| `FEATURE_NEED_CARE_FAST` | no | Default **off**. Set `1` to sort Need care fast by open spots, then distance. |
| `FEATURE_INCLUSIVE_FILTERS` | no | Default **off**. Set `1` to let a centre publish diet and extra-support details. |
| `FEATURE_ECE_JOBS` | no | Default **off**. Set `1` to let a centre post a role and read applicants. No charge. |
| `FEATURE_STAFF_JOB_BOARD` | no | Default **off**. Set `1` for the staff job board on `/jobs` and `/jobs/post`. Sends no email or text. |
| `FEATURE_OFFLINE_QUEUE` | no | Default **off**. Set `1` for the offline queue (see [Offline queue](#offline-queue-feature_offline_queue)). Sends nothing new. |
| `FEATURE_JURISDICTION_IN` | no | Default **off**. India market switch for the one-city pilot. Env only: a remote flag can turn it off, never on. Production also needs every launch item filled. See [jurisdictions.md](./jurisdictions.md). Changes no page today. |
| `FEATURE_DIGITAL_ATTENDANCE` | no | Default **off**. Set `1` to replace the check-in camera with arrival and pickup. No photo of a child. |
| `FEATURE_STAFF_SCHEDULING` | no | Default **off**. Set `1` to open staff shifts. Does not turn on subscriptions or SMS. |
| `FEATURE_LEARNING_PORTFOLIOS` | no | Default **off**. Set `1` to open private learning stories. No photos. |
| `FEATURE_ORG_DASHBOARD` | no | Default **off**. Set `1` to open the centres dashboard. Does not turn on subscriptions. |
| `FEATURE_PRIVATE_PHOTO_FEED` | no | Default **off**. Set `1` so classroom photos need enrolment and consent, and stay off public pages. |
| `FEATURE_PRODUCT_EVENTS` | no | Default **off**. Server events. Also set `VITE_FEATURE_PRODUCT_EVENTS=1` for browser events. Uses the existing public PostHog key. No personal details in properties. |
| `FEATURE_NCF_STREET` | no | Default **off**. Set `1` to geocode street addresses with OpenStreetMap Nominatim. No Google key. |
| `FEATURE_NCF_POINT_DISTANCE` | no | Default **off**. Set `1` to sort by listing pin versus postal code or device location. Home daycares stay coarse. Does not enable `FEATURE_NCF_STREET` or `FEATURE_NEED_CARE_FAST`. |
| `FEATURE_PRIVATE_MEDIA` | no | Default **off**. Set `1` to require private R2 keys for daily-log and learning-story photos. Needs the existing R2 keys. No public bucket URL is returned. |
| `FEATURE_QR_KIOSK` | no | Default **off**. Set `1` to show the rotating check-in code. Also set `KIOSK_TOKEN_SECRET` (a random string, not a vendor key). |
| `KIOSK_TOKEN_SECRET` | no | Server-only signing key for check-in codes. Leave blank to keep minting off. Never commit a real value. |
| `FEATURE_PROVINCE_REPORTS` | no | Default **off**. Set `1` to let admin download a provincial licensing CSV or PDF. |
| `FEATURE_GOV_SCOPES` | no | Default **off**. The legacy summary API requires a verified active government organization and a valid province; it does not trust `profiles.gov_province`. National scopes return unsupported without totals. No Account mount. Turning it off does not sign anyone out. |
| `FEATURE_FR_CA` | no | Default **off**. Set `1` for fr-CA auto-detect (browser, device, Quebec, New Brunswick) and French email and SMS. A saved language choice still wins. |
| `FEATURE_WITHDRAWAL` | no | Default **off**. Uses the centre's notice period and stored fee. A freed space queues the area waitlist. |
| `FEATURE_ENROLMENT_HANDOFF` | no | Default **off**. Accepted spot, enrolment packet, e-sign, then the first bill. Needs _LIVE to call DocuSign or save the bill. |
| `FEATURE_CHILD_PROFILE` | no | Default **off**. Parents edit allergies, medical notes, pickups, and emergency contacts. The daycare sees them after enrolment. |
| `FEATURE_NOTIFICATION_CENTRE` | no | Default **off**. In-app inbox with read receipts. Texts go only to CASL opted-in people. Push stays behind FEATURE_PUSH. |
| `FEATURE_CLAIM_NOTICES` | no | Default **off**. Claim approve or decline notices go to the daycare and that province. Texts still need CASL. |
| `FEATURE_COMPLAINT_UPDATES` | no | Default **off**. Province updates go to the parent. Uses gov complaints when that table exists, otherwise safety reports. |
| `FEATURE_SUBSIDY_STATUS` | no | Default **off**. Tracks submitted, in review, approved, or declined. KidEase does not decide the subsidy. |
| `FEATURE_INSPECTION_SYNC` | no | Default **off**. Public inspection summary with the source and date. KidEase does not invent an outcome. |
| `FEATURE_ESCALATIONS` | no | Default **off**. Unresolved items go to admin after a saved number of hours. Involved roles can see the status. |
| `FEATURE_CHANGE_REQUESTS` | no | Default **off**. Capacity, hours, address, and director wait for the province. The public listing updates after approval. |
| `FEATURE_ABSENCE_REPORTS` | no | Default **off**. A parent absence updates attendance and the room ratio in the same request and notifies the daycare. |
| `FEATURE_DSR_PROPAGATION` | no | Default **off**. Export or deletion requests reach every affected role. A retention hold blocks deletion. Sign-in stays open. |
| `POSTHOG_FLAGS_KEY` | no | Server-only. Same `phc_…` project key as analytics. Leave blank to disable remote. Never commit a real value. |
| `POSTHOG_FLAGS_HOST` | no | Defaults to `POSTHOG_HOST` or `https://us.i.posthog.com`. |

The app **boots with no remote keys**. Do not invent a personal API key or a second PostHog project.

## Desk features (default off)

Each one stays off until its own flag is `1`. None of them send email, SMS, push, or a phone call.

| Flag | What turns on |
| --- | --- |
| `FEATURE_REVIEW_REPLIES` | A centre reply under a public parent review, plus an in-app notice. |
| `FEATURE_ENROLMENT_ESIGN` | `/sign/$id`, the signed contract PDF, and DocuSign send or sync. |
| `FEATURE_PARENT_AGREEMENT` | Parent and centre enrolment agreement. Also needs `FEATURE_ENROLMENT_ESIGN`. DocuSign sends only when the director clicks. The fee stays in the agreement. |
| `FEATURE_TAX_RECEIPTS` | Ontario and federal child care PDF, and a Quebec RL-24 PDF. The total is paid invoices for that year. No typed fee. No email. |
| `FEATURE_DAILY_LOGS` | Daily journal, meals, and naps for an enrolled child. |
| `FEATURE_TOUR_CALENDAR` | Tour calendar at `/parent?tab=tours` and an in-app reminder. |
| `FEATURE_FAMILY_VAULT` | Parent documents at `/parent?tab=documents`. |
| `FEATURE_UNIFIED_INBOX` | Daycare messages also list requests that have no thread yet. |
| `FEATURE_VOICE` | The call button on a thread. Off means no dial. |
| `FEATURE_PICKUP_CONTACTS` | Pickup name, phone, and relationship. Allergies stay either way. |
| `FEATURE_MEAL_PLANNING` | Weekly menu with Canada's Food Guide groups and allergens. Parents see the menu. Daycare desk `/provider?desk=tools`. |
| `FEATURE_DEV_OBSERVATIONS` | Developmental observations by ELECT domain. Text only, no photos. Parents see their child's notes. Daycare desk `/provider?desk=tools`. |
| `FEATURE_STAFF_PD` | Staff professional development hours log. Daycare only. Daycare desk `/provider?desk=tools`. |
| `FEATURE_MAINTENANCE_CHECKLISTS` | Maintenance and safety checklists. Daycare only. Daycare desk `/provider?desk=tools`. |
| `FEATURE_CLEANING_CHECKLISTS` | Cleaning and sanitation checklists. Daycare only. Daycare desk `/provider?desk=tools`. |
| `FEATURE_QUICKBOOKS_EXPORT` | QuickBooks Online import CSV. No QuickBooks connection or credentials. Daycare desk `/provider?desk=tools`. |
| `FEATURE_TAP_TO_PAY` | Tap to Pay scaffold. Never charges a card in this build. Parent sees receipts. Daycare desk `/provider?desk=tools`. |
| `FEATURE_ATTENDANCE_BILLING` | Bill drafts from attended days. Parent sees the bill. Daycare desk `/provider?desk=tools`. |
| `FEATURE_PAYROLL` | Gross pay export CSV from hours. Not a payroll processor. No credentials. Daycare desk `/provider?desk=tools`. |
| `FEATURE_SUBSIDY_BILLING` | Agency subsidy share vs parent share, plus an agency claim CSV. Parent sees the split. Daycare desk `/provider?desk=tools`. |
| `FEATURE_OFFLINE_CHECKIN` | Queue check-in taps offline and sync with the tap time on reconnect. Needs FEATURE_CHILD_CHECKIN. Daycare desk `/provider?desk=tools`. |
| `FEATURE_AMAZON_ADM` | Amazon Device Messaging push on Fire devices. Needs FEATURE_PUSH, ADM_CLIENT_ID, ADM_CLIENT_SECRET. See docs/amazon.md. |
| `FEATURE_LOGIN_AMAZON` | Continue with Amazon when the client id and secret are set. Website, iPhone, and Microsoft. The Amazon build also needs an Amazon device. |
| `FEATURE_FIRE_KIOSK` | Landscape check-in kiosk `/kiosk` for Fire tablets, PIN exit. Needs FEATURE_CHILD_CHECKIN. |
| `FEATURE_ALEXA_SKILL` | Alexa custom skill endpoint `/api/alexa`. Needs ALEXA_SKILL_ID. |
| `FEATURE_UNIFIED_ALERTS` | Unified parent, daycare, staff, and web desk alerts. Default off. Nothing is sent. See docs/unified-alerts.md. |
| `FEATURE_UNIFIED_ALERTS_LIVE` | Email and existing phone push for those alerts. Default off. Also needs `FEATURE_UNIFIED_ALERTS`. Preview and tests never send. No texts. Does not turn on `FEATURE_CALL_PUSH`. |
| `FEATURE_PROVIDER_INSIGHTS` | Insights on the daycare desk (`/provider?desk=insights`, French label Statistiques). Real rows only. Area averages stay hidden under 5 centres. |
| `FEATURE_RANKING_V2` | Search ranking v2. Default off. Best match stays as it is today. No paid rank and no new Google calls. See docs/ranking-v2-gap-report.md. |
| `FEATURE_SUPPORT_CHAT` | KidEase Support thread in Messages, and a staff inbox on the web desk. Default off. The phone number is an env var only. |
| `FEATURE_SUPPORT_SMS_REPLY` | Owner SMS replies into that thread. Default off. Also needs `FEATURE_SUPPORT_CHAT`. Bad signatures are rejected. |
| `FEATURE_LIVE_SUPPORT_CHAT` | Live support chat in Messages. One thread per person, bubble timeline, and an admin inbox at `/admin-support`. Default off. The old support card stays. |
| `FEATURE_SUPPORT_SMS_ALERT` | Text `SUPPORT_ALERT_PHONE` when a live support message arrives. Default off. Also needs `FEATURE_LIVE_SUPPORT_CHAT`. The text has a name, a role, and a link. No message body. |
| `FEATURE_TOP_RATED_BADGE` | KidEase Top Rated on listing cards and the daycare status page. Default off. Not a government rating. |
| `FEATURE_MOBILE_SEARCH_V2` | Alternate mobile search results layout and app-only licensed and top-rated filters. Default off. The search pill and panel are always available. |
| `FEATURE_UI_AIRBNB_V1` | Phone shell: search pill, one-card home, account hub, language list. Default off. Desktop, admin, and gov stay as they are. No paid placement. |
| `FEATURE_FIRST_RUN_ONBOARDING` | First visit walkthrough, provider and parent checklists, screen tips, and the help guide. Default off. Seen state is saved per account. Nothing is emailed, texted, or pushed. |
| `FEATURE_AI_TOUR_FOLLOWUP` | Draft a thank-you after a recorded visit. Default off. Nothing is sent. |
| `FEATURE_AI_PHONE_RECEPTION` | A phone script from posted hours. Default off. No call is placed and no paid phone line is used. |
| `FEATURE_AI_LEAD_SCORE` | Name the family step from messages and tours already saved. Default off. |
| `FEATURE_AI_WAITLIST_FILL` | Draft a note for the next family on a list the centre typed. Default off. Nothing is sent. |
| `FEATURE_AI_POST_WRITER` | Draft a post from one fact the centre typed. Default off. KidEase does not post it. |
| `FEATURE_AI_DAILY_UPDATE` | Draft a daily note from what the centre typed. Default off. Nothing is sent. |
| `FEATURE_AI_REVIEW_REQUEST` | Draft a note asking a parent to write their own visit note. Default off. Nothing is sent. |
| `FEATURE_AI_SMART_STAFFING` | Count children and educators the centre typed. Default off. Not a licensing decision. |
| `FEATURE_FR_AUTH_QC` | French password-reset, sign-in code, and verify-email for Quebec (country CA, region QC) and French locale. Default off. Also lets Accept-Language and Quebec geo open `/fr/forgot-password`, `/fr/reset-password`, and `/fr/verify-2fa`. English mail subjects stay byte-for-byte until this is on. |
| `FEATURE_CENTRE_LEAD_TRACKER` | Family steps on the daycare desk at `/provider/leads`. Default off. Uses messages, tours, waitlists, and enrolments the family already shared. In-app notices only. Mail, text, and push stay held. |
| `FEATURE_CENTRE_API` | Centre API at `/api/v1/centre/leads` and docs at `/daycare-api`. Default off. Also needs `FEATURE_CENTRE_LEAD_TRACKER`. Keys are hashed. Child health is refused. Webhooks stay off until the centre turns them on. Signing secrets are encrypted with `CENTRE_WEBHOOK_KEY` and opened only while signing. |
| `FEATURE_CENTRE_DOCUMENTS` | Daycare document checklist and completion score. Default off. Files stay private in storage. Expiry reminders are in the app only. No email or SMS. |
| `FEATURE_APPLE_LIVE_ACTIVITIES` | iOS lock-screen pickup or drop-off card. Default off. No push. Also needs `NSSupportsLiveActivities` in Info.plist, which stays unset. |
| `FEATURE_APPLE_APP_SHORTCUTS` | iOS home-screen shortcuts for search, saved centres, and help. Default off. No items are added. |
| `FEATURE_APPLE_HOME_WIDGET` | iOS widget snapshot with signed-in parent data when available. Default off. The widget extension is not in the Xcode target. |
| `FEATURE_ANDROID_HOME_WIDGET` | Personalizes the Android home-screen widget. Default off. Public search copy is always available. |
| `FEATURE_TOUR_DAY_CARD` | Local booked-tour card on supported native builds. Default off. Independent of push. iOS also needs `FEATURE_APPLE_LIVE_ACTIVITIES`. |
| `FEATURE_PLAY_IN_APP_UPDATES` | Play flexible in-app update. Default off. No update check until this is on. |
| `FEATURE_PLAY_APP_SHORTCUTS` | Play home-screen shortcuts for search, saved centres, and help. Default off. |
| `FEATURE_PLAY_INTEGRITY` | Play Integrity. Default off. Needs the Play Console cloud project number. The token is not shown and not logged. |
| `FEATURE_PERSISTENT_SESSIONS` | Phone stays signed in until Sign out. Website sign-in adds an unticked 30-day choice. Default off. Set to 1 on the server. Admin sign-in is unchanged. |
| `FEATURE_MFA_ALL_DESKS` | Owner, staff and admin sign-ins need the second factor (the emailed code or a passkey) before any signed-in server call answers. Government already works this way. Parents without a desk are not asked. Default off; Kyle decides when. Set to 1 on the server only (auth reads the env var, not PostHog). See the section below. |
| `FEATURE_MS_SHARE_TARGET` | Microsoft share sheet opens search. Default off. The static manifest is unchanged. |
| `FEATURE_MS_PROTOCOL_HANDLERS` | `web+kidease` opens search. Default off. |
| `FEATURE_MS_WIDGETS` | Microsoft search widget. Default off. No centre names or fees. |
| `FEATURE_MS_SHORTCUTS` | Microsoft taskbar shortcuts. Default off. |
| `FEATURE_MS_BADGING` | Taskbar badge. Default off. A missing count does not call the badge API. |
| `FEATURE_MS_STORE_LINK` | Microsoft Store link. Default off. Needs `MICROSOFT_STORE_PRODUCT_ID`. No id is invented. |
| `FEATURE_SAMSUNG_STORE_LINK` | Galaxy Store https link and `samsungapps://` deep link. Default off. Does not say the listing is available. |
| `FEATURE_SAMSUNG_PUSH_FALLBACK` | On a Galaxy Store phone with no Play services, skip FCM. Default off. No new push vendor and no message is sent. |
| `FEATURE_HUAWEI_ALERT_PUSH` | Enable Huawei Push Kit alerts on the AppGallery build. Default off. Requires FEATURE_PUSH and HMS credentials. |
| `FEATURE_HUAWEI_APP_LINKING` | AppGallery and kidease.ca links open an in-app path. Default off. |
| `FEATURE_HUAWEI_IN_APP_REVIEW` | AppGallery review page. Default off. Play in-app review stays blocked on Huawei. |
| `FEATURE_HUAWEI_APPGALLERY_LINK` | Listing link on Get the app. Default off. The URL is the public AppGallery page. |
| `FEATURE_AMAZON_STORE_DEEP_LINK` | Package page and `amzn://` link when no https listing is set. Default off. A verified listing still wins. ADM stays on `FEATURE_AMAZON_ADM`. |
| `BRANDED_EMAILS` | Env only, not a PostHog flag. Default on: notification email always uses the KidEase layout (logo, one button, sign-off, plain-text part, one-click unsubscribe). Set `0` only as an emergency opt-out; that sends the sender's plain body. Confirm `send.kidease.ca` mail DNS before relying on one-click unsubscribe headers. |

## What is wired

- `evaluateFeatureFlag` / `smsEnabled` / `pushEnabled` / `videoEnabled` / `inAppChatEnabled` / `providerSubscriptionsEnabled` / `showPayCtas` / `subscriptionsEnabled` / `foundingBadgeEnabled` / `openSpotAlertsEnabled` / `areaWaitlistAlertsEnabled` / `provincialVacancyIndexEnabled` / `reviewReportsEnabled` / `tourPipelineEnabled` / `needCareFastEnabled` / `inclusiveFiltersEnabled` / `eceJobsEnabled` / `digitalAttendanceEnabled` / `privatePhotoFeedEnabled`.
- Safe enablement: `describeChannelReadiness` / `smsArmed` / `pushArmed` / `videoSurfaceEnabled` in `src/lib/channel-readiness.ts`.
- Send / register / mint paths in `src/lib/server/sms.ts`, `push-send.ts`, `push-tokens.ts`, `video.ts`.
- Admin → Chat lab (`/admin-chat`) shows on/off, source (env / PostHog / default), Production-blocked / Preview-override / SDK-not-attached, plus a disabled composer and the flag-name catalog. See `docs/chat.md`.
- Client `isPostHogFlagEnabled` is analytics-only. Server flags are the source of truth for SMS / push / video send gates.
- Web session replay uses a separate client flag, `session-replay-web` (kill switch). See `docs/posthog.md`.

## Runtime kill switches

These are env-only. Unset means the feature stays on. Set the value to `0` to pause it. The server reads the value on each request, so a new code deploy is not required. PostHog does not override them.

| Flag | What pauses |
| --- | --- |
| `FEATURE_PUBLIC_MAP` | The public map on search, a listing, and saved centres. The list stays. |
| `FEATURE_INBOX` | Parent and daycare messages at `/inbox`. |
| `FEATURE_TOUR_BOOKING` | Asking for a tour, and confirming or declining one. |
| `FEATURE_WAITLIST_SPOTS` | Waitlist joins and in-app spot offers. |
| `FEATURE_CLAIM_LISTING` | Claiming a listing. Search stays. |
| `FEATURE_VACANCY_INDEX` | The open-spot index. Search stays. |
| `FEATURE_JOB_INTEREST` | The job interest form. |

A paused screen says what is off and offers a way to search.

`FEATURE_HOST_TODAY` is on. The daycare Today screen leads with arrivals, tours booked today, and requests that are waiting. “Finish your listing” sits lower, and only for an owner. Staff still open on check-in and their hours.

`FEATURE_ADMIN_SAVED_FILTERS` is on. An admin can save, name, and delete a list filter, such as unclaimed centres in one province or documents waiting.

`FEATURE_GOV_FILTERED_EXPORT` is on. A government table can download CSV or PDF of the rows on screen, after the province, city, and search filters already applied. The older summary download stays.

`FEATURE_OWNER_REPLY_TEMPLATES` is on. A centre can insert “Tour confirmed”, “Waitlist added”, “Spot offered”, or “Not a fit right now” in English or French, then edit the words before sending. An owner can save their own wording. Nothing is sent until they press Send.

`FEATURE_SAVED_CENTRE_AGE_ALERTS` is on. A parent who saved a centre gets an in-app note when that centre posts an opening for their child's age. Three notes a day. Email still needs `FEATURE_OPEN_SPOT_ALERTS`. Push still needs `FEATURE_PUSH`. A child whose age does not fit is not told it is for them.

`FEATURE_SEARCH_MEMORY` is on. Search remembers the last place, child age, and monthly budget. Guests keep it on this device. A signed-in parent also keeps it on their profile. Reset clears all three. A link that already has a place or an age is left as it is.

`FEATURE_COMPARE_PARENT_FEE` is on. Compare shows the fee parents pay and the distance from a saved commute address. A centre with no confirmed fee says “Ask the centre”. Nothing is sent.

`FEATURE_PROVIDER_PAYROLL` is off. The centre owner can open Pay day: check-in, hours, a practice pay day, and the government-money jar. Staff see only their own check-in and hours. No money moves. The sandbox partner does not send pay.
- When on, Pay day works out CPP, CPP2, QPP, EI, QPIP, and federal and provincial tax for all 13 provinces and territories from CRA T4127 (July 2026 and January 2027 editions) and Revenu Québec 2026 amounts. Pay it cannot work out in full (pay dates before July 1, 2026, Quebec pay dated in 2027) is blocked, not shown as a partial number. Bonuses use CRA's bonus method (Revenu Québec's gratuity method in Quebec).
- Minimum wage for every province and territory, with history, is checked against the rate in force on each day worked. Under the minimum blocks Approve. Student rates (Ontario, Alberta) apply only when the owner marks the person.
- The owner can give pay access (`payroll_editors`, audited in `payroll_editor_audits`). The owner or a payroll editor can do everything on Pay day, including approve. They can change a day's hours, the rate, or the pay type with a reason. Each change is one statement with a stale-edit guard and an append-only row (who, when, old, new, reason). Approved periods lock; later changes are corrections.
- Contractors: agreed flat or base amount, no deductions, optional GST/HST, invoice draft only, T4A box 048 at year end.
- Accountant pack (CSV + printable PDF) and a read-only JSON server function for the owner. The Xero journal CSV is included only when `FEATURE_XERO_SYNC` is on.
- Migrations `0225`–`0228` are additive.
- Staff send TD1 (federal and provincial) or Quebec TP-1015.3 and pay deposit details from their phone. The owner or a payroll editor approves; approved claims feed the deduction engine. Until then pay uses the basic personal amounts and the card says "TD1 not on file". Full bank numbers are shown only to the owner after a fresh sign-in, and each reveal is logged (`payroll_bank_reveals`).
- A change to a day in an approved period is paid in the next pay as a separate "Correction for <period>" line, with tax worked out again (`payroll_paid_days`, `payroll_correction_lines`). Periods approved before migration `0229` have no paid-day record, so their changes are not priced automatically.
- Pay settings (remitter type, WCB/CNESST rate, yearly payroll, health tax exemption) feed employer costs on the card and stubs. Anything not entered shows "not set".
- Migration `0229` is additive and must be applied before these parts turn on; without it, pay and approval keep working as before.

`FEATURE_PROVIDER_BOOKS` is off. Money in and money out from saved fees. No Stripe call. Child care fees stay exempt.

`FEATURE_XERO_SYNC` is off. A CSV only. KidEase does not call Xero.

`FEATURE_PAYROLL_SLIP_XML` is off. When on (and payroll is on), the owner can download year-end T4 and T4A XML (T619 transmittal, slips, summary) and an RL-1 XML draft built from approved pay stubs, after a fresh sign-in. Each download is logged. KidEase does not file anything. Staff enter their legal name, address, and SIN on their own "Slip details" form; a person without approved slip details is left out of the file and listed by name. The files are marked "check before filing": the CRA XSD schema zip and Revenu Québec's RL XML schema could not be downloaded to validate against, and the RL-1 file needs a Revenu Québec software certification number and slip numbers that KidEase does not have. Migration `0230` is additive.

`FEATURE_PAYROLL_ALERTS` is off. Pay-date reminders are not created. `FEATURE_PAYROLL_ALERTS_LIVE` is off. Even when alerts are on, this build does not email, push, or text, and it does not replay old dates.

`FEATURE_STAFF_JOB_BOARD` is off. When on, `/jobs` lets a staff member build one profile (name, province certificate level and end date, first aid end date, years, rooms, days, times, kind of job, start date, city and travel distance, languages, one-line highlights, optional private resume, who can find them). `/jobs/post` lets a daycare post a job in 3 steps (role and level, days and pay range, about the centre), see applicants and people open to work, invite, move each step and keep a checklist (certificate, first aid, background check from `background_check_records` when that table exists, references).
- **Privacy:** a daycare sees only first name, published certificate level, coarse area and general availability until the person applies there, accepts that daycare's invite, or works there. Full name, email, phone, postal code and resume come after. Closed jobs retain applicants but stop new discovery and invites. A staff member can hide from the daycare they work at now.
- **Matching:** a fixed score in `src/lib/staff-jobs.ts` with reasons in plain words (“ECE II · 4 km away · available weekdays · works with toddlers”). It reads only certificate, distance from the chosen city, days, times, rooms, kind of job, years (capped at 5) and start date. It never reads name, age, gender, family status, religion, ethnicity, disability or language. Private score details and expiry flags are not shown to providers before connection. No one is hidden or turned down by the score. Quebec Law 25 notice and a “Ask a person to review” request (`staff_match_review_requests`) are on both sides.
- **Hiring:** “Hire and add to my team” saves a pending staff invite (`centre_invites`) without sending mail; the person joins from their KidEase page. No email or text is sent by this flag.
- Migrations `0220`–`0224` are additive and are not applied by this PR.
- Flag off: `/jobs` and `/jobs/post` render exactly as before. Links sit in the page footer only (not the header menu or drawer).

`FEATURE_BG_CHECK_GUIDE`, `FEATURE_BG_CHECK_RECORDS`, and `FEATURE_BG_CHECK_ATTESTATION` are off. The public guide explains where a centre gets required checks. The centre can record that it saw a result and see in-app reminders. An optional file is a private copy and does not replace the licence holder’s personnel file. A listing may show a sentence the centre wrote. It is not a “background checked” or “verified” badge. Nothing is emailed or texted. Do not turn on `FEATURE_SCREENING_STATUS` or `screening_on_file` for this.

## Later (not this PR)

- Per-user or % rollouts (today the server uses one distinct id).
- A dedicated `/admin-flags` page. Chat lab is enough to read state.

## Outbound safety (Admin > Outbound safety, `/admin/outbound`)

Stored in the database (migration `0210_outbound_controls.sql`), not in Vercel. Every change writes a row to `outbound_control_audit`.

- **Master switches**, one per group: all text messages, all automated email, all push, all government features, all paid services (video, voice, public API). Off forces that group's feature flags off and stops every non-essential send on that channel. On only stops forcing: each flag follows its own value again. The list of flags per group is in `src/lib/outbound-controls.ts`.
- **Daily limits**: texts 200, emails 2000, push 5000, video and voice 120 minutes. Days reset at midnight Winnipeg time. When a limit is hit, that channel stops for the day and Kyle gets one email per channel per day (`OUTBOUND_ALERT_EMAIL`, else kyle@kidease.ca).
- **Essential messages** (password reset, sign-in codes, email verification, government emergency notices, and the cap alert itself) are counted but never blocked by a switch or a limit.
- **Video and voice minutes**: Twilio does not report call length to KidEase yet, so each video join or call start counts as a set number of minutes (15 by default, editable).
- **Test mode** (off by default): every outgoing email and text goes to the test address instead, with the real recipient at the start of the subject or text. Addresses come from the admin page, else `OUTBOUND_TEST_EMAIL` and `OUTBOUND_TEST_PHONE` in Vercel, else Kyle's operator contacts `ADMIN_EMAIL` and `ADMIN_SMS`. Nothing is hardcoded. If test mode is on and no address is set, nothing is sent. Essential messages (sign-in codes, password resets, email verification, emergency notices) are never rerouted, so real people can still sign in.
- Kyle's own hand-typed replies from Admin mail are not gated or rerouted.
- If the database can't be read, the last known settings are used; a broken counter never stops mail.

## `FEATURE_MFA_ALL_DESKS` (second factor for every desk)

Default **off**. Kyle decides when to turn it on. Auth reads the server env var only (`src/lib/desk-mfa.ts`); it is not a PostHog flag and not in `FEATURE_FLAG_KEYS`.

| | Off (today) | On (`FEATURE_MFA_ALL_DESKS=1`) |
| --- | --- | --- |
| Admin and support desks | Email code or passkey required (unchanged). | Same, and every other signed-in call from an admin session too. |
| Daycare owner and staff | Code optional on `/provider`. | Code or passkey required. `/provider` sends the person to `/verify-2fa` (no "continue without a code"). Every signed-in server call answers 401 until then (`authMiddleware` → `enforceDeskSecondFactor`). |
| Government | Required (unchanged). | Unchanged. |
| Parents with no desk | Optional. | Unchanged. |

Who counts as a desk person: a `provider_daycares` owner, an active `centre_members` row, or the admin (`resolveAdminAccess`), cached one minute per server instance. While the flag is off the check is a single env read with no query.

Before turning it on: try it on a Preview deploy with an owner, a staff member, a parent, and the admin; confirm the code email arrives (Resend) and a passkey sign-in also passes. Turn it off by setting `0` (or deleting it) and redeploying.

## Offline queue (`FEATURE_OFFLINE_QUEUE`)

`FEATURE_OFFLINE_QUEUE` is off. It is not turned on in any environment. When on, on the web and in the native shell:

- **Check-in / check-out** taps on the daycare desk and **daily notes** (journal, meal, nap) are saved to a queue on the device when the network is down: IndexedDB on the web, Capacitor Preferences in the native shell. The tap time is kept.
- The queue syncs on reconnect (`online` event, app resume, and a retry with backoff). Each queued write carries a dedupe key, so a retry never makes a second row: check-in/out already dedupes per booking, day and action; daily notes use the key to make a fixed row id (`dj_q…`), so the same note sent twice is saved once.
- A plain **offline banner** shows how many changes are waiting, in English and French.
- The parent's **child's day** and **Messages** keep the last copy they loaded and show it, marked as last saved, while offline.
- Off: no queue, no banner, no cached copy. Taps behave as before. The older `FEATURE_OFFLINE_CHECKIN` tool on the Tools desk is unchanged.

Nothing is sent to anyone because of this flag. No migration.

