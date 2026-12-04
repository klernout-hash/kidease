-- Registry re-check of the 267 listings hidden as non_registry_source (Kyle, 4 Dec 2026:
-- "Bring back 13, relabel 104"). Data only: no table, column or index changes, and no
-- daycares row is touched. Apply by hand (Neon SQL), never via npm run db:migrate.
-- Undo: migrations/down/0246_registry_recheck.sql. Safe to run more than once.
--
-- Evidence: each row was matched to an official provincial registry row (name plus same
-- postal code or city). Ids only here; the review file stays out of the public repo.
--
-- 1. Un-hide 12 listings that are on an official registry and have no other listing in
--    the catalogue (4 AB, 2 BC, 6 SK). The 13th, BC-00114, is the same centre as
--    BC-00113, so it stays hidden and is relabelled below.
--    Guard: a listing is lifted only while it is still hidden by the 30 Nov study, and
--    only when no other visible listing has the same name in the same province.
-- 2. Relabel 105 rows from non_registry_source to duplicate_of:<kept listing>. They stay
--    hidden; the label is now accurate, and their old links redirect to the kept listing.
--    Only rows still hidden by the 30 Nov study with reason non_registry_source change.

set local lock_timeout = '5s';

update listing_suppression s
set lifted_at = now(),
    lifted_by = 'registry-recheck-2026-12-04',
    lift_note = 'On an official provincial registry and not otherwise listed (Kyle approved 4 Dec 2026)'
from (values
  ('AB-00027'),
  ('AB-00031'),
  ('AB-00032'),
  ('AB-00044'),
  ('BC-00052'),
  ('BC-00113'),
  ('mx-e2a45f141fcc'),
  ('mx-f8270a422a28'),
  ('mx-49486ea73f15'),
  ('mx-4e8525146ac8'),
  ('mx-57f3095d0885'),
  ('mx-b1d0f372b04d')
) as v(listing_id)
join daycares d on d.id = v.listing_id
where s.listing_id = v.listing_id
  and s.lifted_at is null
  and s.reason = 'non_registry_source'
  and s.decided_by = 'coverage-study-2026-11-30'
  and not exists (
    select 1 from daycares o
    where o.id <> d.id
      and o.province = d.province
      and lower(btrim(o.name)) = lower(btrim(d.name))
      and not exists (select 1 from listing_suppression os where os.listing_id = o.id and os.lifted_at is null)
  );

update listing_suppression s
set reason = v.reason,
    note = coalesce(s.note, '') || ' [relabelled 2026-12-04 from non_registry_source after registry re-check]'
from (values
  ('AB-00023', 'duplicate_of:ab-C51DD8EE5501'),
  ('AB-00025', 'duplicate_of:ab-DC33214516E3'),
  ('AB-00029', 'duplicate_of:ab-6293BCFCCA09'),
  ('AB-00030', 'duplicate_of:ab-C1E3DFB770B6'),
  ('AB-00036', 'duplicate_of:ab-8B86BE8FAB7A'),
  ('AB-00040', 'duplicate_of:ab-2412C8D7EF3D'),
  ('AB-00041', 'duplicate_of:ab-0CC7597B009C'),
  ('BC-00006', 'duplicate_of:bc-4281'),
  ('BC-00007', 'duplicate_of:bc-4332'),
  ('BC-00008', 'duplicate_of:bc-3395'),
  ('BC-00010', 'duplicate_of:bc-4611'),
  ('BC-00011', 'duplicate_of:bc-238'),
  ('BC-00015', 'duplicate_of:bc-5171'),
  ('BC-00017', 'duplicate_of:bc-5088'),
  ('BC-00019', 'duplicate_of:bc-4431'),
  ('BC-00020', 'duplicate_of:bc-70'),
  ('BC-00021', 'duplicate_of:bc-4721'),
  ('BC-00022', 'duplicate_of:bc-1162'),
  ('BC-00023', 'duplicate_of:bc-1834'),
  ('BC-00024', 'duplicate_of:bc-1488'),
  ('BC-00025', 'duplicate_of:bc-246'),
  ('BC-00026', 'duplicate_of:bc-387'),
  ('BC-00027', 'duplicate_of:bc-4340'),
  ('BC-00030', 'duplicate_of:bc-5'),
  ('BC-00031', 'duplicate_of:bc-5113'),
  ('BC-00032', 'duplicate_of:bc-4186'),
  ('BC-00035', 'duplicate_of:bc-1996'),
  ('BC-00038', 'duplicate_of:bc-3903'),
  ('BC-00039', 'duplicate_of:bc-5355'),
  ('BC-00040', 'duplicate_of:bc-1704'),
  ('BC-00045', 'duplicate_of:bc-2765'),
  ('BC-00046', 'duplicate_of:bc-4895'),
  ('BC-00050', 'duplicate_of:bc-1463'),
  ('BC-00054', 'duplicate_of:bc-640'),
  ('BC-00056', 'duplicate_of:bc-4394'),
  ('BC-00057', 'duplicate_of:bc-2967'),
  ('BC-00058', 'duplicate_of:bc-3143'),
  ('BC-00060', 'duplicate_of:bc-5266'),
  ('BC-00061', 'duplicate_of:bc-403'),
  ('BC-00069', 'duplicate_of:bc-1371'),
  ('BC-00073', 'duplicate_of:bc-333'),
  ('BC-00075', 'duplicate_of:bc-377'),
  ('BC-00076', 'duplicate_of:bc-26'),
  ('BC-00077', 'duplicate_of:bc-1832'),
  ('BC-00078', 'duplicate_of:bc-5389'),
  ('BC-00081', 'duplicate_of:bc-327'),
  ('BC-00083', 'duplicate_of:bc-4351'),
  ('BC-00086', 'duplicate_of:bc-5341'),
  ('BC-00087', 'duplicate_of:bc-787'),
  ('BC-00088', 'duplicate_of:bc-3173'),
  ('BC-00089', 'duplicate_of:bc-3346'),
  ('BC-00090', 'duplicate_of:bc-4914'),
  ('BC-00091', 'duplicate_of:bc-3427'),
  ('BC-00093', 'duplicate_of:bc-2937'),
  ('BC-00095', 'duplicate_of:bc-3327'),
  ('BC-00097', 'duplicate_of:bc-5349'),
  ('BC-00099', 'duplicate_of:bc-3343'),
  ('BC-00101', 'duplicate_of:bc-3487'),
  ('BC-00103', 'duplicate_of:bc-4631'),
  ('BC-00104', 'duplicate_of:bc-5289'),
  ('BC-00112', 'duplicate_of:bc-1133'),
  ('BC-00118', 'duplicate_of:bc-4003'),
  ('BC-00119', 'duplicate_of:bc-5542'),
  ('BC-00125', 'duplicate_of:bc-3427'),
  ('BC-00127', 'duplicate_of:bc-4792'),
  ('BC-00130', 'duplicate_of:bc-5033'),
  ('BC-00131', 'duplicate_of:bc-2785'),
  ('BC-00132', 'duplicate_of:bc-3628'),
  ('BC-00133', 'duplicate_of:bc-5462'),
  ('BC-00139', 'duplicate_of:bc-835'),
  ('BC-00140', 'duplicate_of:bc-3891'),
  ('BC-00141', 'duplicate_of:bc-3891'),
  ('BC-00173', 'duplicate_of:bc-276'),
  ('BC-00145', 'duplicate_of:bc-3856'),
  ('BC-00148', 'duplicate_of:bc-4002'),
  ('BC-00149', 'duplicate_of:bc-1039'),
  ('BC-00150', 'duplicate_of:bc-1358'),
  ('BC-00151', 'duplicate_of:bc-1322'),
  ('BC-00152', 'duplicate_of:bc-2012'),
  ('BC-00153', 'duplicate_of:bc-184'),
  ('BC-00154', 'duplicate_of:bc-208'),
  ('BC-00155', 'duplicate_of:bc-5406'),
  ('BC-00156', 'duplicate_of:bc-22'),
  ('BC-00157', 'duplicate_of:bc-941'),
  ('BC-00158', 'duplicate_of:bc-754'),
  ('BC-00161', 'duplicate_of:bc-1565'),
  ('BC-00162', 'duplicate_of:bc-3752'),
  ('BC-00164', 'duplicate_of:bc-1933'),
  ('mx-15479235de77', 'duplicate_of:mb-101380'),
  ('mb-102513', 'duplicate_of:mb-102513'),
  ('mx-6ccb3788acf7', 'duplicate_of:mb-2155'),
  ('ON-00065', 'duplicate_of:on-0002737'),
  ('ON-00066', 'duplicate_of:on-0003251'),
  ('ON-00067', 'duplicate_of:on-12680'),
  ('ON-00068', 'duplicate_of:on-57310'),
  ('ON-00069', 'duplicate_of:on-57272'),
  ('ON-00071', 'duplicate_of:on-0006436'),
  ('ON-00073', 'duplicate_of:on-0005384'),
  ('ON-00075', 'duplicate_of:on-0002940'),
  ('ON-00076', 'duplicate_of:on-57477'),
  ('ON-00043', 'duplicate_of:on-0000891'),
  ('ON-00050', 'duplicate_of:on-0002469'),
  ('ON-00059', 'duplicate_of:on-58295'),
  ('qc-3788-garderie-la-', 'duplicate_of:qc-3773-garderie-la-'),
  ('BC-00114', 'duplicate_of:BC-00113')
) as v(listing_id, reason)
where s.listing_id = v.listing_id
  and s.lifted_at is null
  and s.reason = 'non_registry_source'
  and s.decided_by = 'coverage-study-2026-11-30';
