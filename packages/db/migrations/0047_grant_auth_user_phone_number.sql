-- ADR-0074 added auth.user.phone_number to the member list and join-request
-- lists. The application role's auth.user access is column-level (0008), so
-- the new column needs an explicit SELECT grant; otherwise both endpoints
-- fail with 42501 permission denied for table user.
GRANT SELECT (phone_number) ON auth."user" TO genealogy_app;
