# website-home: main vs claude/website-home-airbnb

BEFORE (left): main 618cf16  
AFTER (right): claude/website-home-airbnb 005fc4c

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 36 | 4.2 s | 4.9 s |
| guest | 31 | 4.4 s | 5.0 s |
| parent | 5 | 4.0 s | 4.7 s |

AFTER more than 1 s slower than BEFORE: 8

- guest `/fr` (home-fr) 1512 light: 3.6 s → 4.6 s
- parent `/` (home-parent) 440 light: 2.9 s → 4.6 s
- guest `/help` (help-bottom) 1512 light: 2.3 s → 3.5 s
- guest `/claim` (claim-bottom) 1512 light: 3.0 s → 4.0 s
- guest `/search` (search) 1512 light: 4.2 s → 7.7 s
- parent `/parent` (parent-desk) 1512 light: 6.1 s → 8.7 s
- guest `/daycare/e2e-qa-centre` (listing) 440 light: 4.2 s → 5.4 s
- guest `/` (home-lower-1) 1512 light: 3.7 s → 5.4 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home) | 834 | light | [view](guest__home__834-light.jpg) | 200 / 200 | 6.7 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 440 | light | [view](guest__home__440-light.jpg) | 200 / 200 | 6.5 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 1280 | light | [view](guest__home__1280-light.jpg) | 200 / 200 | 6.5 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home) | 1512 | light | [view](guest__home__1512-light.jpg) | 200 / 200 | 5.9 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home) | 1920 | light | [view](guest__home__1920-light.jpg) | 200 / 200 | 5.3 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-top) | 1024 | light | [view](guest__home-top__1024-light.jpg) | 200 / 200 | 5.7 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-top) | 1512 | light | [view](guest__home-top__1512-light.jpg) | 200 / 200 | 5.1 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-scrolled) | 440 | light | [view](guest__home-scrolled__440-light.jpg) | 200 / 200 | 5.5 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-scrolled) | 834 | light | [view](guest__home-scrolled__834-light.jpg) | 200 / 200 | 5.2 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-scrolled) | 1024 | light | [view](guest__home-scrolled__1024-light.jpg) | 200 / 200 | 4.0 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-scrolled) | 1280 | light | [view](guest__home-scrolled__1280-light.jpg) | 200 / 200 | 4.7 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-scrolled) | 1512 | light | [view](guest__home-scrolled__1512-light.jpg) | 200 / 200 | 4.9 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-bottom) | 440 | light | [view](guest__home-bottom__440-light.jpg) | 200 / 200 | 4.4 s / 3.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-scrolled-open) | 440 | light | [view](guest__home-scrolled-open__440-light.jpg) | 200 / 200 | 4.6 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='msv2-follow-pill']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-bottom) | 1512 | light | [view](guest__home-bottom__1512-light.jpg) | 200 / 200 | 4.9 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-scrolled-open) | 1512 | light | [view](guest__home-scrolled-open__1512-light.jpg) | 200 / 200 | 3.4 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='msv2-follow-pill']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/fr` (home-fr) | 1512 | light | [view](guest__home-fr__1512-light.jpg) | 200 / 200 | 3.6 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/fr` (home-fr-scrolled) | 1280 | light | [view](guest__home-fr-scrolled__1280-light.jpg) | 200 / 200 | 3.4 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/` (home-parent) | 440 | light | [view](parent__home-parent__440-light.jpg) | 200 / 200 | 2.9 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent) | 1512 | light | [view](parent__home-parent__1512-light.jpg) | 200 / 200 | 4.0 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent-scrolled) | 440 | light | [view](parent__home-parent-scrolled__440-light.jpg) | 200 / 200 | 4.2 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent-scrolled) | 1512 | light | [view](parent__home-parent-scrolled__1512-light.jpg) | 200 / 200 | 3.2 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| guest | `/help` (help-bottom) | 440 | light | [view](guest__help-bottom__440-light.jpg) | 200 / 200 | 2.8 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-touch-scrolled) | 1180 | light | [view](guest__home-touch-scrolled__1180-light.jpg) | 200 / 200 | 3.6 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/help` (help-bottom) | 1512 | light | [view](guest__help-bottom__1512-light.jpg) | 200 / 200 | 2.3 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/for-daycares` (for-daycares) | 1512 | light | [view](guest__for-daycares__1512-light.jpg) | 200 → /claim / 200 → /claim | 3.5 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/claim` (claim-bottom) | 1512 | light | [view](guest__claim-bottom__1512-light.jpg) | 200 / 200 | 3.0 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search` (search) | 1512 | light | [view](guest__search__1512-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 4.2 s / 7.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/parent` (parent-desk) | 1512 | light | [view](parent__parent-desk__1512-light.jpg) | 200 / 200 | 6.1 s / 8.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile |  |
| guest | `/daycare/e2e-qa-centre` (listing-bottom) | 1512 | light | [view](guest__listing-bottom__1512-light.jpg) | 200 / 200 | 6.7 s / 7.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 440 | light | [view](guest__listing__440-light.jpg) | 200 / 200 | 4.2 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-lower-1) | 1512 | light | [view](guest__home-lower-1__1512-light.jpg) | 200 / 200 | 3.7 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-lower-2) | 1512 | light | [view](guest__home-lower-2__1512-light.jpg) | 200 / 200 | 4.4 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-lower-3) | 1512 | light | [view](guest__home-lower-3__1512-light.jpg) | 200 / 200 | 4.2 s / 3.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-lower-1280) | 1280 | light | [view](guest__home-lower-1280__1280-light.jpg) | 200 / 200 | 3.7 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/fr` (home-fr-lower) | 1512 | light | [view](guest__home-fr-lower__1512-light.jpg) | 200 / 200 | 3.7 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |

## Overflow detail


## Console errors and failed requests

