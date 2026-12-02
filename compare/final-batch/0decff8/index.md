# final-batch: da20b8fcd0cbda7d9c06d3c53faacd60db0cfad0 vs 0decff85de1fc2aefa1e883bb27c56569f3eadfd

BEFORE (left): da20b8fcd0cbda7d9c06d3c53faacd60db0cfad0 da20b8f  
AFTER (right): 0decff85de1fc2aefa1e883bb27c56569f3eadfd 0decff8

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER run on separate CI runners, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 33 | 3.2 s | 6.2 s |
| guest | 9 | 4.2 s | 7.5 s |
| parent | 10 | 3.2 s | 6.2 s |
| daycare | 9 | 3.2 s | 6.1 s |
| staff | 1 | 3.4 s | 6.7 s |
| admin | 2 | 3.4 s | 5.4 s |
| government | 2 | 3.3 s | 5.4 s |

AFTER more than 1 s slower than BEFORE: 33

- guest `/search?q=Winnipeg` (search-q-winnipeg) 390 light: 4.4 s → 7.4 s
- guest `/` (home) 390 light: 4.3 s → 7.8 s
- guest `/` (home) 1280 light: 4.2 s → 7.8 s
- guest `/search?q=Winnipeg` (search-q-winnipeg) 1280 light: 4.0 s → 6.0 s
- guest `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) 390 light: 4.7 s → 8.0 s
- guest `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) 1280 light: 4.8 s → 9.3 s
- guest `/login` (login) 390 light: 3.4 s → 6.2 s
- guest `/fr/login` (login-fr) 390 light: 3.1 s → 5.1 s
- guest `/fr` (home-fr) 390 light: 4.1 s → 7.5 s
- parent `/` (parent-home) 390 light: 3.1 s → 6.3 s
- parent `/inbox?view=family` (inbox-view-family) 390 light: 3.1 s → 4.7 s
- parent `/` (parent-home) 1280 light: 3.3 s → 7.0 s
- parent `/inbox?view=family` (inbox-view-family) 1280 light: 3.2 s → 6.2 s
- parent `/inbox?view=family` (inbox-family-thread) 390 light: 3.2 s → 6.3 s
- parent `/menu` (parent-menu) 390 light: 3.2 s → 5.7 s
- parent `/account?tab=profile&section=appearance&desk=parent` (settings-appearance) 390 light: 2.4 s → 5.1 s
- parent `/menu?screen=language` (settings-language) 390 light: 2.4 s → 4.8 s
- parent `/fr` (parent-home-fr) 390 light: 3.2 s → 7.0 s
- parent `/fr/menu` (parent-menu-fr) 390 light: 2.9 s → 5.1 s
- daycare `/provider?desk=today` (provider-desk-today) 390 light: 2.7 s → 5.2 s
- daycare `/provider?desk=today` (provider-desk-today) 1280 light: 3.1 s → 8.2 s
- daycare `/provider?desk=calendar` (provider-desk-calendar) 390 light: 3.2 s → 6.8 s
- daycare `/provider?desk=listings` (provider-desk-listings) 390 light: 3.5 s → 6.1 s
- daycare `/inbox?view=centre` (inbox-view-centre) 390 light: 3.3 s → 6.4 s
- daycare `/provider?desk=listings` (provider-desk-listings) 1280 light: 4.4 s → 7.8 s
- daycare `/menu` (daycare-menu) 390 light: 2.6 s → 5.0 s
- daycare `/fr/provider?desk=today` (today-fr) 390 light: 2.9 s → 5.3 s
- daycare `/provider?desk=today` (today-ar) 390 light: 3.4 s → 6.0 s
- staff `/provider?desk=today` (staff-today) 390 light: 3.4 s → 6.7 s
- admin `/admin?tab=queue` (admin-tab-queue) 390 light: 2.6 s → 5.4 s
- admin `/admin?tab=queue` (admin-tab-queue) 1280 light: 3.4 s → 5.0 s
- government `/gov` (gov) 390 light: 3.3 s → 5.4 s
- government `/gov` (gov) 1280 light: 1.8 s → 3.3 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 390 | light | [view](guest__search-q-winnipeg__390-light.jpg) | 200 / 200 | 4.4 s / 7.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 390 | light | [view](guest__home__390-light.jpg) | 200 / 200 | 4.3 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/` (home) | 1280 | light | [view](guest__home__1280-light.jpg) | 200 / 200 | 4.2 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/search?q=Winnipeg` (search-q-winnipeg) | 1280 | light | [view](guest__search-q-winnipeg__1280-light.jpg) | 200 / 200 | 4.0 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) | 390 | light | [view](guest__daycare-e2e-qa-centre__390-light.jpg) | 200 / 200 | 4.7 s / 8.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/daycare/e2e-qa-centre` (daycare-e2e-qa-centre) | 1280 | light | [view](guest__daycare-e2e-qa-centre__1280-light.jpg) | 200 / 200 | 4.8 s / 9.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/login` (login) | 390 | light | [view](guest__login__390-light.jpg) | 200 / 200 | 3.4 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · For daycares · Help · Sign in |  |
| guest | `/fr/login` (login-fr) | 390 | light | [view](guest__login-fr__390-light.jpg) | 200 / 200 | 3.1 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| guest | `/fr` (home-fr) | 390 | light | [view](guest__home-fr__390-light.jpg) | 200 / 200 | 4.1 s / 7.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Pour les garderies · Aide · Connexion |  |
| parent | `/` (parent-home) | 390 | light | [view](parent__parent-home__390-light.jpg) | 200 / 200 | 3.1 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-view-family) | 390 | light | [view](parent__inbox-view-family__390-light.jpg) | 200 / 200 | 3.1 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/` (parent-home) | 1280 | light | [view](parent__parent-home__1280-light.jpg) | 200 / 200 | 3.3 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-view-family) | 1280 | light | [view](parent__inbox-view-family__1280-light.jpg) | 200 / 200 | 3.2 s / 6.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/inbox?view=family` (inbox-family-thread) | 390 | light | [view](parent__inbox-family-thread__390-light.jpg) | 200 / 200 | 3.2 s / 6.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/menu` (parent-menu) | 390 | light | [view](parent__parent-menu__390-light.jpg) | 200 / 200 | 3.2 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/account?tab=profile&section=appearance&desk=parent` (settings-appearance) | 390 | light | [view](parent__settings-appearance__390-light.jpg) | 200 / 200 | 2.4 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/menu?screen=language` (settings-language) | 390 | light | [view](parent__settings-language__390-light.jpg) | 200 / 200 | 2.4 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · 1Tours · Messages · Me |  |
| parent | `/fr` (parent-home-fr) | 390 | light | [view](parent__parent-home-fr__390-light.jpg) | 200 / 200 | 3.2 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Visites · Messagerie · Moi |  |
| parent | `/fr/menu` (parent-menu-fr) | 390 | light | [view](parent__parent-menu-fr__390-light.jpg) | 200 / 200 | 2.9 s / 5.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · 1Visites · Messagerie · Moi |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 390 | light | [view](daycare__provider-desk-today__390-light.jpg) | 200 / 200 | 2.7 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=today` (provider-desk-today) | 1280 | light | [view](daycare__provider-desk-today__1280-light.jpg) | 200 / 200 | 3.1 s / 8.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=calendar` (provider-desk-calendar) | 390 | light | [view](daycare__provider-desk-calendar__390-light.jpg) | 200 / 200 | 3.2 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=listings` (provider-desk-listings) | 390 | light | [view](daycare__provider-desk-listings__390-light.jpg) | 200 / 200 | 3.5 s / 6.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/inbox?view=centre` (inbox-view-centre) | 390 | light | [view](daycare__inbox-view-centre__390-light.jpg) | 200 / 200 | 3.3 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/provider?desk=listings` (provider-desk-listings) | 1280 | light | [view](daycare__provider-desk-listings__1280-light.jpg) | 200 / 200 | 4.4 s / 7.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/menu` (daycare-menu) | 390 | light | [view](daycare__daycare-menu__390-light.jpg) | 200 / 200 | 2.6 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| daycare | `/fr/provider?desk=today` (today-fr) | 390 | light | [view](daycare__today-fr__390-light.jpg) | 200 / 200 | 2.9 s / 5.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Aujourd’hui · Calendrier · Fiches · Messagerie · Menu |  |
| daycare | `/provider?desk=today` (today-ar) | 390 | light | [view](daycare__today-ar__390-light.jpg) | 200 / 200 | 3.4 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | اليوم · التقويم · قوائمي · الرسائل · القائمة |  |
| staff | `/provider?desk=today` (staff-today) | 390 | light | [view](staff__staff-today__390-light.jpg) | 200 / 200 | 3.4 s / 6.7 s | 0 / 0 | 1 / 0 | 1 / 0 | none / none | light / light | Today · My room · Messages · Me |  |
| admin | `/admin?tab=queue` (admin-tab-queue) | 390 | light | [view](admin__admin-tab-queue__390-light.jpg) | 200 / 200 | 2.6 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| admin | `/admin?tab=queue` (admin-tab-queue) | 1280 | light | [view](admin__admin-tab-queue__1280-light.jpg) | 200 / 200 | 3.4 s / 5.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |
| government | `/gov` (gov) | 390 | light | [view](government__gov__390-light.jpg) | 200 / 200 | 3.3 s / 5.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |
| government | `/gov` (gov) | 1280 | light | [view](government__gov__1280-light.jpg) | 200 / 200 | 1.8 s / 3.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Centres · Inspections · Reports · Menu |  |

## Overflow detail


## Console errors and failed requests

- **staff `/provider?desk=today` (staff-today) 390 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 403 ()
  - BEFORE request: GET /_serverFn/66b0e337c0bd9c219a18c3a39097a5b685d22a657d2135b3c8ac9f83c5eaf10e HTTP 403
