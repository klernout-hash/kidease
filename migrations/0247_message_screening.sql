-- Message screening, strikes and report snapshots (P1, Kyle approved 5 Dec 2026).
-- NEEDS DB APPROVAL before it is applied. Apply by hand (Neon SQL), never via
-- npm run db:migrate. Undo: migrations/down/0247_message_screening.sql
--
-- Additive only: four new tables and their indexes. No existing table, column,
-- constraint or row is changed. The code reads these tables only while
-- FEATURE_MESSAGE_SCREENING is on (default off); apply this file first.
--
-- No foreign keys to messages / conversations / users on purpose: a record
-- tied to a report or a held message is kept for 2 years (retain_until) even
-- after the account is deleted. Bodies and snapshots are sealed with
-- MESSAGE_BODY_KEY the same way as messages.body.

set local lock_timeout = '5s';

-- One row per screened message that was not simply allowed:
-- edit (sent back before booking), flag (delivered, queued), block (never delivered).
create table if not exists message_screening_events (
  id text primary key,
  conversation_id text not null,
  message_id text,
  sender_user_id text not null,
  sender_role text not null,
  stage text not null,
  action text not null,
  categories text[] not null default '{}',
  priority text not null default 'none',
  body_sealed text,
  strike boolean not null default false,
  review_status text not null default 'open',
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text,
  retain_until timestamptz,
  created_at timestamptz not null default now(),
  constraint message_screening_events_action_chk check (action in ('edit', 'flag', 'block')),
  constraint message_screening_events_stage_chk check (stage in ('pre', 'post')),
  constraint message_screening_events_role_chk check (sender_role in ('parent', 'provider')),
  constraint message_screening_events_priority_chk check (priority in ('none', 'normal', 'high', 'urgent')),
  constraint message_screening_events_review_chk check (review_status in ('open', 'reviewed', 'dismissed', 'overturned', 'hidden'))
);

create index if not exists message_screening_events_conv_idx
  on message_screening_events (conversation_id, created_at desc);

create index if not exists message_screening_events_queue_idx
  on message_screening_events (review_status, priority, created_at)
  where action in ('flag', 'block');

create index if not exists message_screening_events_sender_idx
  on message_screening_events (sender_user_id, created_at desc);

-- Strike history. Only blocked messages and upheld staff decisions add a row.
create table if not exists message_strikes (
  id text primary key,
  user_id text not null,
  daycare_id text,
  screening_event_id text,
  report_id text,
  kind text not null,
  step text not null,
  revoked_at timestamptz,
  revoked_by text,
  retain_until timestamptz,
  created_at timestamptz not null default now(),
  constraint message_strikes_kind_chk check (kind in ('blocked_message', 'child_safety_upheld')),
  constraint message_strikes_step_chk check (step in ('warning', 'pause_7d', 'listing_hold', 'review_pause', 'suspended'))
);

create index if not exists message_strikes_user_idx
  on message_strikes (user_id, created_at desc)
  where revoked_at is null;

-- Current enforcement state per person.
create table if not exists message_enforcement (
  user_id text primary key,
  paused_until timestamptz,
  review_pause_at timestamptz,
  listing_hold_at timestamptz,
  listing_hold_daycare_id text,
  listing_prior_active int,
  suspended_at timestamptz,
  suspended_reason text,
  updated_at timestamptz not null default now()
);

-- Copy of a reported thread at the moment it was reported, including held and
-- blocked attempts. Sealed JSON. Kept for 2 years.
create table if not exists safety_report_snapshots (
  report_id text primary key,
  conversation_id text not null,
  snapshot_sealed text not null,
  message_count int not null default 0,
  screening_count int not null default 0,
  retain_until timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists safety_report_snapshots_conv_idx
  on safety_report_snapshots (conversation_id);
