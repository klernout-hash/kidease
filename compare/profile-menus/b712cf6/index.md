# profile-menus: main vs claude/profile-menus-airbnb

BEFORE (left): main 4f81cbe  
AFTER (right): claude/profile-menus-airbnb b712cf6

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 8 | 4.4 s | 4.7 s |
| guest | 2 | 5.8 s | 6.3 s |
| parent | 3 | 5.0 s | 4.9 s |
| daycare | 3 | 3.7 s | 4.6 s |

AFTER more than 1 s slower than BEFORE: 1

- daycare `/menu` (daycare-menu) 440 light: 3.5 s → 4.7 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/menu` (visitor-profile) | 440 | light | [view](guest__visitor-profile__440-light.jpg) | 200 / 200 | 4.4 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| parent | `/menu` (parent-profile) | 440 | light | [view](parent__parent-profile__440-light.jpg) | 200 / 200 | 5.0 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile |  |
| parent | `/fr/menu` (parent-profile-fr) | 440 | light | [view](parent__parent-profile-fr__440-light.jpg) | 200 / 200 | 5.2 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · 1Visites · Messagerie · EP1MoiProfil |  |
| daycare | `/menu` (daycare-menu) | 440 | light | [view](daycare__daycare-menu__440-light.jpg) | 200 / 200 | 3.5 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/menu` (daycare-menu-tablet) | 834 | light | [view](daycare__daycare-menu-tablet__834-light.jpg) | 200 / 200 | 4.1 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| guest | `/` (visitor-account-menu) | 1512 | light | [view](guest__visitor-account-menu__1512-light.jpg) | 200 / 200 | 5.8 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-menu='account-pill']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| parent | `/parent` (parent-account-menu) | 1512 | light | [view](parent__parent-account-menu__1512-light.jpg) | 200 / 200 | 4.4 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile | before: {"click":"[data-menu='account-pill']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/provider?desk=today` (daycare-account-menu) | 1512 | light | [view](daycare__daycare-account-menu__1512-light.jpg) | 200 / 200 | 3.7 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-menu='account-pill']","optional":true}: locator.click: Timeout 6000ms exceeded. |

## Overflow detail


## Console errors and failed requests

