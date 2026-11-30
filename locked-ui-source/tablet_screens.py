from kit import *
from phone_screens import listing_card

def header(title,sub,right='',switch=True,search='Search families, staff, tours'):
    sw=f'<div class="switcher"><div class="av"><img src="{LOGO}"></div>KidEase Test Daycare{ic("chevron-down",16,2.4)}</div>' if switch else ''
    return f'''<div class="topbar">{sw}<div class="search grow">{ic('search',18,2.2)}{search}</div><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div></div>
<div class="row between" style="margin:18px 0 16px"><div><div class="eyebrow">{sub}</div><div class="h1" style="margin-top:2px">{title}</div></div>{right}</div>'''

def hero(compact=False):
    if compact:
        return hero_compact()
    rooms=''.join(f'''<div style="flex:1"><div class="row between xs" style="font-weight:700;opacity:.9"><span>{n}</span><span>{a}/{c}</span></div><div style="height:8px;border-radius:4px;background:rgba(255,255,255,.18);margin-top:6px;overflow:hidden"><div style="width:{a/c*100}%;height:100%;background:#7CF0C4;border-radius:4px"></div></div></div>''' for n,a,c in [('Infants',5,8),('Toddlers',6,8),('Preschool',7,8)])
    return f'''<div style="border-radius:28px;padding:20px 22px;background:radial-gradient(70% 120% at 100% 0%,#5B7BFF 0%,transparent 60%),linear-gradient(135deg,#2B4FD8,#1A3790);color:#fff;box-shadow:0 14px 34px rgba(43,79,216,.32)">
<div class="row gap16"><div style="width:104px;height:104px;border-radius:50%;background:conic-gradient(#7CF0C4 0 75%,rgba(255,255,255,.18) 75% 100%);display:flex;align-items:center;justify-content:center;flex:none"><div style="width:84px;height:84px;border-radius:50%;background:#2341B8;display:flex;flex-direction:column;align-items:center;justify-content:center"><div style="font-weight:800;font-size:27px;line-height:1">18</div><div style="font-size:11px;font-weight:600;opacity:.8">of 24 here</div></div></div>
<div class="grow"><div style="font-weight:800;font-size:20px">6 arriving by 9:30</div><div class="sm" style="opacity:.82;margin-top:4px;font-weight:500">All rooms in ratio · 5 staff on shift</div>
<div class="row gap16" style="margin-top:14px">{rooms}</div></div></div>
<div class="row gap10" style="margin-top:18px"><span class="btn white grow" style="height:50px">{ic('user-check',19,2.4)}Check in arrivals</span><span class="btn" style="height:50px;background:rgba(255,255,255,.14);color:#fff">{ic('qr-code',18,2.3)}Show door code</span></div></div>'''

def hero_compact():
    return f'''<div style="border-radius:28px;padding:20px 22px;background:radial-gradient(70% 120% at 100% 0%,#5B7BFF 0%,transparent 60%),linear-gradient(135deg,#2B4FD8,#1A3790);color:#fff;box-shadow:0 14px 34px rgba(43,79,216,.32)">
<div class="row gap16"><div style="width:96px;height:96px;border-radius:50%;background:conic-gradient(#7CF0C4 0 75%,rgba(255,255,255,.18) 75% 100%);display:flex;align-items:center;justify-content:center;flex:none"><div style="width:78px;height:78px;border-radius:50%;background:#2341B8;display:flex;flex-direction:column;align-items:center;justify-content:center"><div style="font-weight:800;font-size:25px;line-height:1">18</div><div style="font-size:11px;font-weight:600;opacity:.8">of 24 here</div></div></div>
<div class="grow"><div style="font-weight:800;font-size:20px">6 arriving by 9:30</div><div class="sm" style="opacity:.82;margin-top:4px;font-weight:500">All rooms in ratio · 5 staff on shift</div></div></div>
<div class="row gap10" style="margin-top:18px"><span class="btn white grow" style="height:50px">{ic('user-check',19,2.4)}Check in arrivals</span><span class="btn" style="height:50px;width:50px;padding:0;background:rgba(255,255,255,.14);color:#fff">{ic('qr-code',19,2.3)}</span></div></div>'''

def stats(n=3):
    items=[('2','Tours today','lilac','calendar-check'),('3','Requests waiting','sun','inbox'),('4','Open spots','mint','sparkles'),('CA$4,280','Next payout Dec 3','sky','wallet')][:n]
    return '<div style="display:grid;grid-template-columns:repeat(%d,1fr);gap:12px">'%n+''.join(f'''<div style="background:var(--{c}T);border-radius:22px;padding:14px 16px"><div class="row between"><div style="font-size:26px;font-weight:800;color:var(--{c});letter-spacing:-.5px">{v}</div><div style="color:var(--{c})">{ic(i,20,2.2)}</div></div><div class="sm" style="font-weight:700;color:var(--ink2);margin-top:2px">{l}</div></div>''' for v,l,c,i in items)+'</div>'

def upnext(n=4):
    rows=[('10:00','Tour · Patel family','Toddler · Jan start','c-lilac','Tour','Open','sec'),
          ('11:30','Licence renewal','Due in 12 days','c-coral','Action','Upload','pri'),
          ('1:00','Waitlist offer · Chen family','Expires 5 PM','c-sun','Request','Review','sec'),
          ('2:30','Jordan R. sent a message','About pickup','c-sky','Message','Reply','sec'),
          ('4:00','Tour · Okafor family','Infant · Mar start','c-lilac','Tour','Open','sec')][:n]
    h=''.join(f'''<div class="row gap12" style="padding:12px 0;border-top:1px solid var(--line)"><div style="width:48px;font-weight:800;font-size:13.5px">{t}</div><div class="grow"><div style="font-weight:700;font-size:14.5px;white-space:nowrap">{a}</div><div class="row gap6" style="margin-top:4px"><span class="chip sm {cc}">{ct}</span><span class="xs muted" style="font-weight:600;white-space:nowrap">{s}</span></div></div><span class="btn s {bc}">{b}</span></div>''' for t,a,s,cc,ct,b,bc in rows)
    return f'<div class="card nxt" style="padding:16px 18px 4px;height:100%"><div class="row between" style="margin-bottom:8px"><div class="h3">Up next</div><span class="link sm">See day</span></div>{h}</div>'

def arrivals(cols=2,n=6):
    kids=[('NO','g2','Noah O.','Toddlers · 9:15','Check in'),('ES','g4','Emma S.','Toddlers · 2 min away','Check in'),('AR','g5','Aria R.','Infants · 9:20','Check in'),('KD','g3','Kai D.','Preschool · 9:25','Check in'),('LT','g6','Lily T.','Preschool · 9:30','Check in'),('OM','g1','Owen M.','Infants · 9:30','Check in')][:n]
    h=''.join(f'''<div class="row gap10" style="background:var(--bg);border-radius:18px;padding:10px 10px 10px 10px"><div class="avatar {g}" style="width:40px;height:40px;font-size:14px">{i}</div><div class="grow"><div style="font-weight:700;font-size:14px">{nm}</div><div class="xs muted" style="font-weight:600;margin-top:1px;white-space:nowrap">{s}</div></div><span class="btn s pri" style="height:34px;padding:0 12px">{ic('check',15,2.6)}In</span></div>''' for i,g,nm,s,b in kids)
    return f'<div class="card" style="padding:16px 18px 18px;height:100%"><div class="row between" style="margin-bottom:12px"><div class="h3">Arriving now</div><span class="chip sm c-sky">{n} expected</span></div><div style="display:grid;grid-template-columns:repeat({cols},1fr);gap:10px">{h}</div></div>'

def rooms_card():
    r=''.join(f'''<div class="row gap12" style="padding:11px 0;border-top:1px solid var(--line)"><div style="width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center" class="{c}">{ic(i,19,2.2)}</div><div class="grow"><div style="font-weight:700;font-size:14.5px">{n}</div><div class="xs muted" style="font-weight:600;white-space:nowrap">{k} kids · {s} staff</div></div><span class="chip sm {st[1]}" style="padding:0 7px">{ic('check',14,3)}</span></div>''' for n,k,s,i,c,st in [('Infants',5,2,'baby','c-sky',('In ratio','c-mint')),('Toddlers',6,2,'smile','c-lilac',('In ratio','c-mint')),('Preschool',7,1,'graduation-cap','c-sun',('In ratio','c-mint'))])
    return f'<div class="card nxt" style="padding:16px 18px 6px;height:100%"><div class="row between" style="margin-bottom:8px"><div class="h3">Rooms</div><span class="link sm">Staff rota</span></div>{r}</div>'

def room_tiles():
    t=''.join(f'''<div class="card" style="padding:14px;border-radius:22px"><div class="row between"><div style="width:36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center" class="{c}">{ic(i,18,2.2)}</div><span class="chip sm c-mint">In ratio</span></div><div style="font-weight:800;font-size:15px;margin-top:10px">{n}</div><div class="xs muted" style="font-weight:600;margin-top:2px;white-space:nowrap">{k} kids · {st} staff</div></div>''' for n,k,st,i,c in [('Infants',5,2,'baby','c-sky'),('Toddlers',6,2,'smile','c-lilac'),('Preschool',7,1,'graduation-cap','c-sun')])
    return f'<div><div class="row between" style="margin:2px 2px 10px"><div class="h3">Rooms</div><span class="link sm">Staff rota</span></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">{t}</div></div>'

OPEN=f'<span class="chip c-mint"><span class="dot pulse"></span>Open · till 6 PM</span>'

def daycare_today_ipad():
    body=f'''{header('Today','Monday, Nov 30',OPEN)}
<div style="display:flex;flex-direction:column;gap:14px">{hero()}{stats(3)}
<div style="display:grid;grid-template-columns:1.15fr 1fr;gap:14px">{upnext(4)}{rooms_card()}</div>
{arrivals(2,6)}</div>'''
    return ipad(body,DAYCARE_TABS,'Today')

def daycare_today_ipad_land():
    body=f'''{header('Today','Monday, Nov 30',OPEN)}
<div style="display:grid;grid-template-columns:1.25fr 1fr;gap:14px;height:calc(100% - 150px)">
<div style="display:flex;flex-direction:column;gap:14px">{hero()}{stats(3)}{room_tiles()}</div>
<div>{upnext(5)}</div></div>'''
    return ipad(body,DAYCARE_TABS,'Today',w=1133,h=744)

def daycare_today_fire():
    body=f'''{header('Today','Monday, Nov 30',OPEN)}
<div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:16px;height:calc(100% - 152px)">
<div style="display:flex;flex-direction:column;gap:14px">{hero(True)}{stats(2)}{room_tiles()}</div>
<div>{upnext(5)}</div>
<div>{arrivals(1,6)}</div></div>'''
    return fire(body,DAYCARE_TABS,'Today')

def manage_card(img,name,status,sc,pct,spots,note,cta,ctacls='sec'):
    sp=''.join(f'<span class="chip sm {c}">{t}</span>' for t,c in spots)
    ring=f'''<div style="width:44px;height:44px;border-radius:50%;background:conic-gradient(var(--brand2) 0 {pct}%,#E7EBF4 {pct}% 100%);display:flex;align-items:center;justify-content:center;flex:none"><div style="width:34px;height:34px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800">{pct}%</div></div>'''
    imgh=f'<div class="ph" style="height:150px;border-radius:18px;background-image:url({A}{img});position:relative"><span class="chip sm {sc}" style="position:absolute;left:10px;top:10px">{status}</span></div>' if img else f'<div style="height:150px;border-radius:18px;background:repeating-linear-gradient(135deg,#F1F4FA 0 12px,#E9EDF6 12px 24px);display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--ink3);position:relative">{ic("camera",28,2)}<div class="xs" style="font-weight:700;margin-top:6px">Add 3 photos</div><span class="chip sm {sc}" style="position:absolute;left:10px;top:10px">{status}</span></div>'
    return f'''<div class="card" style="padding:12px;border-radius:24px">{imgh}
<div class="row gap10" style="margin-top:12px"><div class="grow"><div class="h3" style="white-space:nowrap">{name}</div><div class="xs muted" style="font-weight:600;margin-top:2px">{note}</div></div>{ring}</div>
<div class="row gap6" style="margin-top:10px;flex-wrap:wrap">{sp}</div>
<span class="btn s {ctacls}" style="width:100%;margin-top:12px;height:40px">{cta}</span></div>'''

def daycare_listings_land():
    right=f'<div class="row gap10"><span class="btn ghost s" style="height:42px">{ic("search-check",16,2.3)}Find my centre to claim</span><span class="btn pri s" style="height:42px">{ic("plus",16,2.6)}Add a centre</span></div>'
    body=f'''{header('Listings','3 centres · 2 live',right,search='Search your centres')}
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">
{manage_card('ph-playroom.jpg','KidEase Test Daycare','● Live','c-mint',100,[('Toddler 2 open','c-mint'),('Preschool 1','c-sun'),('Infant full','c-grey')],'Winnipeg · Updated today','Edit spots and hours')}
{manage_card('ph-house.jpg','KidEase QA Test Centre','● Live','c-mint',92,[('Infant 1 open','c-mint'),('Toddler full','c-grey')],'Winnipeg · Add fees to reach 100%','Finish listing')}
{manage_card(None,'Northgate Home Daycare','Draft','c-sun',40,[('No spots set','c-grey')],'Home-based · Not visible yet','Continue setup','pri')}
</div>
<div style="display:grid;grid-template-columns:1.4fr 1fr;gap:16px;margin-top:16px">
<div class="card nxt" style="padding:16px 18px 4px"><div class="row between" style="margin-bottom:6px"><div class="h3">Tour requests from your listings</div><span class="link sm">All requests</span></div>
{''.join(f'<div class="row gap12" style="padding:10px 0;border-top:1px solid var(--line)"><div class="avatar {g}" style="width:36px;height:36px;font-size:13px">{i}</div><div class="grow"><div style="font-weight:700;font-size:14px">{n}</div><div class="xs muted" style="font-weight:600">{d}</div></div><span class="btn s sec" style="height:34px">Accept</span><span class="btn s ghost" style="height:34px">New time</span></div>' for i,g,n,d in [('PT','g2','Patel family','Toddler · Tue 10:00 · KidEase Test Daycare'),('OK','g4','Okafor family','Infant · Wed 4:00 · KidEase QA Test Centre')])}</div>
<div class="card" style="padding:16px 18px"><div class="h3">Make Northgate stand out</div>
{''.join(f'<div class="row gap10" style="margin-top:11px;font-size:14px;font-weight:600"><div style="width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;{st}">{ic("check",13,3)}</div>{t}</div>' for t,st in [('Name, address and licence','background:var(--mint);color:#fff'),('Add 3 photos','box-shadow:inset 0 0 0 2px var(--line);color:transparent'),('Set open spots by age','box-shadow:inset 0 0 0 2px var(--line);color:transparent')])}</div>
</div>'''
    return ipad(body,DAYCARE_TABS,'Listings',w=1133,h=744)

def parent_explore_ipad():
    pins=[(150,70,'2 open','open'),(330,140,'Little Maple','sel'),(470,60,'1 open','few'),(560,170,'Waitlist','full'),(90,175,'3 open','open')]
    body=f'''<div class="topbar"><div class="brandmark" style="margin-right:6px"><img src="{LOGO}">KidEase</div><div class="grow"></div><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div></div>
<div class="row between" style="margin:16px 0 14px"><div><div class="eyebrow">Hi Maya</div><div class="h1" style="margin-top:2px">Find care Leo will love.</div></div></div>
<div class="card row gap12" style="border-radius:999px;height:66px;padding:0 9px;box-shadow:var(--sh2)">
 <div class="avatar" style="width:48px;height:48px;background:linear-gradient(135deg,var(--brand2),var(--brand))">{ic('search',21,2.6)}</div>
 <div class="grow"><div style="font-weight:800;font-size:15.5px">Find licensed daycares</div><div class="xs muted" style="margin-top:2px;font-weight:600">Winnipeg, MB · Toddler · Jan 2027</div></div>
 <div class="iconbtn" style="box-shadow:inset 0 0 0 1.5px var(--line)">{ic('sliders-horizontal',19)}</div></div>
<div class="row gap10" style="margin-top:12px;justify-content:center;flex-wrap:wrap">
 <span class="chip c-brand" style="height:40px;padding:0 16px;font-size:14px">{ic('sparkles',16,2.2)}Find my match with AI</span>
 <span class="link sm" style="height:40px;display:inline-flex;align-items:center">Continue where you left off</span>
</div>
<div class="row gap8" style="margin-top:14px;overflow:hidden"><span class="chip" style="background:var(--ink);color:#fff">{ic('sparkles',15)}Open now</span><span class="chip c-white">{ic('baby',15)}Infant</span><span class="chip c-white">{ic('smile',15)}Toddler</span><span class="chip c-white">{ic('graduation-cap',15)}Preschool</span><span class="chip c-white">{ic('utensils',15)}Meals</span><span class="chip c-white">{ic('languages',15)}French</span></div>
<div style="margin-top:16px;border-radius:26px;overflow:hidden;box-shadow:var(--sh1);position:relative">{mapsvg(700,188,[(x,y*0.78,l,k) for x,y,l,k in pins])}<span class="chip c-white" style="position:absolute;right:12px;bottom:12px">{ic('map',15,2.2)}Full map</span></div>
<div class="sec-h" style="margin-top:16px"><div class="h2">Open spots near you</div><span class="sm muted" style="font-weight:600">24 licensed · 9 with open spots</span></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px 16px">
{listing_card('ph-playroom.jpg','Little Maple Early Learning','2 toddler spots','open','4.9','38','Osborne Village · 1.2 km',['CA$10/day','Meals'],h=180,heart=True)}
{listing_card('ph-yard.jpg','Riverbend Children’s Centre','1 preschool spot','few','4.8','21','St. Vital · 3.4 km',['CA$12/day','Outdoor'],h=180)}
{listing_card('ph-reading.jpg','Prairie Sun Preschool','3 preschool spots','open','4.7','52','Transcona · 5.1 km',['CA$20/day','French'],h=180)}
{listing_card('ph-cubbies.jpg','Northgate Home Daycare','1 infant spot','few','5.0','9','North End · 4.0 km',['Fee on request','Home-based'],h=180)}
</div>'''
    return ipad(body,PARENT_TABS,'Explore',avatar='M',g='g2')

def gov_land():
    kpi=lambda v,l,s,c:f'<div class="card" style="padding:16px 18px;border-radius:22px"><div class="sm muted" style="font-weight:700">{l}</div><div style="font-size:28px;font-weight:800;letter-spacing:-.6px;margin-top:4px">{v}</div><span class="chip sm {c}" style="margin-top:6px">{s}</span></div>'
    rows=[('Little Maple Early Learning','Osborne','Oct 12, 2026','Passed','c-mint'),('Riverbend Children’s Centre','St. Vital','Dec 4, 2026','Due in 5 days','c-sun'),('Northgate Home Daycare','North End','Nov 2, 2026','Follow-up open','c-coral'),('Prairie Sun Preschool','Transcona','Sep 28, 2026','Passed','c-mint'),('Maple Leaf Nursery School','Fort Garry','Dec 9, 2026','Scheduled','c-brand'),('Kildonan Kids Co-op','Kildonan','Aug 30, 2026','Passed','c-mint')]
    tr=''.join(f'<div class="row" style="padding:11px 0;border-top:1px solid var(--line);font-size:14px"><div style="flex:2.2;font-weight:700">{a}</div><div style="flex:1" class="muted">{b}</div><div style="flex:1.2" class="muted">{c}</div><div style="flex:1.2"><span class="chip sm {cc}">{d}</span></div></div>' for a,b,c,d,cc in rows)
    bars=''.join(f'<div class="row gap10" style="margin-top:12px"><div style="width:80px;font-weight:700;font-size:13.5px">{n}</div><div class="grow" style="height:12px;border-radius:6px;background:#EEF1F7;overflow:hidden;display:flex"><div style="width:{f}%;background:var(--brand2)"></div><div style="width:{o}%;background:#7CF0C4"></div></div><div style="width:64px;text-align:right;font-weight:800;font-size:13px">{o2} open</div></div>' for n,f,o,o2 in [('Infant',88,4,'31'),('Toddler',80,9,'64'),('Preschool',74,14,'102'),('School-age',61,22,'188')])
    right=f'<div class="row gap10"><span class="chip c-sun">{ic("triangle-alert",14,2.4)}Sample data · not real figures</span><span class="btn ghost s" style="height:42px">Winnipeg region{ic("chevron-down",15,2.4)}</span></div>'
    body=f'''<div class="topbar"><div class="switcher" style="padding-left:14px">{ic('landmark',18,2.2)}Government desk{ic('chevron-down',16,2.4)}</div><div class="search grow">{ic('search',18,2.2)}Search licensed centres</div><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div></div>
<div class="row between" style="margin:18px 0 16px"><div><div class="eyebrow">Week of Nov 30</div><div class="h1" style="margin-top:2px">Overview</div></div>{right}</div>
<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px">{kpi('412','Licensed centres','+3 this month','c-mint')}{kpi('385','Open spaces now','Live from listings','c-brand')}{kpi('17','Inspections due','Next 30 days','c-sun')}{kpi('4','Follow-ups open','2 past due','c-coral')}</div>
<div style="display:grid;grid-template-columns:1fr 1.5fr;gap:14px;margin-top:14px">
<div style="display:flex;flex-direction:column;gap:14px"><div class="card" style="padding:16px 18px"><div class="row between"><div class="h3">Spaces by age</div><div class="row gap8 xs" style="font-weight:700"><span class="row gap4"><span class="dot" style="color:var(--brand2)"></span>Filled</span><span class="row gap4"><span class="dot" style="color:#3DD6A0"></span>Open</span></div></div>{bars}</div>
<div class="card nxt" style="padding:14px 18px 4px"><div class="h3" style="margin-bottom:4px">Reports ready</div>{''.join(f'<div class="row gap10" style="padding:9px 0;border-top:1px solid var(--line)"><div style="width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center" class="c-brand">{ic("file-text",16,2.2)}</div><div class="grow" style="font-weight:700;font-size:13.5px">{t}</div>{ic("chevron-right",16,2.2)}</div>' for t in ['November spaces summary','Inspection follow-ups'])}</div></div>
<div class="card" style="padding:16px 18px 4px"><div class="row between" style="margin-bottom:6px"><div class="h3">Inspections</div><span class="link sm">Export CSV</span></div><div class="row xs faint" style="font-weight:700;padding-bottom:6px"><div style="flex:2.2">Centre</div><div style="flex:1">Area</div><div style="flex:1.2">Inspection</div><div style="flex:1.2">Status</div></div>{tr}</div></div>'''
    return ipad(body,GOV_TABS,'Overview',w=1133,h=744,avatar='G',g='g3')

JOBS=[
 ('parent-explore-ipad',parent_explore_ipad,744,1133,2),
 ('daycare-today-ipad',daycare_today_ipad,744,1133,2),
 ('daycare-today-ipad-land',daycare_today_ipad_land,1133,744,2),
 ('daycare-today-fire-land',daycare_today_fire,1280,800,1.5),
 ('daycare-listings-ipad-land',daycare_listings_land,1133,744,2),
 ('gov-overview-ipad-land',gov_land,1133,744,2),
]
