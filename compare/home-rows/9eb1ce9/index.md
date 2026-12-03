# home-rows: main vs claude/home-rows-ten

BEFORE (left): main 9cd18b6  
AFTER (right): claude/home-rows-ten 9eb1ce9

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 27 | 4.3 s | 4.5 s |
| guest | 24 | 4.2 s | 4.2 s |
| parent | 3 | 4.6 s | 4.7 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home) | 768 | light | [view](guest__home__768-light.jpg) | 200 / 200 | 5.9 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 375 | light | [view](guest__home__375-light.jpg) | 200 / 200 | 7.0 s / 5.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 440 | light | [view](guest__home__440-light.jpg) | 200 / 200 | 7.2 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 834 | light | [view](guest__home__834-light.jpg) | 200 / 200 | 5.0 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home) | 1024 | light | [view](guest__home__1024-light.jpg) | 200 / 200 | 5.2 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home) | 1280 | light | [view](guest__home__1280-light.jpg) | 200 / 200 | 5.1 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home) | 1512 | light | [view](guest__home__1512-light.jpg) | 200 / 200 | 4.7 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home) | 1920 | light | [view](guest__home__1920-light.jpg) | 200 / 200 | 4.7 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/fr` (home-fr) | 440 | light | [view](guest__home-fr__440-light.jpg) | 200 / 200 | 4.8 s / 4.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Profil |  |
| guest | `/fr` (home-fr) | 1512 | light | [view](guest__home-fr__1512-light.jpg) | 200 / 200 | 4.4 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/` (home-parent) | 440 | light | [view](parent__home-parent__440-light.jpg) | 200 / 200 | 4.6 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent) | 834 | light | [view](parent__home-parent__834-light.jpg) | 200 / 200 | 4.8 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent) | 1512 | light | [view](parent__home-parent__1512-light.jpg) | 200 / 200 | 4.3 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| guest | `/` (home-returning) | 440 | light | [view](guest__home-returning__440-light.jpg) | 200 / 200 | 4.2 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-returning) | 1512 | light | [view](guest__home-returning__1512-light.jpg) | 200 / 200 | 4.8 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke=\"app-tab\"][data-nav=\"explore\"]"}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke=\"app-tab\"][data-nav=\"explore\"]"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/search` (home-recent) | 440 | light | [view](guest__home-recent__440-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 3.7 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke=\"app-tab\"][data-nav=\"explore\"]"}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke=\"app-tab\"][data-nav=\"explore\"]"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-touch) | 1024 | light | [view](guest__home-touch__1024-light.jpg) | 200 / 200 | 3.1 s / 3.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-touch) | 1180 | light | [view](guest__home-touch__1180-light.jpg) | 200 / 200 | 3.1 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search` (home-recent) | 1512 | light | [view](guest__home-recent__1512-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 2.5 s / 2.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke=\"app-tab\"][data-nav=\"explore\"]"}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke=\"app-tab\"][data-nav=\"explore\"]"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (home-rows-2) | 440 | light | [view](guest__home-rows-2__440-light.jpg) | 200 / 200 | 2.9 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-rows-2) | 1512 | light | [view](guest__home-rows-2__1512-light.jpg) | 200 / 200 | 2.7 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-rows-3) | 440 | light | [view](guest__home-rows-3__440-light.jpg) | 200 / 200 | 3.6 s / 3.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-rows-3) | 1512 | light | [view](guest__home-rows-3__1512-light.jpg) | 200 / 200 | 3.4 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-rows-4) | 440 | light | [view](guest__home-rows-4__440-light.jpg) | 200 / 200 | 2.7 s / 2.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-rows-4) | 1512 | light | [view](guest__home-rows-4__1512-light.jpg) | 200 / 200 | 3.4 s / 3.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-rows-5) | 440 | light | [view](guest__home-rows-5__440-light.jpg) | 200 / 200 | 3.4 s / 3.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-rows-5) | 1512 | light | [view](guest__home-rows-5__1512-light.jpg) | 200 / 200 | 2.7 s / 3.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |

## Overflow detail


## Console errors and failed requests

