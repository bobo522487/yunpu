-- ADR-0159: Add lightweight first-class `source` (GEDCOM 7.0 SOUR) column
-- to public.person_event for event-level provenance notes (e.g. old genealogy
-- volume/page, tombstone inscription, oral testimony).

ALTER TABLE public.person_event
  ADD COLUMN IF NOT EXISTS source text NULL;
