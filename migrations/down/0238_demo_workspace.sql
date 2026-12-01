-- Undo 0238_demo_workspace.sql. Run Admin > Demo workspace > Reset first only
-- if you want the demo rows gone; this file drops the flags, not the rows.
-- Roll back the app code before running this. daycares.is_demo (0103) stays.
drop index if exists daycares_is_demo_idx;
drop index if exists user_is_demo_idx;

alter table ece_certificates drop column if exists is_demo;
alter table centre_members drop column if exists is_demo;
alter table reviews drop column if exists is_demo;
alter table safety_reports drop column if exists is_demo;
alter table listing_claims drop column if exists is_demo;
alter table absence_reports drop column if exists is_demo;
alter table child_check_events drop column if exists is_demo;
alter table attendance drop column if exists is_demo;
alter table daily_journals drop column if exists is_demo;
alter table payments drop column if exists is_demo;
alter table invoices drop column if exists is_demo;
alter table spot_offers drop column if exists is_demo;
alter table daycare_waitlist drop column if exists is_demo;
alter table lead_requests drop column if exists is_demo;
alter table tour_requests drop column if exists is_demo;
alter table messages drop column if exists is_demo;
alter table conversations drop column if exists is_demo;
alter table bookings drop column if exists is_demo;
alter table children drop column if exists is_demo;

alter table "user" drop column if exists is_demo;
