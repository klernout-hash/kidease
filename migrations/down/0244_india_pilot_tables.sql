-- Undo 0244_india_pilot_tables.sql. The up file only created these six tables
-- and their indexes; it changed no existing table, so dropping them restores
-- the database exactly as it was. No Canadian row is read or touched.
-- Roll back the app code that reads these tables first.
-- This deletes every India centre, tour request, reply, account market and
-- pause row. Export them first if any are real.
drop index if exists in_tour_replies_request_idx;
drop table if exists in_tour_replies;

drop index if exists in_tour_requests_parent_idx;
drop index if exists in_tour_requests_centre_idx;
drop table if exists in_tour_requests;

drop index if exists in_centre_members_user_idx;
drop table if exists in_centre_members;

drop index if exists in_centres_city_active_idx;
drop table if exists in_centres;

drop table if exists market_controls;
drop table if exists account_markets;
