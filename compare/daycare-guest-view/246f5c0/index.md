# daycare-guest-view: main vs claude/daycare-guest-view

BEFORE (left): main 57ec0c1  
AFTER (right): claude/daycare-guest-view 246f5c0

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 6 | 4.7 s | 4.9 s |
| daycare | 6 | 4.7 s | 4.9 s |

AFTER more than 1 s slower than BEFORE: 3

- daycare `/menu` (guest-listing) 390 light: 2.2 s → 4.9 s
- daycare `/menu` (back-to-daycare) 390 light: 3.4 s → 4.7 s
- daycare `/provider?desk=listings` (listings-desk) 1512 light: 4.7 s → 5.7 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/menu` (menu) | 390 | light | [view](daycare__menu__390-light.jpg) | 200 / 200 | 4.7 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/menu` (guest-home) | 1512 | light | [view](daycare__guest-home__1512-light.jpg) | 200 / 200 | 4.8 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/menu` (guest-home) | 390 | light | [view](daycare__guest-home__390-light.jpg) | 200 / 200 | 4.7 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/menu` (guest-listing) | 390 | light | [view](daycare__guest-listing__390-light.jpg) | 200 / 200 | 2.2 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/menu` (back-to-daycare) | 390 | light | [view](daycare__back-to-daycare__390-light.jpg) | 200 / 200 | 3.4 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='menu-see-as-parent']","optional":true}: locator.click: Timeout 6000ms exceeded.; before: {"click":"[data-ke='daycare-guest-view-exit']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/provider?desk=listings` (listings-desk) | 1512 | light | [view](daycare__listings-desk__1512-light.jpg) | 200 / 200 | 4.7 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='host-view-fab']","optional":true}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='host-view-fab']","optional":true}: locator.click: Timeout 6000ms exceeded. |

## Overflow detail


## Console errors and failed requests

