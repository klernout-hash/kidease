# use-my-location: main vs claude/use-my-location

BEFORE (left): main 8007b28  
AFTER (right): claude/use-my-location c33d231

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 24 | 4.3 s | 5.2 s |
| guest | 21 | 4.4 s | 5.3 s |
| parent | 2 | 4.3 s | 4.5 s |
| daycare | 1 | 4.0 s | 5.0 s |

AFTER more than 1 s slower than BEFORE: 8

- guest `/` (home-closed) 1512 light: 3.6 s → 4.9 s
- guest `/` (home-denied) 440 light: 3.7 s → 5.3 s
- guest `/` (home-denied) 1512 light: 3.1 s → 5.3 s
- guest `/` (home-change) 1512 light: 3.1 s → 4.6 s
- guest `/fr` (home-fr) 1512 light: 3.7 s → 5.0 s
- parent `/` (home-parent) 440 light: 3.4 s → 4.5 s
- daycare `/` (home-daycare) 1512 light: 4.0 s → 5.0 s
- guest `/` (home-touch) 1180 light: 3.3 s → 4.5 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home) | 834 | light | [view](guest__home__834-light.jpg) | 200 / 200 | 6.8 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 440 | light | [view](guest__home__440-light.jpg) | 200 / 200 | 6.4 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 1512 | light | [view](guest__home__1512-light.jpg) | 200 / 200 | 6.8 s / 7.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-top) | 440 | light | [view](guest__home-top__440-light.jpg) | 200 / 200 | 5.5 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-top) | 375 | light | [view](guest__home-top__375-light.jpg) | 200 / 200 | 5.4 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-top) | 834 | light | [view](guest__home-top__834-light.jpg) | 200 / 200 | 5.5 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-top) | 1024 | light | [view](guest__home-top__1024-light.jpg) | 200 / 200 | 5.2 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-top) | 1512 | light | [view](guest__home-top__1512-light.jpg) | 200 / 200 | 5.8 s / 5.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-closed) | 440 | light | [view](guest__home-closed__440-light.jpg) | 200 / 200 | 5.7 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='place-prompt-close']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-closed) | 1512 | light | [view](guest__home-closed__1512-light.jpg) | 200 / 200 | 3.6 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='place-prompt-close']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-denied) | 440 | light | [view](guest__home-denied__440-light.jpg) | 200 / 200 | 3.7 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='place-prompt-use']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-denied) | 1512 | light | [view](guest__home-denied__1512-light.jpg) | 200 / 200 | 3.1 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='place-prompt-use']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-choose) | 440 | light | [view](guest__home-choose__440-light.jpg) | 200 / 200 | 3.7 s / 3.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='place-prompt-choose']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-choose) | 1512 | light | [view](guest__home-choose__1512-light.jpg) | 200 / 200 | 4.0 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='place-prompt-choose']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-change) | 1512 | light | [view](guest__home-change__1512-light.jpg) | 200 / 200 | 3.1 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='place-change']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/fr` (home-fr) | 440 | light | [view](guest__home-fr__440-light.jpg) | 200 / 200 | 3.6 s / 3.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Profil |  |
| guest | `/fr` (home-fr) | 1512 | light | [view](guest__home-fr__1512-light.jpg) | 200 / 200 | 3.7 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/` (home-parent) | 440 | light | [view](parent__home-parent__440-light.jpg) | 200 / 200 | 3.4 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent) | 1512 | light | [view](parent__home-parent__1512-light.jpg) | 200 / 200 | 4.3 s / 3.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| daycare | `/` (home-daycare) | 1512 | light | [view](daycare__home-daycare__1512-light.jpg) | 200 / 200 | 4.0 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| guest | `/search` (search) | 440 | light | [view](guest__search__440-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 4.8 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search` (search) | 1512 | light | [view](guest__search__1512-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 4.4 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg` (search-typed) | 440 | light | [view](guest__search-typed__440-light.jpg) | 200 / 200 | 3.7 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-touch) | 1180 | light | [view](guest__home-touch__1180-light.jpg) | 200 / 200 | 3.3 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |

## Overflow detail


## Console errors and failed requests

