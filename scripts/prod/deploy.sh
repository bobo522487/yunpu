#!/usr/bin/env bash
# 2C1G single-node Podman production release script (ADR-0090).
# Uses a brief 10-30s stop-migrate-start sequence so `api` and `migrate` never
# overlap in RAM on a 1 GiB host.
#
# Usage:
#   scripts/prod/deploy.sh <IMAGE_TAG>
#
# Expected host env file: ${YUNPU_ENV_DIR:-/opt/yunpu}/deploy.env
#   ACR_REGISTRY=registry-vpc.cn-hangzhou.aliyuncs.com/<namespace>
#   PUBLIC_DOMAIN=yunpu.example.com
#   POSTGRES_IMAGE=docker.io/library/postgres:18-alpine   # optional ACR mirror
#   OSS_BACKUP_URI=oss://yunpu-prod-media/backups/postgres # optional

set -euo pipefail

if [[ $# -lt 1 || -z "${1:-}" ]]; then
  echo "Usage: $0 <IMAGE_TAG>" >&2
  exit 1
fi

export IMAGE_TAG="$1"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/compose.prod.yaml}"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-yunpu}"
export YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"
DEPLOY_ENV_FILE="${YUNPU_ENV_DIR}/deploy.env"
CONTAINER_CLI="${CONTAINER_CLI:-podman}"

# Prevent concurrent deploy executions (e.g. overlapping CD and manual runs).
# Re-exec through `flock --close` instead of keeping the lock fd open in this
# shell: child processes (podman -> conmon) would inherit the fd, and a
# long-lived conmon keeps the lock held forever, blocking every later deploy
# with "another deploy is already running".
DEPLOY_LOCK_FILE="${DEPLOY_LOCK_FILE:-${YUNPU_ENV_DIR}/deploy.lock}"
if [[ -z "${YUNPU_DEPLOY_LOCKED:-}" ]] && command -v flock >/dev/null 2>&1; then
  mkdir -p "$(dirname "${DEPLOY_LOCK_FILE}")"
  SELF="${SCRIPT_DIR}/$(basename "${BASH_SOURCE[0]}")"
  rc=0
  YUNPU_DEPLOY_LOCKED=1 flock -n -o -E 75 "${DEPLOY_LOCK_FILE}" bash "${SELF}" "$@" || rc=$?
  if [[ "${rc}" -eq 75 ]]; then
    echo "ERROR: another deploy is already running (lock: ${DEPLOY_LOCK_FILE})" >&2
    exit 1
  fi
  exit "${rc}"
fi

if [[ -f "${DEPLOY_ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${DEPLOY_ENV_FILE}"
  set +a
fi

: "${ACR_REGISTRY:?ACR_REGISTRY must be set in ${DEPLOY_ENV_FILE} or environment}"
: "${PUBLIC_DOMAIN:?PUBLIC_DOMAIN must be set in ${DEPLOY_ENV_FILE} or environment}"

compose() {
  if [[ "${CONTAINER_CLI}" == "podman" ]]; then
    if podman compose version >/dev/null 2>&1; then
      podman compose -p "${COMPOSE_PROJECT_NAME}" -f "${COMPOSE_FILE}" "$@"
    elif command -v podman-compose >/dev/null 2>&1; then
      podman-compose -p "${COMPOSE_PROJECT_NAME}" -f "${COMPOSE_FILE}" "$@"
    else
      echo "ERROR: neither 'podman compose' nor 'podman-compose' is available" >&2
      exit 1
    fi
  else
    "${CONTAINER_CLI}" compose -p "${COMPOSE_PROJECT_NAME}" -f "${COMPOSE_FILE}" "$@"
  fi
}

# podman-compose 1.0.x reuses existing containers instead of recreating them on
# `up -d` when IMAGE_TAG or env files change; explicitly remove old service
# containers before `up -d` so upgrades always pick up new images and env vars.
find_service_containers() {
  local service="$1"
  "${CONTAINER_CLI}" ps -a \
    --filter "label=com.docker.compose.service=${service}" \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" \
    --format '{{.ID}}' 2>/dev/null || true
}

stop_and_remove_service_container() {
  local service="$1"
  local cids
  cids="$(find_service_containers "${service}")"
  if [[ -n "${cids}" ]]; then
    # shellcheck disable=SC2086
    "${CONTAINER_CLI}" stop -t 10 ${cids} >/dev/null 2>&1 || true
    # shellcheck disable=SC2086
    "${CONTAINER_CLI}" rm -f ${cids} >/dev/null
  fi
}

echo "==> [1/7] Ensuring postgres is running and taking pre-deploy backup..."
PG_CIDS="$(find_service_containers postgres)"
if [[ -n "${PG_CIDS}" ]]; then
  # Start existing postgres container directly so podman-compose 1.0.x does not
  # attempt to recreate postgres when IMAGE_TAG changes the compose config-hash.
  # shellcheck disable=SC2086
  "${CONTAINER_CLI}" start ${PG_CIDS} >/dev/null
else
  compose up -d postgres
fi

PG_READY=0
for i in $(seq 1 30); do
  if compose exec -T postgres sh -c 'pg_isready -h 127.0.0.1 -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-yunpu_prod}"' >/dev/null 2>&1; then
    PG_READY=1
    break
  fi
  echo "    waiting for postgres to accept connections (${i}/30)..."
  sleep 2
done

if [[ "${PG_READY}" -ne 1 ]]; then
  echo "ERROR: postgres did not become ready within 60s. Inspect logs with:" >&2
  echo "  ${CONTAINER_CLI} logs --tail=100 yunpu_postgres_1" >&2
  exit 1
fi

if [[ -x "${SCRIPT_DIR}/backup-postgres.sh" ]]; then
  "${SCRIPT_DIR}/backup-postgres.sh" "pre-deploy-${IMAGE_TAG}"
fi

echo "==> [2/7] Pulling prebuilt images for tag: ${IMAGE_TAG}..."
# Pull directly via ${CONTAINER_CLI} instead of `podman-compose pull`, because
# podman-compose 1.0.x exits 0 even when individual `podman pull` calls fail
# (exit 125), which would otherwise proceed to stop the live api container.
API_IMAGE="${ACR_REGISTRY}/yunpu-api:${IMAGE_TAG}"
WEB_IMAGE="${ACR_REGISTRY}/yunpu-web:${IMAGE_TAG}"
"${CONTAINER_CLI}" pull "${API_IMAGE}"
"${CONTAINER_CLI}" pull "${WEB_IMAGE}"

echo "==> [3/7] Stopping and removing old web & api containers (reverse dependency order)..."
# web declares depends_on: api (Podman --requires), so remove web first before
# removing api; otherwise `podman rm` fails with "has dependent containers".
stop_and_remove_service_container web
stop_and_remove_service_container api

echo "==> [4/7] Running database migrations (--env production)..."
# --no-deps avoids podman-compose 1.0.6 calling compose_up/compose_down on
# postgres (which crashes with AttributeError: remove_orphans on config-hash change).
compose run --rm --no-deps migrate

echo "==> [5/7] Starting new api container and waiting for /api/ready..."
mkdir -p "${YUNPU_PRINT_FONTS_DIR:-/opt/yunpu/print-fonts}"
# With web & api already removed, podman-compose creates api cleanly without
# dependent-container or name-conflict errors.
compose up -d --no-deps api

READY=0
for i in $(seq 1 30); do
  if compose exec -T api node -e "fetch('http://127.0.0.1:3001/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    READY=1
    break
  fi
  echo "    waiting for api /api/ready (${i}/30)..."
  sleep 2
done

if [[ "${READY}" -ne 1 ]]; then
  echo "ERROR: api did not become ready within 60s. Inspect logs with:" >&2
  echo "  ${CONTAINER_CLI} logs --tail=100 yunpu_api_1" >&2
  exit 1
fi

echo "==> [6/7] Starting new web (Caddy 2 + SPA) container..."
compose up -d --no-deps --no-recreate web

echo "==> [7/7] Pruning dangling images..."
"${CONTAINER_CLI}" image prune -f >/dev/null 2>&1 || true

echo "Deploy complete: IMAGE_TAG=${IMAGE_TAG} (https://${PUBLIC_DOMAIN})"
