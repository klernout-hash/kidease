# listing-first-paint: main vs claude/listing-first-paint

BEFORE (left): main 835cc41  
AFTER (right): claude/listing-first-paint 50ed5f3

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 5.9 s | 5.5 s |
| guest | 9 | 5.9 s | 5.5 s |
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
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 390 | light | [view](guest__joined-loaded__390-light.jpg) | 200 / 200 | 9.0 s / 8.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 1512 | light | [view](guest__joined-loaded__1512-light.jpg) | 200 / 200 | 5.9 s / 5.5 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |
| guest | `/fr/daycare/e2e-qa-centre` (joined-first-fr) | 390 | light | [view](guest__joined-first-fr__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| parent | `/daycare/e2e-qa-centre` (joined-first-parent) | 390 | light | [view](parent__joined-first-parent__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 390 | light | [view](guest__not-joined-loaded__390-light.jpg) | 200 / 200 | 3.7 s / 4.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 1512 | light | [view](guest__not-joined-loaded__1512-light.jpg) | 200 / 200 | 4.2 s / 4.7 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light | Explore · Saved · Messages · Profile |  |

## Overflow detail


## Console errors and failed requests

- **guest `/daycare/e2e-qa-centre` (joined-first) 390 light**
  - BEFORE request: GET /assets/index-qBoMuHbV.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-CioM4XTU.js csp
  - BEFORE request: GET /assets/useNavigate-zc9iGZuy.js csp
  - BEFORE request: GET /assets/empty-state-DSkr-35C.js csp
  - BEFORE request: GET /assets/search-CzBHOZIE.js csp
  - BEFORE request: GET /assets/button-DBkzsf4n.js csp
  - BEFORE request: GET /assets/dist-CmisKUvG.js csp
  - BEFORE request: GET /assets/role-chrome-DCeilM4q.js csp
  - BEFORE request: GET /assets/shell-gKgUqK0O.js csp
  - AFTER request: GET /assets/index-BnJx7QBt.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BZAvGxgP.js csp
  - AFTER request: GET /assets/useNavigate-CDW_NXJN.js csp
  - AFTER request: GET /assets/empty-state-CkCmB5m1.js csp
  - AFTER request: GET /assets/search-BpKr4bjL.js csp
  - AFTER request: GET /assets/button-CFIQQCjk.js csp
  - AFTER request: GET /assets/dist-DWIWL4bD.js csp
  - AFTER request: GET /assets/role-chrome-BShl5dgr.js csp
  - AFTER request: GET /assets/shell-CVPfvgfZ.js csp
- **guest `/daycare/e2e-qa-centre` (joined-first) 1512 light**
  - BEFORE request: GET /assets/index-qBoMuHbV.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-CioM4XTU.js csp
  - BEFORE request: GET /assets/useNavigate-zc9iGZuy.js csp
  - BEFORE request: GET /assets/empty-state-DSkr-35C.js csp
  - BEFORE request: GET /assets/search-CzBHOZIE.js csp
  - BEFORE request: GET /assets/button-DBkzsf4n.js csp
  - BEFORE request: GET /assets/dist-CmisKUvG.js csp
  - BEFORE request: GET /assets/role-chrome-DCeilM4q.js csp
  - BEFORE request: GET /assets/shell-gKgUqK0O.js csp
  - AFTER request: GET /assets/index-BnJx7QBt.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BZAvGxgP.js csp
  - AFTER request: GET /assets/useNavigate-CDW_NXJN.js csp
  - AFTER request: GET /assets/empty-state-CkCmB5m1.js csp
  - AFTER request: GET /assets/search-BpKr4bjL.js csp
  - AFTER request: GET /assets/button-CFIQQCjk.js csp
  - AFTER request: GET /assets/dist-DWIWL4bD.js csp
  - AFTER request: GET /assets/role-chrome-BShl5dgr.js csp
  - AFTER request: GET /assets/shell-CVPfvgfZ.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 390 light**
  - BEFORE request: GET /assets/index-qBoMuHbV.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-CioM4XTU.js csp
  - BEFORE request: GET /assets/useNavigate-zc9iGZuy.js csp
  - BEFORE request: GET /assets/empty-state-DSkr-35C.js csp
  - BEFORE request: GET /assets/search-CzBHOZIE.js csp
  - BEFORE request: GET /assets/button-DBkzsf4n.js csp
  - BEFORE request: GET /assets/dist-CmisKUvG.js csp
  - BEFORE request: GET /assets/role-chrome-DCeilM4q.js csp
  - BEFORE request: GET /assets/shell-gKgUqK0O.js csp
  - AFTER request: GET /assets/index-BnJx7QBt.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BZAvGxgP.js csp
  - AFTER request: GET /assets/useNavigate-CDW_NXJN.js csp
  - AFTER request: GET /assets/empty-state-CkCmB5m1.js csp
  - AFTER request: GET /assets/search-BpKr4bjL.js csp
  - AFTER request: GET /assets/button-CFIQQCjk.js csp
  - AFTER request: GET /assets/dist-DWIWL4bD.js csp
  - AFTER request: GET /assets/role-chrome-BShl5dgr.js csp
  - AFTER request: GET /assets/shell-CVPfvgfZ.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 1512 light**
  - BEFORE request: GET /assets/index-qBoMuHbV.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-CioM4XTU.js csp
  - BEFORE request: GET /assets/useNavigate-zc9iGZuy.js csp
  - BEFORE request: GET /assets/empty-state-DSkr-35C.js csp
  - BEFORE request: GET /assets/search-CzBHOZIE.js csp
  - BEFORE request: GET /assets/button-DBkzsf4n.js csp
  - BEFORE request: GET /assets/dist-CmisKUvG.js csp
  - BEFORE request: GET /assets/role-chrome-DCeilM4q.js csp
  - BEFORE request: GET /assets/shell-gKgUqK0O.js csp
  - AFTER request: GET /assets/index-BnJx7QBt.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BZAvGxgP.js csp
  - AFTER request: GET /assets/useNavigate-CDW_NXJN.js csp
  - AFTER request: GET /assets/empty-state-CkCmB5m1.js csp
  - AFTER request: GET /assets/search-BpKr4bjL.js csp
  - AFTER request: GET /assets/button-CFIQQCjk.js csp
  - AFTER request: GET /assets/dist-DWIWL4bD.js csp
  - AFTER request: GET /assets/role-chrome-BShl5dgr.js csp
  - AFTER request: GET /assets/shell-CVPfvgfZ.js csp
- **guest `/fr/daycare/e2e-qa-centre` (joined-first-fr) 390 light**
  - BEFORE request: GET /assets/index-qBoMuHbV.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-CioM4XTU.js csp
  - BEFORE request: GET /assets/useNavigate-zc9iGZuy.js csp
  - BEFORE request: GET /assets/empty-state-DSkr-35C.js csp
  - BEFORE request: GET /assets/search-CzBHOZIE.js csp
  - BEFORE request: GET /assets/button-DBkzsf4n.js csp
  - BEFORE request: GET /assets/dist-CmisKUvG.js csp
  - BEFORE request: GET /assets/role-chrome-DCeilM4q.js csp
  - BEFORE request: GET /assets/shell-gKgUqK0O.js csp
  - AFTER request: GET /assets/index-BnJx7QBt.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BZAvGxgP.js csp
  - AFTER request: GET /assets/useNavigate-CDW_NXJN.js csp
  - AFTER request: GET /assets/empty-state-CkCmB5m1.js csp
  - AFTER request: GET /assets/search-BpKr4bjL.js csp
  - AFTER request: GET /assets/button-CFIQQCjk.js csp
  - AFTER request: GET /assets/dist-DWIWL4bD.js csp
  - AFTER request: GET /assets/role-chrome-BShl5dgr.js csp
  - AFTER request: GET /assets/shell-CVPfvgfZ.js csp
- **parent `/daycare/e2e-qa-centre` (joined-first-parent) 390 light**
  - BEFORE request: GET /assets/index-qBoMuHbV.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-CioM4XTU.js csp
  - BEFORE request: GET /assets/useNavigate-zc9iGZuy.js csp
  - BEFORE request: GET /assets/empty-state-DSkr-35C.js csp
  - BEFORE request: GET /assets/search-CzBHOZIE.js csp
  - BEFORE request: GET /assets/button-DBkzsf4n.js csp
  - BEFORE request: GET /assets/dist-CmisKUvG.js csp
  - BEFORE request: GET /assets/role-chrome-DCeilM4q.js csp
  - BEFORE request: GET /assets/shell-gKgUqK0O.js csp
  - AFTER request: GET /assets/index-BnJx7QBt.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BZAvGxgP.js csp
  - AFTER request: GET /assets/useNavigate-CDW_NXJN.js csp
  - AFTER request: GET /assets/empty-state-CkCmB5m1.js csp
  - AFTER request: GET /assets/search-BpKr4bjL.js csp
  - AFTER request: GET /assets/button-CFIQQCjk.js csp
  - AFTER request: GET /assets/dist-DWIWL4bD.js csp
  - AFTER request: GET /assets/role-chrome-BShl5dgr.js csp
  - AFTER request: GET /assets/shell-CVPfvgfZ.js csp
