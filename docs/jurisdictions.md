# Markets (countries)

KidEase is one app. A market is a country KidEase serves. Canada is live.
India is a closed draft behind `FEATURE_JURISDICTION_IN` (default **off**).

So far this is the registry, the rules, the server guard, India's own tables,
its words and three screens under `/in`. There is no legal text. With India off the guard
returns at its first line, so nothing changes for Canada.

Code: `src/lib/jurisdictions/`, `src/lib/india/`,
`src/lib/server/market-guard.server.ts`, `src/lib/server/india-store.ts`.
Tests: `scripts/jurisdictions.test.mjs`, `scripts/jurisdictions-guard.test.mjs`,
`scripts/india-rules.test.mjs`, `scripts/india-tables.test.mjs`.

## One registry

`registry.ts` is the single place that says, for each country:

| Field                    | Canada                                                     | India                                                           |
| ------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------- |
| Switch                   | Always on                                                  | `FEATURE_JURISDICTION_IN`                                       |
| States                   | 13 provinces and territories (from `province-registry.ts`) | Only states that hold a candidate city                          |
| Service area             | Open                                                       | One pilot city                                                  |
| Languages                | The app's own language system, unchanged                   | `en-IN` (default) and `kn-IN`                                   |
| Currency, time, phone    | CAD, per listing, +1                                       | INR, Asia/Kolkata, +91                                          |
| Features                 | All, as today                                              | Browse listings, sign up, ask for a tour, centre reply, support |
| Notice pages             | Existing pages                                             | `TODO_OWNER`                                                    |
| Provider evidence source | Province registry                                          | `TODO_OWNER`                                                    |
| Launch                   | Live                                                       | Gated                                                           |

`TODO_OWNER` marks a fact only Kyle or counsel can supply. It is never shown
to a visitor and it blocks launch.

## Three separate decisions

| Decision                | Decided by                                                     | Function                                       |
| ----------------------- | -------------------------------------------------------------- | ---------------------------------------------- |
| Store country           | The person's Apple or Google account. Controls downloads only. | An input to `suggestMarket()` and nothing else |
| Service market and city | The account's stored market, or a choice an adult confirmed    | `resolveServiceMarket()`                       |
| Language                | The person's preference, within what the market offers         | `resolveLanguage()`                            |

Rules:

- Location (IP country, GPS, device region, store country) can only **suggest**
  a market on first launch. `suggestMarket()` returns a hint. Only
  `confirmMarketChoice()` with an adult's confirmation makes a choice.
- `resolveServiceMarket()` has no location input. A URL value, cookie, header
  or device setting cannot pick a market, change a permission or turn a
  feature on. There is no IP redirect.
- An account's market does not move when someone travels. Only an admin can
  move it, with a written reason (`canChangeAccountMarket()`). An account with
  no market on file is a Canadian account.
- Unknown, switched-off or mismatched answers are `unavailable`. India pages
  never fall back to Canadian listings.
- A signed-in account on the other market's pages gets `wrong-market`.

`surface` is the part of the site being served. It is a constant in the route
file (`"CA"` for every page today, `"IN"` under `/in` later). It is not read
from the request.

## The India switch

`switch.ts` answers "is this market on?". India is on only when all of these hold:

1. `FEATURE_JURISDICTION_IN=1` is set in the deployment's env.
2. No remote flag value and no admin kill switch says off. A remote value can
   turn India **off**. It can never turn it on.
3. On Vercel Production, the launch gate has no blockers.

Do not read this flag with `evaluateFeatureFlag()`. That reader lets a remote
value turn a flag on. Use `marketOn()` or `availableMarkets()`.

## Pilot city

India serves exactly one city. `INDIA_PILOT_CITY` picks it from the candidate
list in `registry.ts`. Unset means `bengaluru`. A value that is not a candidate
closes India; it does not fall back to another city. Any other city is
`city-not-served`, with the supported city list to show instead.

## Feature switches

`marketAllows({ market, capability, available, pause })` is the question every
server action for a gated market asks first. The answer is no unless the
registry says yes.

Off for India: payments, payouts, subscriptions, child profiles, child
records, photos, health data, live feeds, subsidies, government features,
free-text messaging, reviews and the waitlist. Each needs its own approval
before its value changes.

## Pause

`pause.ts` stops new India sign-ups or tour requests without a deploy.

- Support is not pausable. Reading listings and a centre's reply to a request
  it already has also keep working.
- Canada is never paused by this control, and is not affected when India's
  pause state cannot be read.
- A gated market is closed until told otherwise. A flow is open only when its
  row says `open`. A missing row, an unreadable store or an odd value means
  paused.

Row keys: `market_pause:IN:signUp`, `market_pause:IN:tourRequests`. The rows
live in `market_controls` (migration 0244). The admin control that writes them
comes in a later change.

## Launch gate

`launchBlockers(market)` lists what still stops a gated market:

- owner facts: contracting entity, support contact, complaints contact, urgent
  safety contact;
- notice pages: terms, privacy, support, complaints, urgent safety;
- the provider evidence source;
- the five sign-offs on the launch sheet: operating model and brand; provider
  and safety readiness; privacy and market isolation; app store and core flow;
  Canada regression and rollback;
- a pilot city setting that names a known city.

Payments are not a blocker. The pilot has no checkout on purpose.

## Server guard

`guard.ts` holds one function, `guardMarketRequest()`. It answers "may this
request go ahead?" from facts the server holds: the surface (a constant in the
calling code), the account's market on file, a choice an adult confirmed, the
action, and the pause state. It asks `resolveServiceMarket()`, then
`marketAllows()`, then one more rule: on a gated market a tour request or a
centre's reply needs a market an adult confirmed. A guest who is only looking
can read listings and nothing else.

| Answer                                                        | Status |
| ------------------------------------------------------------- | ------ |
| Market unknown or switched off; city not served               | 404    |
| The other market's account; action off; market not confirmed  | 403    |
| Flow paused                                                   | 503    |

`src/lib/server/market-guard.server.ts` applies it in two places:

- `enforceAccountMarket(userId)` runs inside `authMiddleware`, so every
  existing private server function is a Canadian function. An account that
  belongs to another market stops there, before any Canadian record is read.
- `blockOtherMarketOnPrivateHttp()` does the same for the private HTTP APIs
  that are not server functions (documents, invoices, admin). It runs in
  `marketHttpIsolation` in `src/start.ts`, after the government check.

Both ask the switch first. While no gated market's env switch is on, that is
one env read (`gatedEnvSwitchOn()`): no remote flag value, no session read, no
query, no refusal. That is every deployment today.

Nothing in the guard reads the URL, a cookie, a header, the IP country or a
device setting. The caller's own sign-in code step (`secondFactorMiddleware`)
belongs to no market and is not guarded.

The market on file is a row in `account_markets`. No row means a Canadian
account, which is every account today. `storedAccountMarket()` reads it, and
only once another market is on.

## India's own tables

Migration `0244_india_pilot_tables.sql` adds six tables and changes nothing
else. It is applied by hand before the code that reads it deploys. The undo is
`migrations/down/0244_india_pilot_tables.sql`.

| Table               | Holds                                                              |
| ------------------- | ------------------------------------------------------------------ |
| `account_markets`   | The market on file for an account. Written once.                   |
| `market_controls`   | The pause rows. No row means paused.                               |
| `in_centres`        | One row per centre branch, with its verification record.           |
| `in_centre_members` | Who may answer for a centre.                                       |
| `in_tour_requests`  | An adult's contact details, the centre, a date and a time of day.  |
| `in_tour_replies`   | Confirm, decline, or another date and time of day.                 |

Why separate tables: a Canadian query cannot return an India row and an India
query cannot return a Canadian row, because they share no table. No India
table has a foreign key to a Canadian table. An India centre is not a
`daycares` row, so Canadian search, the sitemap, city hubs, counts and the
government desk never see it.

Rules the tests hold in place:

- Only `src/lib/server/india-store.ts` names these tables, and it names no
  other table.
- A parent reads only their own requests. A centre reads only requests sent to
  a centre it is a member of. There is no read by id alone.
- A centre is listed only while it is active, has a complete verification
  record that has not expired, and is in the served city. A centre cannot be
  set active without that record; the database refuses it.
- `is_synthetic` marks fake staging data. A fake centre is never listed in
  production, and a request to one is marked fake too.
- There is no column for a child's name, age or birth date, no note, no
  message text and no money. A request or reply that carries a field the pilot
  does not collect is refused (`parseTourRequest()`, `parseTourReply()` in
  `src/lib/india/tour-rules.ts`).
- `deleteIndiaAccountData()` removes one account's requests, memberships and
  market. It is not yet called from account deletion; that wiring comes with
  the India screens and must be in before any real person signs up.

The phone rule is "+91 and ten digits" and the PIN rule is "six digits". Both
are format checks for the pilot form, not a statement of Indian numbering
rules.

## Language on the India screens

India shows Indian English (`en-IN`, the default) and Kannada (`kn-IN`). The
words are in `src/lib/india/copy.ts`, about 80 short lines per language, and
`src/lib/india/format.ts` shows dates ("Thu, 10 December 2026" in English;
Kannada uses the platform's standard Kannada pattern), phone numbers
(`+91 98765 43210`), city names and the fixed choices.

- This is separate from the Canadian language system. `copy-en.ts`,
  `copy-fr.ts` and the eight packs in `src/lib/i18n` are untouched, and Kannada
  is still a pending language on the Canadian site.
- `indiaLanguage(preference)` picks the words. A language India does not offer
  (French, Hindi) reads Indian English. Language never picks the market.
- The Kannada text was written by the engineering assistant and has not been
  reviewed by a native speaker. The playbook makes native-language review a
  launch requirement. Do not show it to the public before that review.
- No line is legal text, and no line promises SMS, push, chat, payment or
  anything else that is off. The link labels (Terms, Privacy, Help,
  Complaints, Urgent safety concern) are labels only; the pages are the
  owner's and counsel's to write.
- Hindi and other languages come later, by city demand, as the playbook says.

## India screens

Three routes, all the normal 404 while the India switch is closed:

| Path                    | Screen                                                          |
| ----------------------- | --------------------------------------------------------------- |
| `/in`                   | Verified centres in the pilot city. Open to guests.             |
| `/in/centres/:centreId` | One centre and the adult tour request form.                     |
| `/in/tours`             | A parent's own requests, and a centre's requests and replies.   |

- Server functions are in `src/lib/server/india.ts`. Each one asks the guard
  first with surface `"IN"` and its own action. With India off the answer is
  "not found" before any session or database read.
- They do not use `authMiddleware`. That is the Canadian surface and refuses
  an India account. A Canadian account on an India page is told it belongs to
  Canada; an India account on a Canadian private function or API is refused.
- Screens are in `src/components/india-screens.tsx`. They use India's words
  only, their own plain header, and no Canadian menu, search or link (except
  "Go to KidEase Canada" and sign-in). `?hl=kn` picks Kannada. It picks words
  only.
- The pilot is invitation-only. A guest can read the list. A tour request
  needs a signed-in India account, and the adult box ticked on every request.
  There is no India sign-up, no OTP, no SMS and no push.
- On an India screen the root document does not mount the Canadian boots
  (analytics, cookie banner, push registration, live chat, call listeners).
  They stay off there until counsel has signed the India data map. The check
  is `indiaScreenShown()`: true only when an India route matched and its
  loader succeeded, so every Canadian page, and the 404 at `/in` while India
  is off, is drawn exactly as before.
- Fake data: `/api/e2e-seed` (loopback only, never on a deployment) can make a
  fake India parent or centre owner and two centres marked `is_synthetic`.
  `scripts/india-two-market.browser.mjs` uses it to prove both sides of a tour
  request and that the two markets stay apart. CI runs it in one e2e shard and
  keeps screenshots at 390 and 1280 wide.

Request-level block on private HTTP APIs (checked Dec 2 2026). The first browser
proof called `/api/family-documents` with Playwright's `context.request`, saw
the endpoint answer, and recorded that as a gap. It was not one: those requests
did not carry the session, so the block had nobody to refuse. `scripts/cross-desk-reload.mjs`
now calls `/api/referrals` from inside each person's own page on the built
preview server: a signed-out visitor gets 401, a parent gets 200, and a
government account gets 403 "Not authorized" from `govHttpIsolation` before the
endpoint runs. The government block is proven. The market block
(`marketHttpIsolation`) sits behind it in the same list and has not yet been
proven the same way with India switched on: the India browser proof should make
its private-API call from inside the page (`page.evaluate` + `fetch`), not with
`context.request`. Until then, rely on the server-function refusal (proven) and
each endpoint's own sign-in and ownership checks.

Still open before any real person uses these screens: a way in for invited
accounts that does not pass through the Canadian sign-in pages, account
deletion calling `deleteIndiaAccountData()`, the notice and support pages, and
native review of the Kannada.

## Not in this change

- India sign-up. Pilot accounts are invited.
- The admin control that writes a pause row, and the staging panel.
- Legal pages. Counsel supplies that text.

## Add a market

1. Add the code to `COUNTRY_CODES` and an entry in `registry.ts`. Start with
   every capability off, `launch.kind: "gated"`, and `TODO_OWNER` for every
   owner fact and notice.
2. Add its switch to `MarketSwitchKey`, `flags.ts` (default off),
   `admin-feature-registry.ts`, `.env.example` and `docs/flags.md`.
3. Extend `scripts/jurisdictions.test.mjs`: off by default, city bounds,
   capabilities, pause, and the Canada regression.
