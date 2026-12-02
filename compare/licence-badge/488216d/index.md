# licence-badge: main vs claude/licence-approval-badge

BEFORE (left): main 77a7e5e  
AFTER (right): claude/licence-approval-badge 488216d

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 5 | 6.9 s | 6.9 s |
| parent | 3 | 7.0 s | 7.0 s |
| daycare | 1 | 3.8 s | 3.8 s |
| admin | 1 | 4.1 s | 4.7 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| parent | `/daycare/e2e-centre` (parent-listing-page) | 1280 | light | [view](parent__parent-listing-page__1280-light.jpg) | 200 / 200 | 7.0 s / 6.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| parent | `/fr/daycare/e2e-centre` (parent-listing-page-fr) | 390 | light | [view](parent__parent-listing-page-fr__390-light.jpg) | 200 / 200 | 6.9 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Visites · Messagerie · Moi |  |
| parent | `/daycare/e2e-centre` (parent-listing-page) | 390 | light | [view](parent__parent-listing-page__390-light.jpg) | 200 / 200 | 7.2 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| daycare | `/provider?desk=licence` (daycare-licence) | 1280 | light | [view](daycare__daycare-licence__1280-light.jpg) | 200 / 200 | 3.8 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| admin | `/admin?tab=trust` (admin-trust) | 1280 | light | [view](admin__admin-trust__1280-light.jpg) | 200 / 200 | 4.1 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |

## Overflow detail


## Console errors and failed requests

