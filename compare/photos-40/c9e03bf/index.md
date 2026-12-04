# photos-40: main vs claude/photos-r2-40

BEFORE (left): main 62684f4  
AFTER (right): claude/photos-r2-40 c9e03bf

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 6 | 8.0 s | 8.0 s |
| daycare | 3 | 7.7 s | 8.1 s |
| guest | 3 | 8.2 s | 7.9 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=listings` (desk-photos) | 390 | light | [view](daycare__desk-photos__390-light.jpg) | 200 / 200 | 7.7 s / 8.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/provider?desk=listings` (desk-photos-fr) | 390 | light | [view](daycare__desk-photos-fr__390-light.jpg) | 200 / 200 | 7.8 s / 8.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/provider?desk=listings` (desk-photos) | 1512 | light | [view](daycare__desk-photos__1512-light.jpg) | 200 / 200 | 7.7 s / 8.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| guest | `/daycare/e2e-qa-centre` (listing-many-photos) | 390 | light | [view](guest__listing-many-photos__390-light.jpg) | 200 / 200 | 8.2 s / 8.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing-many-photos) | 1512 | light | [view](guest__listing-many-photos__1512-light.jpg) | 200 / 200 | 8.0 s / 7.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing-all-photos) | 1512 | light | [view](guest__listing-all-photos__1512-light.jpg) | 200 / 200 | 8.2 s / 7.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  | before: {"click":"[data-ke='listing-gallery'] button:has-text('Show all')","optional":tr: locator.click: Timeout 6000ms exceeded.; after: {"click":"[data-ke='listing-gallery'] button:has-text('Show all')","optional":tr: locator.click: Timeout 6000ms exceeded. |

## Overflow detail


## Console errors and failed requests

