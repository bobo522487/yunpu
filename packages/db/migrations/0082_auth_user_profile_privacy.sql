-- ADR-0142: Add account-level profile privacy setting on auth."user"
-- and grant column-level SELECT to genealogy_app (consistent with 0008, 0047, 0081).
ALTER TABLE auth."user"
  ADD COLUMN IF NOT EXISTS profile_privacy text NOT NULL DEFAULT 'public'
  CONSTRAINT ck_auth_user_profile_privacy CHECK (profile_privacy IN ('public', 'partial', 'private'));

GRANT SELECT (profile_privacy) ON auth."user" TO genealogy_app;
