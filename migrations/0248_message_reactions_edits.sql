-- Message reactions, edits and unsend.
-- NEEDS DB APPROVAL before it is applied. Apply by hand in a transaction,
-- never via npm run db:migrate. Undo: migrations/down/0248_message_reactions_edits.sql
set local lock_timeout = '5s';

alter table messages add column if not exists edited_at timestamptz;
alter table messages add column if not exists deleted_at timestamptz;
alter table messages add column if not exists edit_count integer not null default 0;
alter table messages add column if not exists sender_user_id text;

create table if not exists message_reactions (
  message_id text not null references messages(id) on delete cascade,
  user_id text not null references "user"(id) on delete cascade,
  emoji text not null check (emoji in ('😊', '❤️', '👍', '👏', '🤣')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create table if not exists message_edits (
  message_id text not null references messages(id) on delete cascade,
  revision integer not null,
  body_sealed text not null,
  edited_at timestamptz not null default now(),
  primary key (message_id, revision)
);
