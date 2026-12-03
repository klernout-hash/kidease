# home-rows: main vs claude/home-wide-look

BEFORE (left): main a46b19a  
AFTER (right): claude/home-wide-look e646c66

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 19 | 4.7 s | 4.7 s |
| guest | 16 | 4.7 s | 4.8 s |
| parent | 3 | 4.7 s | 4.7 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home) | 440 | light | [view](guest__home__440-light.jpg) | 200 / 200 | 5.5 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 375 | light | [view](guest__home__375-light.jpg) | 200 / 200 | 5.9 s / 5.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 768 | light | [view](guest__home__768-light.jpg) | 200 / 200 | 6.0 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 834 | light | [view](guest__home__834-light.jpg) | 200 / 200 | 5.1 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home) | 1024 | light | [view](guest__home__1024-light.jpg) | 200 / 200 | 4.7 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/` (home) | 1280 | light | [view](guest__home__1280-light.jpg) | 200 / 200 | 5.0 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/` (home) | 1512 | light | [view](guest__home__1512-light.jpg) | 200 / 200 | 4.7 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/` (home) | 1920 | light | [view](guest__home__1920-light.jpg) | 200 / 200 | 4.8 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr` (home-fr) | 440 | light | [view](guest__home-fr__440-light.jpg) | 200 / 200 | 4.4 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Visites · Messagerie · Profil |  |
| parent | `/` (home-parent) | 440 | light | [view](parent__home-parent__440-light.jpg) | 200 / 200 | 4.7 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| guest | `/fr` (home-fr) | 1512 | light | [view](guest__home-fr__1512-light.jpg) | 200 / 200 | 4.5 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Messagerie · Profil |  |
| parent | `/` (home-parent) | 834 | light | [view](parent__home-parent__834-light.jpg) | 200 / 200 | 4.9 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/` (home-parent) | 1512 | light | [view](parent__home-parent__1512-light.jpg) | 200 / 200 | 4.5 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| guest | `/` (home-returning) | 440 | light | [view](guest__home-returning__440-light.jpg) | 200 / 200 | 4.5 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home-returning) | 1512 | light | [view](guest__home-returning__1512-light.jpg) | 200 / 200 | 4.5 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/search` (home-recent) | 440 | light | [view](guest__home-recent__440-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 3.9 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home-touch) | 1024 | light | [view](guest__home-touch__1024-light.jpg) | 200 / 200 | 4.3 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/` (home-touch) | 1180 | light | [view](guest__home-touch__1180-light.jpg) | 200 / 200 | 2.9 s / 2.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/search` (home-recent) | 1512 | light | [view](guest__home-recent__1512-light.jpg) | 200 → /search?q=Winnipeg%2C+MB / 200 → /search?q=Winnipeg%2C+MB | 3.4 s / 3.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |

## Overflow detail


## Console errors and failed requests

