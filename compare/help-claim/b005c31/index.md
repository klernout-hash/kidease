# help-claim: main vs claude/help-claim-look

BEFORE (left): main a46b19a  
AFTER (right): claude/help-claim-look b005c31

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 17 | 3.9 s | 3.9 s |
| guest | 16 | 4.1 s | 3.9 s |
| daycare | 1 | 2.4 s | 2.8 s |

AFTER more than 1 s slower than BEFORE: 4

- guest `/help` (help-search) 390 light: 2.2 s → 3.4 s
- guest `/claim` (claim) 834 light: 2.8 s → 3.9 s
- guest `/claim` (claim) 1512 light: 2.7 s → 4.2 s
- guest `/claim` (claim-search) 390 light: 2.8 s → 3.9 s

Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/help` (help) | 390 | light | [view](guest__help__390-light.jpg) | 200 / 200 | 4.6 s / 4.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/help` (help) | 834 | light | [view](guest__help__834-light.jpg) | 200 / 200 | 4.9 s / 4.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/help` (help) | 1512 | light | [view](guest__help__1512-light.jpg) | 200 / 200 | 4.5 s / 5.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr/help` (help-fr) | 390 | light | [view](guest__help-fr__390-light.jpg) | 200 / 200 | 3.9 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Visites · Messagerie · Profil |  |
| guest | `/help` (help-topic) | 390 | light | [view](guest__help-topic__390-light.jpg) | 200 / 200 | 4.1 s / 3.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile | before: {"click":"[data-ke='help-topic'][data-topic='daycares']","optional":true}: locator.click: Timeout 6000ms exceeded.; before: {"click":"[data-ke='help-topic-panel'] [data-ke='help-article'] > summary","opti: locator.click: Timeout 6000ms exceeded. |
| guest | `/help` (help-topic) | 1512 | light | [view](guest__help-topic__1512-light.jpg) | 200 / 200 | 4.8 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile | before: {"click":"[data-ke='help-topic'][data-topic='daycares']","optional":true}: locator.click: Timeout 6000ms exceeded.; before: {"click":"[data-ke='help-topic-panel'] [data-ke='help-article'] > summary","opti: locator.click: Timeout 6000ms exceeded. |
| guest | `/help` (help-search) | 390 | light | [view](guest__help-search__390-light.jpg) | 200 / 200 | 2.2 s / 3.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile | before: {"fill":"[data-ke='help-guide-search']","value":"tour","optional":true}: locator.fill: Timeout 6000ms exceeded.; before: {"click":"[data-ke='help-guide'] [data-ke='help-article'] > summary","optional":: locator.click: Timeout 6000ms exceeded. |
| guest | `/claim` (claim) | 390 | light | [view](guest__claim__390-light.jpg) | 200 / 200 | 2.9 s / 3.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/help` (help-message) | 390 | light | [view](guest__help-message__390-light.jpg) | 200 / 200 | 3.1 s / 3.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile | before: {"click":"[data-ke='help-message-open']","optional":true}: locator.click: Timeout 6000ms exceeded.; before: {"click":"[aria-controls='safety-contacts']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| guest | `/claim` (claim) | 834 | light | [view](guest__claim__834-light.jpg) | 200 / 200 | 2.8 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/claim` (claim) | 1512 | light | [view](guest__claim__1512-light.jpg) | 200 / 200 | 2.7 s / 4.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr/claim` (claim-fr) | 390 | light | [view](guest__claim-fr__390-light.jpg) | 200 / 200 | 2.8 s / 3.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explorer · Favoris · Visites · Messagerie · Profil |  |
| guest | `/claim` (claim-search) | 390 | light | [view](guest__claim-search__390-light.jpg) | 200 / 200 | 2.8 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/claim` (claim-search) | 1512 | light | [view](guest__claim-search__1512-light.jpg) | 200 / 200 | 5.6 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/claim` (claim-no-match) | 390 | light | [view](guest__claim-no-match__390-light.jpg) | 200 / 200 | 6.2 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| daycare | `/claim` (claim-daycare) | 390 | light | [view](daycare__claim-daycare__390-light.jpg) | 200 / 200 | 2.4 s / 2.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Today · Calendar · Listings · Messages · Menu |  |
| guest | `/claim` (claim-hand) | 390 | light | [view](guest__claim-hand__390-light.jpg) | 200 / 200 | 7.4 s / 3.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |

## Overflow detail


## Console errors and failed requests

