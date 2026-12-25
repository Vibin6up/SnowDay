#!/usr/bin/env bash
# Idempotent VPS deployment template for Snow Day realtime relay (server/rt/).
# Usage:
#   ./server/rt/deploy/deploy.sh [--check-only | --dry-run]
# Optional environment overrides:
#   ENV_FILE=/etc/snowrt/env
#   APP_DIR=/opt/snowrt
#   SERVICE_NAME=snowrt
#   SERVICE_USER=snowrt
#   CADDYFILE=/etc/caddy/Caddyfile

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RT_SRC="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${ENV_FILE:-/etc/snowrt/env}"
APP_DIR="${APP_DIR:-/opt/snowrt}"
SERVICE_NAME="${SERVICE_NAME:-snowrt}"
SERVICE_USER="${SERVICE_USER:-snowrt}"
SERVICE_UNIT="/etc/systemd/system/${SERVICE_NAME}.service"
CADDYFILE="${CADDYFILE:-/etc/caddy/Caddyfile}"

MODE="deploy"
for arg in "$@"; do
  case "${arg}" in
    --check-only) MODE="check" ;;
    --dry-run) MODE="dry-run" ;;
    -h|--help)
      sed -n '2,10p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: unknown argument: ${arg}" >&2
      exit 2
      ;;
  esac
done

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"
}

check_node_version() {
  require_cmd node
  local major
  major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  [[ "${major}" -ge 22 ]] || die "Node >= 22 required (found v$(node -p process.versions.node))"
  log "Node v$(node -p process.versions.node) ok"
}

validate_env_file() {
  [[ -f "${ENV_FILE}" ]] || die "env file missing: ${ENV_FILE}"
  [[ ! -L "${ENV_FILE}" ]] || die "env file must not be a symlink: ${ENV_FILE}"

  local perm
  perm="$(stat -c '%a' "${ENV_FILE}")"
  if [[ "${perm}" != "600" && "${perm}" != "400" ]]; then
    die "env file mode must be 600 (found ${perm}); run: chmod 600 ${ENV_FILE}"
  fi
  log "env file permissions ok (${perm})"

  # Load in a subshell-safe way and validate required keys without printing values.
  node -e '
    const fs = require("node:fs");
    const envPath = process.argv[1];
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    const map = {};
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) throw new Error("malformed line in env file");
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith("\"") && v.endsWith("\"")) || (v.startsWith("\x27") && v.endsWith("\x27"))) {
        v = v.slice(1, -1);
      }
      map[k] = v;
    }

    const required = ["RT_HOST", "RT_PORT", "RT_PUBLIC_KEYS_JSON", "RT_HMAC_SECRET", "RT_ALLOWED_ORIGINS"];
    const badMarkers = ["change_me", "changeme", "replace_me", "placeholder", "example", "<", ">", "xxxx"];
    for (const k of required) {
      const v = map[k];
      if (!v) throw new Error("missing required env key: " + k);
      const low = v.toLowerCase();
      for (const m of badMarkers) {
        if (low.includes(m)) throw new Error("placeholder value still set for " + k);
      }
    }

    const port = Number(map.RT_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("RT_PORT must be 1..65535");
    }

    if (/PRIVATE KEY/i.test(map.RT_PUBLIC_KEYS_JSON)) {
      throw new Error("RT_PUBLIC_KEYS_JSON must contain public keys only");
    }
    const keys = JSON.parse(map.RT_PUBLIC_KEYS_JSON);
    if (!keys || typeof keys !== "object" || Array.isArray(keys) || Object.keys(keys).length === 0) {
      throw new Error("RT_PUBLIC_KEYS_JSON must be a non-empty JSON object");
    }

    if (map.RT_HMAC_SECRET.length < 32) {
      throw new Error("RT_HMAC_SECRET must be at least 32 characters");
    }

    const origins = map.RT_ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
    if (origins.length === 0) throw new Error("RT_ALLOWED_ORIGINS must list at least one origin");
    for (const o of origins) {
      if (o === "*" || !o.startsWith("https://")) {
        throw new Error("RT_ALLOWED_ORIGINS entries must be explicit https:// origins");
      }
    }
  ' "${ENV_FILE}" || die "env validation failed for ${ENV_FILE}"
  log "env file values validated (no placeholders, no private keys)"
}

read_port() {
  node -e '
    const fs = require("node:fs");
    const lines = fs.readFileSync(process.argv[1], "utf8").split(/\r?\n/);
    for (const raw of lines) {
      const m = raw.trim().match(/^RT_PORT=(\d+)$/);
      if (m) { console.log(m[1]); process.exit(0); }
    }
    console.log("8080");
  ' "${ENV_FILE}"
}

run_or_echo() {
  if [[ "${MODE}" == "dry-run" ]]; then
    log "[dry-run] $*"
  else
    "$@"
  fi
}

check_node_version
validate_env_file

if [[ "${MODE}" == "check" ]]; then
  log "check-only passed"
  exit 0
fi

[[ "${EUID}" -eq 0 || "${MODE}" == "dry-run" ]] || die "run as root (or pass --dry-run / --check-only)"

if [[ ! -f "${RT_SRC}/index.js" ]]; then
  die "server/rt/index.js not found under ${RT_SRC}"
fi

if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
  run_or_echo useradd --system --no-create-home --shell /usr/sbin/nologin "${SERVICE_USER}"
  log "ensured system user ${SERVICE_USER}"
fi

run_or_echo install -d -o root -g "${SERVICE_USER}" -m 0750 "${APP_DIR}/server/rt"

if command -v rsync >/dev/null 2>&1; then
  run_or_echo rsync -a --delete \
    --exclude 'deploy/' \
    --exclude 'test/' \
    --exclude 'tools/' \
    "${RT_SRC}/" "${APP_DIR}/server/rt/"
else
  log "rsync not found; copying server/rt files"
  if [[ "${MODE}" != "dry-run" ]]; then
    find "${APP_DIR}/server/rt" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    for item in "${RT_SRC}"/*; do
      base="$(basename "${item}")"
      [[ "${base}" == "deploy" || "${base}" == "test" || "${base}" == "tools" ]] && continue
      cp -a "${item}" "${APP_DIR}/server/rt/"
    done
  fi
fi

run_or_echo chown -R root:"${SERVICE_USER}" "${APP_DIR}/server/rt"
run_or_echo chmod -R u=rwX,g=rX,o= "${APP_DIR}/server/rt"

if [[ -f "${SCRIPT_DIR}/snowrt.service.example" && ! -f "${SERVICE_UNIT}" ]]; then
  run_or_echo install -o root -g root -m 0644 "${SCRIPT_DIR}/snowrt.service.example" "${SERVICE_UNIT}"
  log "installed ${SERVICE_UNIT}"
fi

if [[ -f "${CADDYFILE}" ]] && command -v caddy >/dev/null 2>&1; then
  run_or_echo caddy validate --config "${CADDYFILE}"
  log "Caddyfile validated"
fi

run_or_echo systemctl daemon-reload
run_or_echo systemctl enable "${SERVICE_NAME}"
run_or_echo systemctl restart "${SERVICE_NAME}"

if [[ "${MODE}" == "dry-run" ]]; then
  log "dry-run complete"
  exit 0
fi

RT_PORT="$(read_port)"
HEALTH_URL="http://127.0.0.1:${RT_PORT}/healthz"
require_cmd curl
for i in $(seq 1 20); do
  if curl -fsS --max-time 2 "${HEALTH_URL}" | grep -q '"ok":true'; then
    log "health check ok: ${HEALTH_URL}"
    exit 0
  fi
  sleep 0.5
done

die "health check failed after restart: ${HEALTH_URL}"
