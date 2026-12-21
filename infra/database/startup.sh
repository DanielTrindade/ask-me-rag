#!/bin/bash
set -euo pipefail

METADATA="http://metadata.google.internal/computeMetadata/v1"
DEVICE="/dev/disk/by-id/google-pgdata"
MOUNT="/mnt/disks/pgdata"
RUN_DIR="/run/ask-me-rag-db"

metadata() { curl -fsS -H 'Metadata-Flavor: Google' "$METADATA/$1"; }
json_field() { tr -d '\n' | sed -nE "s/.*\"$1\": *\"([^\"]+)\".*/\1/p"; }

IMAGE="$(metadata instance/attributes/postgres-image)"
SECRET="$(metadata instance/attributes/admin-password-secret)"
PROJECT_ID="$(metadata project/project-id)"

# Um container antigo iniciado pelo Docker antes deste script cria diretórios no lugar dos mounts.
docker rm -f postgres >/dev/null 2>&1 || true
rm -rf "$RUN_DIR"

blkid "$DEVICE" >/dev/null 2>&1 || mkfs.ext4 -q -m 0 "$DEVICE"
mkdir -p "$MOUNT"
mountpoint -q "$MOUNT" || mount -o defaults,noatime "$DEVICE" "$MOUNT"

install -d -m 700 "$RUN_DIR"
TOKEN="$(metadata instance/service-accounts/default/token | json_field access_token)"
curl -fsS -H "Authorization: Bearer $TOKEN" \
  "https://secretmanager.googleapis.com/v1/projects/$PROJECT_ID/secrets/$SECRET/versions/latest:access" \
  | json_field data | base64 -d > "$RUN_DIR/admin-password"

# O $HOME padrão do root é somente leitura no COS.
export HOME="$RUN_DIR"
docker-credential-gcr configure-docker --registries="${IMAGE%%/*}"
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull -q "$IMAGE"

# on-failure: o Docker não religa o container no boot, antes de o disco de dados estar montado.
docker run -d --name postgres --restart=on-failure \
  --publish 5432:5432 --memory=700m --shm-size=128m \
  --log-driver=json-file --log-opt max-size=10m --log-opt max-file=3 \
  --mount "type=bind,source=$MOUNT,target=/var/lib/postgresql/data" \
  --mount "type=bind,source=$RUN_DIR/admin-password,target=/run/secrets/admin-password,readonly" \
  --env PGDATA=/var/lib/postgresql/data/pgdata \
  --env POSTGRES_DB=ask_me_rag \
  --env POSTGRES_PASSWORD_FILE=/run/secrets/admin-password \
  "$IMAGE" \
  -c shared_buffers=128MB -c effective_cache_size=384MB -c work_mem=4MB \
  -c maintenance_work_mem=64MB -c max_connections=40 -c max_wal_size=512MB \
  -c tcp_keepalives_idle=60 -c log_min_duration_statement=1000

iptables -w -C INPUT -p tcp --dport 5432 -j ACCEPT 2>/dev/null \
  || iptables -w -A INPUT -p tcp --dport 5432 -j ACCEPT
