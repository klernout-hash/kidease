# listing-first-paint: main vs claude/listing-first-paint

BEFORE (left): main b3bb359  
AFTER (right): claude/listing-first-paint 065ff8b

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 3.8 s | 3.9 s |
| guest | 9 | 3.8 s | 3.9 s |
| parent | 1 | – | – |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/daycare/e2e-qa-centre` (joined-first) | 1512 | light | [view](guest__joined-first__1512-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-first) | 390 | light | [view](guest__joined-first__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) | 390 | light | [view](guest__not-joined-first__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) | 1512 | light | [view](guest__not-joined-first__1512-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 390 | light | [view](guest__joined-loaded__390-light.jpg) | 200 / 200 | 5.7 s / 6.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 1512 | light | [view](guest__joined-loaded__1512-light.jpg) | 200 / 200 | 3.8 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr/daycare/e2e-qa-centre` (joined-first-fr) | 390 | light | [view](guest__joined-first-fr__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 390 | light | [view](guest__not-joined-loaded__390-light.jpg) | 200 / 200 | 3.0 s / 2.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| parent | `/daycare/e2e-qa-centre` (joined-first-parent) | 390 | light | [view](parent__joined-first-parent__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 1512 | light | [view](guest__not-joined-loaded__1512-light.jpg) | 200 / 200 | 3.3 s / 3.1 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |

## Overflow detail


## Console errors and failed requests

- **guest `/daycare/e2e-qa-centre` (joined-first) 1512 light**
  - BEFORE request: GET /assets/index-BLF1jccR.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-B6gC8peT.js csp
  - BEFORE request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - BEFORE request: GET /assets/empty-state-Dz1oXlQc.js csp
  - BEFORE request: GET /assets/search-uUe9KXoP.js csp
  - BEFORE request: GET /assets/button-BhRfB8PC.js csp
  - BEFORE request: GET /assets/dist-CCf0VtSd.js csp
  - BEFORE request: GET /assets/role-chrome-C1_GqJaN.js csp
  - BEFORE request: GET /assets/shell-BwJTNIBD.js csp
  - AFTER request: GET /assets/index-DfkzkUAR.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-B6gC8peT.js csp
  - AFTER request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - AFTER request: GET /assets/empty-state-Dz1oXlQc.js csp
  - AFTER request: GET /assets/search-uUe9KXoP.js csp
  - AFTER request: GET /assets/button-BhRfB8PC.js csp
  - AFTER request: GET /assets/dist-CCf0VtSd.js csp
  - AFTER request: GET /assets/role-chrome-C1_GqJaN.js csp
  - AFTER request: GET /assets/shell-BwJTNIBD.js csp
- **guest `/daycare/e2e-qa-centre` (joined-first) 390 light**
  - BEFORE request: GET /assets/index-BLF1jccR.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-B6gC8peT.js csp
  - BEFORE request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - BEFORE request: GET /assets/empty-state-Dz1oXlQc.js csp
  - BEFORE request: GET /assets/search-uUe9KXoP.js csp
  - BEFORE request: GET /assets/button-BhRfB8PC.js csp
  - BEFORE request: GET /assets/dist-CCf0VtSd.js csp
  - BEFORE request: GET /assets/role-chrome-C1_GqJaN.js csp
  - BEFORE request: GET /assets/shell-BwJTNIBD.js csp
  - AFTER request: GET /assets/index-DfkzkUAR.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-B6gC8peT.js csp
  - AFTER request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - AFTER request: GET /assets/empty-state-Dz1oXlQc.js csp
  - AFTER request: GET /assets/search-uUe9KXoP.js csp
  - AFTER request: GET /assets/button-BhRfB8PC.js csp
  - AFTER request: GET /assets/dist-CCf0VtSd.js csp
  - AFTER request: GET /assets/role-chrome-C1_GqJaN.js csp
  - AFTER request: GET /assets/shell-BwJTNIBD.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 390 light**
  - BEFORE request: GET /assets/index-BLF1jccR.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-B6gC8peT.js csp
  - BEFORE request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - BEFORE request: GET /assets/empty-state-Dz1oXlQc.js csp
  - BEFORE request: GET /assets/search-uUe9KXoP.js csp
  - BEFORE request: GET /assets/button-BhRfB8PC.js csp
  - BEFORE request: GET /assets/dist-CCf0VtSd.js csp
  - BEFORE request: GET /assets/role-chrome-C1_GqJaN.js csp
  - BEFORE request: GET /assets/shell-BwJTNIBD.js csp
  - AFTER request: GET /assets/index-DfkzkUAR.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-B6gC8peT.js csp
  - AFTER request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - AFTER request: GET /assets/empty-state-Dz1oXlQc.js csp
  - AFTER request: GET /assets/search-uUe9KXoP.js csp
  - AFTER request: GET /assets/button-BhRfB8PC.js csp
  - AFTER request: GET /assets/dist-CCf0VtSd.js csp
  - AFTER request: GET /assets/role-chrome-C1_GqJaN.js csp
  - AFTER request: GET /assets/shell-BwJTNIBD.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 1512 light**
  - BEFORE request: GET /assets/index-BLF1jccR.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-B6gC8peT.js csp
  - BEFORE request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - BEFORE request: GET /assets/empty-state-Dz1oXlQc.js csp
  - BEFORE request: GET /assets/search-uUe9KXoP.js csp
  - BEFORE request: GET /assets/button-BhRfB8PC.js csp
  - BEFORE request: GET /assets/dist-CCf0VtSd.js csp
  - BEFORE request: GET /assets/role-chrome-C1_GqJaN.js csp
  - BEFORE request: GET /assets/shell-BwJTNIBD.js csp
  - AFTER request: GET /assets/index-DfkzkUAR.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-B6gC8peT.js csp
  - AFTER request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - AFTER request: GET /assets/empty-state-Dz1oXlQc.js csp
  - AFTER request: GET /assets/search-uUe9KXoP.js csp
  - AFTER request: GET /assets/button-BhRfB8PC.js csp
  - AFTER request: GET /assets/dist-CCf0VtSd.js csp
  - AFTER request: GET /assets/role-chrome-C1_GqJaN.js csp
  - AFTER request: GET /assets/shell-BwJTNIBD.js csp
- **guest `/fr/daycare/e2e-qa-centre` (joined-first-fr) 390 light**
  - BEFORE request: GET /assets/index-BLF1jccR.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-B6gC8peT.js csp
  - BEFORE request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - BEFORE request: GET /assets/empty-state-Dz1oXlQc.js csp
  - BEFORE request: GET /assets/search-uUe9KXoP.js csp
  - BEFORE request: GET /assets/button-BhRfB8PC.js csp
  - BEFORE request: GET /assets/dist-CCf0VtSd.js csp
  - BEFORE request: GET /assets/role-chrome-C1_GqJaN.js csp
  - BEFORE request: GET /assets/shell-BwJTNIBD.js csp
  - AFTER request: GET /assets/index-DfkzkUAR.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-B6gC8peT.js csp
  - AFTER request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - AFTER request: GET /assets/empty-state-Dz1oXlQc.js csp
  - AFTER request: GET /assets/search-uUe9KXoP.js csp
  - AFTER request: GET /assets/button-BhRfB8PC.js csp
  - AFTER request: GET /assets/dist-CCf0VtSd.js csp
  - AFTER request: GET /assets/role-chrome-C1_GqJaN.js csp
  - AFTER request: GET /assets/shell-BwJTNIBD.js csp
- **parent `/daycare/e2e-qa-centre` (joined-first-parent) 390 light**
  - BEFORE request: GET /assets/index-BLF1jccR.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-B6gC8peT.js csp
  - BEFORE request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - BEFORE request: GET /assets/empty-state-Dz1oXlQc.js csp
  - BEFORE request: GET /assets/search-uUe9KXoP.js csp
  - BEFORE request: GET /assets/button-BhRfB8PC.js csp
  - BEFORE request: GET /assets/dist-CCf0VtSd.js csp
  - BEFORE request: GET /assets/role-chrome-C1_GqJaN.js csp
  - BEFORE request: GET /assets/shell-BwJTNIBD.js csp
  - AFTER request: GET /assets/index-DfkzkUAR.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-B6gC8peT.js csp
  - AFTER request: GET /assets/useNavigate-Cd2o2S8t.js csp
  - AFTER request: GET /assets/empty-state-Dz1oXlQc.js csp
  - AFTER request: GET /assets/search-uUe9KXoP.js csp
  - AFTER request: GET /assets/button-BhRfB8PC.js csp
  - AFTER request: GET /assets/dist-CCf0VtSd.js csp
  - AFTER request: GET /assets/role-chrome-C1_GqJaN.js csp
  - AFTER request: GET /assets/shell-BwJTNIBD.js csp
