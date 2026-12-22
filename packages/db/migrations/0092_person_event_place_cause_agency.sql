-- ADR-0158: Add first-class place (PLAC), cause (CAUS), and agency (AGNC) columns
-- to public.person_event, backfilling place from structured_place while keeping
-- structured_place nullable for zero-downtime compatibility with existing PL/pgSQL
-- approval routines and miniprogram clients.

ALTER TABLE public.person_event
  ADD COLUMN IF NOT EXISTS place text NULL,
  ADD COLUMN IF NOT EXISTS cause text NULL,
  ADD COLUMN IF NOT EXISTS agency text NULL;

UPDATE public.person_event
SET place = CASE
  WHEN structured_place->>'kind' = 'phrase' THEN
    NULLIF(BTRIM(structured_place->>'originalText'), '')
  ELSE
    COALESCE(
      NULLIF(
        BTRIM(
          CONCAT_WS(
            '',
            NULLIF(BTRIM(structured_place->>'province'), ''),
            NULLIF(BTRIM(structured_place->>'city'), ''),
            NULLIF(BTRIM(structured_place->>'district'), ''),
            NULLIF(BTRIM(structured_place->>'town'), ''),
            NULLIF(BTRIM(structured_place->>'village'), ''),
            NULLIF(BTRIM(structured_place->>'detail'), '')
          )
        ),
        ''
      ),
      NULLIF(BTRIM(structured_place->>'originalText'), '')
    )
END
WHERE place IS NULL
  AND structured_place IS NOT NULL;
