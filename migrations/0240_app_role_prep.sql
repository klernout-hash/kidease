-- Least-privilege application role, prepared only (security hardening, 30 Nov 2026).
--
-- Same role and grants as migrations-rls/003_app_role.sql, so they ship with the
-- normal migration ledger and stay idempotent: safe to run when 003 was already
-- applied by hand, and safe to run again.
--
-- What it does NOT do (on purpose):
--   * no LOGIN and no password: nothing can connect as kidease_app yet
--   * no BYPASSRLS, no FORCE ROW LEVEL SECURITY, no owner or attribute change
--   * no grant taken away from the current login, no DATABASE_URL change
-- The site keeps using the table owner, which bypasses row security, so this
-- file changes no query result. The switch steps are in migrations-rls/APP_ROLE.md.
--
-- New in this file:
--   * kidease_app inherits the read policies of kidease_child_family_shadow
--     (the 13 child and family tables, #1152) when that role exists, so a
--     parent context set with app.user_id sees only that family's rows, and a
--     missing or other context sees none. Write policies are still absent.
--   * update on messages, for the lazy at-rest sealing of message bodies.
--   * every step skips a missing table or role, and a login that cannot create
--     or grant roles gets a notice instead of a failed deploy.


do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then
    create role kidease_app
      nologin
      noinherit
      nosuperuser
      nocreatedb
      nocreaterole
      noreplication
      nobypassrls;
  end if;
exception when insufficient_privilege then
  raise notice 'kidease_app was not created: this login cannot create roles. Nothing else changed.';
end $$;

-- Membership so the table owner can SET ROLE for a later check. Not an attribute change.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_app') then
    execute 'grant kidease_app to current_user';
  end if;
exception when insufficient_privilege or invalid_grant_operation then
  raise notice 'kidease_app membership was not granted to the migrating login.';
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_app') then
    execute 'grant usage on schema public to kidease_app';
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  execute format('grant connect on database %I to kidease_app', current_database());
end $$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  if to_regprocedure('kidease_rls.user_id()') is not null then
    execute 'grant execute on function kidease_rls.user_id() to kidease_app';
  end if;
end $$;

-- Grants skip a table that is not in this database, so a partial fixture still applies.
do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['attendance_notice_audit', 'centre_api_audit', 'centre_event_rsvps', 'centre_events', 'centre_lead_tasks', 'child_pickup_checks', 'child_profile_access', 'coparent_audit', 'curriculum_reminder_log', 'curriculum_replies', 'draft_shadow_ranks', 'engagement_events', 'inspection_sync_log', 'license_uploads', 'message_push_state', 'open_spot_notices', 'payroll_bank_reveals', 'payroll_contractor_drafts', 'payroll_editor_audits', 'payroll_notice_log', 'payroll_slip_exports', 'payroll_trust_accounts', 'provider_terms_acceptances', 'province_report_exports', 'sms_delivery_status', 'spot_alert_sends', 'support_audit_log', 'voice_recordings'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant insert on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['actor_mail_sends', 'casl_consent_events', 'location_telemetry', 'native_auth_handoff', 'open_spots_checkin_sends', 'qbo_oauth_states', 'stripe_invoice_notices', 'stripe_webhook_events'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant insert, delete on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['centre_lead_worker_state'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant insert, update on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['ca_jurisdictions', 'invoice_items', 'listing_promos', 'ratio_rules'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant select on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['absence_reports', 'admin_idle_seen', 'ai_cache', 'ai_calls', 'automation_error_counts', 'care_child_room_assignments', 'care_medication_logs', 'care_medications', 'care_reminder_sends', 'care_reminders', 'care_roster_assignments', 'centre_agreement_terms', 'centre_api_hits', 'centre_lead_alerts', 'centre_lead_events', 'centre_lead_notes', 'centre_lead_settings', 'centre_tool_records', 'centre_webhooks', 'child_check_events', 'child_notice_people', 'child_profile_shares', 'claim_notice_log', 'complaint_updates', 'coparent_verifications', 'curriculum_plans', 'daily_journals', 'daycare_family_guides', 'daycare_fee_invoice_lines', 'daycare_notice_terms', 'daycare_waitlist_rules', 'draft_cancellation_policies', 'draft_policy_acceptances', 'ece_certificates', 'email_events', 'escalation_parties', 'fee_cap_flags', 'fraud_flags', 'funding_reports', 'geocode_cache', 'ghl_lead_pushes', 'gov_broadcast_deliveries', 'government_audit', 'government_orgs', 'host_calendar_days', 'immunization_files', 'kiosk_scans', 'learning_stories', 'lifecycle_prefs', 'listing_change_request_events', 'listing_inspections', 'listing_reports', 'listing_trust_events', 'listing_viewers', 'notification_channel_prefs', 'open_spot_posts', 'open_spots_checkins', 'org_centre_focus', 'outbound_control_audit', 'outbound_controls', 'owner_identity_reviews', 'parent_feed_prefs', 'payment_mandates', 'payroll_centre_settings', 'payroll_correction_lines', 'payroll_day_flags', 'payroll_overrides', 'payroll_paid_days', 'payroll_periods', 'payroll_slip_settings', 'payroll_stubs', 'platform_events', 'privacy_requests', 'provincial_vacancy', 'provincial_vacancy_runs', 'qbo_exports', 'qc_home_daycares', 'ranking_market_daily', 'ranking_search_facts', 'ratio_checks', 'reviewer_grants', 'search_alert_channel_sends', 'search_alert_prefs', 'second_factor_prefs', 'staff_time_edits', 'staff_vetting_checks', 'stripe_checkout_errors', 'support_case_events', 'support_chat_messages', 'support_messages', 'support_reads', 'two_factor_sends', 'unified_alert_prefs', 'unified_alert_settings', 'vacancy_events', 'waitlist_audit', 'waitlist_pulses'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant select, insert on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['care_reminder_days', 'casl_address_blocks', 'casl_consents', 'child_care_people', 'compliance_audit_log', 'conversation_reads', 'email_suppressions', 'family_documents', 'listing_review_attempts', 'listing_space_photos', 'messages', 'notification_prefs', 'parent_search_checkins', 'passkey_challenges', 'payroll_editors', 'referral_joins', 'referral_rewards', 'safety_blocks', 'waitlist_pulse_deliveries', 'wiring_notices', 'withdrawals'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant select, insert, delete on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['area_waitlist_sends', 'attendance', 'attendance_notice_outbox', 'automation_runs', 'availability', 'background_check_records', 'call_rings', 'care_floor_records', 'care_incidents', 'care_rooms', 'centre_api_keys', 'centre_job_credits', 'centre_job_posts', 'centre_leads', 'centre_webhook_deliveries', 'compliance_dates', 'conversation_user_state', 'coparent_links', 'curriculum_story_meta', 'custody_restrictions', 'daycare_contracts', 'daycare_fee_invoices', 'daycare_views', 'daycares', 'device_sessions', 'draft_disputes', 'dsr_requests', 'dsr_tasks', 'enrolment_handoffs', 'escalation_items', 'family_document_shares', 'ghl_lead_reconcile', 'gov_broadcasts', 'government_api_keys', 'government_invites', 'government_members', 'host_action_notices', 'job_applications', 'licensing_complaints', 'listing_change_requests', 'listing_claims', 'media_sessions', 'outbound_daily_usage', 'parent_enrolment_agreements', 'parent_pay_prefs', 'payments', 'payroll_employee_forms', 'payroll_extra_tax_requests', 'payroll_punches', 'photo_checks', 'provider_screening_documents', 'provider_screening_people', 'qc_home_daycare_requests', 'review_signals', 'reviews', 'role_inbox', 'safety_reports', 'search_alert_candidates', 'security_events', 'serious_incidents', 'spot_alert_drafts', 'spot_offers', 'staff_credentials', 'staff_job_invites', 'staff_match_review_requests', 'staff_profiles', 'staff_shifts', 'staff_time_entries', 'stripe_accounts', 'stripe_invoice_sms_holds', 'stripe_parent_invoices', 'subsidy_cases', 'support_cases', 'support_chat_threads', 'support_threads', 'tour_reminders', 'trusted_devices', 'unified_alert_events', 'waitlist_status_mail'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant select, insert, update on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['account', 'automation_sends', 'bookings', 'centre_documents', 'centre_invites', 'centre_members', 'children', 'conversations', 'daycare_waitlist', 'family_invites', 'invoices', 'lead_requests', 'listing_spaces', 'login_challenges', 'notification_outbox', 'onboarding_progress', 'passkey_credentials', 'profiles', 'provider_daycares', 'push_device_tokens', 'qbo_connections', 'rateLimit', 'referral_codes', 'saved_daycares', 'saved_searches', 'search_alert_notices', 'session', 'shortlist_shares', 'tour_requests', 'tour_windows', 'twoFactor', 'user', 'user_notifications', 'verification', 'view_as_sessions', 'waitlist_interests', 'web_push_subscriptions'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant select, insert, update, delete on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'kidease_app') then return; end if;
  foreach t in array array['payouts', 'payroll_employees'] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('grant select, update on public.%I to kidease_app', t);
    end if;
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_app') then
    execute 'grant usage, select on all sequences in schema public to kidease_app';
  end if;
end $$;

-- The 13 child and family policies name kidease_child_family_shadow. Inherited
-- membership lets them apply to kidease_app too. Skipped when 001 is not applied.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_app')
     and exists (select 1 from pg_roles where rolname = 'kidease_child_family_shadow') then
    execute 'grant kidease_child_family_shadow to kidease_app with inherit true';
  end if;
exception when insufficient_privilege or invalid_grant_operation then
  raise notice 'kidease_app did not get the child and family read policies. Grant it by hand (see APP_ROLE.md).';
end $$;

-- Lazy sealing of message bodies (MESSAGE_BODY_KEY) rewrites a body in place.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'kidease_app') and to_regclass('public.messages') is not null then
    execute 'grant update (body) on public.messages to kidease_app';
  end if;
end $$;
