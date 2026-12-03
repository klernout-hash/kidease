# listing-first-paint: main vs claude/listing-first-paint

BEFORE (left): main 8007b28  
AFTER (right): claude/listing-first-paint 03005ef

Loopback preview builds with the e2e role fixture. No production host.

## Time to content

Time from navigation to the last loading skeleton (.ke-skel, pulse, aria-busy) clearing, capped at 12 s on /provider and /parent and 6 s elsewhere. Median per desk. BEFORE and AFTER are captured on the same CI runner, BEFORE first and AFTER second, three pages at a time, so treat differences under about 1 s as noise.

| Desk | Screens | BEFORE | AFTER |
| --- | --- | --- | --- |
| all | 10 | 6.8 s | 6.0 s |
| guest | 9 | 6.8 s | 6.0 s |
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
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 390 | light | [view](guest__joined-loaded__390-light.jpg) | 200 / 200 | 9.6 s / 8.6 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/e2e-qa-centre` (joined-loaded) | 1512 | light | [view](guest__joined-loaded__1512-light.jpg) | 200 / 200 | 6.8 s / 6.0 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/fr/daycare/e2e-qa-centre` (joined-first-fr) | 390 | light | [view](guest__joined-first-fr__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| parent | `/daycare/e2e-qa-centre` (joined-first-parent) | 390 | light | [view](parent__joined-first-parent__390-light.jpg) | 200 / 200 | – / – | – / – | 0 / 0 | 10 / 10 | – / – | – / – |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 390 | light | [view](guest__not-joined-loaded__390-light.jpg) | 200 / 200 | 3.9 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |
| guest | `/daycare/provincial-employee-day-care-portage-1255` (not-joined-loaded) | 1512 | light | [view](guest__not-joined-loaded__1512-light.jpg) | 200 / 200 | 4.0 s / 4.4 s | 0 / 0 | 0 / 0 | 0 / 0 | none / none | light / light |  |  |

## Overflow detail


## Console errors and failed requests

- **guest `/daycare/e2e-qa-centre` (joined-first) 1512 light**
  - BEFORE request: GET /assets/index-rQc5_wXe.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - BEFORE request: GET /assets/useNavigate-7D7UWjf1.js csp
  - BEFORE request: GET /assets/empty-state-CgUb61Zx.js csp
  - BEFORE request: GET /assets/search-rtw9ZmBg.js csp
  - BEFORE request: GET /assets/button-DErI519W.js csp
  - BEFORE request: GET /assets/dist-xPkJUYoE.js csp
  - BEFORE request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - BEFORE request: GET /assets/shell-BpebhvdX.js csp
  - AFTER request: GET /assets/index-D-WlDCSv.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - AFTER request: GET /assets/useNavigate-7D7UWjf1.js csp
  - AFTER request: GET /assets/empty-state-CgUb61Zx.js csp
  - AFTER request: GET /assets/search-rtw9ZmBg.js csp
  - AFTER request: GET /assets/button-DErI519W.js csp
  - AFTER request: GET /assets/dist-xPkJUYoE.js csp
  - AFTER request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - AFTER request: GET /assets/shell-BpebhvdX.js csp
- **guest `/daycare/e2e-qa-centre` (joined-first) 390 light**
  - BEFORE request: GET /assets/index-rQc5_wXe.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - BEFORE request: GET /assets/useNavigate-7D7UWjf1.js csp
  - BEFORE request: GET /assets/empty-state-CgUb61Zx.js csp
  - BEFORE request: GET /assets/search-rtw9ZmBg.js csp
  - BEFORE request: GET /assets/button-DErI519W.js csp
  - BEFORE request: GET /assets/dist-xPkJUYoE.js csp
  - BEFORE request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - BEFORE request: GET /assets/shell-BpebhvdX.js csp
  - AFTER request: GET /assets/index-D-WlDCSv.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - AFTER request: GET /assets/useNavigate-7D7UWjf1.js csp
  - AFTER request: GET /assets/empty-state-CgUb61Zx.js csp
  - AFTER request: GET /assets/search-rtw9ZmBg.js csp
  - AFTER request: GET /assets/button-DErI519W.js csp
  - AFTER request: GET /assets/dist-xPkJUYoE.js csp
  - AFTER request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - AFTER request: GET /assets/shell-BpebhvdX.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 390 light**
  - BEFORE request: GET /assets/index-rQc5_wXe.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - BEFORE request: GET /assets/useNavigate-7D7UWjf1.js csp
  - BEFORE request: GET /assets/empty-state-CgUb61Zx.js csp
  - BEFORE request: GET /assets/search-rtw9ZmBg.js csp
  - BEFORE request: GET /assets/button-DErI519W.js csp
  - BEFORE request: GET /assets/dist-xPkJUYoE.js csp
  - BEFORE request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - BEFORE request: GET /assets/shell-BpebhvdX.js csp
  - AFTER request: GET /assets/index-D-WlDCSv.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - AFTER request: GET /assets/useNavigate-7D7UWjf1.js csp
  - AFTER request: GET /assets/empty-state-CgUb61Zx.js csp
  - AFTER request: GET /assets/search-rtw9ZmBg.js csp
  - AFTER request: GET /assets/button-DErI519W.js csp
  - AFTER request: GET /assets/dist-xPkJUYoE.js csp
  - AFTER request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - AFTER request: GET /assets/shell-BpebhvdX.js csp
- **guest `/daycare/provincial-employee-day-care-portage-1255` (not-joined-first) 1512 light**
  - BEFORE request: GET /assets/index-rQc5_wXe.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - BEFORE request: GET /assets/useNavigate-7D7UWjf1.js csp
  - BEFORE request: GET /assets/empty-state-CgUb61Zx.js csp
  - BEFORE request: GET /assets/search-rtw9ZmBg.js csp
  - BEFORE request: GET /assets/button-DErI519W.js csp
  - BEFORE request: GET /assets/dist-xPkJUYoE.js csp
  - BEFORE request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - BEFORE request: GET /assets/shell-BpebhvdX.js csp
  - AFTER request: GET /assets/index-D-WlDCSv.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - AFTER request: GET /assets/useNavigate-7D7UWjf1.js csp
  - AFTER request: GET /assets/empty-state-CgUb61Zx.js csp
  - AFTER request: GET /assets/search-rtw9ZmBg.js csp
  - AFTER request: GET /assets/button-DErI519W.js csp
  - AFTER request: GET /assets/dist-xPkJUYoE.js csp
  - AFTER request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - AFTER request: GET /assets/shell-BpebhvdX.js csp
- **guest `/fr/daycare/e2e-qa-centre` (joined-first-fr) 390 light**
  - BEFORE request: GET /assets/index-rQc5_wXe.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - BEFORE request: GET /assets/useNavigate-7D7UWjf1.js csp
  - BEFORE request: GET /assets/empty-state-CgUb61Zx.js csp
  - BEFORE request: GET /assets/search-rtw9ZmBg.js csp
  - BEFORE request: GET /assets/button-DErI519W.js csp
  - BEFORE request: GET /assets/dist-xPkJUYoE.js csp
  - BEFORE request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - BEFORE request: GET /assets/shell-BpebhvdX.js csp
  - AFTER request: GET /assets/index-D-WlDCSv.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - AFTER request: GET /assets/useNavigate-7D7UWjf1.js csp
  - AFTER request: GET /assets/empty-state-CgUb61Zx.js csp
  - AFTER request: GET /assets/search-rtw9ZmBg.js csp
  - AFTER request: GET /assets/button-DErI519W.js csp
  - AFTER request: GET /assets/dist-xPkJUYoE.js csp
  - AFTER request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - AFTER request: GET /assets/shell-BpebhvdX.js csp
- **parent `/daycare/e2e-qa-centre` (joined-first-parent) 390 light**
  - BEFORE request: GET /assets/index-rQc5_wXe.js csp
  - BEFORE request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - BEFORE request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - BEFORE request: GET /assets/useNavigate-7D7UWjf1.js csp
  - BEFORE request: GET /assets/empty-state-CgUb61Zx.js csp
  - BEFORE request: GET /assets/search-rtw9ZmBg.js csp
  - BEFORE request: GET /assets/button-DErI519W.js csp
  - BEFORE request: GET /assets/dist-xPkJUYoE.js csp
  - BEFORE request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - BEFORE request: GET /assets/shell-BpebhvdX.js csp
  - AFTER request: GET /assets/index-D-WlDCSv.js csp
  - AFTER request: GET /assets/rolldown-runtime-BCiCTKAo.js csp
  - AFTER request: GET /assets/startup-shared-BgYfWhWQ.js csp
  - AFTER request: GET /assets/useNavigate-7D7UWjf1.js csp
  - AFTER request: GET /assets/empty-state-CgUb61Zx.js csp
  - AFTER request: GET /assets/search-rtw9ZmBg.js csp
  - AFTER request: GET /assets/button-DErI519W.js csp
  - AFTER request: GET /assets/dist-xPkJUYoE.js csp
  - AFTER request: GET /assets/role-chrome-BCuzTLJ2.js csp
  - AFTER request: GET /assets/shell-BpebhvdX.js csp
