-- Add starting generation offset to lineage so branch genealogies can start at any positive generation (e.g. 15世).
ALTER TABLE public.lineage
  ADD COLUMN IF NOT EXISTS start_generation integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ck_lineage_start_generation_positive'
      AND conrelid = 'public.lineage'::regclass
  ) THEN
    ALTER TABLE public.lineage
      ADD CONSTRAINT ck_lineage_start_generation_positive CHECK (start_generation >= 1);
  END IF;
END $$;
