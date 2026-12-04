# search3: main vs claude/website-search-3-fields

BEFORE (left): main 62684f4  
AFTER (right): claude/website-search-3-fields 4a2d4f2

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 17 | 3.6 s | 4.3 s |
| guest | 17 | 3.6 s | 4.3 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home-top) | 1512 | light | [view](guest__home-top__1512-light.jpg) | 200 / 200 | 7.0 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-top) | 440 | light | [view](guest__home-top__440-light.jpg) | 200 / 200 | 7.2 s / 6.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (home-top) | 1280 | light | [view](guest__home-top__1280-light.jpg) | 200 / 200 | 6.6 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-top) | 1920 | light | [view](guest__home-top__1920-light.jpg) | 200 / 200 | 4.6 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (open-where) | 1280 | light | [view](guest__open-where__1280-light.jpg) | 200 / 200 | 4.9 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-where']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-where) | 1512 | light | [view](guest__open-where__1512-light.jpg) | 200 / 200 | 5.0 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-where']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-where) | 1920 | light | [view](guest__open-where__1920-light.jpg) | 200 / 200 | 2.8 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-where']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-who) | 1280 | light | [view](guest__open-who__1280-light.jpg) | 200 / 200 | 3.5 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-who']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-who) | 1512 | light | [view](guest__open-who__1512-light.jpg) | 200 / 200 | 3.6 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-who']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-who) | 1920 | light | [view](guest__open-who__1920-light.jpg) | 200 / 200 | 2.8 s / 3.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-who']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-when) | 1280 | light | [view](guest__open-when__1280-light.jpg) | 200 / 200 | 3.5 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-when']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-when) | 1512 | light | [view](guest__open-when__1512-light.jpg) | 200 / 200 | 3.5 s / 4.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-when']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (open-when) | 1920 | light | [view](guest__open-when__1920-light.jpg) | 200 / 200 | 2.8 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='srch3-when']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/` (scrolled) | 440 | light | [view](guest__scrolled__440-light.jpg) | 200 / 200 | 3.6 s / 3.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/` (scrolled) | 1280 | light | [view](guest__scrolled__1280-light.jpg) | 200 / 200 | 3.7 s / 3.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (scrolled) | 1512 | light | [view](guest__scrolled__1512-light.jpg) | 200 / 200 | 3.0 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/` (home-full) | 1280 | light | [view](guest__home-full__1280-light.jpg) | 200 / 200 | 2.8 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |

## Overflow detail


## Console errors and failed requests

