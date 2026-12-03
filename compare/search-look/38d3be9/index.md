# search-look: main vs claude/search-look

BEFORE (left): main 069e235  
AFTER (right): claude/search-look 38d3be9

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 19 | 6.3 s | 6.5 s |
| guest | 17 | 6.4 s | 6.7 s |
| parent | 2 | 4.5 s | 5.7 s |

AFTER more than 1 s slower than BEFORE: 10

- guest `/search?q=Winnipeg%2C+MB` (search) 390 light: 9.1 s → 13.3 s
- guest `/search?q=Winnipeg%2C+MB` (search) 440 light: 10.7 s → 12.5 s
- guest `/search?q=Winnipeg%2C+MB` (search) 834 light: 12.3 s → 14.6 s
- guest `/search?q=Winnipeg%2C+MB` (search-filters-web) 1512 light: 4.6 s → 6.5 s
- guest `/search?q=Winnipeg%2C+MB` (search-map) 440 light: 4.3 s → 5.4 s
- guest `/search?q=Winnipeg%2C+MB&name=zzzzqqqq` (search-empty) 440 light: 6.4 s → 10.5 s
- guest `/search?q=Winnipeg%2C+MB` (search-map) 1512 light: 4.3 s → 11.7 s
- guest `/fr/search?q=Winnipeg%2C+MB` (search-fr) 440 light: 6.3 s → 7.3 s
- parent `/search?q=Winnipeg%2C+MB` (search-parent) 440 light: 3.6 s → 5.4 s
- parent `/search?q=Winnipeg%2C+MB` (search-parent) 1512 light: 4.5 s → 5.7 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 390 | light | [view](guest__search__390-light.jpg) | 200 / 200 | 9.1 s / 13.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 440 | light | [view](guest__search__440-light.jpg) | 200 / 200 | 10.7 s / 12.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 834 | light | [view](guest__search__834-light.jpg) | 200 / 200 | 12.3 s / 14.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1024 | light | [view](guest__search__1024-light.jpg) | 200 / 200 | 5.5 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1280 | light | [view](guest__search__1280-light.jpg) | 200 / 200 | 6.9 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1512 | light | [view](guest__search__1512-light.jpg) | 200 / 200 | 6.9 s / 7.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1920 | light | [view](guest__search__1920-light.jpg) | 200 / 200 | 7.2 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-full) | 440 | light | [view](guest__search-full__440-light.jpg) | 200 / 200 | 8.2 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-full) | 1512 | light | [view](guest__search-full__1512-light.jpg) | 200 / 200 | 7.1 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB&fac=family_home` (search-category) | 440 | light | [view](guest__search-category__440-light.jpg) | 200 / 200 | 5.9 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB&fac=family_home` (search-category) | 1512 | light | [view](guest__search-category__1512-light.jpg) | 200 / 200 | 6.1 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-filters) | 440 | light | [view](guest__search-filters__440-light.jpg) | 200 / 200 | 5.3 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='msv2-filters']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/search?q=Winnipeg%2C+MB` (search-filters-web) | 1512 | light | [view](guest__search-filters-web__1512-light.jpg) | 200 / 200 | 4.6 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-map) | 440 | light | [view](guest__search-map__440-light.jpg) | 200 / 200 | 4.3 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB&name=zzzzqqqq` (search-empty) | 440 | light | [view](guest__search-empty__440-light.jpg) | 200 / 200 | 6.4 s / 10.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-map) | 1512 | light | [view](guest__search-map__1512-light.jpg) | 200 / 200 | 4.3 s / 11.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/fr/search?q=Winnipeg%2C+MB` (search-fr) | 440 | light | [view](guest__search-fr__440-light.jpg) | 200 / 200 | 6.3 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Profil |  |
| parent | `/search?q=Winnipeg%2C+MB` (search-parent) | 440 | light | [view](parent__search-parent__440-light.jpg) | 200 / 200 | 3.6 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/search?q=Winnipeg%2C+MB` (search-parent) | 1512 | light | [view](parent__search-parent__1512-light.jpg) | 200 / 200 | 4.5 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |

## Overflow detail


## Console errors and failed requests

