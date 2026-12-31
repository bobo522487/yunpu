#!/usr/bin/env bash
# Reverse-order stop for the desktop dev & test environment (ADR-0234).
# Used as ExecStop of `yunpu-dev-stack.service`; also safe to run manually.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
export PATH="$("${SCRIPT_DIR}/resolve-node-path.sh"):$PATH"
export PATH="$HOME/.local/share/pnpm:$HOME/.local/bin:$PATH"

DEV_PID_FILE="${REPO_ROOT}/.local/runtime/dev-all.pid"

echo "==> [1/4] stop dev tunnel (cloudflared)"
if podman container exists cloudflared; then
  podman stop -t 10 cloudflared >/dev/null 2>&1 || true
fi

echo "==> [2/4] stop dev app (API :3001 + Vite :3000)"
if [[ -f "${DEV_PID_FILE}" ]]; then
  pid="$(cat "${DEV_PID_FILE}" 2>/dev/null || true)"
  if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
    # SIGTERM the whole process group first (pnpm -> dev.mjs -> API + Vite).
    kill -TERM -- "-${pid}" 2>/dev/null || kill -TERM "${pid}" 2>/dev/null || true
    for _ in $(seq 1 20); do
      kill -0 "${pid}" 2>/dev/null || break
      sleep 0.5
    done
    if kill -0 "${pid}" 2>/dev/null; then
      kill -KILL -- "-${pid}" 2>/dev/null || kill -KILL "${pid}" 2>/dev/null || true
    fi
  fi
  rm -f "${DEV_PID_FILE}"
fi

echo "==> [3/4] env.sh down development"
"${REPO_ROOT}/scripts/env.sh" down development || true

echo "==> [4/4] env.sh down test"
"${REPO_ROOT}/scripts/env.sh" down test || true
