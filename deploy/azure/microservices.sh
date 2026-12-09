#!/bin/bash
set -euo pipefail

# Smart Study Planner microservices on Azure Container Apps, mirroring
# docker-compose.yml: ssp-db, a one-off db-setup job, ssp-auth, ssp-task,
# ssp-quiz, ssp-progress, ssp-ai and the public ssp-frontend gateway.
#
# Run from anywhere: bash deploy/azure/microservices.sh
# Bump TAG for every new build (Container Apps caches reused tags).
# Credentials come from .env.azure (gitignored), created on first run.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/../.."

RG="ssp-rg"
LOCATION="koreacentral"
CA_ENV="ssp-env-std"
ACR="sspwebacrd605a8"
ACR_SERVER="${ACR}.azurecr.io"
TAG="${TAG:-v8}"
STORAGE="sspdbstore$(echo -n "$RG$LOCATION" | shasum | cut -c1-6)"
SHARE="ssp-db-data"
CREDS=".env.azure"

if [ ! -f "$CREDS" ]; then
  umask 077
  {
    echo "DB_USER=postgres"
    echo "DB_PASSWORD=SspDb$(openssl rand -hex 12)"
    echo "AUTH_DB_PASSWORD=$(openssl rand -hex 16)"
    echo "TASK_DB_PASSWORD=$(openssl rand -hex 16)"
    echo "QUIZ_DB_PASSWORD=$(openssl rand -hex 16)"
    echo "JWT_SECRET=$(openssl rand -hex 32)"
    echo "ADMIN_EMAIL="
    echo "ADMIN_PASSWORD="
  } > "$CREDS"
fi
# shellcheck disable=SC1090
source "$CREDS"

exists() { az containerapp show -n "$1" -g "$RG" -o none 2>/dev/null; }

# ── Images (built in ACR, so they are amd64) ──────────────────────────────────
if [ "${SKIP_BUILD:-0}" != "1" ]; then
  for svc in auth task quiz progress ai; do
    echo "==> Building ssp-$svc-service:$TAG"
    az acr build -r "$ACR" -t "ssp-$svc-service:$TAG" --build-arg "SERVICE=$svc-service" \
      -f services/Dockerfile services -o none
  done
  echo "==> Building ssp-gateway:$TAG"
  az acr build -r "$ACR" -t "ssp-gateway:$TAG" \
    -f docker/frontend.microservices.azure.Dockerfile . -o none
fi

ACR_PASS=$(az acr credential show -n "$ACR" --query "passwords[0].value" -o tsv)
REG=(--registry-server "$ACR_SERVER" --registry-username "$ACR" --registry-password "$ACR_PASS")

# ── Persistent storage for Postgres ───────────────────────────────────────────
if ! az storage account show -n "$STORAGE" -g "$RG" -o none 2>/dev/null; then
  echo "==> Creating storage account $STORAGE"
  az storage account create -n "$STORAGE" -g "$RG" -l "$LOCATION" --sku Standard_LRS -o none
fi
STORAGE_KEY=$(az storage account keys list -n "$STORAGE" -g "$RG" --query "[0].value" -o tsv)
az storage share-rm create --storage-account "$STORAGE" -g "$RG" -n "$SHARE" -o none 2>/dev/null || true
az containerapp env storage set -n "$CA_ENV" -g "$RG" --storage-name sspdbstorage \
  --azure-file-account-name "$STORAGE" --azure-file-account-key "$STORAGE_KEY" \
  --azure-file-share-name "$SHARE" --access-mode ReadWrite -o none

# ── ssp-db (internal TCP 5432, data on Azure Files) ───────────────────────────
if ! exists ssp-db; then
  echo "==> Creating ssp-db"
  cat > /tmp/ssp-db.yaml <<EOF
properties:
  environmentId: $(az containerapp env show -n "$CA_ENV" -g "$RG" --query id -o tsv)
  configuration:
    ingress:
      external: false
      transport: tcp
      targetPort: 5432
      exposedPort: 5432
    secrets:
      - name: pgpass
        value: "$DB_PASSWORD"
  template:
    containers:
      - name: ssp-db
        image: docker.io/library/postgres:16-alpine
        resources: {cpu: 0.5, memory: 1Gi}
        env:
          - {name: POSTGRES_USER, value: "$DB_USER"}
          - {name: POSTGRES_PASSWORD, secretRef: pgpass}
          - {name: POSTGRES_DB, value: smart_study_planner}
          - {name: PGDATA, value: /var/lib/postgresql/data/pgdata}
        volumeMounts:
          - {volumeName: data, mountPath: /var/lib/postgresql/data}
    volumes:
      - name: data
        storageType: AzureFile
        storageName: sspdbstorage
        mountOptions: uid=999,gid=999,dir_mode=0700,file_mode=0600,nobrl
    scale: {minReplicas: 1, maxReplicas: 1}
EOF
  az containerapp create -n ssp-db -g "$RG" --environment "$CA_ENV" --yaml /tmp/ssp-db.yaml -o none
  rm -f /tmp/ssp-db.yaml
fi

# ── db-setup: one-off job creating each service's own login ──────────────────
echo "==> Running db-setup job"
SETUP_SCRIPT="$(cat docker/db/setup-logins.sh)"
SETUP_SQL="$(cat docker/db/service-login.sql)"
SETUP_CMD="mkdir -p /setup && cat > /setup/setup-logins.sh <<'EOS1'
$SETUP_SCRIPT
EOS1
cat > /setup/service-login.sql <<'EOS2'
$SETUP_SQL
EOS2
until pg_isready -q; do sleep 3; done
sh /setup/setup-logins.sh"
az containerapp job delete -n ssp-db-setup -g "$RG" --yes -o none 2>/dev/null || true
ENV_ID=$(az containerapp env show -n "$CA_ENV" -g "$RG" --query id -o tsv)
JOB_FILE="$(mktemp)"
ENV_ID="$ENV_ID" DB_USER="$DB_USER" DB_PASSWORD="$DB_PASSWORD" AUTH_DB_PASSWORD="$AUTH_DB_PASSWORD" \
TASK_DB_PASSWORD="$TASK_DB_PASSWORD" QUIZ_DB_PASSWORD="$QUIZ_DB_PASSWORD" LOCATION="$LOCATION" \
SETUP_CMD="$SETUP_CMD" python3 - > "$JOB_FILE" <<'PY'
import json, os
e = os.environ
secrets = {"dbpass": e["DB_PASSWORD"], "a": e["AUTH_DB_PASSWORD"], "t": e["TASK_DB_PASSWORD"], "q": e["QUIZ_DB_PASSWORD"]}
env = [{"name": "PGHOST", "value": "ssp-db"}, {"name": "PGUSER", "value": e["DB_USER"]},
       {"name": "PGDATABASE", "value": "postgres"},
       {"name": "PGPASSWORD", "secretRef": "dbpass"},
       {"name": "AUTH_DB_PASSWORD", "secretRef": "a"}, {"name": "TASK_DB_PASSWORD", "secretRef": "t"},
       {"name": "QUIZ_DB_PASSWORD", "secretRef": "q"}]
print(json.dumps({"location": e["LOCATION"], "properties": {
  "environmentId": e["ENV_ID"],
  "configuration": {"triggerType": "Manual", "replicaTimeout": 600, "replicaRetryLimit": 2,
    "manualTriggerConfig": {"parallelism": 1, "replicaCompletionCount": 1},
    "secrets": [{"name": k, "value": v} for k, v in secrets.items()]},
  "template": {"containers": [{"name": "ssp-db-setup", "image": "docker.io/library/postgres:16-alpine",
    "resources": {"cpu": 0.25, "memory": "0.5Gi"}, "env": env,
    "command": ["/bin/sh", "-c"], "args": [e["SETUP_CMD"]]}]}}}))
PY
az containerapp job create -n ssp-db-setup -g "$RG" --yaml "$JOB_FILE" -o none
rm -f "$JOB_FILE"
EXEC=$(az containerapp job start -n ssp-db-setup -g "$RG" --query name -o tsv)
for _ in $(seq 1 60); do
  S=$(az containerapp job execution show -n ssp-db-setup -g "$RG" --job-execution-name "$EXEC" \
    --query properties.status -o tsv)
  echo "    db-setup: $S"
  [ "$S" = "Succeeded" ] && break
  [ "$S" = "Failed" ] && { echo "db-setup failed"; exit 1; }
  sleep 10
done
[ "$S" = "Succeeded" ] || { echo "db-setup timed out"; exit 1; }

# ── API services (internal ingress, reachable as http://<app-name>) ──────────
deploy_service() { # name image extra-env...
  local name="$1" image="$2"; shift 2
  local verb=create
  exists "$name" && verb=update
  echo "==> ${verb} $name"
  if [ "$verb" = create ]; then
    az containerapp create -n "$name" -g "$RG" --environment "$CA_ENV" \
      --image "$ACR_SERVER/$image" "${REG[@]}" \
      --ingress internal --target-port 4000 --allow-insecure \
      --min-replicas 1 --max-replicas 2 --cpu 0.25 --memory 0.5Gi \
      --secrets jwt="$JWT_SECRET" dbpass="${DBPASS:-x}" \
      --env-vars NODE_ENV=production PORT=4000 JWT_SECRET=secretref:jwt "$@" -o none
  else
    az containerapp update -n "$name" -g "$RG" --image "$ACR_SERVER/$image" \
      --set-env-vars NODE_ENV=production PORT=4000 JWT_SECRET=secretref:jwt "$@" -o none
  fi
}

DBPASS="$AUTH_DB_PASSWORD" deploy_service ssp-auth "ssp-auth-service:$TAG" \
  DB_HOST=ssp-db DB_PORT=5432 DB_SSL=false DB_USER=auth_service DB_PASSWORD=secretref:dbpass \
  AUTH_DB_NAME=auth_db "ADMIN_EMAIL=$ADMIN_EMAIL" "ADMIN_PASSWORD=$ADMIN_PASSWORD"
DBPASS="$TASK_DB_PASSWORD" deploy_service ssp-task "ssp-task-service:$TAG" \
  DB_HOST=ssp-db DB_PORT=5432 DB_SSL=false DB_USER=task_service DB_PASSWORD=secretref:dbpass TASK_DB_NAME=task_db
DBPASS="$QUIZ_DB_PASSWORD" deploy_service ssp-quiz "ssp-quiz-service:$TAG" \
  DB_HOST=ssp-db DB_PORT=5432 DB_SSL=false DB_USER=quiz_service DB_PASSWORD=secretref:dbpass QUIZ_DB_NAME=quiz_db
deploy_service ssp-progress "ssp-progress-service:$TAG" \
  TASK_SERVICE_URL=http://ssp-task QUIZ_SERVICE_URL=http://ssp-quiz
# Ollama runs on a developer's Mac, so on Azure the AI endpoints answer with an
# error while the service itself stays healthy.
deploy_service ssp-ai "ssp-ai-service:$TAG" \
  OLLAMA_URL=http://localhost:11434 OLLAMA_MODEL=qwen2.5:7b \
  TASK_SERVICE_URL=http://ssp-task QUIZ_SERVICE_URL=http://ssp-quiz

# ── Gateway (public) ─────────────────────────────────────────────────────────
if exists ssp-frontend; then
  echo "==> Update ssp-frontend"
  az containerapp update -n ssp-frontend -g "$RG" --image "$ACR_SERVER/ssp-gateway:$TAG" -o none
else
  echo "==> Create ssp-frontend"
  az containerapp create -n ssp-frontend -g "$RG" --environment "$CA_ENV" \
    --image "$ACR_SERVER/ssp-gateway:$TAG" "${REG[@]}" \
    --ingress external --target-port 80 --min-replicas 1 --max-replicas 2 \
    --cpu 0.25 --memory 0.5Gi -o none
fi

FQDN=$(az containerapp show -n ssp-frontend -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)
echo ""
echo " Frontend (gateway): https://$FQDN"
