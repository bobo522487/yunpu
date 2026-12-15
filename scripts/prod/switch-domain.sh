#!/usr/bin/env bash
# 2C1G single-node Podman production domain switch script (ADR-0095).
# Safely switches PUBLIC_DOMAIN / BETTER_AUTH_URL / PUBLIC_WEB_URL on the ECS
# host, recreates `api` and `web` (Caddy auto-issues TLS for the new domain),
# and verifies HTTPS /api/health & /api/ready.
#
# Usage:
#   scripts/prod/switch-domain.sh [--dry-run] <NEW_DOMAIN> [IMAGE_TAG]
#
# Example:
#   scripts/prod/switch-domain.sh yunpu.t-plus.com.cn

set -euo pipefail

DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
  shift
fi

if [[ $# -lt 1 || -z "${1:-}" ]]; then
  echo "Usage: $0 [--dry-run] <NEW_DOMAIN> [IMAGE_TAG]" >&2
  exit 1
fi

NEW_DOMAIN="$1"
EXPLICIT_TAG="${2:-}"

# Validate bare hostname (no protocol, no path, no spaces)
if [[ ! "${NEW_DOMAIN}" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]]; then
  echo "ERROR: NEW_DOMAIN must be a bare hostname without protocol or slash (e.g. yunpu.t-plus.com.cn), got: ${NEW_DOMAIN}" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/compose.prod.yaml}"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-yunpu}"
export YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"
DEPLOY_ENV_FILE="${YUNPU_ENV_DIR}/deploy.env"
API_ENV_FILE="${YUNPU_ENV_DIR}/api.env"
CONTAINER_CLI="${CONTAINER_CLI:-podman}"

if [[ ! -f "${DEPLOY_ENV_FILE}" ]]; then
  echo "ERROR: ${DEPLOY_ENV_FILE} not found." >&2
  exit 1
fi
if [[ ! -f "${API_ENV_FILE}" ]]; then
  echo "ERROR: ${API_ENV_FILE} not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${DEPLOY_ENV_FILE}"
set +a

OLD_DOMAIN="${PUBLIC_DOMAIN:-}"

find_service_containers() {
  local service="$1"
  "${CONTAINER_CLI}" ps -a \
    --filter "label=com.docker.compose.service=${service}" \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" \
    --format '{{.ID}}' 2>/dev/null || true
}

detect_running_image_tag() {
  local api_cid image_ref
  api_cid="$(find_service_containers api | head -n 1)"
  if [[ -z "${api_cid}" ]]; then
    return 1
  fi
  image_ref="$("${CONTAINER_CLI}" inspect --format '{{.ImageName}}' "${api_cid}" 2>/dev/null || true)"
  if [[ -n "${image_ref}" && "${image_ref}" == *:* ]]; then
    echo "${image_ref##*:}"
    return 0
  fi
  return 1
}

if [[ -n "${EXPLICIT_TAG}" ]]; then
  export IMAGE_TAG="${EXPLICIT_TAG}"
elif [[ -z "${IMAGE_TAG:-}" ]]; then
  if DETECTED_TAG="$(detect_running_image_tag)"; then
    export IMAGE_TAG="${DETECTED_TAG}"
  elif [[ "${DRY_RUN}" -eq 1 ]]; then
    export IMAGE_TAG="dry-run-placeholder"
  else
    echo "ERROR: IMAGE_TAG not provided and could not be detected from running api container." >&2
    echo "Pass it explicitly: $0 ${NEW_DOMAIN} <IMAGE_TAG>" >&2
    exit 1
  fi
fi

: "${ACR_REGISTRY:?ACR_REGISTRY must be set in ${DEPLOY_ENV_FILE} or environment}"

upsert_env_key() {
  local file="$1"
  local key="$2"
  local value="$3"
  local tmp
  tmp="$(mktemp)"
  awk -v k="${key}" -v v="${value}" '
    BEGIN { found = 0 }
    $0 ~ "^" k "=" { print k "=" v; found = 1; next }
    { print }
    END { if (!found) print k "=" v }
  ' "${file}" > "${tmp}"
  chmod 600 "${tmp}"
  mv "${tmp}" "${file}"
}

clean_cors_origins() {
  local file="$1"
  local old_dom="$2"
  local new_dom="$3"
  if [[ -z "${old_dom}" || "${old_dom}" == "${new_dom}" ]]; then
    return 0
  fi
  if grep -q "^CORS_ORIGINS=" "${file}"; then
    local tmp
    tmp="$(mktemp)"
    awk -v old_url="https://${old_dom}" -v new_url="https://${new_dom}" '
      /^CORS_ORIGINS=/ {
        val = substr($0, 14)
        gsub(old_url, new_url, val)
        if (val == new_url) {
          print "# CORS_ORIGINS cleared (same-origin deployment per ADR-0095)"
        } else {
          print "CORS_ORIGINS=" val
        }
        next
      }
      { print }
    ' "${file}" > "${tmp}"
    chmod 600 "${tmp}"
    mv "${tmp}" "${file}"
  fi
}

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

remove_service_container() {
  local service="$1"
  local cids
  cids="$(find_service_containers "${service}")"
  if [[ -n "${cids}" ]]; then
    # shellcheck disable=SC2086
    "${CONTAINER_CLI}" rm -f ${cids} >/dev/null 2>&1 || true
  fi
}

echo "==> Switching production domain: ${OLD_DOMAIN:-<unset>} -> ${NEW_DOMAIN} (IMAGE_TAG=${IMAGE_TAG})"

if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "[dry-run] Would backup ${DEPLOY_ENV_FILE} and ${API_ENV_FILE}"
  echo "[dry-run] Would set PUBLIC_DOMAIN=${NEW_DOMAIN} in ${DEPLOY_ENV_FILE}"
  echo "[dry-run] Would set BETTER_AUTH_URL=https://${NEW_DOMAIN} and PUBLIC_WEB_URL=https://${NEW_DOMAIN} in ${API_ENV_FILE}"
  echo "[dry-run] Would recreate api and web containers via compose.prod.yaml"
  echo "[dry-run] Would verify https://${NEW_DOMAIN}/api/health and /api/ready"
  exit 0
fi

TS="$(date +%Y%m%d%H%M%S)"
echo "==> [1/4] Backing up env files (*.bak.${TS})..."
cp -p "${DEPLOY_ENV_FILE}" "${DEPLOY_ENV_FILE}.bak.${TS}"
cp -p "${API_ENV_FILE}" "${API_ENV_FILE}.bak.${TS}"

echo "==> [2/4] Updating ${DEPLOY_ENV_FILE} and ${API_ENV_FILE}..."
upsert_env_key "${DEPLOY_ENV_FILE}" "PUBLIC_DOMAIN" "${NEW_DOMAIN}"
upsert_env_key "${API_ENV_FILE}" "BETTER_AUTH_URL" "https://${NEW_DOMAIN}"
upsert_env_key "${API_ENV_FILE}" "PUBLIC_WEB_URL" "https://${NEW_DOMAIN}"
clean_cors_origins "${API_ENV_FILE}" "${OLD_DOMAIN}" "${NEW_DOMAIN}"

export PUBLIC_DOMAIN="${NEW_DOMAIN}"

echo "==> [3/4] Recreating api and web (Caddy) containers..."
remove_service_container api
compose up -d --no-deps --no-recreate api

READY=0
for i in $(seq 1 30); do
  if compose exec -T api node -e "fetch('http://127.0.0.1:3001/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    READY=1
    break
  fi
  echo "    waiting for internal api /api/ready (${i}/30)..."
  sleep 2
done

if [[ "${READY}" -ne 1 ]]; then
  echo "ERROR: api did not become ready within 60s. Check: ${CONTAINER_CLI} logs --tail=100 yunpu_api_1" >&2
  exit 1
fi

remove_service_container web
compose up -d --no-deps --no-recreate web

echo "==> [4/4] Verifying public HTTPS endpoints (Caddy ACME cert issuance may take a few seconds)..."
HTTPS_OK=0
for i in $(seq 1 20); do
  if curl -fsS --max-time 10 "https://${NEW_DOMAIN}/api/health" >/dev/null 2>&1 \
    && curl -fsS --max-time 10 "https://${NEW_DOMAIN}/api/ready" >/dev/null 2>&1; then
    HTTPS_OK=1
    break
  fi
  echo "    waiting for https://${NEW_DOMAIN}/api/ready (${i}/20)..."
  sleep 3
done

if [[ "${HTTPS_OK}" -ne 1 ]]; then
  echo "WARNING: HTTPS smoke check did not succeed within 60s." >&2
  echo "Check DNS A record for ${NEW_DOMAIN} and inspect Caddy logs:" >&2
  echo "  ${CONTAINER_CLI} logs --tail=100 yunpu_web_1" >&2
  exit 1
fi

echo "Domain switch complete: https://${NEW_DOMAIN} is healthy and ready."
echo "Reminder: verify WeChat Mini Program request legal domains include https://${NEW_DOMAIN} and https://yunpu-dev.t-plus.com.cn."
