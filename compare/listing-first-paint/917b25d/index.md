# listing-first-paint: main vs claude/listing-first-paint

BEFORE (left): main 6b1ba6e  
AFTER (right): claude/listing-first-paint 917b25d

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 5.2 s | 5.6 s |
| guest | 9 | 5.2 s | 5.6 s |
| parent | 1 | – | – |

AFTER more than 1 s slower than BEFORE: 0


Skeleton still on screen at capture: BEFORE 0, AFTER 0


## Screens

| Desk | Screen | Width | Theme | Side-by-side | Status B / A | Time to content B / A | Skeletons B / A | Console errors B / A | Failed requests B / A | Overflow B / A | Theme seen B / A | Tabs (AFTER) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| guest | `/daycare/e2e-qa-centre` (joined-first) | 390 | light | [view](guest__joined-first__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-first) | 1512 | light | [view](guest__joined-first__1512-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) | 390 | light | [view](guest__not-joined-first__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) | 1512 | light | [view](guest__not-joined-first__1512-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 390 | light | [view](guest__joined-loaded__390-light.jpg) | 200 / 200 | 7.6 s / 8.2 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 1512 | light | [view](guest__joined-loaded__1512-light.jpg) | 200 / 200 | 5.2 s / 5.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/fr/daycare/e2e-qa-centre` (joined-first-fr) | 390 | light | [view](guest__joined-first-fr__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| parent | `/daycare/e2e-qa-centre` (joined-first-parent) | 390 | light | [view](parent__joined-first-parent__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 390 | light | [view](guest__not-joined-loaded__390-light.jpg) | 200 / 200 | 4.4 s / 3.9 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 1512 | light | [view](guest__not-joined-loaded__1512-light.jpg) | 200 / 200 | 4.3 s / 4.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |

## Overflow detail


## Console errors and failed requests

- **guest `/daycare/e2e-qa-centre` (joined-first) 390 light**
  - BEFORE request: GET /assets/index-BpCJtpdj.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-DmttZnPg.js csp
  - BEFORE request: GET /assets/useNavigate-B0-QawdJ.js csp
  - BEFORE request: GET /assets/empty-state-Kb7jggN6.js csp
  - BEFORE request: GET /assets/search-CrVQGJCn.js csp
  - BEFORE request: GET /assets/button-Di2nhmLU.js csp
  - BEFORE request: GET /assets/dist-CNZhRbu4.js csp
  - BEFORE request: GET /assets/role-chrome-xSYI4aHz.js csp
  - BEFORE request: GET /assets/shell-Djmkpo45.js csp
  - AFTER request: GET /assets/index-9_BDBxQx.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-DmttZnPg.js csp
  - AFTER request: GET /assets/useNavigate-B0-QawdJ.js csp
  - AFTER request: GET /assets/empty-state-Kb7jggN6.js csp
  - AFTER request: GET /assets/search-CrVQGJCn.js csp
  - AFTER request: GET /assets/button-Di2nhmLU.js csp
  - AFTER request: GET /assets/dist-CNZhRbu4.js csp
  - AFTER request: GET /assets/role-chrome-xSYI4aHz.js csp
  - AFTER request: GET /assets/shell-Djmkpo45.js csp
- **guest `/daycare/e2e-qa-centre` (joined-first) 1512 light**
  - BEFORE request: GET /assets/index-BpCJtpdj.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-DmttZnPg.js csp
  - BEFORE request: GET /assets/useNavigate-B0-QawdJ.js csp
  - BEFORE request: GET /assets/empty-state-Kb7jggN6.js csp
  - BEFORE request: GET /assets/search-CrVQGJCn.js csp
  - BEFORE request: GET /assets/button-Di2nhmLU.js csp
  - BEFORE request: GET /assets/dist-CNZhRbu4.js csp
  - BEFORE request: GET /assets/role-chrome-xSYI4aHz.js csp
  - BEFORE request: GET /assets/shell-Djmkpo45.js csp
  - AFTER request: GET /assets/index-9_BDBxQx.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-DmttZnPg.js csp
  - AFTER request: GET /assets/useNavigate-B0-QawdJ.js csp
  - AFTER request: GET /assets/empty-state-Kb7jggN6.js csp
  - AFTER request: GET /assets/search-CrVQGJCn.js csp
  - AFTER request: GET /assets/button-Di2nhmLU.js csp
  - AFTER request: GET /assets/dist-CNZhRbu4.js csp
  - AFTER request: GET /assets/role-chrome-xSYI4aHz.js csp
  - AFTER request: GET /assets/shell-Djmkpo45.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 390 light**
  - BEFORE request: GET /assets/index-BpCJtpdj.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-DmttZnPg.js csp
  - BEFORE request: GET /assets/useNavigate-B0-QawdJ.js csp
  - BEFORE request: GET /assets/empty-state-Kb7jggN6.js csp
  - BEFORE request: GET /assets/search-CrVQGJCn.js csp
  - BEFORE request: GET /assets/button-Di2nhmLU.js csp
  - BEFORE request: GET /assets/dist-CNZhRbu4.js csp
  - BEFORE request: GET /assets/role-chrome-xSYI4aHz.js csp
  - BEFORE request: GET /assets/shell-Djmkpo45.js csp
  - AFTER request: GET /assets/index-9_BDBxQx.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-DmttZnPg.js csp
  - AFTER request: GET /assets/useNavigate-B0-QawdJ.js csp
  - AFTER request: GET /assets/empty-state-Kb7jggN6.js csp
  - AFTER request: GET /assets/search-CrVQGJCn.js csp
  - AFTER request: GET /assets/button-Di2nhmLU.js csp
  - AFTER request: GET /assets/dist-CNZhRbu4.js csp
  - AFTER request: GET /assets/role-chrome-xSYI4aHz.js csp
  - AFTER request: GET /assets/shell-Djmkpo45.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 1512 light**
  - BEFORE request: GET /assets/index-BpCJtpdj.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-DmttZnPg.js csp
  - BEFORE request: GET /assets/useNavigate-B0-QawdJ.js csp
  - BEFORE request: GET /assets/empty-state-Kb7jggN6.js csp
  - BEFORE request: GET /assets/search-CrVQGJCn.js csp
  - BEFORE request: GET /assets/button-Di2nhmLU.js csp
  - BEFORE request: GET /assets/dist-CNZhRbu4.js csp
  - BEFORE request: GET /assets/role-chrome-xSYI4aHz.js csp
  - BEFORE request: GET /assets/shell-Djmkpo45.js csp
  - AFTER request: GET /assets/index-9_BDBxQx.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-DmttZnPg.js csp
  - AFTER request: GET /assets/useNavigate-B0-QawdJ.js csp
  - AFTER request: GET /assets/empty-state-Kb7jggN6.js csp
  - AFTER request: GET /assets/search-CrVQGJCn.js csp
  - AFTER request: GET /assets/button-Di2nhmLU.js csp
  - AFTER request: GET /assets/dist-CNZhRbu4.js csp
  - AFTER request: GET /assets/role-chrome-xSYI4aHz.js csp
  - AFTER request: GET /assets/shell-Djmkpo45.js csp
- **guest `/fr/daycare/e2e-qa-centre` (joined-first-fr) 390 light**
  - BEFORE request: GET /assets/index-BpCJtpdj.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-DmttZnPg.js csp
  - BEFORE request: GET /assets/useNavigate-B0-QawdJ.js csp
  - BEFORE request: GET /assets/empty-state-Kb7jggN6.js csp
  - BEFORE request: GET /assets/search-CrVQGJCn.js csp
  - BEFORE request: GET /assets/button-Di2nhmLU.js csp
  - BEFORE request: GET /assets/dist-CNZhRbu4.js csp
  - BEFORE request: GET /assets/role-chrome-xSYI4aHz.js csp
  - BEFORE request: GET /assets/shell-Djmkpo45.js csp
  - AFTER request: GET /assets/index-9_BDBxQx.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-DmttZnPg.js csp
  - AFTER request: GET /assets/useNavigate-B0-QawdJ.js csp
  - AFTER request: GET /assets/empty-state-Kb7jggN6.js csp
  - AFTER request: GET /assets/search-CrVQGJCn.js csp
  - AFTER request: GET /assets/button-Di2nhmLU.js csp
  - AFTER request: GET /assets/dist-CNZhRbu4.js csp
  - AFTER request: GET /assets/role-chrome-xSYI4aHz.js csp
  - AFTER request: GET /assets/shell-Djmkpo45.js csp
- **parent `/daycare/e2e-qa-centre` (joined-first-parent) 390 light**
  - BEFORE request: GET /assets/index-BpCJtpdj.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-DmttZnPg.js csp
  - BEFORE request: GET /assets/useNavigate-B0-QawdJ.js csp
  - BEFORE request: GET /assets/empty-state-Kb7jggN6.js csp
  - BEFORE request: GET /assets/search-CrVQGJCn.js csp
  - BEFORE request: GET /assets/button-Di2nhmLU.js csp
  - BEFORE request: GET /assets/dist-CNZhRbu4.js csp
  - BEFORE request: GET /assets/role-chrome-xSYI4aHz.js csp
  - BEFORE request: GET /assets/shell-Djmkpo45.js csp
  - AFTER request: GET /assets/index-9_BDBxQx.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-DmttZnPg.js csp
  - AFTER request: GET /assets/useNavigate-B0-QawdJ.js csp
  - AFTER request: GET /assets/empty-state-Kb7jggN6.js csp
  - AFTER request: GET /assets/search-CrVQGJCn.js csp
  - AFTER request: GET /assets/button-Di2nhmLU.js csp
  - AFTER request: GET /assets/dist-CNZhRbu4.js csp
  - AFTER request: GET /assets/role-chrome-xSYI4aHz.js csp
  - AFTER request: GET /assets/shell-Djmkpo45.js csp
