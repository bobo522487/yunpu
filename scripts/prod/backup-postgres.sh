#!/usr/bin/env bash
# Daily / pre-deploy PostgreSQL 18 backup script for Podman 2C1G production host.
# Runs `pg_dump -Fc` inside the `postgres` container, saves locally with 7-day
# retention, and uploads to Aliyun OSS when `ossutil` + `OSS_BACKUP_URI` are set.
#
# Usage:
#   scripts/prod/backup-postgres.sh [label]
# Cron example (03:30 Asia/Shanghai daily):
#   30 3 * * * /opt/yunpu/repo/scripts/prod/backup-postgres.sh daily >> /opt/yunpu/backups/backup.log 2>&1

set -euo pipefail

LABEL="${1:-daily}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/compose.prod.yaml}"
export YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"
BACKUP_DIR="${BACKUP_DIR:-${YUNPU_ENV_DIR}/backups}"
CONTAINER_CLI="${CONTAINER_CLI:-podman}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"

if [[ -f "${YUNPU_ENV_DIR}/deploy.env" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${YUNPU_ENV_DIR}/deploy.env"
  set +a
fi

if [[ -f "${YUNPU_ENV_DIR}/postgres.env" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${YUNPU_ENV_DIR}/postgres.env"
  set +a
fi

POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-yunpu_prod}"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

STAMP="$(date +%Y%m%d-%H%M%S)"
SAFE_LABEL="$(printf '%s' "${LABEL}" | tr -c 'A-Za-z0-9._-' '_')"
DUMP_FILE="${BACKUP_DIR}/${POSTGRES_DB}_${SAFE_LABEL}_${STAMP}.dump"

compose() {
  if [[ "${CONTAINER_CLI}" == "podman" ]]; then
    if podman compose version >/dev/null 2>&1; then
      podman compose -f "${COMPOSE_FILE}" "$@"
    else
      podman-compose -f "${COMPOSE_FILE}" "$@"
    fi
  else
    "${CONTAINER_CLI}" compose -f "${COMPOSE_FILE}" "$@"
  fi
}

echo "[backup] Dumping ${POSTGRES_DB} -> ${DUMP_FILE}"
compose exec -T postgres pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${DUMP_FILE}"
chmod 600 "${DUMP_FILE}"

if [[ -n "${OSS_BACKUP_URI:-}" ]]; then
  if command -v ossutil >/dev/null 2>&1; then
    DEST="${OSS_BACKUP_URI%/}/$(basename "${DUMP_FILE}")"
    echo "[backup] Uploading to ${DEST}"
    ossutil cp "${DUMP_FILE}" "${DEST}"
  else
    echo "[backup] WARN: OSS_BACKUP_URI is set but ossutil is not installed; keeping local dump only" >&2
  fi
fi

find "${BACKUP_DIR}" -type f -name "${POSTGRES_DB}_*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "[backup] Done ($(du -h "${DUMP_FILE}" | awk '{print $1}'))"
