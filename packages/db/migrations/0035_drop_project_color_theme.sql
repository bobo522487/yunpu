-- 0035: Drop obsolete project.color_theme column and check constraint (OPT-04 / #39).
-- Per ADR-0022/ADR-0023, color palettes are platform-level UI presets rather than per-project DB state.

ALTER TABLE public.project
  DROP CONSTRAINT IF EXISTS ck_project_color_theme,
  DROP COLUMN IF EXISTS color_theme;
