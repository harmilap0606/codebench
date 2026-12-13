#!/usr/bin/env bash
set -Eeuo pipefail

readonly release_ref="${1:?Usage: setup-project-runner.sh <commit-sha>}"
readonly source_root="/opt/codebench-project-runner"
readonly runner_env="/etc/codebench/project-runner.env"
readonly profile_id="node24-react-vite-v1"
readonly image_tag="codebench-project-react:initial"

if [[ ! "$release_ref" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Invalid release reference." >&2
  exit 2
fi
if [[ ! -s "$runner_env" ]]; then
  echo "Missing $runner_env; deploy the project runner secrets first." >&2
  exit 1
fi

if ! id codebench-runner >/dev/null 2>&1; then
  useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin codebench-runner
fi
usermod -aG docker codebench-runner
install -d -o codebench-runner -g codebench-runner -m 0700 /var/lib/codebench-project-runner

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl --fail --silent --show-error --location \
  "https://github.com/harmilap0606/codebench/archive/$release_ref.tar.gz" \
  -o "$tmp/source.tar.gz"
tar -xzf "$tmp/source.tar.gz" -C "$tmp"
install -d -m 0755 "$source_root"
cp -a "$tmp/codebench-$release_ref/services/project-runner/." "$source_root/"

docker build --pull=false -f "$source_root/Dockerfile.react" -t "$image_tag" "$source_root"
image_id="$(docker image inspect "$image_tag" --format '{{.Id}}')"
if [[ ! "$image_id" =~ ^sha256:[a-f0-9]{64}$ ]]; then
  echo "Could not determine the project runner image ID." >&2
  exit 1
fi

python3 - "$runner_env" "$profile_id" "$image_tag" "$image_id" <<'PY'
import json, pathlib, sys

path, profile, tag, image_id = map(str, sys.argv[1:])
values = {}
for line in pathlib.Path(path).read_text(encoding="utf-8").splitlines():
    if line.startswith("PROJECT_RUNNER_PROFILE_IMAGES="):
        raw = line.split("=", 1)[1].strip()
        values = json.loads(raw)
        break
if not isinstance(values, dict):
    raise SystemExit("PROJECT_RUNNER_PROFILE_IMAGES must be a JSON object.")
entry = values.get(profile)
if not isinstance(entry, dict) or entry.get("imageMode") != "local-id" or entry.get("image") != tag or entry.get("imageDigest") != image_id:
    raise SystemExit("The runner secret does not match the built image ID.")
PY

install -D -m 0644 "$source_root/deploy/codebench-project-runner.service" \
  /etc/systemd/system/codebench-project-runner.service
systemctl daemon-reload
systemctl enable --now codebench-project-runner.service

for _ in $(seq 1 30); do
  if systemctl is-active --quiet codebench-project-runner.service; then
    echo "PROJECT_RUNNER_IMAGE_ID=$image_id"
    exit 0
  fi
  sleep 1
done

echo "Project runner service failed to become active." >&2
exit 1
