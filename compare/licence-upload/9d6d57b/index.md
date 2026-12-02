# licence-upload: main vs claude/licence-document-upload

BEFORE (left): main 02446cc  
AFTER (right): claude/licence-document-upload 9d6d57b

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 6 | 8.3 s | 8.4 s |
| daycare | 4 | 8.5 s | 8.5 s |
| admin | 2 | 7.8 s | 8.4 s |

AFTER more than 1 s slower than BEFORE: 1

- admin `/admin?tab=trust` (admin-trust) 1280 light: 6.6 s → 8.4 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=licence` (daycare-licence) | 390 | light | [view](daycare__daycare-licence__390-light.jpg) | 200 / 200 | 8.5 s / 8.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/provider?desk=licence` (daycare-licence-fr) | 390 | light | [view](daycare__daycare-licence-fr__390-light.jpg) | 200 / 200 | 8.8 s / 8.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/provider?desk=licence` (daycare-licence) | 1280 | light | [view](daycare__daycare-licence__1280-light.jpg) | 200 / 200 | 8.3 s / 8.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| admin | `/admin?tab=trust` (admin-trust) | 390 | light | [view](admin__admin-trust__390-light.jpg) | 200 / 200 | 7.8 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| daycare | `/provider?desk=licence` (daycare-licence-ar) | 390 | light | [view](daycare__daycare-licence-ar__390-light.jpg) | 200 / 200 | 7.0 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | اليوم · التقويم · قوائمي · الرسائل · القائمة |  |
| admin | `/admin?tab=trust` (admin-trust) | 1280 | light | [view](admin__admin-trust__1280-light.jpg) | 200 / 200 | 6.6 s / 8.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |

## Overflow detail


## Console errors and failed requests

