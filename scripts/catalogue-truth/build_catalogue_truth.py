#!/usr/bin/env python3
"""
Catalogue truth build (2026-11-30). Reads the canonical master shards READ-ONLY and writes:
  src/lib/data/subsidy-yes.json              registry fee/licence flags keyed by listing id
  src/lib/data/listing-suppression-seed.json bundled-catalogue copy of the high-confidence set
  migrations/0239_listing_suppression.sql (+ down)
  docs/data/review/*.csv                     high-confidence audit list + medium-confidence review lists

  python3 -I scripts/catalogue-truth/build_catalogue_truth.py <master-data-dir> <repo-root>

The master directory is never written. Re-running with the same master gives the same files.
"""
import os, sys
MASTER = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else '/home/claude/kidease-master-data'
REPO = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
import csv,glob,collections,re,unicodedata
csv.field_size_limit(10**9)
def load():
    rows=[]
    for f in sorted(glob.glob(os.path.join(MASTER,'parts','*.csv'))):
        with open(f,encoding='utf-8-sig',newline='') as fh:
            for r in csv.DictReader(fh):
                r['_shard']=f.split('/')[-1]; rows.append(r)
    return rows
C=collections.Counter
def norm(s):
    s=unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()
    s=re.sub(r'[^a-z0-9 ]',' ',s); s=re.sub(r'\b(inc|ltd|the|la|le|les|de|du|des|centre|center|daycare|garderie)\b',' ',s)
    return ' '.join(s.split())
pc=lambda s: re.sub(r'\s','',s.upper())
NONREG=re.compile(r'Business Licen|Business Directory|NAICS|211|Yellow Pages|Chamber|municipal listing|hiring|looking to hire|website|Canpages|CRA|announcement|Drive/local',re.I)

import html
def fold(s):
    s=html.unescape(s or '')
    return unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()
def place(v):
    t=fold(v); t=re.sub(r'\b(?:saint|sainte|ste|st)\b','st',t); return re.sub(r'[^a-z0-9]+','',t)
def name(v):
    t=fold(v); t=re.sub(r'\b(?:saint|sainte|ste|st)\b','st',t); t=t.replace('&',' and ')
    t=re.sub(r'\b(?:inc|ltd|limited|corp|corporation|incorporated|the)\b',' ',t)
    t=re.sub(r'\bday\s*care\b','daycare',t); t=re.sub(r'\bchild\s*care\b','childcare',t); t=re.sub(r'\bcenter\b','centre',t)
    return re.sub(r'[^a-z0-9]+','',t)

def syn(l): return ('|' in l) or re.fullmatch(r'[0-9A-Fa-f]{32}',l) is not None or l.strip()==''
def core(l): return re.sub(r'^[A-Z]{2}-','',l.strip()).lstrip('0')
def addr(s):
    s=unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()
    s=re.sub(r'[^a-z0-9 ]',' ',s)
    s=re.sub(r'\b(rue|street|st|avenue|ave|av|road|rd|drive|dr|boulevard|boul|blvd|chemin|ch|crescent|cres|way|place|pl|unit|suite|local|bureau)\b',' ',s)
    return ' '.join(s.split())
def src_family(r):
    s=r['source_name']
    if NONREG.search(s): return 'nonreg'
    return s[:18]
def groups(rows):
    g=collections.defaultdict(list)
    for r in rows: g[(r['province'],norm(r['name']),pc(r['postal_code']))].append(r)
    return [v for v in g.values() if len(v)>1]
def classify(v):
    """return 'high' or reason-for-medium"""
    if len({addr(x['street_address']) for x in v})>1: return 'medium:different_street_address'
    if len({x['facility_type'] for x in v})>1: return 'medium:different_facility_type'
    reals=[core(x['licence_number']) for x in v if not syn(x['licence_number'])]
    if len(set(reals))<=1: return 'high'
    # distinct real licences: only high if cross-source (two different publishers of the same registry)
    srcs={src_family(x) for x in v}
    if len(srcs)==len(v): return 'high'   # every row from a different source -> same facility seen twice
    return 'medium:distinct_licences_same_source'

import json,csv,os,sys,hashlib
rows=load()
byid={r['listing_id']:r for r in rows}
assert len(byid)==len(rows)

cj=json.load(open(REPO+'/src/lib/data/centres.json'))
bundled={c['id']:c for c in cj}

# --- high-confidence suppressions ---
sup={}   # listing_id -> (reason, source, evidence)
def add(r,reason,source,evidence):
    lid=r['listing_id']
    if lid in sup: return
    sup[lid]=(reason,source,evidence)
# 1 not_childcare
for r in rows:
    if re.search(r'\bposh pooch\b',r['name'],re.I):
        add(r,'not_childcare','master:'+r['source_name'],'Dog daycare from a municipal business licence; not a child care service')
# 2 closed / opening soon (registry status)
for r in rows:
    if r['licence_status'] in ('Closed','Opening Soon'):
        add(r,'closed_or_historic','master:'+r['source_name'],'Registry licence_status='+r['licence_status'])
# 3 non-registry sources (pure non-registry; rows that also cite a government finder go to review)
GOV=re.compile(r'Government of Saskatchewan',re.I)
nonreg_review=[]
for r in rows:
    if NONREG.search(r['source_name']):
        if GOV.search(r['source_name']):
            nonreg_review.append(r); continue
        add(r,'non_registry_source','master:'+r['source_name'],'Row added from a non-registry source (business licence, 211, directory, website, hiring list or announcement)')
# 4 name+postal duplicates, high confidence only
dup_review=[]
def score(x):
    return (x['listing_id'] not in sup, not NONREG.search(x['source_name']), not syn(x['licence_number']),
            x['listing_id'] in bundled, bool(x['photo_sha256']), sum(1 for k,v in x.items() if v and not k.startswith('_')), x['listing_id'])
for v in groups(rows):
    c=classify(v)
    if c!='high':
        for x in v: dup_review.append((x,c,v))
        continue
    v2=sorted(v,key=score,reverse=True)
    keeper=v2[0]
    if keeper['listing_id'] in sup:   # every row already suppressed for another reason
        continue
    for x in v2[1:]:
        add(x,'duplicate_of:'+keeper['listing_id'],'master:name+postal+street',
            'Same normalised name, postal code and street as '+keeper['listing_id']+' ('+keeper['source_name'][:60]+')')

# --- registry flags (by stable listing id) ---
def subv(r):
    m=re.search(r'subv=(\w*)',r['notes']); return m.group(1) if m else None
DQ=re.compile(r'Données Québec repertoire-installation')
cpe=sorted(r['listing_id'] for r in rows if r['province']=='QC' and r['facility_type']=='CPE' and subv(r)=='CR' and DQ.search(r['source_name']))
gs=sorted(r['listing_id'] for r in rows if r['province']=='QC' and r['facility_type']=='Child Care Centre' and subv(r)=='CR' and DQ.search(r['source_name']))
gns=sorted(r['listing_id'] for r in rows if r['province']=='QC' and r['facility_type']=='Child Care Centre' and subv(r)=='' and DQ.search(r['source_name']))
agency=sorted(r['listing_id'] for r in rows if r['facility_type']=='Home Child Care Agency' and not NONREG.search(r['source_name']))
ntred=sorted(r['listing_id'] for r in rows if r['province']=='NT' and re.search(r'subsidy=(Yes|Free)\b',r['notes']))

def bc_flag_ids(name):
    """Official BC list matched by the harvest bot: <master>/flags/<name> with a listing_id column.
    Only BC listing ids that exist in the master are kept. Missing file -> empty list (no BC pill)."""
    path=os.path.join(MASTER,'flags',name)
    if not os.path.exists(path): return []
    with open(path,encoding='utf-8-sig',newline='') as fh:
        ids={(r.get('listing_id') or '').strip() for r in csv.DictReader(fh)}
    return sorted(i for i in ids if i in byid and byid[i]['province']=='BC')

def write_outputs():
    os.makedirs(REPO+'/docs/data/review',exist_ok=True)
    # registry flags file (replaces name|city lists)
    old=json.load(open(REPO+'/src/lib/data/subsidy-yes.json'))
    flags={
      "asOf":"2026-11-30",
      "note":"Registry flags by stable KidEase listing id (master shards, 2026-11-30). Built by scripts/catalogue-truth/build-registry-flags.py. Never edited by hand.",
      "qcSource":"Données Québec repertoire-installation (notes subv=CR / subv blank, type=CPE / GARD)",
      "ntSource":"NWT ECE licensed ELCC directory (notes subsidy=Yes or subsidy=Free)",
      "bcSource":old["bcSource"],
      "bcNote":"BC $10 a Day and CCFRI lists are empty until the harvest bot matches the official lists by licence id. No BC fee pill until then.",
      "qcCpe":cpe,
      "qcSubsidizedGarderie":gs,
      "qcNonSubsidizedGarderie":gns,
      "homeAgency":agency,
      "ntReduced":ntred,
      "bcTenADay":bc_flag_ids('bc_ten_a_day.csv'),
      "bcCcfri":bc_flag_ids('bc_ccfri.csv'),
    }
    with open(REPO+'/src/lib/data/subsidy-yes.json','w') as f: json.dump(flags,f,ensure_ascii=False,separators=(',',':')); f.write('\n')
    # seed for the bundled fallback
    seed_ids=sorted(k for k in sup if k in bundled)
    seed={"note":"High-confidence suppressions from migrations/0239_listing_suppression.sql that are in the bundled catalogue. Used only when the database does not answer.","ids":seed_ids,"slugs":sorted({bundled[k]['slug'].lower() for k in seed_ids if bundled[k].get('slug')})}
    with open(REPO+'/src/lib/data/listing-suppression-seed.json','w') as f: json.dump(seed,f,ensure_ascii=False,indent=1); f.write('\n')
    # audit CSV of the high-confidence set
    with open(REPO+'/docs/data/review/suppressed-high-confidence-2026-11-30.csv','w',newline='') as f:
        w=csv.writer(f); w.writerow(['listing_id','province','name','licence_number','facility_type','street_address','city','postal_code','source_name','reason','evidence'])
        for k in sorted(sup,key=lambda k:(byid[k]['province'],sup[k][0],k)):
            r=byid[k]; w.writerow([k,r['province'],r['name'],r['licence_number'],r['facility_type'],r['street_address'],r['city'],r['postal_code'],r['source_name'],sup[k][0],sup[k][2]])
    return seed

def q(s): return "'"+s.replace("'","''")+"'"
def write_migration():
    lines=[]
    for k in sorted(sup):
        reason,source,ev=sup[k]
        lines.append(f"  ({q(k)}, {q(reason)}, {q(source[:200])}, {q(ev[:300])})")
    values=",\n".join(lines)
    counts=C(v[0].split(':')[0] for v in sup.values())
    up=f"""-- Hide catalogue rows that should not be public. Never deletes and never edits a daycares row.
-- Apply by hand (Neon SQL) BEFORE the code that reads listing_suppression; the build's
-- migration check blocks a deploy until it is applied. Undo: migrations/down/0239_listing_suppression.sql
--
-- One row per hidden listing, keyed by the stable listing id from the master shards
-- (daycares.id). Public search, listing pages, the sitemap, counts and the gov desk
-- exclude a listing while it has a row here with lifted_at null. Admin can see the
-- reason and un-hide it (lifted_at is set; the row is kept as the audit trail).
--
-- Data step: only the high-confidence set from the 2026-11-30 coverage study
-- ({len(sup)} rows: non_registry_source {counts['non_registry_source']}, duplicate_of {counts['duplicate_of']},
-- closed_or_historic {counts['closed_or_historic']}, not_childcare {counts['not_childcare']}).
-- Audit list: docs/data/review/suppressed-high-confidence-2026-11-30.csv
-- Medium-confidence sets are NOT hidden here; see docs/data/review/*.csv.
-- Claimed or claim-pending listings are skipped. Safe to run more than once:
-- an existing row (including one an admin lifted) is never overwritten.

set local lock_timeout = '5s';

create table if not exists listing_suppression (
  listing_id text primary key,
  reason text not null,
  source text not null,
  note text,
  decided_at timestamptz not null default now(),
  decided_by text,
  lifted_at timestamptz,
  lifted_by text,
  lift_note text,
  constraint listing_suppression_reason_chk check (
    reason in ('closed_or_historic', 'non_registry_source', 'not_childcare', 'placeholder_postal')
    or reason ~ '^duplicate_of:[^[:space:]'']+$'
  )
);

create index if not exists listing_suppression_active_idx
  on listing_suppression (listing_id)
  where lifted_at is null;

insert into listing_suppression (listing_id, reason, source, note, decided_at, decided_by)
select v.listing_id, v.reason, v.source, v.note, timestamptz '2026-11-30 00:00:00+00', 'coverage-study-2026-11-30'
from (values
{values}
) as v(listing_id, reason, source, note)
where not exists (
  select 1 from daycares d
  where d.id = v.listing_id
    and (
      d.claimed_at is not null
      or lower(btrim(coalesce(d.claim_status, ''))) in ('pending', 'waiting', 'approved', 'verified', 'live', 'active')
    )
)
on conflict (listing_id) do nothing;
"""
    open(REPO+'/migrations/0239_listing_suppression.sql','w').write(up)
    down="""-- Undo 0239_listing_suppression.sql. The up file only created this table and filled it;
-- no daycares row was changed, so dropping it restores the previous public catalogue.
-- Roll back the app code that reads listing_suppression first.
set local lock_timeout = '5s';
drop index if exists listing_suppression_active_idx;
drop table if exists listing_suppression;
"""
    open(REPO+'/migrations/down/0239_listing_suppression.sql','w').write(down)

HDR=['listing_id','province','name','licence_number','facility_type','street_address','city','postal_code','source_name','candidate_reason','proposed_reason','related_listing_id','check_against','decision']
ON_PROV=re.compile(r'^Ontario (Licensed|Ministry|licensed)',re.I)
def wcsv(name,items):
    items=[it for it in items if it[0]['listing_id'] not in sup]
    with open(REPO+'/docs/data/review/'+name,'w',newline='') as f:
        w=csv.writer(f); w.writerow(HDR)
        for r,reason,proposed,related,check in items:
            w.writerow([r['listing_id'],r['province'],r['name'],r['licence_number'],r['facility_type'],r['street_address'],r['city'],r['postal_code'],r['source_name'],reason,proposed,related,check,''])
    return len(items)

def write_reviews():
    out={}
    ON_URL='https://data.ontario.ca/dataset/7efd8b4b-cc63-4337-a551-c940a346605b/resource/876d6b6a-784f-4d79-85f1-f0433e7e5e58/download/child_care_facilities_open_data_oct_2026.xlsx'
    on=[r for r in rows if r['province']=='ON']
    prov=[r for r in on if ON_PROV.search(r['source_name'])]
    # same street+postal with a different licence number in the provincial file -> likely old/new licence pair
    g=collections.defaultdict(list)
    for r in prov: g[(addr(r['street_address']),pc(r['postal_code']))].append(r)
    items=[]
    for r in prov:
        sib=[x for x in g[(addr(r['street_address']),pc(r['postal_code']))] if x is not r and core(x['licence_number'])!=core(r['licence_number'])]
        reason='same_street_postal_as_other_licence' if sib else 'confirm_licence_status_in_current_file'
        items.append((r,reason,'closed_or_historic_if_inactive',sib[0]['listing_id'] if sib else '','ON_OCT_2026_XLSX'))
    items.sort(key=lambda it:(it[1]!='same_street_postal_as_other_licence',it[0]['city'],it[0]['name']))
    out['on-historic-review-2026-11-30.csv']=wcsv('on-historic-review-2026-11-30.csv',items)
    # municipal layer
    keyN={(norm(r['name']),pc(r['postal_code'])):r for r in prov}; keyA={(addr(r['street_address']),pc(r['postal_code'])):r for r in prov}
    items=[]
    for r in on:
        if ON_PROV.search(r['source_name']): continue
        m=keyN.get((norm(r['name']),pc(r['postal_code']))) or keyA.get((addr(r['street_address']),pc(r['postal_code'])))
        reason='municipal_layer_matches_provincial_row' if m else 'municipal_layer_no_provincial_match'
        proposed=('duplicate_of:'+m['listing_id']) if m else 'non_registry_source_if_not_in_file'
        items.append((r,reason,proposed,m['listing_id'] if m else '','ON_OCT_2026_XLSX'))
    out['on-municipal-layer-review-2026-11-30.csv']=wcsv('on-municipal-layer-review-2026-11-30.csv',items)
    # AB
    AB_URL='https://geospatial.alberta.ca/titan/rest/services/ddidataops/child_care_program_lookup_tool/FeatureServer/0'
    items=[]
    for r in rows:
        if r['province']!='AB': continue
        if r['facility_type']=='Family Home' and re.search(r'agenc|day ?homes',r['name'],re.I):
            items.append((r,'agency_typed_as_family_home','retype_only_keep_public','','AB_LOOKUP_LAYER'))
        elif syn(r['licence_number']):
            items.append((r,'synthetic_key_needs_program_id','closed_or_historic_if_no_program_id','','AB_LOOKUP_LAYER'))
    out['ab-overcount-review-2026-11-30.csv']=wcsv('ab-overcount-review-2026-11-30.csv',items)
    # MB
    MB_URL='https://www.gov.mb.ca/education/childcare/'
    mb=[r for r in rows if r['province']=='MB']
    lic=collections.defaultdict(list)
    for r in mb:
        if not syn(r['licence_number']): lic[core(r['licence_number'])].append(r)
    items=[]
    for r in mb:
        grp=[x for x in lic.get(core(r['licence_number']),[]) if x is not r] if not syn(r['licence_number']) else []
        if grp: items.append((r,'duplicate_licence_number','duplicate_of_related_if_same_licence',grp[0]['listing_id'],'MB_CHILD_CARE_SEARCH'))
        elif re.search(r'careers|news release',r['source_name'],re.I): items.append((r,'non_registry_source_candidate','non_registry_source_if_not_listed','','MB_CHILD_CARE_SEARCH'))
        elif re.search(r'Alphabetical Directory',r['source_name']): items.append((r,'stale_2022_directory','closed_or_historic_if_not_listed','','MB_CHILD_CARE_SEARCH'))
    out['mb-overcount-review-2026-11-30.csv']=wcsv('mb-overcount-review-2026-11-30.csv',items)
    # SK
    SK_URL='https://www.saskatchewan.ca/residents/family-and-social-support/child-care/find-a-child-care-provider-in-my-community'
    items=[]
    for r in rows:
        if r['province']!='SK': continue
        if NONREG.search(r['source_name']): items.append((r,'cites_211_with_government_finder','non_registry_source_if_not_listed','','SK_FINDER'))
        elif syn(r['licence_number']): items.append((r,'synthetic_key_confirm_on_finder','closed_or_historic_if_not_listed','','SK_FINDER'))
    out['sk-overcount-review-2026-11-30.csv']=wcsv('sk-overcount-review-2026-11-30.csv',items)
    # medium duplicates
    items=[]; seen=set()
    for x,c,v in dup_review:
        if x['listing_id'] in seen: continue
        seen.add(x['listing_id'])
        other=[y['listing_id'] for y in v if y is not x]
        items.append((x,'name_postal_match_'+c.split(':')[1],'duplicate_of_related_if_one_facility','|'.join(other),'PROVINCE_REGISTRY'))
    out['duplicates-medium-review-2026-11-30.csv']=wcsv('duplicates-medium-review-2026-11-30.csv',items)
    # placeholder / mismatched postal
    first={'NL':'A','NS':'B','PE':'C','NB':'E','QC':'GHJ','ON':'KLMNP','MB':'R','SK':'S','AB':'T','BC':'V','YT':'Y','NT':'X','NU':'X'}
    items=[]
    for r in rows:
        p=r['postal_code'].replace(' ','').upper()
        rep=len(p)==6 and len(set(p))<=2
        mism=p[:1] not in first[r['province']]
        if rep or mism:
            items.append((r,'repeating_placeholder_postal' if rep else 'postal_letter_does_not_match_province','placeholder_postal_if_registry_has_none','','PROVINCE_REGISTRY'))
    out['placeholder-postal-review-2026-11-30.csv']=wcsv('placeholder-postal-review-2026-11-30.csv',items)
    return out


if __name__ == '__main__':
    write_outputs(); write_migration(); print(write_reviews())
