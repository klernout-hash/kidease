-- India pilot (one city: Bengaluru). India's own tables. Additive only.
--
-- Six new tables. No existing table, column, index or row is changed. No
-- Canadian table is referenced, read or locked: there is no foreign key to
-- "user", daycares, tour_requests or any other existing table.
--
-- Apply by hand (Neon SQL) BEFORE the code that reads these tables; the build's
-- migration check blocks a deploy until it is applied.
-- Undo: migrations/down/0244_india_pilot_tables.sql
--
-- Why separate tables: a Canadian query can never return an India row and an
-- India query can never return a Canadian row, because they do not share a
-- table. India centres are not daycares rows, so Canadian search, the sitemap,
-- city hubs, counts and the government desk never see them.
--
-- Left out on purpose (each needs its own approval before it is added):
--   * no child name, birth date, age, photo, health or record column;
--   * no free-text note from a family or a centre. A request is a date and a
--     time of day; a reply is confirm, decline or another date and time of day;
--   * no fee, price, payment, payout, subscription or subsidy column;
--   * no review, rating or message table.
--
-- This file inserts no rows. With no row in market_controls every new India
-- flow is paused, and with no row in in_centres there is nothing to list.

-- 1. The market on file for an account. No row = a Canadian account, which is
--    every account today. Written once, after an adult confirms the market.
create table if not exists account_markets (
  user_id text primary key,
  market text not null,
  city_id text,
  confirmed_by text not null,
  confirmed_at timestamptz not null default now(),
  constraint account_markets_market_chk check (market ~ '^[A-Z]{2}$'),
  constraint account_markets_city_chk check (city_id is null or city_id ~ '^[a-z][a-z0-9-]{1,39}$'),
  constraint account_markets_confirmed_by_chk check (confirmed_by in ('adult', 'admin'))
);

-- 2. Market switches an admin can change without a deploy. Today: the pause
--    rows market_pause:IN:signUp and market_pause:IN:tourRequests. A flow is
--    open only when its row says 'open'. A missing row means paused.
create table if not exists market_controls (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by text,
  constraint market_controls_key_chk check (key ~ '^[a-z_]+:[A-Z]{2}:[A-Za-z]+$')
);

-- 3. A centre in the pilot city. One row per branch. A centre is listed only
--    while it is active, and it cannot be active without a verification record
--    (who checked, when, against what). An expired record takes it off the list.
create table if not exists in_centres (
  id text primary key,
  city_id text not null,
  name text not null,
  centre_type text not null,
  locality text not null,
  pin_code text not null,
  address_line text,
  status text not null default 'draft',
  verified_at timestamptz,
  verified_by text,
  evidence_source text,
  evidence_expires_on date,
  evidence_limits text,
  -- Fake staging data. A synthetic centre is never listed in production.
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint in_centres_city_chk check (city_id ~ '^[a-z][a-z0-9-]{1,39}$'),
  constraint in_centres_name_chk check (char_length(name) between 1 and 120),
  constraint in_centres_type_chk check (centre_type in ('daycare', 'preschool')),
  constraint in_centres_pin_chk check (pin_code ~ '^[0-9]{6}$'),
  constraint in_centres_status_chk check (status in ('draft', 'active', 'suspended')),
  constraint in_centres_active_verified_chk check (
    status <> 'active'
    or (verified_at is not null and verified_by is not null and evidence_source is not null)
  )
);

create index if not exists in_centres_city_active_idx
  on in_centres (city_id, name)
  where status = 'active';

-- 4. Who may answer for a centre. Only these accounts see its tour requests.
create table if not exists in_centre_members (
  centre_id text not null references in_centres (id) on delete cascade,
  user_id text not null,
  role text not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (centre_id, user_id),
  constraint in_centre_members_role_chk check (role in ('owner', 'staff'))
);

create index if not exists in_centre_members_user_idx on in_centre_members (user_id);

-- 5. An adult's tour request. The adult's own contact details, the centre, a
--    date and a time of day. Nothing about a child.
create table if not exists in_tour_requests (
  id text primary key,
  centre_id text not null references in_centres (id),
  parent_user_id text not null,
  city_id text not null,
  adult_name text not null,
  contact_phone text,
  contact_email text,
  preferred_date date not null,
  preferred_slot text not null,
  status text not null default 'requested',
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint in_tour_requests_city_chk check (city_id ~ '^[a-z][a-z0-9-]{1,39}$'),
  constraint in_tour_requests_name_chk check (char_length(adult_name) between 1 and 80),
  constraint in_tour_requests_phone_chk check (contact_phone is null or contact_phone ~ '^\+91[0-9]{10}$'),
  constraint in_tour_requests_email_chk check (contact_email is null or char_length(contact_email) between 3 and 254),
  constraint in_tour_requests_contact_chk check (contact_phone is not null or contact_email is not null),
  constraint in_tour_requests_slot_chk check (preferred_slot in ('morning', 'afternoon', 'evening')),
  constraint in_tour_requests_status_chk check (
    status in ('requested', 'confirmed', 'declined', 'new_time_proposed', 'cancelled')
  )
);

create index if not exists in_tour_requests_centre_idx
  on in_tour_requests (centre_id, status, created_at desc);

create index if not exists in_tour_requests_parent_idx
  on in_tour_requests (parent_user_id, created_at desc);

-- 6. A centre's reply to one request: confirm, decline, or another date and
--    time of day. No free text.
create table if not exists in_tour_replies (
  id text primary key,
  request_id text not null references in_tour_requests (id) on delete cascade,
  centre_id text not null references in_centres (id),
  responder_user_id text not null,
  kind text not null,
  proposed_date date,
  proposed_slot text,
  created_at timestamptz not null default now(),
  constraint in_tour_replies_kind_chk check (kind in ('confirm', 'decline', 'propose_time')),
  constraint in_tour_replies_slot_chk check (
    proposed_slot is null or proposed_slot in ('morning', 'afternoon', 'evening')
  ),
  constraint in_tour_replies_proposal_chk check (
    (kind = 'propose_time' and proposed_date is not null and proposed_slot is not null)
    or (kind <> 'propose_time' and proposed_date is null and proposed_slot is null)
  )
);

create index if not exists in_tour_replies_request_idx
  on in_tour_replies (request_id, created_at);
