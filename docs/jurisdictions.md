# Markets (countries)

KidEase is one app. A market is a country KidEase serves. Canada is live.
India is a closed draft behind `FEATURE_JURISDICTION_IN` (default **off**).

So far this is the registry, the rules and the server guard. There is no page,
no route, no database change and no legal text. With India off the guard
returns at its first line, so nothing changes for Canada.

Code: `src/lib/jurisdictions/` and `src/lib/server/market-guard.server.ts`.
Tests: `scripts/jurisdictions.test.mjs`, `scripts/jurisdictions-guard.test.mjs`.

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

Row keys: `market_pause:IN:signUp`, `market_pause:IN:tourRequests`. The stored
rows and the admin control come in a later change.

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

No account can hold another market yet. `storedAccountMarket()` returns "none"
until India's own tables exist, so with India on in staging every account is
still a Canadian account. The refusal of an India account is tested with a
stand-in store.

## Not in this change

- Any page or route (`/in`), sign-up step, or language pack wiring.
- Database tables for account markets, India centres, tour requests, provider
  verification or pause rows.
- India's own server functions. They will name their surface (`"IN"`) and
  their action, and call the same guard.
- Legal pages. Counsel supplies that text.

## Add a market

1. Add the code to `COUNTRY_CODES` and an entry in `registry.ts`. Start with
   every capability off, `launch.kind: "gated"`, and `TODO_OWNER` for every
   owner fact and notice.
2. Add its switch to `MarketSwitchKey`, `flags.ts` (default off),
   `admin-feature-registry.ts`, `.env.example` and `docs/flags.md`.
3. Extend `scripts/jurisdictions.test.mjs`: off by default, city bounds,
   capabilities, pause, and the Canada regression.
