#!/usr/bin/env bash
# Idempotent installer for the desktop dev/test boot unit (ADR-0233).
# Installs and enables the user-level systemd unit `yunpu-dev-stack.service`
# so a machine reboot brings back:
#   dev infra (postgres + silo + migrations) -> pnpm run dev (API :3001 + Vite :3000)
#   -> cloudflared dev tunnel (https://yunpu-dev.t-plus.com.cn) -> test env (:3010)
#
# Run as the desktop user (not root) from the repository checkout:
#   scripts/dev/install-host-boot.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
UNIT_NAME="yunpu-dev-stack.service"
UNIT_SRC="${SCRIPT_DIR}/${UNIT_NAME}"
UNIT_DIR="${HOME}/.config/systemd/user"
UNIT_DST="${UNIT_DIR}/${UNIT_NAME}"

if [[ "$(id -u)" -eq 0 ]]; then
  echo "ERROR: run as the desktop user (systemd --user), not root" >&2
  exit 1
fi

for script in resolve-node-path.sh start-stack.sh stop-stack.sh smoke.sh; do
  if [[ ! -f "${SCRIPT_DIR}/${script}" ]]; then
    echo "ERROR: missing ${SCRIPT_DIR}/${script}" >&2
    exit 1
  fi
  chmod +x "${SCRIPT_DIR}/${script}"
done

NODE_BIN_DIR="$("${SCRIPT_DIR}/resolve-node-path.sh")"
if [[ ! -x "${NODE_BIN_DIR}/node" ]]; then
  echo "ERROR: node not found at ${NODE_BIN_DIR}" >&2
  exit 1
fi

mkdir -p "${UNIT_DIR}"
tmp_unit="$(mktemp)"
trap 'rm -f "${tmp_unit}"' EXIT
sed -e "s#@REPO_ROOT@#${REPO_ROOT}#g" \
  -e "s#@HOME_DIR@#${HOME}#g" \
  -e "s#@NODE_BIN_DIR@#${NODE_BIN_DIR}#g" \
  "${UNIT_SRC}" > "${tmp_unit}"
install -m 644 "${tmp_unit}" "${UNIT_DST}"

systemctl --user daemon-reload
systemctl --user enable "${UNIT_NAME}"

# Linger keeps the user manager (and therefore this unit) alive across boots
# without an interactive login. Usually already enabled on this desktop.
if [[ "$(loginctl show-user "${USER}" -p Linger --value 2>/dev/null || true)" != "yes" ]]; then
  echo "Enabling linger for ${USER} (needs sudo)..."
  sudo loginctl enable-linger "${USER}" || {
    echo "ERROR: linger disabled; run: sudo loginctl enable-linger ${USER}" >&2
    exit 1
  }
fi

echo "Installed ${UNIT_DST}"
echo "Node bin dir: ${NODE_BIN_DIR}"
echo "Linger: $(loginctl show-user "${USER}" -p Linger --value 2>/dev/null || echo unknown)"
if [[ ! -f "${REPO_ROOT}/.env" ]]; then
  echo "WARN: ${REPO_ROOT}/.env missing; pnpm run dev needs it for API/database config" >&2
fi
if ! podman container exists cloudflared; then
  echo "WARN: rootless container 'cloudflared' not found; dev tunnel start will fail" >&2
fi
echo "Next: systemctl --user start ${UNIT_NAME} (idempotent when the stack already runs), then reboot to verify boot recovery"
