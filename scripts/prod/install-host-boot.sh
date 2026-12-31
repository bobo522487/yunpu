#!/usr/bin/env bash
# Idempotent host bootstrap for reboot-resilient production (ADR-0232).
# Installs:
#   1. /etc/systemd/system/yunpu-prod.service  ordered boot start/stop of the Podman stack
#   2. vm.swappiness=10 persisted for real (also rewrites /etc/sysctl.conf, which
#      systemd-sysctl applies after every /etc/sysctl.d drop-in; Aliyun images ship 0 there)
#   3. /etc/cron.d/yunpu-backup  daily 03:30 pg_dump -> OSS via backup-postgres.sh
#
# Run as root from the repository checkout on the production ECS:
#   sudo /root/yunpu/scripts/prod/install-host-boot.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"
UNIT_NAME="yunpu-prod.service"
UNIT_SRC="${SCRIPT_DIR}/yunpu-prod.service"
UNIT_DST="/etc/systemd/system/${UNIT_NAME}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: must run as root (installs systemd unit, sysctl and cron files)" >&2
  exit 1
fi

for script in start-stack.sh stop-stack.sh smoke.sh deploy.sh backup-postgres.sh; do
  if [[ ! -f "${SCRIPT_DIR}/${script}" ]]; then
    echo "ERROR: missing ${SCRIPT_DIR}/${script}" >&2
    exit 1
  fi
  chmod +x "${SCRIPT_DIR}/${script}"
done

# 1. Ordered boot unit (start-stack.sh) + reverse stop (stop-stack.sh).
tmp_unit="$(mktemp)"
trap 'rm -f "${tmp_unit}"' EXIT
sed "s#@REPO_ROOT@#${REPO_ROOT}#g" "${UNIT_SRC}" > "${tmp_unit}"
install -m 644 "${tmp_unit}" "${UNIT_DST}"
systemctl daemon-reload
systemctl enable "${UNIT_NAME}"

# 2. vm.swappiness=10 must survive reboot. systemd-sysctl reads /etc/sysctl.conf
#    after all /etc/sysctl.d/*.conf drop-ins, so the Aliyun image default
#    "vm.swappiness = 0" in /etc/sysctl.conf silently overrode 99-yunpu-swap.conf.
printf 'vm.swappiness=10\n' > /etc/sysctl.d/99-yunpu-swap.conf
SYSCTL_CONF="/etc/sysctl.conf"
if [[ -f "${SYSCTL_CONF}" ]] && grep -qE '^[[:space:]]*vm\.swappiness[[:space:]]*=' "${SYSCTL_CONF}"; then
  sed -i -E 's/^[[:space:]]*vm\.swappiness[[:space:]]*=.*/vm.swappiness=10/' "${SYSCTL_CONF}"
else
  printf '\nvm.swappiness=10\n' >> "${SYSCTL_CONF}"
fi
sysctl -w vm.swappiness=10 >/dev/null

# 3. Daily PostgreSQL backup at 03:30 host local time (Asia/Shanghai).
mkdir -p "${YUNPU_ENV_DIR}/backups"
chmod 700 "${YUNPU_ENV_DIR}/backups"
BACKUP_CRON="/etc/cron.d/yunpu-backup"
cat > "${BACKUP_CRON}" <<CRON
# Daily production PostgreSQL backup (ADR-0232, docs/production-docker-deployment.md §9)
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 3 * * * root ${REPO_ROOT}/scripts/prod/backup-postgres.sh daily >> ${YUNPU_ENV_DIR}/backups/backup.log 2>&1
CRON
chmod 644 "${BACKUP_CRON}"
systemctl enable --now cron >/dev/null 2>&1 || true

echo "Installed ${UNIT_DST} (ordered boot: postgres -> api -> web -> cloudflared -> smoke)"
echo "Persisted vm.swappiness=$(sysctl -n vm.swappiness) in /etc/sysctl.conf + /etc/sysctl.d/99-yunpu-swap.conf"
echo "Installed ${BACKUP_CRON} (daily 03:30 backup-postgres.sh daily)"
if [[ ! -f "${YUNPU_ENV_DIR}/cloudflared.env" ]]; then
  echo "WARN: ${YUNPU_ENV_DIR}/cloudflared.env missing (needs TUNNEL_TOKEN=... for the cloudflared compose service)" >&2
fi
echo "Next: systemctl start ${UNIT_NAME} (idempotent), then reboot to verify boot recovery"
