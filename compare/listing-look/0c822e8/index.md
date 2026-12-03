# listing-look: main vs claude/listing-look

BEFORE (left): main a46b19a  
AFTER (right): claude/listing-look 0c822e8

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 5.0 s | 4.6 s |
| guest | 8 | 5.0 s | 4.7 s |
| parent | 2 | 5.0 s | 4.4 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/daycare/e2e-qa-centre` (listing) | 440 | light | [view](guest__listing__440-light.jpg) | 200 / 200 | 5.7 s / 5.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 390 | light | [view](guest__listing__390-light.jpg) | 200 / 200 | 5.7 s / 5.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 834 | light | [view](guest__listing__834-light.jpg) | 200 / 200 | 5.9 s / 5.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 1512 | light | [view](guest__listing__1512-light.jpg) | 200 / 200 | 4.8 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (listing-not-joined) | 390 | light | [view](guest__listing-not-joined__390-light.jpg) | 200 / 200 | 5.0 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (listing-not-joined) | 834 | light | [view](guest__listing-not-joined__834-light.jpg) | 200 / 200 | 4.6 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (listing-not-joined) | 1512 | light | [view](guest__listing-not-joined__1512-light.jpg) | 200 / 200 | 4.4 s / 4.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr/daycare/e2e-qa-centre` (listing-fr) | 390 | light | [view](guest__listing-fr__390-light.jpg) | 200 / 200 | 4.4 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/daycare/e2e-qa-centre` (listing-parent) | 390 | light | [view](parent__listing-parent__390-light.jpg) | 200 / 200 | 5.0 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/daycare/e2e-qa-centre` (listing-parent) | 1512 | light | [view](parent__listing-parent__1512-light.jpg) | 200 / 200 | 2.2 s / 2.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |

## Overflow detail


## Console errors and failed requests

