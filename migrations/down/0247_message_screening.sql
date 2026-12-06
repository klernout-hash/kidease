-- Undo 0247_message_screening.sql. The up file only created these four tables
-- and their indexes; no existing table changed, so dropping them restores the
-- schema exactly. Every stored screening event, strike, enforcement state and
-- report snapshot is lost. Turn FEATURE_MESSAGE_SCREENING off first.
-- Listings hidden by the ladder stay hidden (daycares.listing_active = 0,
-- pause_code = 'message_safety'); lift them in Admin before running this.
set local lock_timeout = '5s';
drop table if exists safety_report_snapshots;
drop table if exists message_enforcement;
drop index if exists message_strikes_user_idx;
drop table if exists message_strikes;
drop index if exists message_screening_events_sender_idx;
drop index if exists message_screening_events_queue_idx;
drop index if exists message_screening_events_conv_idx;
drop table if exists message_screening_events;
