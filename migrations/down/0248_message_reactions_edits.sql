-- Disable FEATURE_MESSAGE_ACTIONS first. Export safety history before rollback.
set local lock_timeout = '5s';
drop table if exists message_reactions;
drop table if exists message_edits;
alter table messages drop column if exists sender_user_id;
alter table messages drop column if exists edit_count;
alter table messages drop column if exists deleted_at;
alter table messages drop column if exists edited_at;
