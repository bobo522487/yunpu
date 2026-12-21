-- ADR-0140: Add account-level personal profile JSONB column on auth."user"
-- and grant column-level SELECT to genealogy_app (consistent with 0008 & 0047).
ALTER TABLE auth."user"
  ADD COLUMN IF NOT EXISTS profile jsonb;

GRANT SELECT (profile) ON auth."user" TO genealogy_app;
