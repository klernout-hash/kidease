# india-root: main vs claude/india-screens

BEFORE (left): main 6d215b5  
AFTER (right): claude/india-screens 44a24e2

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 7 | 5.2 s | 4.8 s |
| parent | 2 | 6.1 s | 5.6 s |
| guest | 3 | 5.2 s | 4.8 s |
| daycare | 2 | 4.9 s | 5.0 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| parent | `/parent` (parent-desk) | 390 | light | [view](parent__parent-desk__390-light.jpg) | 200 / 200 | 5.3 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| guest | `/` (home) | 390 | light | [view](guest__home__390-light.jpg) | 200 / 200 | 5.2 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1280 | light | [view](guest__home__1280-light.jpg) | 200 / 200 | 5.2 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| parent | `/parent` (parent-desk) | 1280 | light | [view](parent__parent-desk__1280-light.jpg) | 200 / 200 | 6.1 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| daycare | `/provider` (provider-desk) | 390 | light | [view](daycare__provider-desk__390-light.jpg) | 200 / 200 | 4.3 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider` (provider-desk) | 1280 | light | [view](daycare__provider-desk__1280-light.jpg) | 200 / 200 | 4.9 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| guest | `/in` (in-closed-404) | 390 | light | [view](guest__in-closed-404__390-light.jpg) | 404 / 404 | 2.0 s / 2.2 s | 0 / 0 | 1 / 1 | 1 / 1 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |

## Overflow detail


## Console errors and failed requests

- **guest `/in` (in-closed-404) 390 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /in HTTP 404
  - AFTER console: Failed to load resource: the server responded with a status of 404 ()
  - AFTER request: GET /in HTTP 404
