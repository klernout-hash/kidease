# paper: main vs claude/paper-draft

BEFORE (left): main a46b19a  
AFTER (right): claude/paper-draft a2edf6c

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 17 | 4.5 s | 5.0 s |
| guest | 7 | 5.5 s | 4.9 s |
| parent | 2 | 4.8 s | 5.6 s |
| daycare | 5 | 4.5 s | 5.3 s |
| admin | 1 | 3.8 s | 4.5 s |
| government | 2 | 4.1 s | 4.6 s |

AFTER more than 1 s slower than BEFORE: 3

- parent `/parent` (parent-desk) 390 light: 4.2 s → 5.6 s
- daycare `/provider?desk=today` (daycare-today) 390 light: 3.2 s → 4.3 s
- daycare `/provider?desk=today` (daycare-today) 1512 light: 4.1 s → 5.2 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/help` (help) | 390 | light | [view](guest__help__390-light.jpg) | 200 / 200 | 4.1 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/claim` (claim) | 390 | light | [view](guest__claim__390-light.jpg) | 200 / 200 | 5.0 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 390 | light | [view](guest__listing__390-light.jpg) | 200 / 200 | 5.7 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 1512 | light | [view](guest__listing__1512-light.jpg) | 200 / 200 | 5.5 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/search?q=Winnipeg` (search) | 390 | light | [view](guest__search__390-light.jpg) | 200 / 200 | 6.8 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/search?q=Winnipeg` (search) | 1512 | light | [view](guest__search__1512-light.jpg) | 200 / 200 | 5.9 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/menu` (menu) | 390 | light | [view](guest__menu__390-light.jpg) | 200 / 200 | 2.4 s / 2.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| parent | `/parent` (parent-desk) | 390 | light | [view](parent__parent-desk__390-light.jpg) | 200 / 200 | 4.2 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile |  |
| parent | `/parent` (parent-desk) | 1512 | light | [view](parent__parent-desk__1512-light.jpg) | 200 / 200 | 4.8 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · EP1MeProfile |  |
| daycare | `/provider?desk=today` (daycare-today) | 390 | light | [view](daycare__daycare-today__390-light.jpg) | 200 / 200 | 3.2 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (daycare-today) | 1512 | light | [view](daycare__daycare-today__1512-light.jpg) | 200 / 200 | 4.1 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=money` (daycare-money) | 1512 | light | [view](daycare__daycare-money__1512-light.jpg) | 200 / 200 | 4.6 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| admin | `/admin` (admin-overview) | 1512 | light | [view](admin__admin-overview__1512-light.jpg) | 200 / 200 | 3.8 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| daycare | `/provider?desk=sites` (daycare-sites) | 1512 | light | [view](daycare__daycare-sites__1512-light.jpg) | 200 / 200 | 4.5 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=listings` (daycare-listings) | 1512 | light | [view](daycare__daycare-listings__1512-light.jpg) | 200 / 200 | 5.3 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| government | `/gov` (gov-home) | 1512 | light | [view](government__gov-home__1512-light.jpg) | 200 / 200 | 4.1 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/gov/analytics` (gov-analytics) | 1512 | light | [view](government__gov-analytics__1512-light.jpg) | 200 / 200 | 2.2 s / 2.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |

## Overflow detail


## Console errors and failed requests

