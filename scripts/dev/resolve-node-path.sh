#!/usr/bin/env bash
# Print the Node bin directory used by nvm on the desktop (ADR-0233).
# Resolution order: NODE_BIN_DIR override -> nvm default alias -> highest nvm
# version -> node on PATH. Shared by the dev boot scripts and installer.

set -euo pipefail

if [[ -n "${NODE_BIN_DIR:-}" ]] && [[ -x "${NODE_BIN_DIR}/node" ]]; then
  printf '%s' "${NODE_BIN_DIR}"
  exit 0
fi

candidate=""
nvm_dir="${NVM_DIR:-${HOME}/.nvm}"
if [[ -f "${nvm_dir}/alias/default" ]]; then
  alias_name="$(tr -d '\r\n' < "${nvm_dir}/alias/default")"
  if [[ -n "${alias_name}" ]]; then
    matches="$(ls -d "${nvm_dir}/versions/node/v${alias_name}"*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
    if [[ -n "${matches}" ]] && [[ -x "${matches}/node" ]]; then
      candidate="${matches}"
    fi
  fi
fi
if [[ -z "${candidate}" ]]; then
  matches="$(ls -d "${nvm_dir}"/versions/node/*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
  if [[ -n "${matches}" ]] && [[ -x "${matches}/node" ]]; then
    candidate="${matches}"
  fi
fi
if [[ -z "${candidate}" ]]; then
  path_node="$(command -v node 2>/dev/null || true)"
  if [[ -n "${path_node}" ]]; then
    candidate="$(dirname "${path_node}")"
  fi
fi
if [[ -z "${candidate}" ]]; then
  echo "ERROR: node not found (checked ${nvm_dir}/versions/node and PATH)" >&2
  exit 1
fi
printf '%s' "${candidate}"
