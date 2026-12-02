# claim-needs-licence: main vs claude/licence-document-upload

BEFORE (left): main 8e7ee15  
AFTER (right): claude/licence-document-upload 5082669

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 1 | 2.4 s | 2.2 s |
| admin | 1 | 2.4 s | 2.2 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| admin | `/admin?tab=queue&stat=waiting` (admin-approve) | 1280 | light | [view](admin__admin-approve__1280-light.jpg) | 200 / 200 | 2.4 s / 2.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Overview · Queue · Centres · Users · Menu |  |

## Overflow detail


## Console errors and failed requests

