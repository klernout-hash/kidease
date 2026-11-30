from kit import *

def listing_card(img, name, spots, spots_kind, rating, reviews, meta, chips, h=228, heart=False):
    col={'open':'c-mint','few':'c-sun','full':'c-grey'}[spots_kind]
    chips_h=''.join(f'<span class="chip sm c-grey">{c}</span>' for c in chips)
    return f'''<div>
<div class="ph" style="height:{h}px;border-radius:24px;background-image:url({A}{img});position:relative">
 <span class="chip sm glass" style="position:absolute;left:12px;top:12px;height:28px;font-size:12.5px;color:var(--ink)"><span class="dot pulse" style="color:var(--{'mint' if spots_kind=='open' else 'sun'})"></span>{spots}</span>
 <div class="iconbtn glass" style="position:absolute;right:12px;top:12px;width:36px;height:36px;color:{'#E5553B' if heart else 'var(--ink)'}">{ic('heart',18,2.2,style='fill:#E5553B' if heart else '')}</div>
 <span class="chip sm glass" style="position:absolute;left:12px;bottom:12px;color:var(--brand)">{ic('badge-check',14,2.4)}Licensed · MB</span>
 <div class="row gap4" style="position:absolute;bottom:16px;left:50%;transform:translateX(-50%)"><i style="width:6px;height:6px;border-radius:3px;background:#fff"></i><i style="width:6px;height:6px;border-radius:3px;background:rgba(255,255,255,.6)"></i><i style="width:6px;height:6px;border-radius:3px;background:rgba(255,255,255,.6)"></i><i style="width:6px;height:6px;border-radius:3px;background:rgba(255,255,255,.6)"></i></div>
</div>
<div class="row between" style="margin-top:12px"><div class="h3" style="font-size:16.5px">{name}</div><div class="row gap4 sm" style="font-weight:700">{ic('star',14,2,style='fill:#0D1433')}{rating} <span class="faint" style="font-weight:500">({reviews})</span></div></div>
<div class="sm muted" style="margin-top:3px">{meta}</div>
<div class="row gap6" style="margin-top:9px;flex-wrap:wrap">{chips_h}</div>
</div>'''

def parent_explore(w=402,h=874):
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div style="position:absolute;top:-60px;left:-40px;right:-40px;height:330px;background:radial-gradient(60% 70% at 85% 10%,rgba(91,123,255,.22),transparent 70%),radial-gradient(50% 60% at 0% 30%,rgba(62,214,160,.14),transparent 70%);z-index:-1"></div>
<div class="row between"><div class="brandmark"><img src="{LOGO}">KidEase</div><div class="row gap10"><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div><div class="avatar g2" style="width:42px;height:42px;font-size:16px">M</div></div></div>
<div style="margin-top:14px"><div class="eyebrow">Hi Maya</div><div class="h1" style="margin-top:2px">Find care Leo<br>will love.</div></div>
<div class="card row gap12" style="margin-top:18px;border-radius:999px;height:66px;padding:0 9px 0 9px;box-shadow:var(--sh2)">
 <div class="avatar" style="width:48px;height:48px;background:linear-gradient(135deg,var(--brand2),var(--brand))">{ic('search',21,2.6)}</div>
 <div class="grow"><div style="font-weight:800;font-size:15.5px">Find licensed daycares</div><div class="xs muted" style="margin-top:2px;font-weight:600">Winnipeg · Toddler · Starts Jan 2027</div></div>
 <div class="iconbtn" style="box-shadow:inset 0 0 0 1.5px var(--line)">{ic('sliders-horizontal',19)}</div></div>
<div class="row gap10" style="margin-top:12px;justify-content:center;flex-wrap:wrap">
 <span class="chip c-brand" style="height:40px;padding:0 16px;font-size:14px">{ic('sparkles',16,2.2)}Find my match with AI</span>
 <span class="link sm" style="height:40px;display:inline-flex;align-items:center">Continue where you left off</span>
</div>
{cats()}
<div class="row gap12" style="margin-top:14px;background:var(--lilacT);border-radius:20px;padding:12px 12px 12px 14px">
 <div style="width:44px;height:44px;border-radius:14px;background:#fff;color:var(--lilac);display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1"><span style="font-size:10px;font-weight:800">TUE</span><span style="font-size:17px;font-weight:800">1</span></div>
 <div class="grow"><div style="font-weight:800;font-size:14.5px">Tour tomorrow · 10:00 AM</div><div class="xs muted" style="font-weight:600;margin-top:2px">Little Maple · 1.2 km away</div></div>
 <span class="btn s" style="background:var(--lilac);color:#fff;height:34px">{ic('navigation',14,2.4)}Go</span></div>
<div class="sec-h" style="margin-top:18px"><div class="h2">Open spots near you</div><span class="link row gap4">{ic('map',15,2.2)}Map</span></div>
{listing_card('ph-playroom.jpg','Little Maple Early Learning','2 toddler spots open','open','4.9','38','Osborne Village · 1.2 km · 7:00 AM–6:00 PM',['CA$10/day','Meals included','Outdoor daily'],h=192-(874-h),heart=True)}
<div style="height:22px"></div>
{listing_card('ph-yard.jpg','Riverbend Children’s Centre','1 preschool spot','few','4.8','21','St. Vital · 3.4 km',['CA$12/day'])}
</div>'''
    return phone(body,PARENT_TABS,'Explore',w=w,h=h)

def parent_listing():
    bar=f'''<div style="position:absolute;left:0;right:0;bottom:0;height:112px;background:#fff;box-shadow:0 -6px 24px rgba(13,20,51,.08);z-index:40;padding:14px 20px 0;display:flex;gap:12px;align-items:flex-start;border-radius:24px 24px 0 0">
<div class="grow"><div style="font-weight:800;font-size:18px">CA$10<span style="font-size:13px;font-weight:600" class="muted">/day</span></div><div class="xs muted" style="font-weight:600;margin-top:2px">Toddler · per day</div><div class="row gap4 xs" style="color:var(--mint);font-weight:700;margin-top:3px"><span class="dot pulse"></span>2 spots open</div></div>
<div class="iconbtn" style="width:50px;height:50px;box-shadow:inset 0 0 0 1.5px var(--line)">{ic('message-circle',21)}</div>
<span class="btn pri" style="height:50px;padding:0 22px">{ic('calendar-check',18,2.4)}Book a tour</span></div>'''
    def spot(label,age,state,n,cap,kind):
        pct=0 if cap==0 else n/cap*100
        colr={'open':'var(--mint)','few':'var(--sun)','full':'var(--ink3)'}[kind]
        return f'''<div class="row gap12" style="padding:9px 0"><div style="width:92px"><div style="font-weight:700;font-size:14px">{label}</div><div class="xs faint" style="font-weight:600">{age}</div></div>
<div class="grow" style="height:10px;border-radius:5px;background:#EEF1F7;overflow:hidden"><div style="width:{max(pct,0)}%;height:100%;background:{colr};border-radius:5px"></div></div>
<div style="width:86px;text-align:right;font-weight:800;font-size:13px;color:{colr}">{state}</div></div>'''
    body=f'''<div class="ph" style="position:absolute;top:0;left:0;right:0;height:310px;background-image:url({A}ph-reading.jpg)"><div style="position:absolute;inset:0 0 auto 0;height:110px;background:linear-gradient(rgba(0,0,0,.28),transparent)"></div></div>
<div class="row between" style="position:absolute;top:58px;left:16px;right:16px;z-index:20"><div class="iconbtn glass">{ic('arrow-left',20,2.4)}</div><div class="row gap10"><div class="iconbtn glass">{ic('share',19,2.2)}</div><div class="iconbtn glass" style="color:#E5553B">{ic('heart',19,2.2,style='fill:#E5553B')}</div></div></div>
<span class="chip sm" style="position:absolute;top:236px;right:16px;background:rgba(13,20,51,.6);color:#fff;z-index:20">1 / 12</span>
<div style="position:absolute;top:272px;left:0;right:0;bottom:0;background:#fff;border-radius:28px 28px 0 0;padding:22px 20px 0;z-index:10">
<div class="row gap6"><span class="chip sm c-brand">{ic('badge-check',13,2.4)}Licensed · Manitoba</span><span class="chip sm c-mint"><span class="dot pulse"></span>Replies in ~1 hr</span></div>
<div class="h1" style="font-size:26px;margin-top:10px">Little Maple Early Learning</div>
<div class="sm muted" style="margin-top:4px;font-weight:500">Centre-based · Osborne Village, Winnipeg · 1.2 km</div>
<div class="row" style="margin-top:16px;border:1.5px solid var(--line);border-radius:20px;padding:12px 0">
 <div class="grow" style="text-align:center"><div style="font-weight:800;font-size:18px" class="row gap4" ><span style="margin:auto" class="row gap4">{ic('star',16,2,style='fill:#0D1433')}4.9</span></div><div class="xs muted" style="font-weight:600">38 parent reviews</div></div>
 <div style="width:1.5px;height:34px;background:var(--line)"></div>
 <div class="grow" style="text-align:center"><div style="font-weight:800;font-size:18px">1 : 4</div><div class="xs muted" style="font-weight:600">Toddler ratio</div></div>
 <div style="width:1.5px;height:34px;background:var(--line)"></div>
 <div class="grow" style="text-align:center"><div style="font-weight:800;font-size:18px">Oct ’26</div><div class="xs muted" style="font-weight:600">Last inspection</div></div></div>
<div class="row between" style="margin-top:20px"><div class="h2" style="font-size:17px">Spots right now</div><span class="xs faint" style="font-weight:600">Updated 12 min ago</span></div>
<div style="margin-top:4px">{spot('Infant','0–18 mo','Waitlist · 6',0,8,'full')}{spot('Toddler','18 mo–3 yr','2 open',2,8,'open')}{spot('Preschool','3–5 yr','1 open',1,8,'few')}</div>
<div class="h2" style="font-size:17px;margin-top:14px">What they offer</div>
<div class="row gap8" style="margin-top:10px;flex-wrap:wrap"><span class="chip c-grey">{ic('utensils',14)}Meals included</span><span class="chip c-grey">{ic('heart-handshake',14)}Inclusive practice</span><span class="chip c-grey">{ic('leaf',14)}Outdoor play daily</span><span class="chip c-grey">{ic('languages',14)}French exposure</span></div>
</div>{bar}'''
    return phone(body,None,None,dark_sb=True)

def daycare_today():
    def nxt(time,title,sub,chipc,chipt,btn,btncls='sec'):
        return f'''<div class="row gap12" style="padding:12px 0;border-top:1px solid var(--line)"><div style="width:50px;font-weight:800;font-size:13.5px">{time}</div>
<div class="grow"><div style="font-weight:700;font-size:14.5px">{title}</div><div class="row gap6" style="margin-top:4px"><span class="chip sm {chipc}">{chipt}</span><span class="xs muted" style="font-weight:600">{sub}</span></div></div><span class="btn s {btncls}">{btn}</span></div>'''
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div class="row between"><div class="switcher"><div class="av"><img src="{LOGO}"></div>KidEase Test Daycare{ic('chevron-down',16,2.4)}</div><div class="row gap10"><div class="iconbtn">{ic('bell',20)}<span class="badge"></span></div></div></div>
<div style="margin-top:18px" class="row between"><div><div class="eyebrow">Monday, Nov 30</div><div class="h1" style="margin-top:2px">Today</div></div><span class="chip c-mint"><span class="dot pulse"></span>Open · till 6 PM</span></div>
<div style="margin-top:16px;border-radius:26px;padding:18px;background:radial-gradient(80% 120% at 100% 0%,#5B7BFF 0%,transparent 60%),linear-gradient(135deg,#2B4FD8,#1A3790);color:#fff;box-shadow:0 14px 34px rgba(43,79,216,.35);position:relative;overflow:hidden">
 <div class="row gap16">
  <div style="width:96px;height:96px;border-radius:50%;background:conic-gradient(#7CF0C4 0 75%,rgba(255,255,255,.18) 75% 100%);display:flex;align-items:center;justify-content:center;flex:none"><div style="width:78px;height:78px;border-radius:50%;background:#2341B8;display:flex;flex-direction:column;align-items:center;justify-content:center"><div style="font-weight:800;font-size:24px;line-height:1">18</div><div style="font-size:11px;font-weight:600;opacity:.8">of 24 here</div></div></div>
  <div class="grow"><div style="font-weight:800;font-size:18px;line-height:1.2">6 arriving<br>by 9:30</div><div class="sm" style="opacity:.82;margin-top:6px;font-weight:500">All rooms in ratio</div></div></div>
 <span class="btn white" style="width:100%;margin-top:16px;height:50px">{ic('user-check',19,2.4)}Check in arrivals</span></div>
<div class="row gap10" style="margin-top:14px">
 <div class="grow" style="background:var(--lilacT);border-radius:20px;padding:13px 14px"><div style="font-size:24px;font-weight:800;color:var(--lilac)">2</div><div class="xs" style="font-weight:700;color:var(--ink2)">Tours today</div></div>
 <div class="grow" style="background:var(--sunT);border-radius:20px;padding:13px 14px"><div style="font-size:24px;font-weight:800;color:var(--sun)">3</div><div class="xs" style="font-weight:700;color:var(--ink2)">Requests</div></div>
 <div class="grow" style="background:var(--mintT);border-radius:20px;padding:13px 14px"><div style="font-size:24px;font-weight:800;color:var(--mint)">4</div><div class="xs" style="font-weight:700;color:var(--ink2)">Open spots</div></div></div>
<div class="card" style="margin-top:14px;padding:14px 16px 2px"><div class="row between" style="margin-bottom:8px"><div class="h3">Up next</div><span class="link sm">See day</span></div>
{nxt('10:00','Tour · Patel family','Toddler · Jan start','c-lilac','Tour','Open')}
{nxt('11:30','Licence renewal','Due in 12 days','c-coral','Action','Upload','pri')}
{nxt('2:30','Jordan R. sent a message','About pickup','c-sky','Message','Reply')}
</div></div>'''
    return phone(body,DAYCARE_TABS,'Today')

def daycare_menu():
    def tile(icon,label,meta,c,badge=None):
        b=f'<span class="chip sm c-coral" style="position:absolute;top:10px;right:10px;height:20px;padding:0 7px">{badge}</span>' if badge else ''
        return f'''<div class="card" style="padding:11px 12px 11px;position:relative;border-radius:20px"><div style="width:34px;height:34px;border-radius:12px;display:flex;align-items:center;justify-content:center" class="{c}">{ic(icon,20,2.2)}</div>{b}
<div style="font-weight:700;font-size:13.5px;margin-top:8px;white-space:nowrap">{label}</div><div class="xs muted" style="font-weight:600;margin-top:1px;white-space:nowrap">{meta}</div></div>'''
    grid=lambda items:'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">'+''.join(tile(*i) for i in items)+'</div>'
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div class="row between"><div class="h1">Menu</div><div class="row gap10"><div class="iconbtn">{ic('search',20)}</div><div class="iconbtn">{ic('settings',20)}</div></div></div>
<div class="card row gap12" style="margin-top:16px;padding:12px;border-radius:22px"><div class="avatar g1" style="width:52px;height:52px;font-size:20px">K</div><div class="grow"><div style="font-weight:800;font-size:16px">Kyle Lernout</div><div class="xs muted" style="font-weight:600;margin-top:2px">Daycare desk · View profile</div></div>{ic('chevron-right',20,2.2,style='color:var(--ink3)')}</div>
<div style="margin-top:12px;border-radius:22px;padding:16px;background:linear-gradient(135deg,#E2F7EE,#F2FBF7);position:relative;overflow:hidden">
 <div class="row between"><div><div class="xs" style="font-weight:700;color:var(--mint)">Next payout · Thu, Dec 3</div><div style="font-size:28px;font-weight:800;letter-spacing:-.6px;margin-top:2px">CA$4,280.00</div></div>
 <svg width="96" height="44" viewBox="0 0 96 44"><path d="M2 38 L18 30 L32 33 L48 20 L62 24 L78 10 L94 6" stroke="#0E9F6E" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="94" cy="6" r="4" fill="#0E9F6E"/></svg></div>
 <div class="row gap6 sm" style="margin-top:6px;font-weight:700;color:var(--mint)">{ic('wallet',15,2.3)}Earnings and invoices{ic('chevron-right',15,2.4)}</div></div>
<div class="sec-h" style="margin-top:16px;margin-bottom:9px"><div class="h3">Your centre</div></div>
{grid([('layout-grid','Listings','2 live','c-brand'),('clock','Hours & spots','4 open','c-mint'),('star','Top Rated','2 to fix','c-sun')])}
<div class="sec-h" style="margin-top:14px;margin-bottom:9px"><div class="h3">Families</div></div>
{grid([('inbox','Requests','3 waiting','c-sun','3'),('users','Families','24 enrolled','c-lilac'),('calendar-check','Tours','2 today','c-sky')])}
<div class="sec-h" style="margin-top:14px;margin-bottom:9px"><div class="h3">Compliance</div></div>
{grid([('shield-check','Licence','Renew in 12d','c-coral','!'),('file-text','Documents','2 to sign','c-brand'),('landmark','Subsidy','Up to date','c-mint')])}
</div>'''
    return phone(body,DAYCARE_TABS,'Menu')

def staff_room():
    def kid(init,g,name,sub,state,c,btn=None):
        b=f'<span class="btn s pri" style="height:36px">{ic("user-check",15,2.4)}{btn}</span>' if btn else f'<span class="chip sm {c}">{state}</span>'
        return f'''<div class="row gap12" style="padding:11px 0;border-top:1px solid var(--line)"><div class="avatar {g}" style="width:42px;height:42px;font-size:15px">{init}</div><div class="grow"><div style="font-weight:700;font-size:14.5px">{name}</div><div class="xs muted" style="font-weight:600;margin-top:2px">{sub}</div></div>{b}</div>'''
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div class="row between"><div class="switcher" style="padding-left:14px">{ic('smile',18,2.2)}Toddlers · Room 2{ic('chevron-down',16,2.4)}</div><div class="row gap10"><div class="iconbtn">{ic('qr-code',20)}</div><div class="avatar g5" style="width:42px;height:42px;font-size:16px">A</div></div></div>
<div style="margin-top:18px"><div class="eyebrow">Staff desk · Alex T.</div><div class="h1" style="margin-top:2px">My room</div></div>
<div class="row gap12" style="margin-top:14px;background:var(--mintT);border-radius:22px;padding:14px 16px">
 <div style="width:52px;height:52px;border-radius:16px;background:#fff;color:var(--mint);display:flex;align-items:center;justify-content:center">{ic('shield-check',26,2.2)}</div>
 <div class="grow"><div style="font-weight:800;font-size:17px">In ratio · 1 : 3</div><div class="xs muted" style="font-weight:600;margin-top:2px">6 children · 2 staff · limit 1 : 4</div></div></div>
<div class="row" style="margin-top:14px;background:#EEF1F7;border-radius:999px;padding:4px">
 <div class="grow" style="text-align:center;background:#fff;border-radius:999px;padding:9px 0;font-weight:800;font-size:13.5px;box-shadow:var(--sh1)">Here 6</div><div class="grow" style="text-align:center;font-weight:700;font-size:13.5px;color:var(--ink2)">Expected 2</div><div class="grow" style="text-align:center;font-weight:700;font-size:13.5px;color:var(--ink2)">Gone 0</div></div>
<div class="row gap8" style="margin-top:14px"><span class="btn s ghost grow">{ic('moon',15,2.3)}Nap</span><span class="btn s ghost grow">{ic('utensils',15,2.3)}Meal</span><span class="btn s ghost grow">{ic('camera',15,2.3)}Moment</span><span class="btn s ghost grow">{ic('notebook-pen',15,2.3)}Note</span></div>
<div class="card roster" style="margin-top:14px;padding:6px 16px 4px">
{kid('NO','g2','Noah O.','Expected 9:15 · Dad dropping off','', '', 'Check in')}
{kid('ES','g4','Emma S.','Arriving · 2 min away','On the way','c-sky')}
{kid('LB','g3','Liam B.','In since 8:02 · Ate breakfast','Here','c-mint')}
{kid('ZK','g6','Zoe K.','In since 8:10 · Allergy: peanut','Here','c-mint')}
{kid('MP','g1','Mia P.','In since 8:24','Here','c-mint')}
</div></div>'''
    return phone(body,STAFF_TABS,'My room')

def parent_messages():
    stories=[('Today in\nToddlers','smile','g4',True),('Lunch\nmenu','utensils','g2',True),('Art\nday','sparkles','g5',True),('Tour\nrecap','calendar-check','g3',False),('Holiday\nhours','clock','g1',False)]
    st=''.join(f'''<div style="width:68px;text-align:center;flex:none"><div style="width:66px;height:66px;border-radius:50%;padding:3px;background:{'conic-gradient(#2B4FD8,#6E4FF0,#3DD6A0,#2B4FD8)' if new else '#DDE2EE'}"><div style="width:100%;height:100%;border-radius:50%;border:3px solid var(--bg)" class="avatar {g}">{ic(i,24,2.2)}</div></div><div class="xs" style="font-weight:600;margin-top:6px;line-height:1.25;white-space:pre-line">{l}</div></div>''' for l,i,g,new in stories)
    def th(init,g,name,msg,time,unread=0,chip=''):
        u=f'<span style="min-width:20px;height:20px;border-radius:10px;background:var(--brand2);color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 6px">{unread}</span>' if unread else ''
        return f'''<div class="row gap12" style="padding:12px 0;border-top:1px solid var(--line)"><div class="avatar {g}" style="width:50px;height:50px;font-size:17px">{init}</div><div class="grow"><div class="row between"><div style="font-weight:{800 if unread else 700};font-size:15px">{name}</div><div class="xs faint" style="font-weight:600">{time}</div></div><div class="row between gap8" style="margin-top:3px"><div class="sm {'' if unread else 'muted'}" style="font-weight:{600 if unread else 500};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{msg}</div>{u}</div>{chip}</div></div>'''
    body=f'''<div style="position:absolute;top:54px;left:0;right:0;bottom:0;padding:6px 20px 0">
<div class="row between"><div class="h1">Messages</div><div class="row gap10"><div class="iconbtn">{ic('search',20)}</div><div class="iconbtn" style="background:var(--brand2);color:#fff">{ic('plus',20,2.6)}</div></div></div>
<div class="row between" style="margin-top:16px"><div class="h3">Moments from Little Maple</div><span class="link sm">See all</span></div>
<div class="row gap12" style="margin-top:12px;overflow:hidden;margin-right:-20px">{st}</div>
<div style="margin-top:16px;background:var(--lilacT);border-radius:22px;padding:14px 16px">
<div class="row gap10"><div style="color:var(--lilac)">{ic('calendar-check',20,2.3)}</div><div class="grow" style="font-weight:800;font-size:14.5px">Tour confirmed · Tue 10:00 AM</div></div>
<div class="sm muted" style="margin-top:4px;font-weight:500;padding-left:30px">Little Maple · Bring Leo's health card</div>
<div class="row gap8" style="margin-top:10px;padding-left:30px"><span class="chip sm c-white">Add to calendar</span><span class="chip sm c-white">Directions</span><span class="chip sm c-white">Reschedule</span></div></div>
<div class="card nxt" style="margin-top:14px;padding:4px 16px 2px">
<div></div>
{th('LM','g4','Little Maple Early Learning','Great! See you Tuesday. Parking is behind…','9:12',2)}
{th('RB','g3','Riverbend Children’s Centre','We added you to the preschool waitlist','Sun',1)}
{th('PS','g5','Prairie Sun Preschool','You: Is French offered for 3-year-olds?','Fri')}
{th('NG','g6','Northgate Home Daycare','Thanks for asking! We have 1 infant spot…','Wed')}
{th('KE','g1','KidEase','Your subsidy estimate is ready','Tue')}
</div></div>'''
    return phone(body,PARENT_TABS,'Messages')
