-- ADR-0147: account profile / join-request profile sex converges to
-- male | female | unknown (same as the person editor).
-- Migrate historical "other" snapshots to "unknown" so the narrowed enum
-- stays representable across account profile and join-request review.
UPDATE auth."user"
SET profile = jsonb_set(profile, '{sex}', '"unknown"'::jsonb, true)
WHERE profile IS NOT NULL
  AND profile->>'sex' = 'other';

UPDATE public.project_join_request
SET applicant_profile = jsonb_set(applicant_profile, '{sex}', '"unknown"'::jsonb, true)
WHERE applicant_profile IS NOT NULL
  AND applicant_profile->>'sex' = 'other';
