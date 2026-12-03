# daycare-guest-view: main vs claude/daycare-guest-view

BEFORE (left): main 9cd18b6  
AFTER (right): claude/daycare-guest-view 0bba183

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 6 | 6.6 s | 7.3 s |
| daycare | 6 | 6.6 s | 7.3 s |

AFTER more than 1 s slower than BEFORE: 3

- daycare `/menu` (guest-listing) 390 light: 3.0 s → 9.1 s
- daycare `/menu` (back-to-daycare) 390 light: 4.2 s → 7.3 s
- daycare `/provider?desk=listings` (listings-desk) 1512 light: 6.3 s → 8.9 s

Skeleton still on screen at capture: BEFORE 0, AFTER 1

- AFTER daycare `/menu` (guest-listing) 390 light (5 skeletons)

## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/menu` (menu) | 390 | light | [view](daycare__menu__390-light.jpg) | 200 / 200 | 6.8 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/menu` (guest-home) | 390 | light | [view](daycare__guest-home__390-light.jpg) | 200 / 200 | 6.6 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/menu` (guest-home) | 1512 | light | [view](daycare__guest-home__1512-light.jpg) | 200 / 200 | 6.7 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/menu` (guest-listing) | 390 | light | [view](daycare__guest-listing__390-light.jpg) | 200 / 200 | 3.0 s / 9.1 s | 0 / 5 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/menu` (back-to-daycare) | 390 | light | [view](daycare__back-to-daycare__390-light.jpg) | 200 / 200 | 4.2 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded.; before: {"click":"[data-ke='daycare-guest-view-exit']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/provider?desk=listings` (listings-desk) | 1512 | light | [view](daycare__listings-desk__1512-light.jpg) | 200 / 200 | 6.3 s / 8.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='host-view-fab']","optional":true}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='host-view-fab']","optional":true}: locator.click: Timeout 6000ms exceeded. |

## Overflow detail


## Console errors and failed requests

