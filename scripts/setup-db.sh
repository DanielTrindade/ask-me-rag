#!/usr/bin/env bash
set -euo pipefail
set +x

PROJECT_ID="${GCP_PROJECT_ID:-ask-me-rag}"
ADMIN_SECRET="${DB_ADMIN_PASSWORD_SECRET:-db-admin-password}"
URL_SECRET="${DATABASE_URL_SECRET:-database-url}"
export DB_TUNNEL_PORT="${DB_TUNNEL_PORT:-15432}"

read_secret() {
  gcloud secrets versions access latest --secret="$1" --project="$PROJECT_ID" | tr -d '\r\n'
}

MIGRATION_DATABASE_URL="postgresql://postgres:$(read_secret "$ADMIN_SECRET")@127.0.0.1:${DB_TUNNEL_PORT}/ask_me_rag"
export MIGRATION_DATABASE_URL
if [[ "${PROVISION_APP_LOGIN:-false}" == "true" ]]; then
  DB_APP_PASSWORD="$(read_secret "$URL_SECRET" | sed -E 's#^[^:]+://[^:]+:([^@]+)@.*#\1#')"
  export DB_APP_PASSWORD
fi

bash "$(dirname "$0")/db-tunnel.sh" node "$(dirname "$0")/migrate.mjs"
