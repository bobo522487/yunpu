#!/usr/bin/env bash
# Reverse-order stop for the single-node Podman production stack (ADR-0232).
# Used as ExecStop of `yunpu-prod.service`; containers keep `restart: unless-stopped`
# so an explicit `podman stop` keeps them down until the next start.

set -euo pipefail

CONTAINER_CLI="${CONTAINER_CLI:-podman}"
COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-yunpu}"

stop_service() {
  local service="$1" cid
  cid="$("${CONTAINER_CLI}" ps -q \
    --filter "label=com.docker.compose.service=${service}" \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" 2>/dev/null | head -n 1 || true)"
  [[ -n "${cid}" ]] || return 0
  "${CONTAINER_CLI}" stop -t 20 "${cid}" >/dev/null 2>&1 || true
}

for service in cloudflared web api postgres; do
  echo "==> stopping ${service}"
  stop_service "${service}"
done
