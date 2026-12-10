#!/usr/bin/env bash
set -euo pipefail

config=/etc/codebench/deploy.env
if [[ ! -r "$config" ]]; then
  echo "Missing $config; cannot deploy the latest release." >&2
  exit 1
fi
# This file contains deployment identifiers only, not credentials.
# shellcheck disable=SC1090
source "$config"

for name in CODEBENCH_REPOSITORY ACR_NAME; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing $name in $config." >&2
    exit 1
  fi
done

if ! command -v az >/dev/null 2>&1; then
  curl -fsSL https://aka.ms/InstallAzureCLIDeb | bash
fi
az login --identity --output none
az acr login --name "$ACR_NAME" --output none

release_ref=""
while IFS= read -r tag; do
  if [[ "$tag" =~ ^[0-9a-f]{40}$ ]]; then
    release_ref="$tag"
    break
  fi
done < <(az acr repository show-tags \
  --name "$ACR_NAME" \
  --repository codebench-release \
  --orderby time_desc \
  --output tsv)

if [[ -z "$release_ref" ]]; then
  echo "No complete CodeBench release marker exists in ACR." >&2
  exit 1
fi

install -d -m 0700 /run/codebench
curl --fail --silent --show-error --location \
  "https://raw.githubusercontent.com/$CODEBENCH_REPOSITORY/$release_ref/deploy/azure/deploy-vm.sh" \
  -o /run/codebench/deploy-vm.sh
chmod 0700 /run/codebench/deploy-vm.sh
exec /run/codebench/deploy-vm.sh "$release_ref" "$release_ref"
