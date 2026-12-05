-- Undo 0246_registry_recheck.sql. Hides the listings it lifted again and puts the
-- relabelled rows back to non_registry_source. Rows an admin changed since are left alone.
set local lock_timeout = '5s';

update listing_suppression
set lifted_at = null, lifted_by = null, lift_note = null
where lifted_by = 'registry-recheck-2026-12-04';

update listing_suppression
set reason = 'non_registry_source',
    note = replace(note, ' [relabelled 2026-12-04 from non_registry_source after registry re-check]', '')
where lifted_at is null
  and reason like 'duplicate_of:%'
  and note like '%[relabelled 2026-12-04 from non_registry_source after registry re-check]%';
