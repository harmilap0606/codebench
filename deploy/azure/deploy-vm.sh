#!/usr/bin/env bash
set -euo pipefail

release_ref="${1:?Usage: deploy-vm.sh <commit-sha|main> <image-tag>}"
image_tag="${2:?Usage: deploy-vm.sh <commit-sha|main> <image-tag>}"
if [[ ! "$release_ref" =~ ^([0-9a-f]{40}|main)$ || ! "$image_tag" =~ ^([0-9a-f]{40}|main)$ ]]; then
  echo "Invalid release reference." >&2
  exit 2
fi

config=/etc/codebench/deploy.env
if [[ ! -r "$config" ]]; then
  echo "Missing $config; complete the one-time VM configuration first." >&2
  exit 1
fi
# This file contains deployment identifiers only, not credentials.
# shellcheck disable=SC1090
source "$config"

for name in CODEBENCH_REPOSITORY ACR_NAME ACR_LOGIN_SERVER KEYVAULT_NAME APP_DOMAIN; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing $name in $config." >&2
    exit 1
  fi
done
if [[ ! "$ACR_NAME" =~ ^[a-z0-9]{5,50}$ || ! "$ACR_LOGIN_SERVER" =~ ^[a-z0-9-]+\.azurecr\.io$ || ! "$KEYVAULT_NAME" =~ ^[A-Za-z0-9-]{3,24}$ || ! "$CODEBENCH_REPOSITORY" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ || ! "$APP_DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then
  echo "Invalid registry or repository configuration." >&2
  exit 2
fi

exec 9>/run/lock/codebench-deploy.lock
flock 9

if ! command -v az >/dev/null 2>&1; then
  curl -fsSL https://aka.ms/InstallAzureCLIDeb | bash
fi
az login --identity --output none
az acr login --name "$ACR_NAME" --output none

install -d -m 0700 /etc/codebench
secret_map=(
  "codebench-app-env:app.env"
  "codebench-execution-env:execution.env"
  "codebench-ai-env:ai.env"
  "codebench-mail-env:mail.env"
  "codebench-migrations-env:migrations.env"
  "codebench-judge0-conf:judge0.conf"
  "codebench-aiven-ca:aiven-ca.pem"
  "codebench-project-runner-ca:project-runner-ca.pem"
  "codebench-project-runner-cert:project-runner-cert.pem"
  "codebench-project-runner-key:project-runner-key.pem"
  "codebench-project-runner-env:project-runner.env"
)
for entry in "${secret_map[@]}"; do
  secret_name="${entry%%:*}"
  file_name="${entry#*:}"
  az keyvault secret download \
    --vault-name "$KEYVAULT_NAME" \
    --name "$secret_name" \
    --file "/etc/codebench/$file_name" \
    --encoding utf-8 \
    --overwrite \
    --output none
  if [[ "$file_name" == "aiven-ca.pem" ]]; then
    # Public CA trust material must be readable by the non-root app container.
    chmod 0644 "/etc/codebench/$file_name"
  else
    chmod 0600 "/etc/codebench/$file_name"
  fi
done
printf 'APP_DOMAIN=%s\n' "$APP_DOMAIN" > /etc/codebench/public.env
chmod 0600 /etc/codebench/public.env

for file in app.env execution.env ai.env mail.env migrations.env judge0.conf aiven-ca.pem project-runner-ca.pem project-runner-cert.pem project-runner-key.pem project-runner.env; do
  if [[ ! -s "/etc/codebench/$file" ]]; then
    echo "Missing or empty /etc/codebench/$file after Key Vault download." >&2
    exit 1
  fi
done

release_dir="/opt/codebench/releases/$release_ref"
mkdir -p "$release_dir"
raw_base="https://raw.githubusercontent.com/$CODEBENCH_REPOSITORY/$release_ref"
curl --fail --silent --show-error --location "$raw_base/compose.production.yaml" -o "$release_dir/compose.production.yaml"
curl --fail --silent --show-error --location "$raw_base/deploy/azure/Caddyfile" -o "$release_dir/Caddyfile"
curl --fail --silent --show-error --location "$raw_base/deploy/azure/project-runner.Caddyfile" -o "$release_dir/project-runner.Caddyfile"
curl --fail --silent --show-error --location "$raw_base/deploy/azure/setup-project-runner.sh" -o "$release_dir/setup-project-runner.sh"
curl --fail --silent --show-error --location "$raw_base/deploy/azure/deploy-latest.sh" -o "$release_dir/deploy-latest.sh"
curl --fail --silent --show-error --location "$raw_base/deploy/azure/codebench-deploy-latest.service" -o "$release_dir/codebench-deploy-latest.service"
chmod 0644 "$release_dir/compose.production.yaml" "$release_dir/Caddyfile" "$release_dir/project-runner.Caddyfile" "$release_dir/codebench-deploy-latest.service"
chmod 0755 "$release_dir/deploy-latest.sh" "$release_dir/setup-project-runner.sh"

cat > "$release_dir/release.env" <<EOF
ACR_LOGIN_SERVER=$ACR_LOGIN_SERVER
IMAGE_TAG=$image_tag
EOF
chmod 0644 "$release_dir/release.env"

compose() {
  docker compose --project-name codebench --project-directory "$release_dir" \
    --env-file "$release_dir/release.env" -f "$release_dir/compose.production.yaml" "$@"
}

compose config --quiet
compose pull
compose run --rm migrate status

if ! systemctl is-active --quiet codebench-project-runner.service; then
  "$release_dir/setup-project-runner.sh" "$release_ref"
fi

previous_release=""
if [[ -s /opt/codebench/current-release ]]; then
  previous_release="$(cat /opt/codebench/current-release)"
fi

if ! compose up -d --remove-orphans; then
  if [[ -n "$previous_release" && -f "$previous_release/compose.production.yaml" ]]; then
    docker compose --project-name codebench --project-directory "$previous_release" \
      --env-file "$previous_release/release.env" -f "$previous_release/compose.production.yaml" up -d
  fi
  exit 1
fi

web_id="$(compose ps -q web)"
healthy=false
for _ in $(seq 1 36); do
  if [[ -n "$web_id" ]]; then
    health="$(docker inspect --format '{{.State.Health.Status}}' "$web_id" 2>/dev/null || true)"
    if [[ "$health" == "healthy" ]]; then
      healthy=true
      break
    fi
  fi
  sleep 10
done

if [[ "$healthy" != true ]]; then
  echo "The new web container did not become healthy." >&2
  if [[ -n "$previous_release" && -f "$previous_release/compose.production.yaml" ]]; then
    docker compose --project-name codebench --project-directory "$previous_release" \
      --env-file "$previous_release/release.env" -f "$previous_release/compose.production.yaml" up -d
  fi
  exit 1
fi

printf '%s\n' "$release_dir" > /opt/codebench/current-release
chmod 0644 /opt/codebench/current-release
install -D -m 0755 "$release_dir/deploy-latest.sh" /usr/local/sbin/codebench-deploy-latest
install -D -m 0644 "$release_dir/codebench-deploy-latest.service" /etc/systemd/system/codebench-deploy-latest.service
systemctl daemon-reload
systemctl enable codebench-deploy-latest.service >/dev/null

echo "Deployment healthy at image tag $image_tag."
