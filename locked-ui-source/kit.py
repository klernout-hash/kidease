import re, os
ICON_DIR='/tmp/iconpkg/package/icons'
_cache={}
def ic(name,size=20,sw=2,cls='',style=''):
    if name not in _cache:
        s=open(f'{ICON_DIR}/{name}.svg').read()
        inner=re.search(r'<svg[^>]*>(.*)</svg>',s,re.S).group(1)
        _cache[name]=inner
    return f'<svg class="ic {cls}" style="{style}" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{_cache[name]}</svg>'

A='/workspace/kidease-ui-drafts-2026-11-29/assets/'
LOGO='/workspace/kidease-ui-drafts-2026-11-29/assets/kidease-logo-pin.png'

CSS = r'''
:root{
 --brand:#1A3790; --brand2:#2B4FD8; --brand3:#5B7BFF; --tint:#EBF0FF; --tint2:#F4F7FF;
 --ink:#0D1433; --ink2:#4B5675; --ink3:#8A93AD; --line:#E7EBF4; --bg:#F6F8FD; --card:#FFFFFF;
 --mint:#0E9F6E; --mintT:#E2F7EE; --sun:#D98A00; --sunT:#FFF3D6; --coral:#E5553B; --coralT:#FFEBE5;
 --lilac:#6E4FF0; --lilacT:#EFEAFF; --sky:#0F86C9; --skyT:#E1F3FC;
 --r-xl:28px; --r-lg:22px; --r-md:16px; --r-sm:12px;
 --sh1:0 1px 2px rgba(13,20,51,.05),0 4px 14px rgba(13,20,51,.06);
 --sh2:0 2px 6px rgba(13,20,51,.06),0 14px 36px rgba(13,20,51,.12);
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
body{font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;font-feature-settings:"tnum" 1}
.device{position:relative;overflow:hidden;background:var(--bg)}
.ic{flex:none;display:block}
/* status bars */
.sb-ios{position:absolute;top:0;left:0;right:0;height:54px;display:flex;align-items:center;justify-content:space-between;padding:14px 34px 0 44px;font-weight:700;font-size:16.5px;z-index:50}
.sb-ios .r{display:flex;gap:6px;align-items:center}
.sb-ipad{position:absolute;top:0;left:0;right:0;height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;font-weight:600;font-size:13px;z-index:50}
.sb-and{position:absolute;top:0;left:0;right:0;height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font-weight:600;font-size:13px;z-index:50;color:var(--ink)}
.home-ind{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);width:140px;height:5px;border-radius:3px;background:#0D1433;z-index:60}
.and-nav{position:absolute;bottom:0;left:0;right:0;height:44px;display:flex;justify-content:center;gap:120px;align-items:center;background:rgba(246,248,253,.92);z-index:60;color:#2b3350}
.batt{width:27px;height:13px;border:1.5px solid currentColor;border-radius:4px;position:relative;opacity:.9}
.batt:after{content:'';position:absolute;left:1.5px;top:1.5px;bottom:1.5px;width:70%;background:currentColor;border-radius:1.5px}
/* type */
.eyebrow{font-size:13px;font-weight:600;color:var(--ink2)}
.h1{font-size:30px;font-weight:800;letter-spacing:-.6px;line-height:1.1}
.h2{font-size:19px;font-weight:800;letter-spacing:-.3px}
.h3{font-size:16px;font-weight:700;letter-spacing:-.2px}
.muted{color:var(--ink2)} .faint{color:var(--ink3)}
.sm{font-size:13px} .xs{font-size:11.5px}
.row{display:flex;align-items:center} .gap4{gap:4px}.gap6{gap:6px}.gap8{gap:8px}.gap10{gap:10px}.gap12{gap:12px}.gap16{gap:16px}
.between{justify-content:space-between}
.grow{flex:1;min-width:0}
.card{background:var(--card);border-radius:var(--r-lg);box-shadow:var(--sh1)}
.chip{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:999px;font-size:13px;font-weight:600;white-space:nowrap}
.chip.sm{height:24px;padding:0 9px;font-size:11.5px;gap:5px}
.c-mint{background:var(--mintT);color:var(--mint)} .c-sun{background:var(--sunT);color:var(--sun)} .c-coral{background:var(--coralT);color:var(--coral)}
.c-lilac{background:var(--lilacT);color:var(--lilac)} .c-brand{background:var(--tint);color:var(--brand2)} .c-sky{background:var(--skyT);color:var(--sky)}
.c-grey{background:#EEF1F7;color:var(--ink2)} .c-white{background:#fff;color:var(--ink);box-shadow:var(--sh1)}
.dot{width:8px;height:8px;border-radius:50%;background:currentColor;position:relative;flex:none}
.pulse:after{content:'';position:absolute;inset:-4px;border-radius:50%;background:currentColor;opacity:.22}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:48px;padding:0 20px;border-radius:999px;font-weight:700;font-size:15px;white-space:nowrap}
.btn.pri{background:linear-gradient(135deg,var(--brand2),var(--brand));color:#fff;box-shadow:0 6px 18px rgba(43,79,216,.35)}
.btn.sec{background:var(--tint);color:var(--brand2)}
.btn.ghost{background:#fff;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--line)}
.btn.white{background:#fff;color:var(--brand)}
.btn.s{height:36px;padding:0 14px;font-size:13.5px}
.iconbtn{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#fff;box-shadow:var(--sh1);position:relative;flex:none}
.badge{position:absolute;top:6px;right:7px;width:9px;height:9px;border-radius:50%;background:var(--coral);border:2px solid #fff}
.avatar{border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;flex:none}
.g1{background:linear-gradient(135deg,#5B7BFF,#2B4FD8)} .g2{background:linear-gradient(135deg,#FFB454,#F07A3B)} .g3{background:linear-gradient(135deg,#3DD6A0,#0E9F6E)}
.g4{background:linear-gradient(135deg,#B49BFF,#6E4FF0)} .g5{background:linear-gradient(135deg,#5CC8F5,#0F86C9)} .g6{background:linear-gradient(135deg,#FF8FA3,#E5553B)}
.brandmark{display:flex;align-items:center;gap:8px;font-weight:800;font-size:20px;color:var(--brand);letter-spacing:-.4px}
.brandmark img{height:28px}
/* floating tab bar (phone) */
.tabbar{position:absolute;left:14px;right:14px;bottom:26px;height:68px;border-radius:26px;background:rgba(255,255,255,.86);backdrop-filter:blur(18px);box-shadow:0 10px 30px rgba(13,20,51,.14),inset 0 0 0 1px rgba(255,255,255,.7);display:flex;justify-content:space-around;align-items:center;z-index:40;padding:0 6px}
.tab{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;font-weight:600;color:var(--ink3);width:64px;position:relative;white-space:nowrap;letter-spacing:-.1px}
.tab .pill{width:52px;height:32px;border-radius:16px;display:flex;align-items:center;justify-content:center}
.tab.on{color:var(--brand)} .tab.on .pill{background:var(--tint);color:var(--brand2)}
.tab .nb{position:absolute;top:-2px;right:8px;min-width:17px;height:17px;border-radius:9px;background:var(--coral);color:#fff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 4px;border:2px solid #fff}
.fade-bottom{position:absolute;left:0;right:0;bottom:0;height:150px;background:linear-gradient(to bottom,rgba(246,248,253,0),rgba(246,248,253,.95) 65%);z-index:30;pointer-events:none}
/* tablet rail */
.rail{position:absolute;left:14px;width:88px;border-radius:28px;background:#fff;box-shadow:var(--sh2);display:flex;flex-direction:column;align-items:center;padding:18px 0 14px;z-index:40}
.rail .logo{width:34px;margin-bottom:22px}
.rail .tab{width:80px;text-align:center;margin-bottom:12px;font-size:11.5px}
.rail .tab .pill{width:56px;height:38px;border-radius:14px}
.rail .spacer{flex:1}
.main{position:absolute;overflow:hidden}
.topbar{display:flex;align-items:center;gap:12px}
.search{display:flex;align-items:center;gap:10px;background:#fff;border-radius:999px;height:46px;padding:0 18px;box-shadow:var(--sh1);color:var(--ink3);font-size:14.5px;font-weight:500}
.switcher{display:flex;align-items:center;gap:10px;background:#fff;border-radius:999px;height:46px;padding:0 14px 0 6px;box-shadow:var(--sh1);font-weight:700;font-size:14.5px;white-space:nowrap}
.switcher .av{width:34px;height:34px;border-radius:50%;background:var(--tint);display:flex;align-items:center;justify-content:center}
.switcher .av img{height:20px}
.sec-h{display:flex;align-items:baseline;justify-content:space-between;margin:0 0 12px}
.link{color:var(--brand2);font-weight:700;font-size:14px}
.ph{background-size:cover;background-position:center}
.glass{background:rgba(255,255,255,.88);backdrop-filter:blur(10px)}
.roster>div:first-child,.nxt>div:nth-child(2){border-top:0!important}
.sample{position:absolute;z-index:70;font-size:10px;font-weight:700;letter-spacing:.2px;color:var(--ink3);background:rgba(255,255,255,.8);padding:3px 8px;border-radius:8px}
'''

def sb_ios(dark=False):
    col='#fff' if dark else 'var(--ink)'
    return f'''<div class="sb-ios" style="color:{col}"><span>9:41</span><span class="r">
<svg width="19" height="12" viewBox="0 0 19 12"><rect x="0" y="8" width="3.2" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3.2" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3.2" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3.2" height="12" rx="1" fill="currentColor"/></svg>
{ic('wifi',17,2.6)}<span class="batt"></span></span></div>'''
def sb_ipad():
    return f'''<div class="sb-ipad"><span>9:41&nbsp;&nbsp;Mon Nov 30</span><span class="row gap6">{ic('wifi',15,2.4)}<span>100%</span><span class="batt" style="width:24px;height:12px"></span></span></div>'''
def sb_and():
    return f'''<div class="sb-and"><span>9:41</span><span class="row gap6">{ic('wifi',15,2.4)}{ic('battery-full',17,2)}</span></div>'''
def and_nav():
    return '''<div class="and-nav"><svg width="18" height="18" viewBox="0 0 18 18"><path d="M13 2 L4 9 L13 16 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><svg width="18" height="18"><circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="2"/></svg><svg width="18" height="18"><rect x="3" y="3" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>'''

def tabs(items, on, cls='tabbar'):
    h=''
    for it in items:
        label,icon=it[0],it[1]; badge=it[2] if len(it)>2 else None
        b=f'<span class="nb">{badge}</span>' if badge else ''
        h+=f'<div class="tab {"on" if label==on else ""}"><div class="pill">{ic(icon,22,2.1 if label!=on else 2.4)}</div>{label}{b}</div>'
    return h

PARENT_TABS=[('Explore','search'),('Saved','heart'),('Tours','calendar-check'),('Messages','message-circle',2),('Me','user')]
DAYCARE_TABS=[('Today','house'),('Calendar','calendar'),('Listings','layout-grid'),('Messages','message-circle',3),('Menu','menu')]
STAFF_TABS=[('Today','house'),('My room','smile'),('Messages','message-circle',1),('Me','user')]
GUEST_TABS=[('Explore','search'),('Saved','heart'),('For daycares','building-2'),('Help','circle-help'),('Sign in','log-in')]
ADMIN_TABS=[('Overview','chart-column'),('Queue','inbox',14),('Centres','building-2'),('Users','users'),('Menu','menu')]
GOV_TABS=[('Overview','chart-column'),('Centres','building-2'),('Inspections','clipboard-check'),('Reports','file-text'),('Menu','menu')]

def phone(body, tabitems=None, on=None, dark_sb=False, w=402, h=874, fade=True, extra=''):
    tb=f'<div class="tabbar">{tabs(tabitems,on)}</div>' if tabitems else ''
    fd='<div class="fade-bottom"></div>' if (tabitems and fade) else ''
    return f'<div class="device" style="width:{w}px;height:{h}px">{sb_ios(dark_sb)}{body}{fd}{tb}{extra}<div class="home-ind"></div></div>'

def rail(items,on,top,bottom,avatar='K',g='g1'):
    foot=f'''<div class="tab" style="margin-bottom:10px"><div class="pill">{ic('circle-help',22,2.1)}</div>Help</div><div class="avatar {g}" style="width:40px;height:40px;font-size:15px">{avatar}</div>''' if avatar else ''
    return f'''<div class="rail" style="top:{top}px;bottom:{bottom}px"><img class="logo" src="{LOGO}">{tabs(items,on)}<div class="spacer"></div>{foot}</div>'''

def ipad(body, items, on, w=744, h=1133, avatar='K', g='g1'):
    # Same floating 5-tab bar as the phone, pinned to the bottom. No left rail.
    inset = 20 if w >= 1000 else 16
    tb = f'<div class="tabbar" style="left:{inset}px;right:{inset}px;bottom:22px">{tabs(items,on)}</div>'
    fd = '<div class="fade-bottom"></div>'
    return f'<div class="device" style="width:{w}px;height:{h}px">{sb_ipad()}<div class="main" style="left:0;right:0;top:26px;bottom:0;padding:12px 22px 118px 22px">{body}</div>{fd}{tb}<div class="home-ind" style="width:200px"></div></div>'

def fire(body, items, on, w=1280, h=800, avatar='K', g='g1'):
    tb = f'<div class="tabbar" style="left:20px;right:20px;bottom:52px">{tabs(items,on)}</div>'
    fd = '<div class="fade-bottom" style="bottom:44px"></div>'
    return f'<div class="device" style="width:{w}px;height:{h}px">{sb_and()}<div class="main" style="left:0;right:0;top:26px;bottom:44px;padding:10px 24px 108px 24px">{body}</div>{fd}{tb}{and_nav()}</div>'

def page(inner,title='KidEase draft'):
    return f'<!doctype html><html><head><meta charset="utf-8"><title>{title}</title><style>{CSS}</style></head><body>{inner}</body></html>'

def mapsvg(w,h,pins=()):
    p=''
    for (x,y,label,kind) in pins:
        col={'open':'#0E9F6E','few':'#D98A00','full':'#8A93AD','sel':'#2B4FD8'}[kind]
        bg='#2B4FD8' if kind=='sel' else '#fff'; fg='#fff' if kind=='sel' else '#0D1433'
        p+=f'<div style="position:absolute;left:{x}px;top:{y}px;transform:translate(-50%,-50%);background:{bg};color:{fg};border-radius:999px;padding:6px 11px 6px 9px;font-size:12.5px;font-weight:800;box-shadow:0 4px 12px rgba(13,20,51,.18);display:flex;align-items:center;gap:6px;white-space:nowrap"><span class="dot" style="color:{col if kind!="sel" else "#fff"}"></span>{label}</div>'
    svg=f'''<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" style="position:absolute;inset:0"><rect width="{w}" height="{h}" fill="#EEF2EA"/>
<path d="M-20 {h*0.62} C {w*0.2} {h*0.5}, {w*0.35} {h*0.85}, {w*0.55} {h*0.7} S {w*0.85} {h*0.45}, {w+20} {h*0.55}" stroke="#BFDDF2" stroke-width="26" fill="none"/>
<ellipse cx="{w*0.18}" cy="{h*0.25}" rx="{w*0.12}" ry="{h*0.16}" fill="#D5EBCB"/><ellipse cx="{w*0.78}" cy="{h*0.82}" rx="{w*0.1}" ry="{h*0.12}" fill="#D5EBCB"/>
<g stroke="#fff" stroke-width="7" fill="none"><path d="M0 {h*0.35} L{w} {h*0.28}"/><path d="M{w*0.42} 0 L{w*0.48} {h}"/><path d="M{w*0.7} 0 L{w*0.66} {h}"/><path d="M0 {h*0.9} L{w} {h*0.82}"/></g>
<g stroke="#fff" stroke-width="3" fill="none" opacity=".9"><path d="M{w*0.1} 0 L{w*0.15} {h}"/><path d="M{w*0.88} 0 L{w*0.9} {h}"/><path d="M0 {h*0.12} L{w} {h*0.08}"/><path d="M0 {h*0.6} L{w} {h*0.66}"/><path d="M{w*0.28} 0 L{w*0.3} {h}"/></g></svg>'''
    return f'<div style="position:relative;width:{w}px;height:{h}px;overflow:hidden">{svg}{p}</div>'

def cats(on='Open now'):
    items=[('Open now','sparkles'),('Infant','baby'),('Toddler','smile'),('Preschool','graduation-cap'),('School-age','school')]
    h=''.join(f'''<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:5px;padding:9px 0 8px;border-radius:16px;{'background:var(--ink);color:#fff' if l==on else 'background:#fff;color:var(--ink2);box-shadow:var(--sh1)'}">{ic(i,19,2.2)}<span style="font-size:11px;font-weight:700;white-space:nowrap;letter-spacing:-.2px">{l}</span></div>''' for l,i in items)
    return f'<div class="row gap6" style="margin-top:14px">{h}</div>'
