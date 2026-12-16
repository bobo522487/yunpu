-- Persist family junwang (郡望) on public.project for family profile display and book cover defaults.
ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS junwang text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ck_project_junwang_not_blank'
      AND conrelid = 'public.project'::regclass
  ) THEN
    ALTER TABLE public.project
      ADD CONSTRAINT ck_project_junwang_not_blank
      CHECK (junwang IS NULL OR btrim(junwang) <> '');
  END IF;
END $$;
