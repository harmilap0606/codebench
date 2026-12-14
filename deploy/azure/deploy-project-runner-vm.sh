#!/usr/bin/env bash
set -euo pipefail

mode="${1:?Usage: deploy-project-runner-vm.sh <install|qualify|enable> <commit-sha>}"
release_ref="${2:?Usage: deploy-project-runner-vm.sh <install|qualify|enable> <commit-sha>}"
if [[ ! "$mode" =~ ^(install|qualify|enable)$ || ! "$release_ref" =~ ^([0-9a-f]{40}|main)$ ]]; then
  echo "Invalid project-runner deployment request." >&2
  exit 2
fi

config=/etc/codebench/deploy.env
profile_id=node24-react-vite-v1
image_tag=codebench-project-react:initial
if [[ ! -r "$config" ]]; then
  echo "Missing $config; complete the one-time VM configuration first." >&2
  exit 1
fi
# shellcheck disable=SC1090
source "$config"
for name in CODEBENCH_REPOSITORY ACR_LOGIN_SERVER KEYVAULT_NAME; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing $name in $config." >&2
    exit 1
  fi
done
if [[ ! "$ACR_LOGIN_SERVER" =~ ^[a-z0-9-]+\.azurecr\.io$ || ! "$KEYVAULT_NAME" =~ ^[A-Za-z0-9-]{3,24}$ || ! "$CODEBENCH_REPOSITORY" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo "Invalid project-runner deployment configuration." >&2
  exit 2
fi

exec 9>/run/lock/codebench-deploy.lock
flock 9

if ! command -v az >/dev/null 2>&1; then
  echo "Azure CLI is required on the VM." >&2
  exit 1
fi
az login --identity --output none

install -d -m 0700 /etc/codebench
download_secret() {
  local secret_name="$1" file_name="$2" permission="$3"
  az keyvault secret download \
    --vault-name "$KEYVAULT_NAME" \
    --name "$secret_name" \
    --file "/etc/codebench/$file_name" \
    --encoding utf-8 \
    --overwrite \
    --output none
  chmod "$permission" "/etc/codebench/$file_name"
  if [[ ! -s "/etc/codebench/$file_name" ]]; then
    echo "Missing or empty Key Vault secret $secret_name." >&2
    exit 1
  fi
}

if [[ "$mode" == "install" ]]; then
  if systemctl is-active --quiet codebench-project-runner; then
    echo "Project runner is already active; refusing to replace it during a live run." >&2
    exit 1
  fi
  download_secret codebench-project-runner-env project-runner.env 0600
  download_secret codebench-project-runner-ca project-runner-ca.pem 0644
  download_secret codebench-project-runner-cert project-runner-cert.pem 0644
  download_secret codebench-project-runner-key project-runner-key.pem 0600
fi
download_secret codebench-project-runner-client-env project-runner-client.env 0600

activation_backup=""
activation_config_changed=false
activation_services_restarted=false
activation_complete=false
if [[ "$mode" == "enable" ]]; then
  if [[ ! -s /etc/codebench/execution.env ]]; then
    echo "Missing the current /etc/codebench/execution.env; deploy the CodeBench execution settings first." >&2
    exit 1
  fi
  activation_backup="$(mktemp /etc/codebench/execution.env.rollback.XXXXXX)"
  chmod 0600 "$activation_backup"
  cp --preserve=mode /etc/codebench/execution.env "$activation_backup"
  restore_execution_env() {
    local status=$?
    trap - EXIT
    if [[ "$activation_config_changed" == "true" && "$activation_complete" != "true" ]]; then
      if ! cp --preserve=mode "$activation_backup" /etc/codebench/execution.env; then
        echo "Activation rollback failed to restore execution.env." >&2
        status=1
      elif [[ "$activation_services_restarted" == "true" ]]; then
        if ! rollback_compose up -d --force-recreate --no-deps web validation-worker grading-worker; then
          echo "Activation rollback restored execution.env but failed to recreate services with the previous release." >&2
          status=1
        fi
      fi
    fi
    if [[ -n "$activation_backup" ]] && ! rm -f "$activation_backup"; then
      echo "Could not remove the temporary execution.env backup." >&2
      status=1
    fi
    exit "$status"
  }
  trap restore_execution_env EXIT
  activation_config_changed=true
  download_secret codebench-execution-env execution.env 0600
fi

if [[ ! -x /opt/codebench-node24-v24.23.0/bin/node ]] || [[ "$(/opt/codebench-node24-v24.23.0/bin/node --version)" != "v24.23.0" ]]; then
  echo "The pinned private Node.js 24.23.0 runtime is missing." >&2
  exit 1
fi
if [[ "$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')" != "172.17.0.1" ]]; then
  echo "Docker host-gateway changed; verify the runner bind address before deployment." >&2
  exit 1
fi
if [[ "$(docker network inspect codebench_app-backend --format '{{(index .IPAM.Config 0).Subnet}}')" != "172.18.0.0/16" ]]; then
  echo "The CodeBench app-backend subnet changed; update and review the private proxy ACL first." >&2
  exit 1
fi
docker_security="$(docker info --format '{{json .SecurityOptions}}')"
docker_runtimes="$(docker info --format '{{json .Runtimes}}')"
if [[ "$(docker info --format '{{.CgroupDriver}}')" != "systemd" \
  || "$(docker info --format '{{.CgroupVersion}}')" != "2" \
  || "$docker_security" == *name=rootless* \
  || "$docker_runtimes" != *'"runsc"'* ]]; then
  echo "System Docker is missing cgroup v2 or the registered runsc runtime." >&2
  exit 1
fi

node_bin=/opt/codebench-node24-v24.23.0/bin/node
image_digest="$("$node_bin" -e '
  const fs = require("node:fs");
  const profileId = process.argv[1];
  const line = fs.readFileSync("/etc/codebench/project-runner.env", "utf8").split(/\r?\n/).find((value) => value.startsWith("PROJECT_RUNNER_PROFILE_IMAGES="));
  const profiles = JSON.parse(line?.slice("PROJECT_RUNNER_PROFILE_IMAGES=".length) ?? "{}");
  process.stdout.write(profiles[profileId]?.imageDigest ?? "");
' "$profile_id")"
image_ref="$("$node_bin" -e '
  const fs = require("node:fs");
  const profileId = process.argv[1];
  const line = fs.readFileSync("/etc/codebench/project-runner.env", "utf8").split(/\r?\n/).find((value) => value.startsWith("PROJECT_RUNNER_PROFILE_IMAGES="));
  const profiles = JSON.parse(line?.slice("PROJECT_RUNNER_PROFILE_IMAGES=".length) ?? "{}");
  process.stdout.write(profiles[profileId]?.image ?? "");
' "$profile_id")"
image_mode="$("$node_bin" -e '
  const fs = require("node:fs");
  const profileId = process.argv[1];
  const line = fs.readFileSync("/etc/codebench/project-runner.env", "utf8").split(/\r?\n/).find((value) => value.startsWith("PROJECT_RUNNER_PROFILE_IMAGES="));
  const profiles = JSON.parse(line?.slice("PROJECT_RUNNER_PROFILE_IMAGES=".length) ?? "{}");
  process.stdout.write(profiles[profileId]?.imageMode ?? "");
' "$profile_id")"
if [[ ! "$image_digest" =~ ^sha256:[a-f0-9]{64}$ || "$image_ref" != "$image_tag" || "$image_mode" != "local-id" ]] \
  || [[ "$(docker image inspect "$image_tag" --format '{{.Id}}' 2>/dev/null || true)" != "$image_digest" ]]; then
  echo "The configured React profile does not match the preinstalled immutable image." >&2
  exit 1
fi

if [[ "$mode" == "enable" ]]; then
  python3 - "$image_digest" /etc/codebench/project-runner.env /etc/codebench/project-runner-client.env /etc/codebench/execution.env <<'PY'
import json, pathlib, sys

profile = "node24-react-vite-v1"
expected_url = "https://codebench-project-runner-proxy:8443"
image_digest, runner_path, client_path, app_path = sys.argv[1:]
runtime_keys = {
    "PROJECT_RUNNER_TOKEN",
    "PROJECT_RUNNER_URL",
    "PROJECT_RUNTIME_IMAGE_DIGESTS",
    "PROJECT_RUNTIME_VERIFIED_PROFILES",
}

def read_settings(path, keys):
    settings = {}
    for line in pathlib.Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if key in keys:
            if key in settings:
                raise SystemExit("Duplicate project-runtime settings; activation stopped.")
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            settings[key] = value
    return settings

def read_runtime_settings(path):
    settings = read_settings(path, runtime_keys)
    if not runtime_keys.issubset(settings):
        raise SystemExit("Project-runtime settings are incomplete; activation stopped.")
    try:
        digests = json.loads(settings["PROJECT_RUNTIME_IMAGE_DIGESTS"])
    except json.JSONDecodeError:
        raise SystemExit("Project-runtime image settings are invalid JSON; activation stopped.")
    verified = {entry.strip() for entry in settings["PROJECT_RUNTIME_VERIFIED_PROFILES"].split(",")}
    if not isinstance(digests, dict) or digests.get(profile) != image_digest or profile not in verified:
        raise SystemExit("The enabled React/Vite profile does not match the pinned qualified image.")
    if settings["PROJECT_RUNNER_URL"] != expected_url or len(settings["PROJECT_RUNNER_TOKEN"]) < 32:
        raise SystemExit("The private project-runner client settings are incomplete.")
    return settings

runner = read_settings(runner_path, {"PROJECT_RUNNER_TOKEN"})
client = read_runtime_settings(client_path)
app = read_runtime_settings(app_path)
if not runner.get("PROJECT_RUNNER_TOKEN") or not (
    runner["PROJECT_RUNNER_TOKEN"] == client["PROJECT_RUNNER_TOKEN"] == app["PROJECT_RUNNER_TOKEN"]
):
    raise SystemExit("Runner, qualification-client, and CodeBench app tokens do not match.")
print("PASS pinned profile, private endpoint, and matching client credentials are configured")
PY
fi

current_release=""
if [[ -s /opt/codebench/current-release ]]; then
  current_release="$(cat /opt/codebench/current-release)"
fi
if [[ -z "$current_release" || ! -r "$current_release/release.env" || ! -r "$current_release/compose.production.yaml" ]]; then
  echo "No current CodeBench release is recorded on the VM." >&2
  exit 1
fi
# This release file contains only validated image identifiers.
# shellcheck disable=SC1090
source "$current_release/release.env"
if [[ -z "${IMAGE_TAG:-}" || ! "$IMAGE_TAG" =~ ^([0-9a-f]{40}|main)$ ]]; then
  echo "The current CodeBench image tag is invalid." >&2
  exit 1
fi

deployment_dir="/opt/codebench/project-runner-deploy/$release_ref"
install -d -m 0755 "$deployment_dir"
raw_base="https://raw.githubusercontent.com/$CODEBENCH_REPOSITORY/$release_ref"
curl --fail --silent --show-error --location "$raw_base/compose.production.yaml" -o "$deployment_dir/compose.production.yaml"
curl --fail --silent --show-error --location "$raw_base/deploy/azure/project-runner.Caddyfile" -o "$deployment_dir/project-runner.Caddyfile"
cp "$current_release/release.env" "$deployment_dir/release.env"
chmod 0644 "$deployment_dir/compose.production.yaml" "$deployment_dir/project-runner.Caddyfile" "$deployment_dir/release.env"

compose() {
  docker compose --project-name codebench --project-directory "$deployment_dir" \
    --env-file "$deployment_dir/release.env" -f "$deployment_dir/compose.production.yaml" "$@"
}
rollback_compose() {
  docker compose --project-name codebench --project-directory "$current_release" \
    --env-file "$current_release/release.env" -f "$current_release/compose.production.yaml" "$@"
}
compose config --quiet

if [[ "$mode" == "install" ]]; then
  archive="$(mktemp)"
  source_dir="$(mktemp -d)"
  trap 'rm -f "$archive"; rm -rf "$source_dir"' EXIT
  curl --fail --silent --show-error --location \
    "https://github.com/$CODEBENCH_REPOSITORY/archive/$release_ref.tar.gz" -o "$archive"
  tar -xzf "$archive" -C "$source_dir"
  repo_dir="$(find "$source_dir" -mindepth 1 -maxdepth 1 -type d -print -quit)"
  if [[ -z "$repo_dir" || ! -d "$repo_dir/services/project-runner/src" ]]; then
    echo "The requested release does not contain the project-runner source." >&2
    exit 1
  fi

  if ! getent group docker >/dev/null; then
    echo "The system Docker group is missing." >&2
    exit 1
  fi
  if ! id codebench-runner >/dev/null 2>&1; then
    useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin codebench-runner
  fi
  install -d -o root -g root -m 0755 /opt/codebench-project-runner/src
  cp -a "$repo_dir/services/project-runner/src/." /opt/codebench-project-runner/src/
  chown -R root:root /opt/codebench-project-runner
  find /opt/codebench-project-runner -type d -exec chmod 0755 {} +
  find /opt/codebench-project-runner -type f -exec chmod 0644 {} +
  install -d -o codebench-runner -g codebench-runner -m 0700 /var/lib/codebench-project-runner
  install -D -m 0644 "$repo_dir/services/project-runner/deploy/codebench-project-runner.service" \
    /etc/systemd/system/codebench-project-runner.service
  systemctl daemon-reload
  systemctl enable --now codebench-project-runner

  ready=false
  for _ in $(seq 1 30); do
    if curl --fail --silent http://172.17.0.1:8080/healthz >/dev/null; then
      ready=true
      break
    fi
    sleep 2
  done
  if [[ "$ready" != true ]]; then
    echo "Project runner did not become healthy on the private host-gateway address." >&2
    exit 1
  fi
else
  if ! systemctl is-active --quiet codebench-project-runner || ! curl --fail --silent http://172.17.0.1:8080/healthz >/dev/null; then
    echo "The existing project-runner service is unavailable; refusing to qualify it." >&2
    exit 1
  fi
fi

if [[ "$mode" != "enable" ]]; then
  compose pull project-runner-proxy
  compose up -d --force-recreate --no-deps project-runner-proxy
  proxy_id="$(compose ps -q project-runner-proxy)"
  proxy_healthy=false
  for _ in $(seq 1 30); do
    if [[ -n "$proxy_id" && "$(docker inspect --format '{{.State.Health.Status}}' "$proxy_id" 2>/dev/null || true)" == "healthy" ]]; then
      proxy_healthy=true
      break
    fi
    sleep 2
  done
  if [[ "$proxy_healthy" != true ]]; then
    echo "The private project-runner HTTPS proxy did not become healthy." >&2
    exit 1
  fi

  backend_network=codebench_app-backend
  app_image="$ACR_LOGIN_SERVER/codebench:$IMAGE_TAG"
  if ! docker image inspect "$app_image" >/dev/null 2>&1; then
    echo "The current CodeBench image is not present locally for synthetic qualification." >&2
    exit 1
  fi
  docker run --rm --network "$backend_network" \
    --env-file /etc/codebench/project-runner-client.env \
    --env NODE_EXTRA_CA_CERTS=/run/secrets/project-runner-ca.pem \
    --env "PROJECT_RUNTIME_IMAGE_DIGEST=$image_digest" \
    --volume /etc/codebench/project-runner-ca.pem:/run/secrets/project-runner-ca.pem:ro \
    "$app_image" node scripts/project-runtime-qualification.mjs

  if [[ "$mode" == "install" ]]; then
    echo "Runner service and synthetic qualification passed; application workers remain unchanged."
  else
    echo "Repeated synthetic qualification passed; application workers remain unchanged."
  fi
  echo "After recording the verified profile in Key Vault, invoke this script with enable to refresh execution.env and restart web, validation-worker, and grading-worker."
  exit 0
fi

proxy_id="$(compose ps -q project-runner-proxy)"
if ! systemctl is-active --quiet codebench-project-runner \
  || ! curl --fail --silent http://172.17.0.1:8080/healthz >/dev/null \
  || [[ -z "$proxy_id" || "$(docker inspect --format '{{.State.Health.Status}}' "$proxy_id" 2>/dev/null || true)" != "healthy" ]]; then
  echo "The runner service or private TLS endpoint is unavailable; refusing to restart application workers." >&2
  exit 1
fi

app_image="$ACR_LOGIN_SERVER/codebench:$IMAGE_TAG"
if ! docker image inspect "$app_image" >/dev/null 2>&1; then
  echo "The current CodeBench image is not present locally for synthetic qualification." >&2
  exit 1
fi
docker run --rm --network codebench_app-backend \
  --env-file /etc/codebench/project-runner-client.env \
  --env NODE_EXTRA_CA_CERTS=/run/secrets/project-runner-ca.pem \
  --env "PROJECT_RUNTIME_IMAGE_DIGEST=$image_digest" \
  --volume /etc/codebench/project-runner-ca.pem:/run/secrets/project-runner-ca.pem:ro \
  "$app_image" node scripts/project-runtime-qualification.mjs

active_job_counts() {
  local web_id
  web_id="$(compose ps -q web)"
  if [[ -z "$web_id" ]]; then
    echo "CodeBench web is unavailable; cannot safely drain execution jobs." >&2
    return 1
  fi
  docker exec "$web_id" node --input-type=module -e '
    import { PrismaClient } from "@prisma/client";
    const db = new PrismaClient();
    try {
      const [validations, grades] = await Promise.all([
        db.assessmentValidation.count({ where: { state: { in: ["QUEUED", "RUNNING"] } } }),
        db.gradeJob.count({ where: { state: { in: ["QUEUED", "RUNNING"] } } }),
      ]);
      process.stdout.write(`${validations} ${grades}`);
    } finally {
      await db.$disconnect();
    }
  '
}

drained=false
for _ in $(seq 1 60); do
  counts="$(active_job_counts)"
  read -r active_validations active_grades <<< "$counts"
  if [[ "$active_validations" == "0" && "$active_grades" == "0" ]]; then
    drained=true
    break
  fi
  echo "Waiting for $active_validations queued/running validation(s) and $active_grades queued/running grading job(s) to drain."
  sleep 10
done
if [[ "$drained" != true ]]; then
  echo "Execution jobs did not drain within 10 minutes; no application service was restarted." >&2
  exit 1
fi

activation_services_restarted=true
compose up -d --force-recreate --no-deps web validation-worker grading-worker
for service in web validation-worker grading-worker; do
  container_id="$(compose ps -q "$service")"
  healthy=false
  for _ in $(seq 1 36); do
    if [[ -n "$container_id" && "$(docker inspect --format '{{.State.Health.Status}}' "$container_id" 2>/dev/null || true)" == "healthy" ]]; then
      healthy=true
      break
    fi
    sleep 5
  done
  if [[ "$healthy" != true ]]; then
    echo "The $service container did not become healthy after runner enablement." >&2
    exit 1
  fi
done

for service in web validation-worker grading-worker; do
  container_id="$(compose ps -q "$service")"
  docker exec --env "PROJECT_RUNTIME_IMAGE_DIGEST=$image_digest" "$container_id" node -e '
    const fs = require("node:fs");
    const digests = JSON.parse(process.env.PROJECT_RUNTIME_IMAGE_DIGESTS ?? "{}");
    const caPath = "/run/secrets/project-runner-ca.pem";
    const ready = process.env.NODE_EXTRA_CA_CERTS === caPath
      && fs.existsSync(caPath)
      && process.env.PROJECT_RUNNER_URL === "https://codebench-project-runner-proxy:8443"
      && (process.env.PROJECT_RUNNER_TOKEN ?? "").length >= 32
      && digests["node24-react-vite-v1"] === process.env.PROJECT_RUNTIME_IMAGE_DIGEST
      && (process.env.PROJECT_RUNTIME_VERIFIED_PROFILES ?? "").split(",").map(value => value.trim()).includes("node24-react-vite-v1");
    if (!ready) process.exit(1);
    console.log("Project-runner client settings verified.");
  '
done

compose exec -T -e "PROJECT_RUNTIME_IMAGE_DIGEST=$image_digest" web node scripts/project-runtime-qualification.mjs
activation_complete=true
echo "Project-runner runtime enabled for web, validation-worker, and grading-worker. Grading jobs drained before restart; Judge0 containers and configuration were not changed."
