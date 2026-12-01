-- Undo 0242_theme_light_default.sql. Roll back the app code first: it reads
-- theme_chosen_at. Saved theme values are left as they are.
alter table profiles alter column theme set default 'system';
alter table profiles drop column if exists theme_chosen_at;
