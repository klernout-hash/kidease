# Jurisdictions (countries)

KidEase is one global app with one account, like Airbnb. Each country has its
own laws, and the app applies them automatically. Canada is live. India is a
**draft** behind `FEATURE_JURISDICTION_IN` (default **off**). With the flag off
nothing changes in production: every page, listing and message resolves to
Canada exactly as before.

Code: `src/lib/jurisdictions/` (registry, resolution, market isolation,
children's-data policy, launch gate, legal page model, country packs).
Tests: `scripts/jurisdictions.test.mjs`.

## The model

Three settings, kept apart:

| Setting | Decides | Chosen by |
| --- | --- | --- |
| Language | Words on screen | Language picker (globe). Never picks a country. |
| Display currency | Currency prices are shown in | Currency picker (globe). Defaults to the residence country's currency. |
| Country of residence | The user's terms, privacy notice, cookie notice, marketing consent, email/SMS footer | Chosen at sign-up and in Account (`profiles.residence_country`). Location is only the first guess. |

A Hindi speaker in Canada keeps Canadian rules. An English speaker in India gets
Indian rules.

Listings, bookings and payments follow the **listing's** country (and its
province or state): licence info, fee and subsidy badges, booking terms,
currency charged, payment processor, and the daycare's obligations.

## Which country applies (precedence)

`resolveUserJurisdiction()` — the user's own legal pages and messages:

1. **Legal page** — `/legal/<country>/<doc>` shows that country's text, for that page only.
2. **Profile** — `profiles.residence_country`.
3. **Geo** — `cf-ipcountry` / `cf-region-code`, then `x-vercel-ip-country` / `x-vercel-ip-country-region` (the same signal as Quebec auto-French). An initial guess only.
4. **Domain** — `kidease.co.in` / `kidease.in` → India, `kidease.ca` → Canada.
5. **Canada.**

`resolveListingJurisdiction()` / `resolveBookingJurisdiction()` — listing pages, bookings, payments:

1. **Listing** — `daycares.country` + `daycares.province` (province or state).
2. **Canada** when the listing has no country (every listing today).

A country whose flag is off is skipped at every step. An Indian listing is
`visible: false` while the flag is off.

Cross-border booking: `crossBorderBooking(listing, user)` returns a notice
("This booking is governed by India rules.") only when the two countries
differ, so a Canadian booking at a Canadian daycare looks exactly as today.

Prices: `priceDisplay()` converts to the viewer's currency **only** with a real
rate passed in, and always says "Charged in INR/CAD". No rate is ever guessed.

## Market isolation ("don't mix up Canada and India")

- **Strict separation of legal text.** Every legal, consent and marketing
  string comes from its own country pack (`packs/ca.ts`, `packs/in.ts`). The
  India pack imports no Canadian copy. Tests fail if an India page renders a
  Canadian string or law name (PIPEDA, CASL, Quebec, Manitoba, CWELCC, …) or a
  Canada page renders an Indian one (DPDP, Data Protection Board, Grievance
  Officer, INR, …).
- **One market per daycare.** `daycares.country` (migration 0241, default `CA`).
  It can change only through `canChangeListingMarket()`: an admin, to the
  country of the verified address, with a written reason. A database trigger
  blocks any other update unless the admin transaction sets
  `set local kidease.market_change = 'approved'`.
- **One market per user.** `profiles.residence_country` (migration 0241), set at
  sign-up, editable in Account. Separate from `profiles.locale`.
- **Search, map, city hubs, sitemap, featured.** One market per result set
  (`scopeToMarket`, `isSingleMarket`). Default = the user's market. Typing a
  place in another country, or the explicit country switch, searches that
  market (`searchMarket`: switch > typed place > user). A country chip
  (`marketUi(country).marketChip`, e.g. "Daycares in India") labels the
  results. Today search calls `scopeToMarket(cards, "CA")` (a no-op: every
  listing is Canadian).
- **Badges and subsidies.** `$10/day`, CWELCC, Quebec reduced-contribution and
  other programme pills only appear in Canada (`marketHasSubsidyBadges`,
  wired into `listingSubsidy`). India has none sourced.
- **Bookings, payments, currency.** `checkoutAvailable(market)`: Stripe in
  Canada; Razorpay in India is not built, so checkout is never offered there.
- **Email and SMS.** Rules follow the **recipient's** market
  (`messagingRules`): CASL in Canada, DPDP in India. `renderBrandedEmail({ market })`
  uses that market's footer and privacy link; unset or `CA` is byte-identical
  to today. `sendAllowed` is false for a market that cannot launch yet.

## Children's data

`childDataPolicy(jurisdiction)` is read by analytics, session replay and
sponsored/paid slots:

| | Canada | India |
| --- | --- | --- |
| Consent | Parental (guardian or centre enters child info; Quebec under 14: parent or tutor) | Verifiable parental consent, under 18 (DPDP s. 9) |
| Analytics on child records | Coarse buckets only (today) | Off — child events dropped, `child_*` properties removed |
| Session replay on child screens | As today | Off |
| Ads / paid slots near child data | Off | Off |
| Targeted ads to children | None | None |

Wired in: `sanitizeProductProperties(event, props, { country })` (client
`trackProductEvent` and server `captureServerProductEvent` take the same
context), `sessionReplayEnabled({ childSurface, country })`,
`sponsoredSlotAllowed({ country, nearChildData })`.

## Legal pages

| URL | Flag off (production) | Flag on |
| --- | --- | --- |
| `/terms`, `/privacy`, `/cookies`, `/fr/...` | Unchanged | Unchanged |
| `/legal/ca/terms` (`privacy`, `cookies`) | 301 → `/terms` etc. | Same Canadian page + "You're viewing the Canada terms · Change", canonical `/terms` |
| `/legal/ca/grievance` | 301 → `/privacy` | 301 → `/privacy` |
| `/legal/in/terms`, `/legal/in/privacy` | 404 | Draft India page (EN, `?lang=hi` for Hindi), noindex |
| `/legal/in/cookies` | 404 | 301 → `/legal/in/privacy#cookies` |
| `/legal/in/grievance` | 404 | "Not published yet" until the Grievance Officer is filled |

Other Indian languages show the English text with a note.

## Launch gate

`launchBlockers(jurisdiction)` lists what stops a country going live: any
`TODO_OWNER` field (contracting entity, officer name/email/address/phone),
`draft: true` legal text, unsourced childcare rules, a payment rail that is not
built. CI fails for any country marked `launch: true` with a blocker. India
today is blocked on all of these.

## Countries

| | Canada (CA) | India (IN) |
| --- | --- | --- |
| Status | Live | Draft, `FEATURE_JURISDICTION_IN` off |
| Contracting entity | 10037493 Manitoba Ltd. (operating as KidEase) | `TODO_OWNER` (no Indian entity/partner yet) |
| Governing law | Manitoba and Canada; consumers keep their province's protection | India; courts to be confirmed by counsel |
| Legal pages | `/terms`, `/privacy`, `/cookies` (+ `/fr`) | `/legal/in/terms`, `/legal/in/privacy`, `/legal/in/grievance` |
| Languages | EN, FR | EN, HI (draft translation); others fall back to EN |
| Privacy law | PIPEDA; Quebec Law 25 | DPDP Act 2023 + DPDP Rules 2025 |
| Officer | Privacy Officer: Kyle Lernout, privacy@kidease.ca | Grievance Officer (IT Rules 2021 r. 3(2)): `TODO_OWNER`; ack 24 h, resolve 15 days |
| Breach notice | OPC + affected people when real risk of significant harm; CAI in Quebec | Users + Data Protection Board without delay; detailed report within 72 h |
| Data storage | Canada and the United States | United States (DPDP s. 16) |
| Currency | CAD | INR |
| Payments | Stripe Connect (live) | Razorpay — not built, unavailable |
| Marketing consent | CASL express consent | DPDP consent per purpose; TCCCPR for SMS to confirm |
| Childcare rules | Provincial registries (`province-registry.ts`) | Placeholder: national crèche guidelines + state rules (not sourced) |
| Subsidy badges | $10/day, CWELCC, Quebec reduced | None |
| Subdivisions | 13 provinces and territories | 36 states and union territories (ISO 3166-2:IN) |
| App stores | Coming soon | Not listed |

## Add a country — checklist

1. **Registry** — add the code to `COUNTRY_CODES` (`types.ts`) and an entry in
   `registry.ts` with `flag` (new `FEATURE_JURISDICTION_<CC>`, default off),
   `launch: false`, `draft: true`. Use `TODO_OWNER` for every owner fact you do
   not have. Never guess a name, address, phone or legal citation.
2. **Flag** — add `FEATURE_JURISDICTION_<CC>` to `flags.ts` (keys, defaults,
   catalog), `features.ts`, `admin-feature-registry.ts`, `.env.example`,
   `docs/flags.md`, and bump the counts in `admin-feature-controls.test.mjs` and
   `labs.test.mjs`. Teach `availableCountries()` the new flag.
3. **Legal pack** — `packs/<cc>.ts`: terms, privacy notice, cookies (or fold
   into privacy), any local complaint page; every UI string in `PackUi`. Write
   it fresh: import nothing from another country's pack. Add the pack to
   `COUNTRY_PACKS` and markers to the separation test.
4. **Officers** — the local privacy / grievance / DPO contact the law requires,
   with response times from the rule.
5. **Consent model** — children's age, consent mechanism, analytics, tracking
   and ad rules (`childData`). Check `childDataPolicy()` output in a test.
6. **Breach rule, data residency, transfer note.**
7. **Payments** — processor and `available`. Not built = `false`; checkout
   stays hidden.
8. **Currency** — ISO 4217 code. No exchange rate is ever hard-coded.
9. **Marketing and messaging** — consent regime, footer line, SMS rules.
10. **Childcare regulation** — national and state/province sources. Unsourced
    = `sourced: false` (blocks launch) and no invented registry links.
11. **Subdivisions** — ISO 3166-2 codes and geo-header aliases.
12. **Languages** — `legalLocales` and the fallback note.
13. **Store availability** — App Store / Google Play listing per country.
14. **Domains** — any country domain for the domain fallback.
15. **Counsel review** — local counsel signs off; set `draft: false`.
16. **Launch** — fill every `TODO_OWNER`, then set `launch: true`. CI fails if
    anything is still blocking.

## Not done yet (next steps)

- Sign-up "Country of residence" field, Account setting, and the globe
  (Language + Currency) picker. Migration 0241 adds the columns; nothing reads
  them yet. Migration is additive and not applied.
- Pass the listing's country into `listingSubsidy`, `trackProductEvent`,
  `sessionReplayEnabled` and checkout once `daycares.country` is applied.
- Show `crossBorderBooking()` at checkout and the country chip on search once
  a second market has listings.
- Point the site footer's Terms/Privacy links at the user's country when more
  than one country is on.
- Sitemap and city hubs: add `scopeToMarket` when the first non-Canadian
  listing exists.
