#!/usr/bin/env bash
# Smoke test for the desktop dev & test environment (ADR-0234).
# Verifies the dev API, the Vite proxy, the public dev tunnel, and the test API.
#
# Env:
#   SMOKE_PUBLIC_WAIT_SECONDS  seconds to wait for public endpoints to turn 200 (default 0 = single try)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
PUBLIC_WAIT="${SMOKE_PUBLIC_WAIT_SECONDS:-0}"
FAILED=0

dev_public_url() {
  [[ -f "${REPO_ROOT}/.env" ]] || return 0
  grep -E '^PUBLIC_WEB_URL=' "${REPO_ROOT}/.env" | tail -n 1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//'
}

# check_url LABEL URL EXPECT(ok|any) [DEADLINE_EPOCH]
# ok  -> HTTP 200 and body contains "ok":true (api/ready contract)
# any -> HTTP 200 only
# Without a deadline each endpoint gets one retry (2s apart) so a transient
# tunnel/Vite blip right after boot does not fail the smoke; with a deadline
# it retries every 2s until the deadline.
check_url() {
  local label="$1" url="$2" expect="${3:-any}" deadline="${4:-0}" resp code body attempt=1
  while :; do
    resp="$(curl -sS --max-time 10 -w $'\n%{http_code}' "${url}" 2>/dev/null || true)"
    code="${resp##*$'\n'}"
    body="${resp%$'\n'*}"
    if [[ "${code}" == "200" ]]; then
      if [[ "${expect}" != "ok" ]] || [[ "${body}" == *'"ok":true'* ]]; then
        printf '  ok   %-26s %s -> 200\n' "${label}" "${url}"
        return 0
      fi
    fi
    if (( deadline > 0 )); then
      if (( $(date +%s) >= deadline )); then
        printf '  FAIL %-26s %s -> %s\n' "${label}" "${url}" "${code:-000}" >&2
        FAILED=1
        return 0
      fi
      sleep 2
      continue
    fi
    if (( attempt < 2 )); then
      attempt=$((attempt + 1))
      sleep 2
      continue
    fi
    printf '  FAIL %-26s %s -> %s\n' "${label}" "${url}" "${code:-000}" >&2
    FAILED=1
    return 0
  done
}

echo "Smoke: dev (API :3001, Vite :3000)"
check_url "dev API /api/ready" "http://127.0.0.1:3001/api/ready" ok
check_url "dev web /" "http://127.0.0.1:3000/" any
check_url "dev web proxy /api/ready" "http://127.0.0.1:3000/api/ready" ok

PUBLIC_URL="$(dev_public_url)"
if [[ -n "${PUBLIC_URL}" ]]; then
  PUBLIC_DEADLINE=$(( $(date +%s) + PUBLIC_WAIT ))
  echo "Smoke: public dev tunnel (${PUBLIC_URL}, wait ${PUBLIC_WAIT}s)"
  check_url "public dev /api/ready" "${PUBLIC_URL}/api/ready" ok "${PUBLIC_DEADLINE}"
  check_url "public dev /" "${PUBLIC_URL}/" any "${PUBLIC_DEADLINE}"
else
  echo "Smoke: public dev tunnel skipped (PUBLIC_WEB_URL unset in ${REPO_ROOT}/.env)"
fi

echo "Smoke: test env (API :3010)"
check_url "test API /api/ready" "http://127.0.0.1:3010/api/ready" ok

if [[ "${FAILED}" -ne 0 ]]; then
  echo "Smoke FAILED" >&2
  exit 1
fi
echo "Smoke passed"
