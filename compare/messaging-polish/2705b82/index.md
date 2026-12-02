# messaging-polish: main vs claude/messaging-polish

BEFORE (left): main 508e90c  
AFTER (right): claude/messaging-polish 2705b82

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 11 | 5.0 s | 5.1 s |
| parent | 6 | 5.3 s | 5.3 s |
| daycare | 5 | 4.6 s | 4.7 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| parent | `/inbox?view=family` (parent-thread) | 390 | light | [view](parent__parent-thread__390-light.jpg) | 200 / 200 | 5.4 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (parent-thread-320) | 320 | light | [view](parent__parent-thread-320__320-light.jpg) | 200 / 200 | 5.0 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (parent-thread) | 1280 | light | [view](parent__parent-thread__1280-light.jpg) | 200 / 200 | 5.3 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/fr/inbox?view=family` (parent-thread-fr) | 390 | light | [view](parent__parent-thread-fr__390-light.jpg) | 200 / 200 | 5.7 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · 1Visites · Messagerie · Moi |  |
| parent | `/inbox?view=family` (parent-thread-ar) | 390 | light | [view](parent__parent-thread-ar__390-light.jpg) | 200 / 200 | 5.2 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | استكشاف · المحفوظات · 1الزيارات · الرسائل · Me |  |
| parent | `/inbox?view=family` (parent-thread-details) | 390 | light | [view](parent__parent-thread-details__390-light.jpg) | 200 / 200 | 4.8 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| daycare | `/inbox?view=centre` (daycare-thread) | 390 | light | [view](daycare__daycare-thread__390-light.jpg) | 200 / 200 | 4.6 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/inbox?view=centre` (daycare-thread) | 1024 | light | [view](daycare__daycare-thread__1024-light.jpg) | 200 / 200 | 4.9 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/inbox?view=centre` (daycare-thread) | 1280 | light | [view](daycare__daycare-thread__1280-light.jpg) | 200 / 200 | 5.0 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/inbox?view=centre` (daycare-thread-fr) | 390 | light | [view](daycare__daycare-thread-fr__390-light.jpg) | 200 / 200 | 3.9 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/inbox?view=centre` (daycare-thread-details) | 390 | light | [view](daycare__daycare-thread-details__390-light.jpg) | 200 / 200 | 3.8 s / 3.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |

## Overflow detail


## Console errors and failed requests

