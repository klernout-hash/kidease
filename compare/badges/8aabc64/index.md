# badges: main vs claude/badges-stage-1

BEFORE (left): main 62684f4  
AFTER (right): claude/badges-stage-1 8aabc64

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 12 | 4.6 s | 5.4 s |
| daycare | 5 | 4.6 s | 6.3 s |
| guest | 7 | 3.9 s | 4.0 s |

AFTER more than 1 s slower than BEFORE: 2

- daycare `/provider?desk=top-rated` (desk-badges) 390 light: 4.6 s → 6.3 s
- daycare `/fr/provider?desk=top-rated` (desk-badges-fr) 390 light: 4.6 s → 6.4 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| daycare | `/provider?desk=top-rated` (desk-badges) | 390 | light | [view](daycare__desk-badges__390-light.jpg) | 200 / 200 | 4.6 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=top-rated` (desk-badges) | 1512 | light | [view](daycare__desk-badges__1512-light.jpg) | 200 / 200 | 5.7 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/provider?desk=top-rated` (desk-badges-fr) | 390 | light | [view](daycare__desk-badges-fr__390-light.jpg) | 200 / 200 | 4.6 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/menu` (desk-menu) | 390 | light | [view](daycare__desk-menu__390-light.jpg) | 200 / 200 | 4.1 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| guest | `/badges` (badges-page) | 390 | light | [view](guest__badges-page__390-light.jpg) | 404 / 200 | 3.9 s / 4.3 s | 0 / 0 | 1 / 0 | 1 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| daycare | `/fr/provider?desk=top-rated` (desk-badges-fr) | 1512 | light | [view](daycare__desk-badges-fr__1512-light.jpg) | 200 / 200 | 4.8 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| guest | `/badges` (badges-page) | 1512 | light | [view](guest__badges-page__1512-light.jpg) | 404 / 200 | 3.3 s / 3.6 s | 0 / 0 | 1 / 0 | 1 / 0 | none / none | light / light |  |  |
| guest | `/fr/badges` (badges-page-fr) | 390 | light | [view](guest__badges-page-fr__390-light.jpg) | 404 / 200 | 3.6 s / 3.8 s | 0 / 0 | 1 / 0 | 1 / 0 | none / none | light / light | Explorer · Favoris · Profil |  |
| guest | `/fr/badges` (badges-page-fr) | 1512 | light | [view](guest__badges-page-fr__1512-light.jpg) | 404 / 200 | 3.8 s / 3.9 s | 0 / 0 | 1 / 0 | 1 / 0 | none / none | light / light |  |  |
| guest | `/about` (footer) | 1512 | light | [view](guest__footer__1512-light.jpg) | 200 / 200 | 3.9 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 390 | light | [view](guest__listing__390-light.jpg) | 200 / 200 | 5.0 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 1512 | light | [view](guest__listing__1512-light.jpg) | 200 / 200 | 5.1 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |

## Overflow detail


## Console errors and failed requests

- **guest `/badges` (badges-page) 390 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /badges HTTP 404
- **guest `/badges` (badges-page) 1512 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /badges HTTP 404
- **guest `/fr/badges` (badges-page-fr) 390 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /fr/badges HTTP 404
- **guest `/fr/badges` (badges-page-fr) 1512 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /fr/badges HTTP 404
