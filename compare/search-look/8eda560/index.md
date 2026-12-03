# search-look: main vs claude/search-look

BEFORE (left): main 9cd18b6  
AFTER (right): claude/search-look 8eda560

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 19 | 4.7 s | 4.9 s |
| guest | 17 | 4.8 s | 5.1 s |
| parent | 2 | 4.0 s | 4.6 s |

AFTER more than 1 s slower than BEFORE: 6

- guest `/search?q=Winnipeg%2C+MB` (search) 440 light: 7.3 s → 9.8 s
- guest `/search?q=Winnipeg%2C+MB` (search) 390 light: 8.3 s → 10.4 s
- guest `/search?q=Winnipeg%2C+MB` (search) 834 light: 6.8 s → 10.9 s
- guest `/search?q=Winnipeg%2C+MB` (search) 1024 light: 5.1 s → 7.8 s
- guest `/search?q=Winnipeg%2C+MB` (search) 1512 light: 5.5 s → 6.9 s
- guest `/search?q=Winnipeg%2C+MB` (search-full) 1512 light: 5.2 s → 6.5 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 440 | light | [view](guest__search__440-light.jpg) | 200 / 200 | 7.3 s / 9.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 390 | light | [view](guest__search__390-light.jpg) | 200 / 200 | 8.3 s / 10.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 834 | light | [view](guest__search__834-light.jpg) | 200 / 200 | 6.8 s / 10.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1280 | light | [view](guest__search__1280-light.jpg) | 200 / 200 | 6.6 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1024 | light | [view](guest__search__1024-light.jpg) | 200 / 200 | 5.1 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1512 | light | [view](guest__search__1512-light.jpg) | 200 / 200 | 5.5 s / 6.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search) | 1920 | light | [view](guest__search__1920-light.jpg) | 200 / 200 | 4.1 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-full) | 440 | light | [view](guest__search-full__440-light.jpg) | 200 / 200 | 5.0 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-full) | 1512 | light | [view](guest__search-full__1512-light.jpg) | 200 / 200 | 5.2 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB&fac=family_home` (search-category) | 440 | light | [view](guest__search-category__440-light.jpg) | 200 / 200 | 3.6 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB&fac=family_home` (search-category) | 1512 | light | [view](guest__search-category__1512-light.jpg) | 200 / 200 | 4.1 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-filters) | 440 | light | [view](guest__search-filters__440-light.jpg) | 200 / 200 | 3.4 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile | before: {"click":"[data-ke='msv2-filters']"}: locator.click: Timeout 6000ms exceeded. |
| guest | `/search?q=Winnipeg%2C+MB` (search-filters-web) | 1512 | light | [view](guest__search-filters-web__1512-light.jpg) | 200 / 200 | 2.7 s / 3.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-map) | 440 | light | [view](guest__search-map__440-light.jpg) | 200 / 200 | 3.3 s / 4.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/search?q=Winnipeg%2C+MB` (search-map) | 1512 | light | [view](guest__search-map__1512-light.jpg) | 200 / 200 | 4.8 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/search?q=Winnipeg%2C+MB&name=zzzzqqqq` (search-empty) | 440 | light | [view](guest__search-empty__440-light.jpg) | 200 / 200 | 4.7 s / 3.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Profile |  |
| guest | `/fr/search?q=Winnipeg%2C+MB` (search-fr) | 440 | light | [view](guest__search-fr__440-light.jpg) | 200 / 200 | 4.5 s / 4.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Profil |  |
| parent | `/search?q=Winnipeg%2C+MB` (search-parent) | 440 | light | [view](parent__search-parent__440-light.jpg) | 200 / 200 | 4.0 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |
| parent | `/search?q=Winnipeg%2C+MB` (search-parent) | 1512 | light | [view](parent__search-parent__1512-light.jpg) | 200 / 200 | 3.8 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |

## Overflow detail


## Console errors and failed requests

