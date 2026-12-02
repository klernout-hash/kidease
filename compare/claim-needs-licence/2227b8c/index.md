# claim-needs-licence: main vs claude/claim-needs-licence

BEFORE (left): main 8e7ee15  
AFTER (right): claude/claim-needs-licence 2227b8c

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 2 | 4.5 s | 4.7 s |
| admin | 2 | 4.5 s | 4.7 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| admin | `/admin?tab=queue&stat=waiting` (admin-approve-no-file) | 1280 | light | [view](admin__admin-approve-no-file__1280-light.jpg) | 200 / 200 | 4.5 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu | before: {"click":"[data-ke='approval-health']","optional":true}: locator.click: Timeout 6000ms exceeded. |
| admin | `/admin?tab=queue&stat=waiting` (admin-approve-qa) | 1280 | light | [view](admin__admin-approve-qa__1280-light.jpg) | 200 / 200 | 4.2 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |

## Overflow detail


## Console errors and failed requests

