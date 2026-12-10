#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || -z "${1:-}" ]]; then
  echo "Usage: ./scripts/link-to-vault.sh /path/to/vault/.obsidian" >&2
  exit 1
fi

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VAULT_CONFIG_DIR="$1"
TARGET_DIR="${VAULT_CONFIG_DIR}/plugins/x-mermaid"

mkdir -p "${VAULT_CONFIG_DIR}/plugins"

if [[ -L "${TARGET_DIR}" ]]; then
  rm "${TARGET_DIR}"
elif [[ -e "${TARGET_DIR}" ]]; then
  echo "Refusing to overwrite non-symlink at ${TARGET_DIR}" >&2
  exit 1
fi

ln -s "${PROJECT_DIR}" "${TARGET_DIR}"
echo "Linked: ${TARGET_DIR} -> ${PROJECT_DIR}"
echo "Enable 'x-mermaid' in Obsidian Settings -> Community plugins."
