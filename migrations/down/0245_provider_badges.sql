-- Undo 0245_provider_badges.sql. The up file only created this table and its
-- index; it changed no existing table, so dropping them restores the database
-- exactly as it was. Every stored badge tier and at-risk date is lost: the
-- next daily check rebuilds tiers from the data, but an at-risk warning
-- starts again from zero. The app tolerates the missing table (no badge shown).
drop index if exists provider_badges_tier_idx;
drop table if exists provider_badges;
