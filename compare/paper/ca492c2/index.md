# paper: main vs claude/paper-draft

BEFORE (left): main a46b19a  
AFTER (right): claude/paper-draft ca492c2

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 14 | 7.4 s | 6.7 s |
| guest | 7 | 7.4 s | 8.2 s |
| parent | 2 | 9.1 s | 8.1 s |
| daycare | 4 | 7.4 s | 6.7 s |
| admin | 1 | 3.0 s | 2.8 s |

AFTER more than 1 s slower than BEFORE: 3

- guest `/daycare/e2e-qa-centre` (listing) 1512 light: 5.8 s → 8.4 s
- guest `/search?q=Winnipeg` (search) 390 light: 10.3 s → 13.2 s
- guest `/search?q=Winnipeg` (search) 1512 light: 8.8 s → 11.3 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/claim` (claim) | 390 | light | [view](guest__claim__390-light.jpg) | 200 / 200 | 7.1 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/help` (help) | 390 | light | [view](guest__help__390-light.jpg) | 200 / 200 | 7.4 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 390 | light | [view](guest__listing__390-light.jpg) | 200 / 200 | 8.2 s / 8.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 1512 | light | [view](guest__listing__1512-light.jpg) | 200 / 200 | 5.8 s / 8.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/search?q=Winnipeg` (search) | 390 | light | [view](guest__search__390-light.jpg) | 200 / 200 | 10.3 s / 13.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/search?q=Winnipeg` (search) | 1512 | light | [view](guest__search__1512-light.jpg) | 200 / 200 | 8.8 s / 11.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/menu` (menu) | 390 | light | [view](guest__menu__390-light.jpg) | 200 / 200 | 5.3 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| parent | `/parent` (parent-desk) | 390 | light | [view](parent__parent-desk__390-light.jpg) | 200 / 200 | 9.1 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile |  |
| parent | `/parent` (parent-desk) | 1512 | light | [view](parent__parent-desk__1512-light.jpg) | 200 / 200 | 8.8 s / 8.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile |  |
| daycare | `/provider?desk=today` (daycare-today) | 390 | light | [view](daycare__daycare-today__390-light.jpg) | 200 / 200 | 5.2 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 1512 | light | [view](daycare__daycare-today__1512-light.jpg) | 200 / 200 | 6.8 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=insights` (daycare-insights) | 1512 | light | [view](daycare__daycare-insights__1512-light.jpg) | 200 / 200 | 7.4 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=money` (daycare-money) | 1512 | light | [view](daycare__daycare-money__1512-light.jpg) | 200 / 200 | 7.8 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| admin | `/admin` (admin-overview) | 1512 | light | [view](admin__admin-overview__1512-light.jpg) | 200 / 200 | 3.0 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |

## Overflow detail


## Console errors and failed requests

