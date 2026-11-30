from kit import *
from phone_screens import listing_card
import phone_screens as P
from tablet_screens import stats, mapsvg

SAMPLE='<span class="chip sm c-sun">'+ic('triangle-alert',13,2.4)+'Sample data</span>'

def guest_explore_phone(w=402,h=874):
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div style="position:absolute;top:-60px;left:-40px;right:-40px;height:330px;background:radial-gradient(60% 70% at 85% 10%,rgba(91,123,255,.22),transparent 70%),radial-gradient(50% 60% at 0% 30%,rgba(62,214,160,.14),transparent 70%);z-index:-1"></div>
<div class="row between"><div class="brandmark"><img src="{LOGO}">KidEase</div><span class="btn ghost s" style="height:40px">{ic('log-in',16,2.3)}Sign in</span></div>
<div style="margin-top:14px"><div class="eyebrow">Free for families in Manitoba</div><div class="h1" style="margin-top:2px">Find licensed<br>daycares near you.</div></div>
<div class="card row gap12" style="margin-top:16px;border-radius:999px;height:66px;padding:0 9px;box-shadow:var(--sh2)">
 <div class="avatar" style="width:48px;height:48px;background:linear-gradient(135deg,var(--brand2),var(--brand))">{ic('search',21,2.6)}</div>
 <div class="grow"><div style="font-weight:800;font-size:15.5px">Find licensed daycares</div><div class="xs muted" style="margin-top:2px;font-weight:600">City or postal code · Age · Start date</div></div>
 <div class="iconbtn" style="box-shadow:inset 0 0 0 1.5px var(--line)">{ic('sliders-horizontal',19)}</div></div>
<div class="row gap10" style="margin-top:12px;justify-content:center;flex-wrap:wrap">
 <span class="chip c-brand" style="height:40px;padding:0 16px;font-size:14px">{ic('sparkles',16,2.2)}Find my match with AI</span>
 <span class="link sm" style="height:40px;display:inline-flex;align-items:center">Continue where you left off</span>
</div>
{cats()}
<div class="row gap10" style="margin-top:14px;background:var(--skyT);border-radius:18px;padding:10px 12px">
 <div style="color:var(--sky)">{ic('building-2',20,2.2)}</div><div class="grow sm" style="font-weight:700">Run a daycare? <span class="muted" style="font-weight:600">Claim it free</span></div><span class="link sm row gap4" style="color:var(--sky)">Claim{ic('chevron-right',15,2.6)}</span></div>
<div class="sec-h" style="margin-top:16px"><div class="h2">Open spots in Winnipeg</div><span class="link row gap4">{ic('map',15,2.2)}Map</span></div>
{listing_card('ph-playroom.jpg','Little Maple Early Learning','2 toddler spots open','open','4.9','38','Osborne Village · 7:00 AM–6:00 PM',['CA$10/day','Meals included','Outdoor daily'],h=184-(874-h))}
<div style="height:22px"></div>
{listing_card('ph-yard.jpg','Riverbend Children’s Centre','1 preschool spot','few','4.8','21','St. Vital',['CA$12/day'])}
</div>'''
    return phone(body,GUEST_TABS,'Explore',w=w,h=h)

def guest_listing_phone():
    html=P.parent_listing()
    html=html.replace('<div class="iconbtn glass" style="color:#E5553B">'+ic('heart',19,2.2,style='fill:#E5553B')+'</div>','<div class="iconbtn glass">'+ic('heart',19,2.2)+'</div>')
    claim=f'''<div class="row gap10" style="margin-top:12px;border:1.5px dashed #C9D3EA;border-radius:16px;padding:9px 12px"><div style="color:var(--sky)">{ic('building-2',18,2.2)}</div><div class="grow sm" style="font-weight:700">Run this centre?</div><span class="link sm row gap4">Claim this listing{ic('chevron-right',15,2.6)}</span></div>'''
    html=html.replace('<div class="row between" style="margin-top:20px"><div class="h2" style="font-size:17px">Spots right now</div>',claim+'<div class="row between" style="margin-top:16px"><div class="h2" style="font-size:17px">Spots right now</div>')
    html=html.replace('Toddler · regulated fee','Toddler · per day')
    html=html.replace('{ic("calendar-check",18,2.4)}Book a tour','')  # no-op safety
    return html

def guest_explore_ipad():
    pins=[(150,55,'2 open','open'),(330,110,'Little Maple','sel'),(470,47,'1 open','few'),(520,100,'Waitlist','full'),(90,136,'3 open','open')]
    body=f'''<div class="topbar"><div class="brandmark" style="margin-right:6px"><img src="{LOGO}">KidEase</div><div class="grow"></div><span class="btn ghost s" style="height:42px">{ic('building-2',16,2.3)}For daycares</span><span class="btn sec s" style="height:42px">{ic('log-in',16,2.3)}Sign in</span></div>
<div style="margin:16px 0 14px"><div class="eyebrow">Free for families in Manitoba</div><div class="h1" style="margin-top:2px">Find licensed daycares near you.</div></div>
<div class="card row gap12" style="border-radius:999px;height:66px;padding:0 9px;box-shadow:var(--sh2)">
 <div class="avatar" style="width:48px;height:48px;background:linear-gradient(135deg,var(--brand2),var(--brand))">{ic('search',21,2.6)}</div>
 <div class="grow"><div style="font-weight:800;font-size:15.5px">Find licensed daycares</div><div class="xs muted" style="margin-top:2px;font-weight:600">City or postal code · Age · Start date</div></div>
 <div class="iconbtn" style="box-shadow:inset 0 0 0 1.5px var(--line)">{ic('sliders-horizontal',19)}</div></div>
<div class="row gap10" style="margin-top:12px;justify-content:center;flex-wrap:wrap">
 <span class="chip c-brand" style="height:40px;padding:0 16px;font-size:14px">{ic('sparkles',16,2.2)}Find my match with AI</span>
 <span class="link sm" style="height:40px;display:inline-flex;align-items:center">Continue where you left off</span>
</div>
<div class="row gap8" style="margin-top:14px;overflow:hidden"><span class="chip" style="background:var(--ink);color:#fff">{ic('sparkles',15)}Open now</span><span class="chip c-white">{ic('baby',15)}Infant</span><span class="chip c-white">{ic('smile',15)}Toddler</span><span class="chip c-white">{ic('graduation-cap',15)}Preschool</span><span class="chip c-white">{ic('school',15)}School-age</span></div>
<div style="margin-top:16px;border-radius:26px;overflow:hidden;box-shadow:var(--sh1);position:relative">{mapsvg(700,168,pins)}<span class="chip c-white" style="position:absolute;right:12px;bottom:12px">{ic('map',15,2.2)}Full map</span></div>
<div class="sec-h" style="margin-top:16px"><div class="h2">Open spots in Winnipeg</div><span class="sm muted" style="font-weight:600">Sample listings</span></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px 16px">
{listing_card('ph-playroom.jpg','Little Maple Early Learning','2 toddler spots','open','4.9','38','Osborne Village',['CA$10/day','Meals'],h=160)}
{listing_card('ph-yard.jpg','Riverbend Children’s Centre','1 preschool spot','few','4.8','21','St. Vital',['CA$12/day','Outdoor'],h=160)}
{listing_card('ph-reading.jpg','Prairie Sun Preschool','3 preschool spots','open','4.7','52','Transcona',['CA$20/day','French'],h=160)}
{listing_card('ph-cubbies.jpg','Northgate Home Daycare','1 infant spot','few','5.0','9','North End',['Fee on request','Home-based'],h=160)}
</div>
<div class="row gap16" style="margin-top:18px;background:var(--skyT);border-radius:22px;padding:14px 16px">
 <div style="width:44px;height:44px;border-radius:14px;background:#fff;color:var(--sky);display:flex;align-items:center;justify-content:center">{ic('building-2',22,2.2)}</div>
 <div class="grow"><div style="font-weight:800;font-size:15px">Run a licensed daycare?</div><div class="xs muted" style="font-weight:600;margin-top:2px">Find your centre and claim it free. Update spots, photos and fees.</div></div>
 <span class="btn s" style="background:#fff;color:var(--sky);height:40px">Claim your listing</span></div>'''
    return ipad(body,GUEST_TABS,'Explore',avatar=None)


def guest_explore_ipad_land():
    pins=[(180,32,'2 open','open'),(420,58,'Little Maple','sel'),(640,28,'1 open','few'),(820,68,'Waitlist','full'),(120,80,'3 open','open')]
    body=f"""<div class="topbar"><div class="brandmark" style="margin-right:6px"><img src="{LOGO}">KidEase</div><div class="grow"></div><span class="btn ghost s" style="height:42px">{ic('building-2',16,2.3)}For daycares</span><span class="btn sec s" style="height:42px">{ic('log-in',16,2.3)}Sign in</span></div>
<div style="margin:12px 0 10px"><div class="eyebrow">Free for families in Manitoba</div><div class="h1" style="margin-top:2px">Find licensed daycares near you.</div></div>
<div class="card row gap12" style="border-radius:999px;height:60px;padding:0 9px;box-shadow:var(--sh2)">
 <div class="avatar" style="width:44px;height:44px;background:linear-gradient(135deg,var(--brand2),var(--brand))">{ic('search',20,2.6)}</div>
 <div class="grow"><div style="font-weight:800;font-size:15.5px">Find licensed daycares</div><div class="xs muted" style="margin-top:2px;font-weight:600">City or postal code · Age · Start date</div></div>
 <div class="iconbtn" style="box-shadow:inset 0 0 0 1.5px var(--line)">{ic('sliders-horizontal',19)}</div></div>
<div class="row gap10" style="margin-top:12px;justify-content:center;flex-wrap:wrap">
 <span class="chip c-brand" style="height:40px;padding:0 16px;font-size:14px">{ic('sparkles',16,2.2)}Find my match with AI</span>
 <span class="link sm" style="height:40px;display:inline-flex;align-items:center">Continue where you left off</span>
</div>
<div class="row gap8" style="margin-top:12px">{''.join(f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 0;border-radius:16px;background:#fff;box-shadow:var(--sh1)">{ic(i,18,2.2)}<span style="font-size:12px;font-weight:700">{l}</span></div>' for l,i in [('Open now','sparkles'),('Infant','baby'),('Toddler','smile'),('Preschool','graduation-cap'),('School-age','school')])}</div>
<div style="margin-top:12px;border-radius:26px;overflow:hidden;box-shadow:var(--sh1);position:relative">{mapsvg(1088,78,pins)}<span class="chip c-white" style="position:absolute;right:12px;bottom:12px">{ic('map',15,2.2)}Full map</span></div>
<div class="sec-h" style="margin-top:12px"><div class="h2">Open spots in Winnipeg</div><span class="sm muted" style="font-weight:600">Sample listings</span></div>
<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px">
{listing_card('ph-playroom.jpg','Little Maple Early Learning','2 toddler spots','open','4.9','38','Osborne Village',['CA$10/day','Meals'],h=80)}
{listing_card('ph-yard.jpg','Riverbend Children’s Centre','1 preschool spot','few','4.8','21','St. Vital',['CA$12/day','Outdoor'],h=80)}
{listing_card('ph-reading.jpg','Prairie Sun Preschool','3 preschool spots','open','4.7','52','Transcona',['CA$20/day','French'],h=80)}
{listing_card('ph-cubbies.jpg','Northgate Home Daycare','1 infant spot','few','5.0','9','North End',['Fee on request','Home-based'],h=80)}
</div>"""
    return ipad(body,GUEST_TABS,'Explore',w=1133,h=744,avatar=None)

# ---------- Admin ----------
QUEUE=[('Claim','c-brand','Little Maple Early Learning','Licence number matches · 2 hr ago','Approve','pri','badge-check'),
       ('Support','c-sky','Parent can’t reset password','Email bounced · 3 hr ago','Reply','sec','life-buoy'),
       ('Flag','c-coral','Listing photo reported','Northgate Home Daycare · 5 hr ago','Review','sec','flag'),
       ('Claim','c-brand','Prairie Sun Preschool','Licence mismatch · needs check','Review','sec','badge-check'),
       ('Data request','c-lilac','Export my data · Parent','Due in 3 days','Open','sec','file-text'),
       ('Escalation','c-sun','Fee dispute · Riverbend','Waiting on centre · 1 day','Open','sec','triangle-alert')]

QSHORT=[('Claim','c-brand','Little Maple','Licence matches','Approve','pri','badge-check'),
 ('Support','c-sky','Can’t reset password','Email bounced','Reply','sec','life-buoy'),
 ('Flag','c-coral','Photo reported','Northgate','Review','sec','flag')]
def qrows(n,wide=True):
    Q=QUEUE if wide else QSHORT
    return ''.join(f'''<div class="row gap12" style="padding:11px 0;border-top:1px solid var(--line)"><div style="width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center" class="{c}">{ic(i,18,2.2)}</div><div class="grow" style="min-width:0"><div style="font-weight:700;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{t}</div><div class="row gap6" style="margin-top:3px"><span class="chip sm {c}">{k}</span><span class="xs muted" style="font-weight:600;white-space:nowrap">{s}</span></div></div><span class="btn s {bc}">{b}</span></div>''' for k,c,t,s,b,bc,i in Q[:n])

def admin_hero(btnw='100%'):
    seg=''.join(f'<div style="flex:{n}"><div style="height:8px;border-radius:4px;background:{col}"></div><div class="xs" style="font-weight:700;margin-top:6px;opacity:.9;white-space:nowrap">{l} {n}</div></div>' for l,n,col in [('Claims',5,'#7CF0C4'),('Support',6,'#9DB4FF'),('Flags',3,'#FFB4A3')])
    return f'''<div style="border-radius:26px;padding:18px 20px;background:radial-gradient(70% 120% at 100% 0%,#5B7BFF 0%,transparent 60%),linear-gradient(135deg,#2B4FD8,#1A3790);color:#fff;box-shadow:0 14px 34px rgba(43,79,216,.32)">
<div class="row between"><div><div class="sm" style="opacity:.82;font-weight:600">Needs a person</div><div style="font-weight:800;font-size:34px;letter-spacing:-.8px;line-height:1.1">14 in queue</div></div><div class="sm" style="opacity:.85;font-weight:600;text-align:right">Oldest<br><b style="font-size:16px">1 day</b></div></div>
<div class="row gap8" style="margin-top:14px">{seg}</div>
<span class="btn white" style="width:{btnw};margin-top:16px;height:50px">{ic('badge-check',19,2.4)}Review 5 claims</span></div>'''

def admin_tiles(n=3):
    items=[('412','Centres live','mint','building-2'),('3,210','Users','sky','users'),('2','Escalations','sun','triangle-alert'),('1','Data request due','lilac','file-text')][:n]
    return '<div style="display:grid;grid-template-columns:repeat(%d,1fr);gap:10px">'%n+''.join(f'''<div style="background:var(--{c}T);border-radius:20px;padding:13px 14px"><div class="row between"><div style="font-size:23px;font-weight:800;color:var(--{c});letter-spacing:-.4px">{v}</div><div style="color:var(--{c})">{ic(i,18,2.2)}</div></div><div class="xs" style="font-weight:700;color:var(--ink2);margin-top:2px;white-space:nowrap">{l}</div></div>''' for v,l,c,i in items)+'</div>'

def admin_phone():
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div class="row between"><div class="switcher" style="padding-left:14px">{ic('shield-check',18,2.2)}Admin desk{ic('chevron-down',16,2.4)}</div><div class="row gap10"><div class="iconbtn">{ic('search',20)}</div><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div></div></div>
<div style="margin-top:16px" class="row between"><div><div class="eyebrow">Monday, Nov 30</div><div class="h1" style="margin-top:2px">Overview</div></div>{SAMPLE}</div>
<div style="margin-top:14px">{admin_hero()}</div>
<div style="margin-top:12px">{admin_tiles(3)}</div>
<div class="card nxt" style="margin-top:12px;padding:14px 16px 2px"><div class="row between" style="margin-bottom:4px"><div class="h3">Up next</div><span class="link sm">Full queue</span></div><div></div>{qrows(3,False)}</div>
</div>'''
    return phone(body,ADMIN_TABS,'Overview')

def admin_ipad_land():
    health=''.join(f'<div class="row gap10" style="padding:10px 0;border-top:1px solid var(--line)"><div style="color:var(--{c})">{ic(i,18,2.2)}</div><div class="grow" style="font-weight:700;font-size:14px;white-space:nowrap">{t}</div><span class="chip sm c-{c}">{s}</span></div>' for t,s,c,i in [('Email delivery','Healthy','mint','mail-check'),('Payments and payouts','Healthy','mint','credit-card'),('Inspection sync','1 centre failed','sun','refresh-cw')])
    tabsq=''.join(f'<span class="chip {"" if i else ""}" style="{"background:var(--ink);color:#fff" if i==0 else "background:#EEF1F7;color:var(--ink2)"}">{l}</span>' for i,l in enumerate(['All 14','Claims 5','Support 6','Flags 3']))
    right=f'<div class="row gap10">{SAMPLE.replace("Sample data","Sample data · not real figures")}<span class="btn ghost s" style="height:42px">Last 7 days{ic("chevron-down",15,2.4)}</span></div>'
    body=f'''<div class="topbar"><div class="switcher" style="padding-left:14px">{ic('shield-check',18,2.2)}Admin desk{ic('chevron-down',16,2.4)}</div><div class="search grow">{ic('search',18,2.2)}Search centres, users, tickets</div><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div></div>
<div class="row between" style="margin:18px 0 16px"><div><div class="eyebrow">Monday, Nov 30</div><div class="h1" style="margin-top:2px">Overview</div></div>{right}</div>
<div style="display:grid;grid-template-columns:1fr 1.25fr;gap:14px">
<div style="display:flex;flex-direction:column;gap:14px">{admin_hero()}{admin_tiles(4).replace('repeat(4,1fr)','repeat(2,1fr)')}
<div class="card nxt" style="padding:12px 18px 4px"><div class="row between" style="margin-bottom:2px"><div class="h3">System health</div><span class="link sm">Details</span></div><div></div>{health}</div></div>
<div class="card nxt" style="padding:16px 18px 4px"><div class="row between"><div class="h3">Queue</div><span class="link sm">Open queue</span></div><div class="row gap8" style="margin:12px 0 6px">{tabsq}</div>{qrows(6)}</div>
</div>'''
    return ipad(body,ADMIN_TABS,'Overview',w=1133,h=744,avatar='A',g='g5')

def search_sheet(wide=False):
    pad = "18px 28px 16px" if wide else "14px 18px 16px"
    return f"""<div style="position:absolute;inset:0;z-index:50;background:rgba(246,248,253,.55);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)"></div>
<div style="position:absolute;left:0;right:0;top:0;bottom:0;z-index:55;display:flex;flex-direction:column;padding:{pad};padding-top:{'54px' if wide else '58px'}">
 <div class="row" style="justify-content:flex-end;margin-bottom:14px"><div class="iconbtn" style="width:44px;height:44px;background:#fff;box-shadow:var(--sh1)">{ic('x',20)}</div></div>
 <div class="card" style="padding:18px 18px;border-radius:28px;box-shadow:0 12px 40px rgba(13,20,51,.12), 0 0 0 1.5px rgba(26,55,144,.12)">
  <div style="font-weight:800;font-size:22px">Where?</div>
  <div class="card row gap10" style="margin-top:14px;height:56px;padding:0 16px;border-radius:20px;box-shadow:none;background:var(--soft,#EEF2FB);border:1.5px solid var(--line)">
   <span style="color:var(--brand)">{ic('search',20,2.4)}</span>
   <span class="muted" style="font-weight:600">City, neighbourhood or postal code</span>
  </div>
  <div style="margin-top:16px" class="xs faint" style="font-weight:700">Suggested</div>
  <div class="row gap10" style="margin-top:10px;align-items:center"><div class="iconbtn" style="background:var(--soft,#EEF2FB)">{ic('locate',18,2.2)}</div><div><div style="font-weight:700">Near me</div><div class="xs muted">Find licensed daycares around you</div></div></div>
  <div class="row gap10" style="margin-top:12px;align-items:center"><div class="iconbtn" style="background:var(--soft,#EEF2FB)">{ic('map-pin',18,2.2)}</div><div><div style="font-weight:700">Winnipeg, Manitoba</div><div class="xs muted">Recent</div></div></div>
 </div>
 <div class="card row between" style="margin-top:12px;padding:18px 20px;border-radius:28px">
  <div style="font-weight:800;font-size:18px">When?</div><span class="muted" style="font-weight:600">Add start date</span>
 </div>
 <div class="card row between" style="margin-top:12px;padding:18px 20px;border-radius:28px">
  <div style="font-weight:800;font-size:18px">Who?</div><span class="muted" style="font-weight:600">Add child</span>
 </div>
 <div class="grow"></div>
 <div class="row between" style="padding-top:14px">
  <span class="link" style="font-weight:700;font-size:15px">Reset</span>
  <span class="btn pri" style="height:54px;padding:0 28px;border-radius:18px;font-size:16px">Next</span>
 </div>
</div>"""

def search_sheet_when(wide=False):
    pad = "18px 28px 16px" if wide else "14px 18px 16px"
    days="".join(f'<div style="display:grid;place-items:center;height:40px;font-size:14px;font-weight:600;color:{"#fff" if d=="15" else "var(--ink3)"};background:{"var(--brand)" if d=="15" else "transparent"};border-radius:50%">{d}</div>' for d in ["1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","16","17","18","19","20","21","22","23","24","25","26","27","28","29","30",""])
    return f"""<div style="position:absolute;inset:0;z-index:50;background:rgba(246,248,253,.55);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)"></div>
<div style="position:absolute;left:0;right:0;top:0;bottom:0;z-index:55;display:flex;flex-direction:column;padding:{pad};padding-top:{'54px' if wide else '58px'}">
 <div class="row" style="justify-content:flex-end;margin-bottom:14px"><div class="iconbtn" style="width:44px;height:44px;background:#fff;box-shadow:var(--sh1)">{ic('x',20)}</div></div>
 <div class="card row between" style="padding:18px 20px;border-radius:28px">
  <div style="font-weight:800;font-size:18px">Where?</div><span class="muted" style="font-weight:600">Add location</span>
 </div>
 <div class="card" style="margin-top:12px;padding:18px 18px;border-radius:28px;box-shadow:0 12px 40px rgba(13,20,51,.12), 0 0 0 1.5px rgba(26,55,144,.12);min-height:0;overflow:hidden">
  <div style="font-weight:800;font-size:22px">When?</div>
  <div class="row gap8" style="margin-top:14px"><span class="chip" style="background:var(--ink);color:#fff">Start date</span><span class="chip c-white">Flexible</span></div>
  <div class="row" style="margin-top:14px;justify-content:space-between;padding:0 6px" class="xs muted">{"".join(f'<span style="width:40px;text-align:center;font-size:12px;font-weight:700;color:var(--faint,#8A93AD)">{d}</span>' for d in "SMTWTFS")}</div>
  <div style="font-weight:800;margin:10px 6px 6px">December 2026</div>
  <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px">{days}</div>
  <div class="row gap8" style="margin-top:12px;flex-wrap:wrap">
   <span class="chip c-white">Now</span><span class="chip c-white">This month</span><span class="chip c-white">Next month</span><span class="chip c-white">This school year</span>
  </div>
 </div>
 <div class="card row between" style="margin-top:12px;padding:18px 20px;border-radius:28px">
  <div style="font-weight:800;font-size:18px">Who?</div><span class="muted" style="font-weight:600">Add child</span>
 </div>
 <div class="grow"></div>
 <div class="row between" style="padding-top:14px">
  <span class="link" style="font-weight:700;font-size:15px">Reset</span>
  <span class="btn pri" style="height:54px;padding:0 28px;border-radius:18px;font-size:16px">Next</span>
 </div>
</div>"""

def guest_search_open_phone(w=402,h=874):
    html = guest_explore_phone(w,h)
    return html.replace('<div class="home-ind"></div></div>', search_sheet(False)+'<div class="home-ind"></div></div>', 1)

def guest_search_open_ipad():
    html = guest_explore_ipad()
    return html.replace('<div class="home-ind" style="width:200px"></div></div>', search_sheet(True)+'<div class="home-ind" style="width:200px"></div></div>', 1)


def guest_search_when_phone(w=402,h=874):
    html = guest_explore_phone(w,h)
    return html.replace('<div class="home-ind"></div></div>', search_sheet_when(False)+'<div class="home-ind"></div></div>', 1)

def guest_search_when_ipad():
    html = guest_explore_ipad()
    return html.replace('<div class="home-ind" style="width:200px"></div></div>', search_sheet_when(True)+'<div class="home-ind" style="width:200px"></div></div>', 1)


JOBS=[
 ('guest-explore-phone',guest_explore_phone,402,874,3),
 ('guest-explore-phone-390',lambda:guest_explore_phone(390,844),390,844,3),
 ('guest-listing-phone',guest_listing_phone,402,874,3),
 ('guest-explore-ipad',guest_explore_ipad,744,1133,2),
 ('guest-explore-ipad-land',guest_explore_ipad_land,1133,744,2),
 ('guest-search-open-phone',guest_search_open_phone,402,874,3),
 ('guest-search-open-ipad',guest_search_open_ipad,744,1133,2),
 ('guest-search-when-phone',guest_search_when_phone,402,874,3),
 ('guest-search-when-ipad',guest_search_when_ipad,744,1133,2),
 ('admin-overview-phone',admin_phone,402,874,3),
 ('admin-overview-ipad-land',admin_ipad_land,1133,744,2),
]
