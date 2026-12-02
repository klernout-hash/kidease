# ui-1215: main vs 408ea5aa55691cff9fb181d1bc350c34cbb4fb4a

BEFORE (left): main 8f84d02  
AFTER (right): 408ea5aa55691cff9fb181d1bc350c34cbb4fb4a 408ea5a

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER run on separate CI runners, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 98 | 4.0 s | 6.4 s |
| guest | 36 | 4.0 s | 6.4 s |
| parent | 14 | 4.0 s | 6.4 s |
| daycare | 24 | 5.0 s | 7.6 s |
| staff | 8 | 4.4 s | 6.7 s |
| admin | 8 | 3.5 s | 5.3 s |
| government | 8 | 3.4 s | 5.2 s |

AFTER more than 1 s slower than BEFORE: 96

- guest `/` (home) 834 light: 5.1 s → 6.8 s
- guest `/` (home) 390 light: 4.5 s → 7.3 s
- guest `/` (home) 390 dark: 4.7 s → 7.9 s
- guest `/` (home) 1280 light: 4.1 s → 6.0 s
- guest `/` (home) 834 dark: 3.8 s → 6.5 s
- guest `/` (home) 1280 dark: 4.3 s → 6.8 s
- guest `/` (home) 1440 dark: 3.9 s → 5.7 s
- guest `/` (home) 1440 light: 3.6 s → 6.2 s
- guest `/` (home) 1920 light: 4.0 s → 6.4 s
- guest `/` (home) 1920 dark: 3.4 s → 6.2 s
- guest `/fr` (fr) 390 light: 3.7 s → 6.0 s
- guest `/fr` (fr) 390 dark: 3.5 s → 5.7 s
- guest `/fr` (fr) 834 light: 3.2 s → 6.2 s
- guest `/fr` (fr) 834 dark: 3.5 s → 6.0 s
- guest `/fr` (fr) 1280 light: 3.4 s → 6.0 s
- guest `/fr` (fr) 1440 light: 3.6 s → 5.8 s
- guest `/fr` (fr) 1280 dark: 3.4 s → 6.2 s
- guest `/fr` (fr) 1440 dark: 3.5 s → 6.0 s
- guest `/fr` (fr) 1920 light: 3.3 s → 5.5 s
- guest `/fr` (fr) 1920 dark: 3.7 s → 5.6 s
- guest `/` (search-overlay) 390 light: 3.8 s → 6.0 s
- guest `/` (search-overlay) 390 dark: 3.3 s → 5.5 s
- guest `/` (search-overlay) 1280 light: 3.7 s → 6.1 s
- guest `/` (search-overlay) 1280 dark: 3.3 s → 5.4 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 390 light: 5.2 s → 12.5 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 390 dark: 4.3 s → 11.5 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 834 light: 4.3 s → 10.9 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 834 dark: 4.2 s → 6.7 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 1280 light: 4.2 s → 9.8 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 1280 dark: 5.8 s → 10.7 s
- guest `/search?q=Winnipeg` (search-map) 390 light: 4.2 s → 7.5 s
- guest `/search?q=Winnipeg` (search-map) 390 dark: 5.1 s → 7.8 s
- guest `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) 390 light: 4.0 s → 8.1 s
- guest `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) 390 dark: 6.0 s → 9.9 s
- guest `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) 1280 light: 5.4 s → 9.1 s
- guest `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) 1280 dark: 4.7 s → 9.5 s
- parent `/` (home) 390 light: 3.9 s → 7.4 s
- parent `/` (home) 390 dark: 4.2 s → 6.8 s
- parent `/` (home) 834 light: 4.0 s → 6.8 s
- parent `/parent` (parent) 390 light: 4.4 s → 6.2 s
- parent `/parent` (parent) 390 dark: 4.2 s → 6.4 s
- parent `/` (home) 834 dark: 4.0 s → 7.3 s
- parent `/parent` (parent) 834 light: 4.2 s → 6.5 s
- parent `/inbox?view=family` (inbox-view-family) 960 light: 4.0 s → 6.4 s
- parent `/parent` (parent) 834 dark: 4.3 s → 6.5 s
- parent `/inbox?view=family` (inbox-view-family) 960 dark: 3.8 s → 5.9 s
- parent `/inbox?view=family` (inbox-family-thread) 960 light: 3.8 s → 6.1 s
- parent `/inbox?view=family` (inbox-family-thread) 960 dark: 4.0 s → 6.0 s
- parent `/parent?tab=tours` (parent-tab-tours) 390 light: 4.0 s → 5.8 s
- parent `/parent?tab=tours` (parent-tab-tours) 390 dark: 3.6 s → 5.3 s
- daycare `/provider?desk=today` (provider-desk-today) 320 light: 3.9 s → 5.9 s
- daycare `/provider?desk=today` (provider-desk-today) 320 dark: 4.5 s → 7.2 s
- daycare `/provider?desk=today` (provider-desk-today) 360 light: 4.5 s → 7.0 s
- daycare `/provider?desk=today` (provider-desk-today) 360 dark: 4.0 s → 5.8 s
- daycare `/provider?desk=today` (provider-desk-today) 390 light: 4.9 s → 7.6 s
- daycare `/provider?desk=today` (provider-desk-today) 390 dark: 5.2 s → 7.8 s
- daycare `/provider?desk=today` (provider-desk-today) 834 light: 4.7 s → 7.1 s
- daycare `/provider?desk=today` (provider-desk-today) 834 dark: 4.9 s → 7.6 s
- daycare `/provider?desk=today` (provider-desk-today) 1280 light: 5.0 s → 7.8 s
- daycare `/provider?desk=today` (provider-desk-today) 1280 dark: 4.9 s → 7.3 s
- daycare `/provider?desk=listings` (provider-desk-listings) 834 light: 5.3 s → 8.7 s
- daycare `/provider?desk=employees` (provider-desk-employees) 1280 light: 5.3 s → 8.2 s
- daycare `/provider?desk=listings` (provider-desk-listings) 834 dark: 5.2 s → 8.4 s
- daycare `/provider?desk=employees` (provider-desk-employees) 1280 dark: 5.0 s → 8.8 s
- daycare `/provider?desk=screening` (provider-desk-screening) 1280 light: 5.0 s → 8.9 s
- daycare `/provider?desk=screening` (provider-desk-screening) 1280 dark: 5.0 s → 8.4 s
- daycare `/provider?desk=tours` (provider-desk-tours) 1280 light: 5.0 s → 8.4 s
- daycare `/provider?desk=tours` (provider-desk-tours) 1280 dark: 5.0 s → 8.3 s
- daycare `/provider?desk=requests` (provider-desk-requests) 1280 light: 5.1 s → 8.2 s
- daycare `/inbox?view=centre` (inbox-view-centre) 960 light: 4.0 s → 6.5 s
- daycare `/inbox?view=centre` (inbox-view-centre) 960 dark: 4.3 s → 6.9 s
- daycare `/provider?desk=requests` (provider-desk-requests) 1280 dark: 5.0 s → 7.4 s
- daycare `/menu` (menu) 390 light: 3.5 s → 5.6 s
- daycare `/menu` (menu) 390 dark: 4.1 s → 5.7 s
- staff `/provider?desk=today` (provider-desk-today) 320 dark: 4.3 s → 6.9 s
- staff `/provider?desk=today` (provider-desk-today) 360 light: 4.7 s → 6.7 s
- staff `/provider?desk=today` (provider-desk-today) 360 dark: 4.4 s → 6.5 s
- staff `/provider?desk=today` (provider-desk-today) 390 light: 4.3 s → 7.0 s
- staff `/provider?desk=today` (provider-desk-today) 390 dark: 4.5 s → 6.8 s
- staff `/menu` (menu) 390 light: 4.2 s → 6.4 s
- staff `/menu` (menu) 390 dark: 3.5 s → 5.2 s
- admin `/admin?tab=queue` (admin-tab-queue) 390 light: 3.2 s → 5.1 s
- admin `/admin?tab=queue` (admin-tab-queue) 390 dark: 3.5 s → 5.7 s
- admin `/admin?tab=queue` (admin-tab-queue) 1280 light: 3.4 s → 5.2 s
- admin `/admin?tab=queue` (admin-tab-queue) 1280 dark: 3.5 s → 5.3 s
- admin `/menu` (menu) 390 light: 3.4 s → 5.4 s
- admin `/menu` (menu) 390 dark: 3.5 s → 5.2 s
- admin `/menu` (menu) 1280 light: 3.6 s → 5.6 s
- admin `/menu` (menu) 1280 dark: 3.6 s → 5.2 s
- government `/gov` (gov) 390 light: 3.2 s → 5.3 s
- government `/gov` (gov) 390 dark: 3.6 s → 5.2 s
- government `/gov` (gov) 1280 light: 3.4 s → 5.4 s
- government `/gov` (gov) 1280 dark: 3.4 s → 5.2 s
- government `/menu` (menu) 390 light: 3.5 s → 5.7 s
- government `/menu` (menu) 1280 light: 2.9 s → 4.1 s
- government `/menu` (menu) 1280 dark: 2.8 s → 4.4 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/` (home) | 834 | light | [view](guest__home__834-light.jpg) | 200 / 200 | 5.1 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 390 | light | [view](guest__home__390-light.jpg) | 200 / 200 | 4.5 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 390 | dark | [view](guest__home__390-dark.jpg) | 200 / 200 | 4.7 s / 7.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1280 | light | [view](guest__home__1280-light.jpg) | 200 / 200 | 4.1 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 834 | dark | [view](guest__home__834-dark.jpg) | 200 / 200 | 3.8 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1280 | dark | [view](guest__home__1280-dark.jpg) | 200 / 200 | 4.3 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1440 | dark | [view](guest__home__1440-dark.jpg) | 200 / 200 | 3.9 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1440 | light | [view](guest__home__1440-light.jpg) | 200 / 200 | 3.6 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1920 | light | [view](guest__home__1920-light.jpg) | 200 / 200 | 4.0 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1920 | dark | [view](guest__home__1920-dark.jpg) | 200 / 200 | 3.4 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/fr` (fr) | 390 | light | [view](guest__fr__390-light.jpg) | 200 / 200 | 3.7 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 390 | dark | [view](guest__fr__390-dark.jpg) | 200 / 200 | 3.5 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 834 | light | [view](guest__fr__834-light.jpg) | 200 / 200 | 3.2 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 834 | dark | [view](guest__fr__834-dark.jpg) | 200 / 200 | 3.5 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 1280 | light | [view](guest__fr__1280-light.jpg) | 200 / 200 | 3.4 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 1440 | light | [view](guest__fr__1440-light.jpg) | 200 / 200 | 3.6 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 1280 | dark | [view](guest__fr__1280-dark.jpg) | 200 / 200 | 3.4 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 1440 | dark | [view](guest__fr__1440-dark.jpg) | 200 / 200 | 3.5 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 1920 | light | [view](guest__fr__1920-light.jpg) | 200 / 200 | 3.3 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (fr) | 1920 | dark | [view](guest__fr__1920-dark.jpg) | 200 / 200 | 3.7 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/` (search-overlay) | 390 | light | [view](guest__search-overlay__390-light.jpg) | 200 / 200 | 3.8 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (search-overlay) | 390 | dark | [view](guest__search-overlay__390-dark.jpg) | 200 / 200 | 3.3 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (search-overlay) | 1280 | light | [view](guest__search-overlay__1280-light.jpg) | 200 / 200 | 3.7 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (search-overlay) | 1280 | dark | [view](guest__search-overlay__1280-dark.jpg) | 200 / 200 | 3.3 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 390 | light | [view](guest__search-q-winnipeg__390-light.jpg) | 200 / 200 | 5.2 s / 12.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 390 | dark | [view](guest__search-q-winnipeg__390-dark.jpg) | 200 / 200 | 4.3 s / 11.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 834 | light | [view](guest__search-q-winnipeg__834-light.jpg) | 200 / 200 | 4.3 s / 10.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 834 | dark | [view](guest__search-q-winnipeg__834-dark.jpg) | 200 / 200 | 4.2 s / 6.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 1280 | light | [view](guest__search-q-winnipeg__1280-light.jpg) | 200 / 200 | 4.2 s / 9.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 1280 | dark | [view](guest__search-q-winnipeg__1280-dark.jpg) | 200 / 200 | 5.8 s / 10.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-map) | 390 | light | [view](guest__search-map__390-light.jpg) | 200 / 200 | 4.2 s / 7.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-map) | 390 | dark | [view](guest__search-map__390-dark.jpg) | 200 / 200 | 5.1 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) | 390 | light | [view](guest__daycare-e2e-qa-centre__390-light.jpg) | 200 / 200 | 4.0 s / 8.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) | 390 | dark | [view](guest__daycare-e2e-qa-centre__390-dark.jpg) | 200 / 200 | 6.0 s / 9.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) | 1280 | light | [view](guest__daycare-e2e-qa-centre__1280-light.jpg) | 200 / 200 | 5.4 s / 9.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) | 1280 | dark | [view](guest__daycare-e2e-qa-centre__1280-dark.jpg) | 200 / 200 | 4.7 s / 9.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · For daycares · Help · Sign in |  |
| parent | `/` (home) | 390 | light | [view](parent__home__390-light.jpg) | 200 / 200 | 3.9 s / 7.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| parent | `/` (home) | 390 | dark | [view](parent__home__390-dark.jpg) | 200 / 200 | 4.2 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · Tours · Messages · Me |  |
| parent | `/` (home) | 834 | light | [view](parent__home__834-light.jpg) | 200 / 200 | 4.0 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| parent | `/parent` (parent) | 390 | light | [view](parent__parent__390-light.jpg) | 200 / 200 | 4.4 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/parent` (parent) | 390 | dark | [view](parent__parent__390-dark.jpg) | 200 / 200 | 4.2 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/` (home) | 834 | dark | [view](parent__home__834-dark.jpg) | 200 / 200 | 4.0 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · Tours · Messages · Me |  |
| parent | `/parent` (parent) | 834 | light | [view](parent__parent__834-light.jpg) | 200 / 200 | 4.2 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-view-family) | 960 | light | [view](parent__inbox-view-family__960-light.jpg) | 200 / 200 | 4.0 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/parent` (parent) | 834 | dark | [view](parent__parent__834-dark.jpg) | 200 / 200 | 4.3 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-view-family) | 960 | dark | [view](parent__inbox-view-family__960-dark.jpg) | 200 / 200 | 3.8 s / 5.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-family-thread) | 960 | light | [view](parent__inbox-family-thread__960-light.jpg) | 200 / 200 | 3.8 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-family-thread) | 960 | dark | [view](parent__inbox-family-thread__960-dark.jpg) | 200 / 200 | 4.0 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/parent?tab=tours` (parent-tab-tours) | 390 | light | [view](parent__parent-tab-tours__390-light.jpg) | 200 / 200 | 4.0 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/parent?tab=tours` (parent-tab-tours) | 390 | dark | [view](parent__parent-tab-tours__390-dark.jpg) | 200 / 200 | 3.6 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Explore · Saved · 1Tours · Messages · Me |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 320 | light | [view](daycare__provider-desk-today__320-light.jpg) | 200 / 200 | 3.9 s / 5.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 320 | dark | [view](daycare__provider-desk-today__320-dark.jpg) | 200 / 200 | 4.5 s / 7.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 360 | light | [view](daycare__provider-desk-today__360-light.jpg) | 200 / 200 | 4.5 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 360 | dark | [view](daycare__provider-desk-today__360-dark.jpg) | 200 / 200 | 4.0 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 390 | light | [view](daycare__provider-desk-today__390-light.jpg) | 200 / 200 | 4.9 s / 7.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 390 | dark | [view](daycare__provider-desk-today__390-dark.jpg) | 200 / 200 | 5.2 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 834 | light | [view](daycare__provider-desk-today__834-light.jpg) | 200 / 200 | 4.7 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 834 | dark | [view](daycare__provider-desk-today__834-dark.jpg) | 200 / 200 | 4.9 s / 7.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 1280 | light | [view](daycare__provider-desk-today__1280-light.jpg) | 200 / 200 | 5.0 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 1280 | dark | [view](daycare__provider-desk-today__1280-dark.jpg) | 200 / 200 | 4.9 s / 7.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=listings` (provider-desk-listings) | 834 | light | [view](daycare__provider-desk-listings__834-light.jpg) | 200 / 200 | 5.3 s / 8.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=employees` (provider-desk-employees) | 1280 | light | [view](daycare__provider-desk-employees__1280-light.jpg) | 200 / 200 | 5.3 s / 8.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=listings` (provider-desk-listings) | 834 | dark | [view](daycare__provider-desk-listings__834-dark.jpg) | 200 / 200 | 5.2 s / 8.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=employees` (provider-desk-employees) | 1280 | dark | [view](daycare__provider-desk-employees__1280-dark.jpg) | 200 / 200 | 5.0 s / 8.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=screening` (provider-desk-screening) | 1280 | light | [view](daycare__provider-desk-screening__1280-light.jpg) | 200 / 200 | 5.0 s / 8.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=screening` (provider-desk-screening) | 1280 | dark | [view](daycare__provider-desk-screening__1280-dark.jpg) | 200 / 200 | 5.0 s / 8.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=tours` (provider-desk-tours) | 1280 | light | [view](daycare__provider-desk-tours__1280-light.jpg) | 200 / 200 | 5.0 s / 8.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=tours` (provider-desk-tours) | 1280 | dark | [view](daycare__provider-desk-tours__1280-dark.jpg) | 200 / 200 | 5.0 s / 8.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=requests` (provider-desk-requests) | 1280 | light | [view](daycare__provider-desk-requests__1280-light.jpg) | 200 / 200 | 5.1 s / 8.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/inbox?view=centre` (inbox-view-centre) | 960 | light | [view](daycare__inbox-view-centre__960-light.jpg) | 200 / 200 | 4.0 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/inbox?view=centre` (inbox-view-centre) | 960 | dark | [view](daycare__inbox-view-centre__960-dark.jpg) | 200 / 200 | 4.3 s / 6.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=requests` (provider-desk-requests) | 1280 | dark | [view](daycare__provider-desk-requests__1280-dark.jpg) | 200 / 200 | 5.0 s / 7.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/menu` (menu) | 390 | light | [view](daycare__menu__390-light.jpg) | 200 / 200 | 3.5 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/menu` (menu) | 390 | dark | [view](daycare__menu__390-dark.jpg) | 200 / 200 | 4.1 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · Calendar · Listings · Messages · Menu |  |
| staff | `/provider?desk=today` (provider-desk-today) | 320 | light | [view](staff__provider-desk-today__320-light.jpg) | 200 / 200 | 4.8 s / 5.8 s | 0 / 0 | 1 / 1 | 1 / 1 | none / none | light / light | Today · My room · Messages · Me |  |
| staff | `/provider?desk=today` (provider-desk-today) | 320 | dark | [view](staff__provider-desk-today__320-dark.jpg) | 200 / 200 | 4.3 s / 6.9 s | 0 / 0 | 1 / 1 | 1 / 1 | none / none | dark / dark | Today · My room · Messages · Me |  |
| staff | `/provider?desk=today` (provider-desk-today) | 360 | light | [view](staff__provider-desk-today__360-light.jpg) | 200 / 200 | 4.7 s / 6.7 s | 0 / 0 | 1 / 0 | 1 / 0 | none / none | light / light | Today · My room · Messages · Me |  |
| staff | `/provider?desk=today` (provider-desk-today) | 360 | dark | [view](staff__provider-desk-today__360-dark.jpg) | 200 / 200 | 4.4 s / 6.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · My room · Messages · Me |  |
| staff | `/provider?desk=today` (provider-desk-today) | 390 | light | [view](staff__provider-desk-today__390-light.jpg) | 200 / 200 | 4.3 s / 7.0 s | 0 / 0 | 2 / 1 | 2 / 1 | none / none | light / light | Today · My room · Messages · Me |  |
| staff | `/provider?desk=today` (provider-desk-today) | 390 | dark | [view](staff__provider-desk-today__390-dark.jpg) | 200 / 200 | 4.5 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · My room · Messages · Me |  |
| staff | `/menu` (menu) | 390 | light | [view](staff__menu__390-light.jpg) | 200 / 200 | 4.2 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · My room · Messages · Me |  |
| staff | `/menu` (menu) | 390 | dark | [view](staff__menu__390-dark.jpg) | 200 / 200 | 3.5 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Today · My room · Messages · Me |  |
| admin | `/admin?tab=queue` (admin-tab-queue) | 390 | light | [view](admin__admin-tab-queue__390-light.jpg) | 200 / 200 | 3.2 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| admin | `/admin?tab=queue` (admin-tab-queue) | 390 | dark | [view](admin__admin-tab-queue__390-dark.jpg) | 200 / 200 | 3.5 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Queue · Centres · Users · Menu |  |
| admin | `/admin?tab=queue` (admin-tab-queue) | 1280 | light | [view](admin__admin-tab-queue__1280-light.jpg) | 200 / 200 | 3.4 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| admin | `/admin?tab=queue` (admin-tab-queue) | 1280 | dark | [view](admin__admin-tab-queue__1280-dark.jpg) | 200 / 200 | 3.5 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Queue · Centres · Users · Menu |  |
| admin | `/menu` (menu) | 390 | light | [view](admin__menu__390-light.jpg) | 200 / 200 | 3.4 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| admin | `/menu` (menu) | 390 | dark | [view](admin__menu__390-dark.jpg) | 200 / 200 | 3.5 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Queue · Centres · Users · Menu |  |
| admin | `/menu` (menu) | 1280 | light | [view](admin__menu__1280-light.jpg) | 200 / 200 | 3.6 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| admin | `/menu` (menu) | 1280 | dark | [view](admin__menu__1280-dark.jpg) | 200 / 200 | 3.6 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Queue · Centres · Users · Menu |  |
| government | `/gov` (gov) | 390 | light | [view](government__gov__390-light.jpg) | 200 / 200 | 3.2 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/gov` (gov) | 390 | dark | [view](government__gov__390-dark.jpg) | 200 / 200 | 3.6 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/gov` (gov) | 1280 | light | [view](government__gov__1280-light.jpg) | 200 / 200 | 3.4 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/gov` (gov) | 1280 | dark | [view](government__gov__1280-dark.jpg) | 200 / 200 | 3.4 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/menu` (menu) | 390 | light | [view](government__menu__390-light.jpg) | 200 / 200 | 3.5 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/menu` (menu) | 390 | dark | [view](government__menu__390-dark.jpg) | 200 / 200 | 3.3 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/menu` (menu) | 1280 | light | [view](government__menu__1280-light.jpg) | 200 / 200 | 2.9 s / 4.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/menu` (menu) | 1280 | dark | [view](government__menu__1280-dark.jpg) | 200 / 200 | 2.8 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | dark / dark | Overview · Centres · Inspections · Reports · Menu |  |

## Overflow detail


## Console errors and failed requests

- **staff `/provider?desk=today` (provider-desk-today) 320 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 403 ()
  - BEFORE request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
  - AFTER console: Failed to load resource: the server responded with a status of 403 ()
  - AFTER request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
- **staff `/provider?desk=today` (provider-desk-today) 320 dark**
  - BEFORE console: Failed to load resource: the server responded with a status of 403 ()
  - BEFORE request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
  - AFTER console: Failed to load resource: the server responded with a status of 403 ()
  - AFTER request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
- **staff `/provider?desk=today` (provider-desk-today) 360 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 403 ()
  - BEFORE request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
- **staff `/provider?desk=today` (provider-desk-today) 390 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 403 ()
  - BEFORE request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
  - AFTER console: Failed to load resource: the server responded with a status of 403 ()
  - AFTER request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
