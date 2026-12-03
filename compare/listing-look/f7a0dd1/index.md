# listing-look: main vs claude/listing-look

BEFORE (left): main a46b19a  
AFTER (right): claude/listing-look f7a0dd1

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 9 | 7.5 s | 7.1 s |
| guest | 7 | 7.7 s | 7.1 s |
| parent | 2 | 7.5 s | 7.2 s |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/daycare/e2e-qa-centre` (listing) | 440 | light | [view](guest__listing__440-light.jpg) | 200 / 200 | 10.0 s / 10.3 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 390 | light | [view](guest__listing__390-light.jpg) | 200 / 200 | 10.2 s / 10.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 834 | light | [view](guest__listing__834-light.jpg) | 200 / 200 | 10.2 s / 10.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-north-centre` (listing-north) | 390 | light | [view](guest__listing-north__390-light.jpg) | 404 / 404 | 6.9 s / 5.6 s | 0 / 0 | 1 / 1 | 1 / 1 | none / none | light / light | Explore · Saved · Tours · Messages · Profile |  |
| guest | `/daycare/e2e-qa-centre` (listing) | 1512 | light | [view](guest__listing__1512-light.jpg) | 200 / 200 | 7.7 s / 7.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/daycare/e2e-north-centre` (listing-north) | 1512 | light | [view](guest__listing-north__1512-light.jpg) | 404 / 404 | 6.8 s / 7.0 s | 0 / 0 | 1 / 1 | 1 / 1 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr/daycare/e2e-qa-centre` (listing-fr) | 390 | light | [view](guest__listing-fr__390-light.jpg) | 200 / 200 | 7.3 s / 6.8 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/daycare/e2e-qa-centre` (listing-parent) | 390 | light | [view](parent__listing-parent__390-light.jpg) | 200 / 200 | 7.3 s / 7.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/daycare/e2e-qa-centre` (listing-parent) | 1512 | light | [view](parent__listing-parent__1512-light.jpg) | 200 / 200 | 7.5 s / 7.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Tours · Messages · EPMeProfile |  |

## Overflow detail


## Console errors and failed requests

- **guest `/daycare/e2e-north-centre` (listing-north) 390 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /daycare/e2e-north-centre HTTP 404
  - AFTER console: Failed to load resource: the server responded with a status of 404 ()
  - AFTER request: GET /daycare/e2e-north-centre HTTP 404
- **guest `/daycare/e2e-north-centre` (listing-north) 1512 light**
  - BEFORE console: Failed to load resource: the server responded with a status of 404 ()
  - BEFORE request: GET /daycare/e2e-north-centre HTTP 404
  - AFTER console: Failed to load resource: the server responded with a status of 404 ()
  - AFTER request: GET /daycare/e2e-north-centre HTTP 404
