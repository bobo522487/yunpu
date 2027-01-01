#!/usr/bin/env bash
# Ordered boot start for the single-node Podman production stack (ADR-0232).
# Run by systemd `yunpu-prod.service` on host boot; safe to run manually.
#
# Order (respects dependencies and the 2C1G memory budget):
#   postgres -> api (/api/ready) -> web (Caddy) -> cloudflared -> smoke
#
# Containers keep `restart: unless-stopped`: at runtime conmon restarts crashed
# containers, while boot start is owned here because `podman-restart.service`
# only starts containers with `restart-policy=always`.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/compose.prod.yaml}"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-yunpu}"
export YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"
DEPLOY_ENV_FILE="${YUNPU_ENV_DIR}/deploy.env"
CONTAINER_CLI="${CONTAINER_CLI:-podman}"

mkdir -p "${YUNPU_ENV_DIR}"

# Serialize with deploy.sh (same lock file) so boot start never interleaves
# with a release running on the host. Re-exec through `flock --close` so the
# lock fd is not inherited by podman -> conmon children: a long-lived conmon
# holding the fd keeps the lock forever and blocks every later deploy.
LOCK_FILE="${YUNPU_ENV_DIR}/deploy.lock"
if [[ -z "${YUNPU_STACK_LOCKED:-}" ]] && command -v flock >/dev/null 2>&1; then
  SELF="${SCRIPT_DIR}/$(basename "${BASH_SOURCE[0]}")"
  rc=0
  YUNPU_STACK_LOCKED=1 flock -w 180 -o -E 75 "${LOCK_FILE}" bash "${SELF}" "$@" || rc=$?
  if [[ "${rc}" -eq 75 ]]; then
    echo "ERROR: another deploy/start is holding ${LOCK_FILE}" >&2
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

service_container() {
  local service="$1"
  "${CONTAINER_CLI}" ps -a \
    --filter "label=com.docker.compose.service=${service}" \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" \
    --format '{{.ID}}' 2>/dev/null | head -n 1 || true
}

ensure_service_running() {
  local service="$1" cid
  cid="$(service_container "${service}")"
  if [[ -n "${cid}" ]]; then
    # `podman start` is idempotent: already-running containers return 0.
    "${CONTAINER_CLI}" start "${cid}" >/dev/null
  else
    compose up -d --no-deps "${service}"
  fi
}

wait_until() {
  local description="$1" attempts="$2" interval="$3"; shift 3
  local i
  for ((i = 1; i <= attempts; i++)); do
    if "$@" >/dev/null 2>&1; then
      echo "    ${description} ready (attempt ${i}/${attempts})"
      return 0
    fi
    sleep "${interval}"
  done
  echo "ERROR: ${description} not ready after $((attempts * interval))s" >&2
  return 1
}

dump_logs() {
  local service="$1" cid
  cid="$(service_container "${service}")"
  if [[ -n "${cid}" ]]; then
    "${CONTAINER_CLI}" logs --tail 40 "${cid}" >&2 || true
  fi
}

check_postgres() {
  local cid
  cid="$(service_container postgres)"
  [[ -n "${cid}" ]] && "${CONTAINER_CLI}" exec "${cid}" sh -c 'pg_isready -h 127.0.0.1 -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-yunpu_prod}"'
}

check_api_ready() {
  local cid
  cid="$(service_container api)"
  [[ -n "${cid}" ]] && "${CONTAINER_CLI}" exec "${cid}" node -e "fetch('http://127.0.0.1:3001/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
}

check_caddy() {
  local code
  code="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 https://127.0.0.1/api/health || true)"
  [[ "${code}" == "200" ]]
}

echo "==> [1/5] postgres"
ensure_service_running postgres
wait_until "postgres" 45 2 check_postgres || { dump_logs postgres; exit 1; }

echo "==> [2/5] api"
ensure_service_running api
wait_until "api /api/ready" 60 2 check_api_ready || { dump_logs api; exit 1; }

echo "==> [3/5] web (caddy)"
ensure_service_running web
wait_until "caddy https://127.0.0.1" 30 1 check_caddy || { dump_logs web; exit 1; }

echo "==> [4/5] cloudflared"
ensure_service_running cloudflared

echo "==> [5/5] smoke"
SMOKE_PUBLIC_WAIT_SECONDS="${SMOKE_PUBLIC_WAIT_SECONDS:-90}" "${SCRIPT_DIR}/smoke.sh"

echo "Stack is up: https://${PUBLIC_DOMAIN}"
