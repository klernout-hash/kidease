# call-notes: main vs claude/call-profile-missed-log

BEFORE (left): main 277523e  
AFTER (right): claude/call-profile-missed-log 9371ab6

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 6 | 6.5 s | 6.7 s |
| parent | 4 | 6.5 s | 6.7 s |
| daycare | 2 | 7.0 s | 7.1 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| parent | `/inbox?view=family` (parent-thread) | 390 | light | [view](parent__parent-thread__390-light.jpg) | 200 / 200 | 6.4 s / 6.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me | before: {"click":"[data-ke='call-note']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| parent | `/fr/inbox?view=family` (parent-thread-fr) | 390 | light | [view](parent__parent-thread-fr__390-light.jpg) | 200 / 200 | 7.9 s / 7.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · 1Visites · Messagerie · Moi | before: {"click":"[data-ke='call-note']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| parent | `/inbox?view=family` (parent-thread) | 1280 | light | [view](parent__parent-thread__1280-light.jpg) | 200 / 200 | 6.5 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me | before: {"click":"[data-ke='call-note']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| parent | `/inbox?view=family` (parent-thread-ar) | 390 | light | [view](parent__parent-thread-ar__390-light.jpg) | 200 / 200 | 6.1 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | استكشاف · المحفوظات · 1الزيارات · الرسائل · Me | before: {"click":"[data-ke='call-note']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/inbox?view=centre` (daycare-thread) | 390 | light | [view](daycare__daycare-thread__390-light.jpg) | 200 / 200 | 6.4 s / 6.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='call-note']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| daycare | `/inbox?view=centre` (daycare-thread) | 1280 | light | [view](daycare__daycare-thread__1280-light.jpg) | 200 / 200 | 7.0 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu | before: {"click":"[data-ke='call-note']","optional":true}: locator.click: Timeout 6000ms exceeded. |

## Overflow detail


## Console errors and failed requests

