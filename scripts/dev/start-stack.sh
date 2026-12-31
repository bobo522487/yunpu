#!/usr/bin/env bash
# Ordered boot start for the desktop dev & test environment (ADR-0233).
# Run by the user-level systemd unit `yunpu-dev-stack.service` on machine boot;
# safe to run manually. Order:
#   1. scripts/env.sh containers development  (postgres + silo + roles + migrations)
#   2. pnpm run dev                           (API :3001 + Vite :3000, repo-root .env)
#   3. podman start cloudflared               (dev tunnel -> https://yunpu-dev.t-plus.com.cn)
#   4. scripts/env.sh up test                 (fresh test baseline, API :3010)
#   5. scripts/dev/smoke.sh                   (dev API, Vite proxy, public tunnel, test API)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
export PATH="$("${SCRIPT_DIR}/resolve-node-path.sh"):$PATH"
export PATH="$HOME/.local/share/pnpm:$HOME/.local/bin:$PATH"

RUNTIME_DIR="${REPO_ROOT}/.local/runtime"
DEV_PID_FILE="${RUNTIME_DIR}/dev-all.pid"
DEV_LOG_FILE="${RUNTIME_DIR}/dev-all.log"
mkdir -p "${RUNTIME_DIR}"

ready_ok() {
  local body
  body="$(curl -fsS --max-time 5 "$1" 2>/dev/null)" || return 1
  case "${body}" in
    *'"ok":true'*) return 0 ;;
    *) return 1 ;;
  esac
}

http_ok() {
  curl -fsS -o /dev/null --max-time 5 "$1" 2>/dev/null
}

dev_app_ready() {
  ready_ok "http://127.0.0.1:3001/api/ready" && http_ok "http://127.0.0.1:3000/"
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

dev_public_url() {
  [[ -f "${REPO_ROOT}/.env" ]] || return 0
  grep -E '^PUBLIC_WEB_URL=' "${REPO_ROOT}/.env" | tail -n 1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//'
}

port_listening() {
  local port="$1"
  if command -v python3 >/dev/null 2>&1; then
    python3 -c "import socket,sys; s=socket.socket(); s.settimeout(1); sys.exit(0 if s.connect_ex(('127.0.0.1', int(sys.argv[1]))) == 0 else 1)" "${port}" >/dev/null 2>&1
  else
    (exec 3<>"/dev/tcp/127.0.0.1/${port}") >/dev/null 2>&1
  fi
}

echo "==> [1/5] dev infra (postgres + silo + migrations)"
"${REPO_ROOT}/scripts/env.sh" containers development

echo "==> [2/5] dev app (API :3001 + Vite :3000)"
if dev_app_ready; then
  echo "    dev app already ready"
else
  if port_listening 3001 || port_listening 3000; then
    echo "ERROR: port 3001/3000 is held by another process (e.g. a manual 'pnpm run dev'); stop it and retry" >&2
    exit 1
  fi
  # Own session/process group so stop-stack.sh can signal the whole tree
  # (pnpm -> scripts/dev.mjs -> API + Vite).
  ( cd "${REPO_ROOT}" && DEV_PID_FILE="${DEV_PID_FILE}" setsid bash -c 'echo $$ > "${DEV_PID_FILE}"; exec pnpm run dev' >> "${DEV_LOG_FILE}" 2>&1 & )
  wait_until "dev API http://127.0.0.1:3001/api/ready" 60 2 ready_ok "http://127.0.0.1:3001/api/ready" || {
    tail -n 40 "${DEV_LOG_FILE}" >&2 || true
    exit 1
  }
  wait_until "vite http://127.0.0.1:3000" 60 2 http_ok "http://127.0.0.1:3000/" || {
    tail -n 40 "${DEV_LOG_FILE}" >&2 || true
    exit 1
  }
fi

echo "==> [3/5] cloudflared (dev tunnel)"
if ! podman container exists cloudflared; then
  echo "ERROR: rootless container 'cloudflared' not found; recreate the dev tunnel container first" >&2
  exit 1
fi
podman start cloudflared >/dev/null
PUBLIC_URL="$(dev_public_url)"
if [[ -n "${PUBLIC_URL}" ]]; then
  wait_until "public tunnel ${PUBLIC_URL}/api/ready" 60 2 ready_ok "${PUBLIC_URL}/api/ready" || {
    podman logs --tail 20 cloudflared >&2 || true
    exit 1
  }
else
  echo "    WARN: PUBLIC_WEB_URL not set in ${REPO_ROOT}/.env; skipping public tunnel wait"
fi

echo "==> [4/5] test env (fresh baseline, API :3010)"
"${REPO_ROOT}/scripts/env.sh" up test

echo "==> [5/5] smoke"
"${SCRIPT_DIR}/smoke.sh"

echo "Dev & test stack is up: http://127.0.0.1:3000${PUBLIC_URL:+ (${PUBLIC_URL})}"
