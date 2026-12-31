#!/usr/bin/env bash
# Production smoke test for the single-node Podman stack (ADR-0232).
# Verifies both the local Caddy origin (https://127.0.0.1:443) and the public
# Cloudflare Tunnel entrypoint end-to-end.
#
# Usage:
#   scripts/prod/smoke.sh
#
# Env:
#   SMOKE_PUBLIC_WAIT_SECONDS  seconds to wait for public endpoints to turn 200 (default 0 = single try)
#   SMOKE_SKIP_PUBLIC=1        only check the local origin (e.g. before the tunnel is started)

set -euo pipefail

export YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"

if [[ -f "${YUNPU_ENV_DIR}/deploy.env" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${YUNPU_ENV_DIR}/deploy.env"
  set +a
fi

PUBLIC_WAIT="${SMOKE_PUBLIC_WAIT_SECONDS:-0}"
FAILED=0

# check_endpoint LABEL URL [DEADLINE_EPOCH]
# DEADLINE_EPOCH=0 (default) tries once; otherwise retries every 2s until 200 or deadline.
check_endpoint() {
  local label="$1" url="$2" deadline="${3:-0}" code
  while :; do
    code="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "${url}" || true)"
    [[ "${code}" == "200" ]] && break
    if (( deadline == 0 )) || (( $(date +%s) >= deadline )); then
      printf '  FAIL %-22s %s -> %s\n' "${label}" "${url}" "${code:-000}" >&2
      FAILED=1
      return 0
    fi
    sleep 2
  done
  printf '  ok   %-22s %s -> 200\n' "${label}" "${url}"
}

echo "Smoke: local origin (https://127.0.0.1)"
check_endpoint "local /api/health" "https://127.0.0.1/api/health"
check_endpoint "local /api/ready" "https://127.0.0.1/api/ready"
check_endpoint "local /" "https://127.0.0.1/"

if [[ "${SMOKE_SKIP_PUBLIC:-0}" != "1" ]]; then
  : "${PUBLIC_DOMAIN:?PUBLIC_DOMAIN must be set in ${YUNPU_ENV_DIR}/deploy.env}"
  PUBLIC_DEADLINE=$(( $(date +%s) + PUBLIC_WAIT ))
  echo "Smoke: public tunnel (https://${PUBLIC_DOMAIN}, wait ${PUBLIC_WAIT}s)"
  check_endpoint "public /api/health" "https://${PUBLIC_DOMAIN}/api/health" "${PUBLIC_DEADLINE}"
  check_endpoint "public /api/ready" "https://${PUBLIC_DOMAIN}/api/ready" "${PUBLIC_DEADLINE}"
  check_endpoint "public /" "https://${PUBLIC_DOMAIN}/" "${PUBLIC_DEADLINE}"
fi

if [[ "${FAILED}" -ne 0 ]]; then
  echo "Smoke FAILED" >&2
  exit 1
fi
echo "Smoke passed"
