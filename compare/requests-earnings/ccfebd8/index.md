# requests-earnings: main vs feat/desk-requests-earnings-polish

BEFORE (left): main 404e656  
AFTER (right): feat/desk-requests-earnings-polish ccfebd8

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 4 | 7.3 s | 7.3 s |
| daycare | 4 | 7.3 s | 7.3 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=requests` (provider-desk-requests) | 390 | light | [view](daycare__provider-desk-requests__390-light.jpg) | 200 / 200 | 5.8 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=money` (provider-desk-money) | 390 | light | [view](daycare__provider-desk-money__390-light.jpg) | 200 / 200 | 8.0 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=requests` (provider-desk-requests) | 1280 | light | [view](daycare__provider-desk-requests__1280-light.jpg) | 200 / 200 | 7.3 s / 7.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages |  |
| daycare | `/provider?desk=money` (provider-desk-money) | 1280 | light | [view](daycare__provider-desk-money__1280-light.jpg) | 200 / 200 | 3.3 s / 3.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages |  |

## Overflow detail


## Console errors and failed requests

