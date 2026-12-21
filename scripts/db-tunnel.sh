#!/usr/bin/env bash
# Abre um túnel IAP até o Postgres da VM e executa o comando recebido com ele aberto.
# Uso: bash scripts/db-tunnel.sh <comando> [args...]
# Sem comando, mantém o túnel aberto até Ctrl+C.
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-ask-me-rag}"
ZONE="${DB_ZONE:-us-central1-a}"
INSTANCE="${DB_INSTANCE:-ask-me-rag-db}"
export DB_TUNNEL_PORT="${DB_TUNNEL_PORT:-15432}"

tunnel=(gcloud compute start-iap-tunnel "$INSTANCE" 5432
  "--local-host-port=127.0.0.1:$DB_TUNNEL_PORT" "--zone=$ZONE" "--project=$PROJECT_ID")

if [[ $# -eq 0 ]]; then
  exec "${tunnel[@]}"
fi

port_open() { (exec 3<>"/dev/tcp/127.0.0.1/$DB_TUNNEL_PORT") 2>/dev/null; }

if port_open; then
  echo "Port $DB_TUNNEL_PORT is already in use; close it or set DB_TUNNEL_PORT." >&2
  exit 1
fi

log="$(mktemp)"
"${tunnel[@]}" >"$log" 2>&1 &
tunnel_pid=$!
cleanup() {
  # No Git Bash o gcloud é um .cmd; matar só o PID do shell deixaria o Python órfão.
  if [[ "${OSTYPE:-}" == msys* ]]; then
    taskkill //F //T //PID "$(cat "/proc/$tunnel_pid/winpid" 2>/dev/null || echo 0)" >/dev/null 2>&1 || true
  fi
  kill "$tunnel_pid" 2>/dev/null || true
  rm -f "$log"
}
trap cleanup EXIT

for _ in $(seq 1 30); do
  port_open && break
  kill -0 "$tunnel_pid" 2>/dev/null || break
  sleep 1
done
port_open || { echo "Could not open the IAP tunnel:" >&2; cat "$log" >&2; exit 1; }

"$@"
