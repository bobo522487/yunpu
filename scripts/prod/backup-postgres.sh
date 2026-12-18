#!/usr/bin/env bash
# Daily / pre-deploy PostgreSQL 18 backup script for Podman 2C1G production host.
# Runs `pg_dump -Fc` inside the `postgres` container, saves locally with 7-day
# retention, and uploads to Aliyun OSS when `ossutil` + `OSS_BACKUP_URI` are set.
#
# Usage:
#   scripts/prod/backup-postgres.sh [label]
# Cron example (03:30 Asia/Shanghai daily):
#   30 3 * * * /root/yunpu/scripts/prod/backup-postgres.sh daily >> /opt/yunpu/backups/backup.log 2>&1

set -euo pipefail

LABEL="${1:-daily}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/compose.prod.yaml}"
COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-yunpu}"
export YUNPU_ENV_DIR="${YUNPU_ENV_DIR:-/opt/yunpu}"
BACKUP_DIR="${BACKUP_DIR:-${YUNPU_ENV_DIR}/backups}"
CONTAINER_CLI="${CONTAINER_CLI:-podman}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"

if [[ -f "${YUNPU_ENV_DIR}/deploy.env" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${YUNPU_ENV_DIR}/deploy.env"
  set +a
fi

if [[ -f "${YUNPU_ENV_DIR}/postgres.env" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${YUNPU_ENV_DIR}/postgres.env"
  set +a
fi

POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-yunpu_prod}"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

STAMP="$(date +%Y%m%d-%H%M%S)"
SAFE_LABEL="$(printf '%s' "${LABEL}" | tr -c 'A-Za-z0-9._-' '_')"
DUMP_FILE="${BACKUP_DIR}/${POSTGRES_DB}_${SAFE_LABEL}_${STAMP}.dump"
TMP_DUMP_FILE="${DUMP_FILE}.tmp"
trap 'rm -f "${TMP_DUMP_FILE}"' EXIT

find_postgres_container() {
  local cid
  cid="$("${CONTAINER_CLI}" ps \
    --filter "label=com.docker.compose.service=postgres" \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" \
    --format '{{.ID}}' | head -n 1)"
  if [[ -z "${cid}" ]]; then
    cid="$("${CONTAINER_CLI}" ps \
      --filter "label=com.docker.compose.service=postgres" \
      --format '{{.ID}}' | head -n 1)"
  fi
  printf '%s' "${cid}"
}

PG_CONTAINER="$(find_postgres_container)"
if [[ -z "${PG_CONTAINER}" ]]; then
  echo "[backup] ERROR: no running postgres container found via ${CONTAINER_CLI}" >&2
  exit 1
fi

echo "[backup] Dumping ${POSTGRES_DB} -> ${DUMP_FILE}"
# Use direct container exec instead of `podman-compose exec` because podman-compose 1.x
# prints debug/version lines to stdout, which would corrupt the binary pg_dump stream.
"${CONTAINER_CLI}" exec "${PG_CONTAINER}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${TMP_DUMP_FILE}"
chmod 600 "${TMP_DUMP_FILE}"
mv "${TMP_DUMP_FILE}" "${DUMP_FILE}"

find_api_container() {
  local cid
  cid="$("${CONTAINER_CLI}" ps     --filter "label=com.docker.compose.service=api"     --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}"     --format '{{.ID}}' | head -n 1)"
  if [[ -z "${cid}" ]]; then
    cid="$("${CONTAINER_CLI}" ps       --filter "label=com.docker.compose.service=api"       --format '{{.ID}}' | head -n 1)"
  fi
  printf '%s' "${cid}"
}

upload_via_api_s3() {
  local api_cid="$1"
  local dest_uri="$2"
  local file_path="$3"
  local stripped="${dest_uri#oss://}"
  local bucket="${stripped%%/*}"
  local key="${stripped#*/}"
  if [[ -z "${bucket}" || -z "${key}" || "${stripped}" == "${dest_uri}" ]]; then
    echo "[backup] WARN: invalid OSS_BACKUP_URI (${dest_uri}); expected oss://<bucket>/<prefix>" >&2
    return 1
  fi
  "${CONTAINER_CLI}" exec -i     -e "BACKUP_BUCKET=${bucket}"     -e "BACKUP_KEY=${key}"     "${api_cid}"     node -e '
      const { createRequire } = require("node:module");
      const req = createRequire("/app/apps/api/package.json");
      const { S3Client, PutObjectCommand } = req("@aws-sdk/client-s3");
      const chunks = [];
      process.stdin.on("data", (c) => chunks.push(c));
      process.stdin.on("end", async () => {
        try {
          const client = new S3Client({
            endpoint: process.env.S3_ENDPOINT,
            region: process.env.S3_REGION || "us-east-1",
            forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
            credentials: {
              accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
            },
          });
          await client.send(new PutObjectCommand({
            Bucket: process.env.BACKUP_BUCKET,
            Key: process.env.BACKUP_KEY,
            Body: Buffer.concat(chunks),
            ContentType: "application/octet-stream",
          }));
        } catch (err) {
          console.error(err?.message || err);
          process.exit(1);
        }
      });
    ' < "${file_path}"
}

if [[ -n "${OSS_BACKUP_URI:-}" ]]; then
  DEST="${OSS_BACKUP_URI%/}/$(basename "${DUMP_FILE}")"
  if command -v ossutil >/dev/null 2>&1; then
    echo "[backup] Uploading to ${DEST} (via ossutil)"
    ossutil cp "${DUMP_FILE}" "${DEST}"
  else
    API_CONTAINER="$(find_api_container)"
    if [[ -n "${API_CONTAINER}" ]]; then
      echo "[backup] Uploading to ${DEST} (via api S3 client)"
      if ! upload_via_api_s3 "${API_CONTAINER}" "${DEST}" "${DUMP_FILE}"; then
        echo "[backup] WARN: OSS upload via api S3 client failed; keeping local dump only" >&2
      fi
    else
      echo "[backup] WARN: OSS_BACKUP_URI is set but neither ossutil nor a running api container is available; keeping local dump only" >&2
    fi
  fi
fi

find "${BACKUP_DIR}" -type f -name "${POSTGRES_DB}_*.dump" -mtime "+${RETENTION_DAYS}" -delete
echo "[backup] Done ($(du -h "${DUMP_FILE}" | awk '{print $1}'))"
