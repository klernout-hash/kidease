# licence-compliance: main vs claude/licence-document-upload

BEFORE (left): main 02446cc  
AFTER (right): claude/licence-document-upload f604d0f

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 5.1 s | 5.1 s |
| daycare | 5 | 5.5 s | 5.3 s |
| staff | 1 | 4.7 s | 4.5 s |
| parent | 1 | 4.1 s | 3.5 s |
| admin | 2 | 4.3 s | 4.6 s |
| government | 1 | 2.3 s | 2.4 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/fr/provider?desk=today` (daycare-today-fr) | 390 | light | [view](daycare__daycare-today-fr__390-light.jpg) | 200 / 200 | 5.2 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 390 | light | [view](daycare__daycare-today__390-light.jpg) | 200 / 200 | 5.1 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 1280 | light | [view](daycare__daycare-today__1280-light.jpg) | 200 / 200 | 6.0 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| staff | `/provider?desk=today` (staff-today) | 390 | light | [view](staff__staff-today__390-light.jpg) | 200 / 200 | 4.7 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · My room · Messages · Me |  |
| daycare | `/provider?desk=licence` (daycare-licence) | 390 | light | [view](daycare__daycare-licence__390-light.jpg) | 200 / 200 | 5.7 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=licence` (daycare-licence) | 1280 | light | [view](daycare__daycare-licence__1280-light.jpg) | 200 / 200 | 5.5 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| parent | `/daycare/e2e-centre` (parent-listing-page) | 390 | light | [view](parent__parent-listing-page__390-light.jpg) | 200 / 404 | 4.1 s / 3.5 s | 0 / 0 | 0 / 1 | 0 / 1 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| admin | `/admin?tab=trust` (admin-trust) | 390 | light | [view](admin__admin-trust__390-light.jpg) | 200 / 200 | 3.4 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| admin | `/admin?tab=trust` (admin-trust) | 1280 | light | [view](admin__admin-trust__1280-light.jpg) | 200 / 200 | 4.3 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| government | `/gov/expiries` (gov-expiries) | 1280 | light | [view](government__gov-expiries__1280-light.jpg) | 200 / 200 | 2.3 s / 2.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |

## Overflow detail


## Console errors and failed requests

- **parent `/daycare/e2e-centre` (parent-listing-page) 390 light**
  - AFTER console: Failed to load resource: the server responded with a status of 404 ()
  - AFTER request: GET /daycare/e2e-centre HTTP 404
