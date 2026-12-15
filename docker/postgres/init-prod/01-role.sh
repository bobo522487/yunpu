#!/bin/sh
# First init only: runs inside postgres:18-alpine /docker-entrypoint-initdb.d
# when PGDATA is empty. Never hardcodes production passwords.
set -eu

if [ -z "${GENEALOGY_APP_PASSWORD:-}" ] || [ -z "${AUTH_RUNTIME_PASSWORD:-}" ]; then
  echo "ERROR: GENEALOGY_APP_PASSWORD and AUTH_RUNTIME_PASSWORD must be set for production init" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=app_pass="$GENEALOGY_APP_PASSWORD" \
  --set=auth_pass="$AUTH_RUNTIME_PASSWORD" <<'EOSQL'
SELECT format('CREATE ROLE genealogy_app WITH LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS', :'app_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'genealogy_app')
\gexec

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rls_definer') THEN
    CREATE ROLE rls_definer NOLOGIN BYPASSRLS;
  END IF;
END $$;

SELECT format('CREATE ROLE auth_runtime WITH LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS', :'auth_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'auth_runtime')
\gexec
EOSQL
