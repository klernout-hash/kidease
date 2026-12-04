# photos-40: main vs claude/photos-r2-40

BEFORE (left): main 62684f4  
AFTER (right): claude/photos-r2-40 e4a1b99

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 6 | 10.2 s | 10.6 s |
| daycare | 3 | 9.8 s | 9.8 s |
| guest | 3 | 10.5 s | 10.9 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=listings&centre=e2e-qa-centre&section=photos` (desk-photos) | 390 | light | [view](daycare__desk-photos__390-light.jpg) | 200 / 200 | 9.9 s / 9.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='listing-photo-count']","optional":true}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='listing-photo-count']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/fr/provider?desk=listings&centre=e2e-qa-centre&section=photos` (desk-photos-fr) | 390 | light | [view](daycare__desk-photos-fr__390-light.jpg) | 200 / 200 | 9.6 s / 10.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu | before: {"click":"[data-ke='listing-photo-count']","optional":true}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='listing-photo-count']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/provider?desk=listings&centre=e2e-qa-centre&section=photos` (desk-photos) | 1512 | light | [view](daycare__desk-photos__1512-light.jpg) | 200 / 200 | 9.8 s / 9.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='listing-photo-count']","optional":true}: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='listing-photo-count']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/daycare/e2e-qa-centre` (listing-many-photos) | 390 | light | [view](guest__listing-many-photos__390-light.jpg) | 200 / 200 | 10.5 s / 10.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing-many-photos) | 1512 | light | [view](guest__listing-many-photos__1512-light.jpg) | 200 / 200 | 10.6 s / 10.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing-all-photos) | 1512 | light | [view](guest__listing-all-photos__1512-light.jpg) | 200 / 200 | 10.2 s / 11.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='listing-gallery'] button:has-text('Show all')","optional":tr: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='listing-gallery'] button:has-text('Show all')","optional":tr: locator.click: Timeout 6000ms exceeded. |

## Overflow detail


## Console errors and failed requests

