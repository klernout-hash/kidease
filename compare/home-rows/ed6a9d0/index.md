# home-rows: main vs claude/phone-home-mock

BEFORE (left): main dfee3d2  
AFTER (right): claude/phone-home-mock ed6a9d0

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 4.2 s | 4.3 s |
| guest | 8 | 4.2 s | 4.3 s |
| parent | 2 | 3.9 s | 4.3 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home) | 375 | light | [view](guest__home__375-light.jpg) | 200 / 200 | 4.9 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 440 | light | [view](guest__home__440-light.jpg) | 200 / 200 | 5.0 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 834 | light | [view](guest__home__834-light.jpg) | 200 / 200 | 5.2 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 1512 | light | [view](guest__home__1512-light.jpg) | 200 / 200 | 4.0 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/` (home) | 1920 | light | [view](guest__home__1920-light.jpg) | 200 / 200 | 4.2 s / 4.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr` (home-fr) | 440 | light | [view](guest__home-fr__440-light.jpg) | 200 / 200 | 4.2 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Visites · Messagerie · Profil |  |
| guest | `/fr` (home-fr) | 1512 | light | [view](guest__home-fr__1512-light.jpg) | 200 / 200 | 4.0 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Messagerie · Profil |  |
| parent | `/` (home-parent) | 440 | light | [view](parent__home-parent__440-light.jpg) | 200 / 200 | 3.9 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent) | 1512 | light | [view](parent__home-parent__1512-light.jpg) | 200 / 200 | 3.9 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| guest | `/` (home-returning) | 440 | light | [view](guest__home-returning__440-light.jpg) | 200 / 200 | 2.6 s / 2.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |

## Overflow detail


## Console errors and failed requests

