-- Light by default (Kyle, 2026-11-28). Additive only.
-- Apply by hand (Neon SQL), never via npm run db:migrate. Undo: migrations/down/0242_theme_light_default.sql
-- Deploy order: apply this migration BEFORE the code that reads theme_chosen_at.
--
-- 0076 gave every profile theme = 'system', so an iPhone in Dark Mode opened a
-- half-finished dark theme for people who never picked one. New rows now start
-- on 'light'. theme_chosen_at is set only when someone saves a theme in
-- Appearance, and the app treats 'system' with no theme_chosen_at as 'light'.
-- Existing rows are NOT updated: a real choice of System or Dark is kept, and
-- nobody's saved value is rewritten here. Safe to run more than once.

alter table profiles add column if not exists theme_chosen_at timestamptz;
alter table profiles alter column theme set default 'light';
