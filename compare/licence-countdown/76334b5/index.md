# licence-countdown: main vs claude/licence-expiry-off-live

BEFORE (left): main 61d0516  
AFTER (right): claude/licence-expiry-off-live 76334b5

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 9 | 6.2 s | 6.6 s |
| daycare | 6 | 6.6 s | 6.6 s |
| parent | 1 | 6.2 s | 6.7 s |
| admin | 1 | 7.7 s | 5.2 s |
| government | 1 | 5.8 s | 5.7 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=today` (daycare-today) | 390 | light | [view](daycare__daycare-today__390-light.jpg) | 200 / 200 | 6.6 s / 6.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today-320) | 320 | light | [view](daycare__daycare-today-320__320-light.jpg) | 200 / 200 | 6.7 s / 7.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 1280 | light | [view](daycare__daycare-today__1280-light.jpg) | 200 / 200 | 8.0 s / 7.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/provider?desk=today` (daycare-today-fr) | 390 | light | [view](daycare__daycare-today-fr__390-light.jpg) | 200 / 200 | 5.5 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/provider?desk=today` (daycare-today-ar) | 390 | light | [view](daycare__daycare-today-ar__390-light.jpg) | 200 / 200 | 5.7 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | اليوم · التقويم · قوائمي · الرسائل · القائمة |  |
| daycare | `/provider?desk=today` (daycare-today-de) | 390 | light | [view](daycare__daycare-today-de__390-light.jpg) | 200 / 200 | 6.0 s / 6.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Heute · Kalender · Meine Einträge · Nachrichten · Menü |  |
| parent | `/daycare/e2e-centre` (parent-listing-page) | 390 | light | [view](parent__parent-listing-page__390-light.jpg) | 200 / 200 | 6.2 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| admin | `/admin?tab=trust` (admin-trust) | 1280 | light | [view](admin__admin-trust__1280-light.jpg) | 200 / 200 | 7.7 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| government | `/gov/expiries` (gov-expiries) | 1280 | light | [view](government__gov-expiries__1280-light.jpg) | 200 / 200 | 5.8 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |

## Overflow detail


## Console errors and failed requests

