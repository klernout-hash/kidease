# licence-compliance: main vs claude/licence-compliance

BEFORE (left): main c095b05  
AFTER (right): claude/licence-compliance e9d8519

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 14 | 4.6 s | 4.4 s |
| daycare | 8 | 4.8 s | 5.0 s |
| staff | 1 | 4.4 s | 4.4 s |
| admin | 2 | 3.6 s | 3.7 s |
| government | 3 | 3.0 s | 3.1 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=today` (daycare-today-320) | 320 | light | [view](daycare__daycare-today-320__320-light.jpg) | 200 / 200 | 4.9 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 390 | light | [view](daycare__daycare-today__390-light.jpg) | 200 / 200 | 4.9 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 1280 | light | [view](daycare__daycare-today__1280-light.jpg) | 200 / 200 | 5.8 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/provider?desk=today` (daycare-today-fr) | 390 | light | [view](daycare__daycare-today-fr__390-light.jpg) | 200 / 200 | 4.2 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/provider?desk=today` (daycare-today-ar) | 390 | light | [view](daycare__daycare-today-ar__390-light.jpg) | 200 / 200 | 4.8 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | اليوم · التقويم · قوائمي · الرسائل · القائمة |  |
| daycare | `/provider?desk=today` (daycare-today-de) | 390 | light | [view](daycare__daycare-today-de__390-light.jpg) | 200 / 200 | 4.7 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Heute · Kalender · Meine Einträge · Nachrichten · Menü |  |
| daycare | `/provider?desk=licence` (daycare-licence) | 390 | light | [view](daycare__daycare-licence__390-light.jpg) | 200 / 200 | 4.5 s / 4.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=licence` (daycare-licence) | 1280 | light | [view](daycare__daycare-licence__1280-light.jpg) | 200 / 200 | 4.8 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| staff | `/provider?desk=today` (staff-today) | 390 | light | [view](staff__staff-today__390-light.jpg) | 200 / 200 | 4.4 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · My room · Messages · Me |  |
| admin | `/admin?tab=trust` (admin-trust) | 390 | light | [view](admin__admin-trust__390-light.jpg) | 200 / 200 | 3.3 s / 3.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| government | `/gov/expiries` (gov-expiries) | 390 | light | [view](government__gov-expiries__390-light.jpg) | 200 / 200 | 4.6 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| admin | `/admin?tab=trust` (admin-trust) | 1280 | light | [view](admin__admin-trust__1280-light.jpg) | 200 / 200 | 3.6 s / 3.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| government | `/gov/expiries` (gov-expiries) | 1280 | light | [view](government__gov-expiries__1280-light.jpg) | 200 / 200 | 3.0 s / 3.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/fr/gov/expiries` (gov-expiries-fr) | 1280 | light | [view](government__gov-expiries-fr__1280-light.jpg) | 200 / 200 | 3.0 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aperçu · Centres · Inspections · Rapports · Menu |  |

## Overflow detail


## Console errors and failed requests

