import sys, asyncio
from playwright.sync_api import sync_playwright
from kit import page
import phone_screens as P
try:
    import tablet_screens as T
except ImportError:
    T=None
OUT='/workspace/kidease-ui-drafts-bottom-bar-2026-11-29/'
jobs=[
 ('parent-explore-phone',P.parent_explore,402,874,3),
 ('parent-explore-phone-390',lambda:P.parent_explore(390,844),390,844,3),
 ('parent-listing-phone',P.parent_listing,402,874,3),
 ('daycare-today-phone',P.daycare_today,402,874,3),
 ('daycare-menu-phone',P.daycare_menu,402,874,3),
 ('staff-room-phone',P.staff_room,402,874,3),
 ('parent-messages-phone',P.parent_messages,402,874,3),
]
if T: jobs+=T.JOBS
import desk2_screens as D2
jobs+=D2.JOBS
only=sys.argv[1:]
with sync_playwright() as p:
    try: b=p.chromium.launch(channel='chrome')
    except Exception: b=p.chromium.launch()
    for name,fn,w,h,dpr in jobs:
        if only and name not in only: continue
        html=page(fn(),name)
        open(f'{OUT}html/{name}.html','w').write(html)
        pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=dpr)
        pg.goto(f'file://{OUT}html/{name}.html'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}{name}.png'); pg.close(); print('wrote',name)
    b.close()
