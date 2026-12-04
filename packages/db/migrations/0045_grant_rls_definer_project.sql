-- PR #163 / ADR-0075 follow-up: rls_definer-owned SECURITY DEFINER helpers
-- (app.visible_project_array() / app.project_role()) read public.project.
-- Without SELECT, genealogy_app's INSERT .. RETURNING on project hits the
-- SELECT policy and fails with SQLSTATE 42501 (permission denied for table
-- project), which broke default-organization demo seeding on registration.

GRANT SELECT ON public.project TO rls_definer;
