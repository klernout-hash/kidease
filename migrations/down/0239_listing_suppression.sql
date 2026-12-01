-- Undo 0239_listing_suppression.sql. The up file only created this table and filled it;
-- no daycares row was changed, so dropping it restores the previous public catalogue.
-- Roll back the app code that reads listing_suppression first.
set local lock_timeout = '5s';
drop index if exists listing_suppression_active_idx;
drop table if exists listing_suppression;
