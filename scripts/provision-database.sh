#!/usr/bin/env bash
# Cria (ou completa) a infraestrutura do Postgres na VM e2-micro. Idempotente.
# Uso: bash scripts/provision-database.sh
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-ask-me-rag}"
REGION="${GCP_REGION:-us-central1}"
ZONE="${DB_ZONE:-${REGION}-a}"
NETWORK="${DB_NETWORK:-ask-me-rag}"
SUBNET="${DB_SUBNET:-ask-me-rag-${REGION}}"
SUBNET_RANGE="${DB_SUBNET_RANGE:-10.10.0.0/24}"
DB_IP="${DB_INTERNAL_IP:-10.10.0.10}"
INSTANCE="${DB_INSTANCE:-ask-me-rag-db}"
DATA_DISK="${DB_DATA_DISK:-ask-me-rag-db-data}"
IMAGE_REPOSITORY="${DB_IMAGE_REPOSITORY:-ask-me-rag-db}"
SOURCE_IMAGE="${DB_SOURCE_IMAGE:-pgvector/pgvector:pg17@sha256:5b07d56d9dff59b4dcfa6bb385f1870c9c4a2f30389bab4444e8d361e0739061}"
ADMIN_SECRET="${DB_ADMIN_PASSWORD_SECRET:-db-admin-password}"
APP_SECRET="${DB_APP_PASSWORD_SECRET:-db-app-password}"
URL_SECRET="${DATABASE_URL_SECRET:-database-url}"
VM_SA="${DB_VM_SERVICE_ACCOUNT:-ask-me-db-vm}@${PROJECT_ID}.iam.gserviceaccount.com"
GITHUB_SA="${GITHUB_DEPLOY_SERVICE_ACCOUNT:-github-deploy}@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA="${CLOUD_BUILD_SERVICE_ACCOUNT:-cloudbuild-deploy}@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="${RUNTIME_SERVICE_ACCOUNT:-ask-me-rag-sa}@${PROJECT_ID}.iam.gserviceaccount.com"
RETENTION_JOB_SA="${RETENTION_JOB_SERVICE_ACCOUNT:-ask-me-retention-job}@${PROJECT_ID}.iam.gserviceaccount.com"
IAP_RANGE="35.235.240.0/20"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

export CLOUDSDK_CORE_PROJECT="$PROJECT_ID" CLOUDSDK_CORE_DISABLE_PROMPTS=1

exists() { "$@" >/dev/null 2>&1; }

ensure_password_secret() {
  local name="$1"
  exists gcloud secrets describe "$name" \
    || gcloud secrets create "$name" --replication-policy=automatic
  if [[ -z "$(gcloud secrets versions list "$name" --filter='state=ENABLED' --limit=1 --format='value(name)')" ]]; then
    openssl rand -hex 32 | tr -d '\r\n' | gcloud secrets versions add "$name" --data-file=- >/dev/null
    echo "Generated the first version of $name."
  fi
}

grant_secret() {
  gcloud secrets add-iam-policy-binding "$1" --member="serviceAccount:$2" \
    --role=roles/secretmanager.secretAccessor >/dev/null
}

gcloud services enable compute.googleapis.com iap.googleapis.com aiplatform.googleapis.com

exists gcloud compute networks describe "$NETWORK" \
  || gcloud compute networks create "$NETWORK" --subnet-mode=custom
# Private Google Access: a VM sem IP externo alcança o Artifact Registry e o Secret Manager.
exists gcloud compute networks subnets describe "$SUBNET" --region="$REGION" \
  || gcloud compute networks subnets create "$SUBNET" --region="$REGION" \
    --network="$NETWORK" --range="$SUBNET_RANGE" --enable-private-ip-google-access
exists gcloud compute firewall-rules describe "${NETWORK}-allow-postgres" \
  || gcloud compute firewall-rules create "${NETWORK}-allow-postgres" --network="$NETWORK" \
    --direction=INGRESS --allow=tcp:5432 --source-ranges="$SUBNET_RANGE,$IAP_RANGE" --target-tags=postgres
exists gcloud compute firewall-rules describe "${NETWORK}-allow-iap-ssh" \
  || gcloud compute firewall-rules create "${NETWORK}-allow-iap-ssh" --network="$NETWORK" \
    --direction=INGRESS --allow=tcp:22 --source-ranges="$IAP_RANGE" --target-tags=postgres
exists gcloud compute addresses describe "${INSTANCE}-ip" --region="$REGION" \
  || gcloud compute addresses create "${INSTANCE}-ip" --region="$REGION" \
    --subnet="$SUBNET" --addresses="$DB_IP"

exists gcloud iam service-accounts describe "$VM_SA" \
  || gcloud iam service-accounts create "${VM_SA%%@*}" --display-name="Ask Me RAG database VM"
ensure_password_secret "$ADMIN_SECRET"
ensure_password_secret "$APP_SECRET"
exists gcloud secrets describe "$URL_SECRET" \
  || gcloud secrets create "$URL_SECRET" --replication-policy=automatic
if [[ -z "$(gcloud secrets versions list "$URL_SECRET" --filter='state=ENABLED' --limit=1 --format='value(name)')" ]]; then
  printf 'postgresql://ask_me_app:%s@%s:5432/ask_me_rag' \
    "$(gcloud secrets versions access latest --secret="$APP_SECRET")" "$DB_IP" \
    | gcloud secrets versions add "$URL_SECRET" --data-file=- >/dev/null
fi

exists gcloud artifacts repositories describe "$IMAGE_REPOSITORY" --location="$REGION" \
  || gcloud artifacts repositories create "$IMAGE_REPOSITORY" --location="$REGION" \
    --repository-format=docker --description="Imagem fixada do Postgres + pgvector"
TARGET_TAG="${REGION}-docker.pkg.dev/${PROJECT_ID}/${IMAGE_REPOSITORY}/pgvector:pg17"
if ! exists gcloud artifacts docker images describe "$TARGET_TAG"; then
  gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
  docker pull -q --platform linux/amd64 "$SOURCE_IMAGE"
  docker tag "${SOURCE_IMAGE%%@*}" "$TARGET_TAG"
  docker push -q "$TARGET_TAG"
fi
POSTGRES_IMAGE="$(gcloud artifacts docker images describe "$TARGET_TAG" \
  --format='value(image_summary.fully_qualified_digest)' | tr -d '\r')"
[[ "$POSTGRES_IMAGE" == *@sha256:* ]] || { echo "Could not resolve the Postgres image digest." >&2; exit 1; }

gcloud artifacts repositories add-iam-policy-binding "$IMAGE_REPOSITORY" --location="$REGION" \
  --member="serviceAccount:$VM_SA" --role=roles/artifactregistry.reader >/dev/null
grant_secret "$ADMIN_SECRET" "$VM_SA"
grant_secret "$ADMIN_SECRET" "$GITHUB_SA"
grant_secret "$URL_SECRET" "$RUNTIME_SA"
grant_secret "$URL_SECRET" "$RETENTION_JOB_SA"
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$VM_SA" --role=roles/logging.logWriter --condition=None >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/aiplatform.user --condition=None >/dev/null
gcloud compute networks subnets add-iam-policy-binding "$SUBNET" --region="$REGION" \
  --member="serviceAccount:$BUILD_SA" --role=roles/compute.networkUser >/dev/null

exists gcloud compute disks describe "$DATA_DISK" --zone="$ZONE" \
  || gcloud compute disks create "$DATA_DISK" --zone="$ZONE" --type=pd-standard --size=10GB
if ! exists gcloud compute instances describe "$INSTANCE" --zone="$ZONE"; then
  gcloud compute instances create "$INSTANCE" --zone="$ZONE" --machine-type=e2-micro \
    --image-family=cos-stable --image-project=cos-cloud \
    --boot-disk-type=pd-standard --boot-disk-size=10GB \
    --disk="name=$DATA_DISK,device-name=pgdata,mode=rw,boot=no,auto-delete=no" \
    --network-interface="subnet=$SUBNET,private-network-ip=$DB_IP,no-address" \
    --service-account="$VM_SA" --scopes=cloud-platform --tags=postgres \
    --shielded-secure-boot --maintenance-policy=MIGRATE \
    --metadata="postgres-image=$POSTGRES_IMAGE,admin-password-secret=$ADMIN_SECRET,enable-oslogin=TRUE" \
    --metadata-from-file="startup-script=$ROOT/infra/database/startup.sh"
fi
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$GITHUB_SA" --role=roles/iap.tunnelResourceAccessor \
  --condition='expression=destination.port == 5432,title=postgres-only' >/dev/null

echo "Database VM $INSTANCE ready at $DB_IP (private). Next: PROVISION_APP_LOGIN=true bash scripts/setup-db.sh"
