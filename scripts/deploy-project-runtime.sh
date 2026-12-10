#!/usr/bin/env bash
set -Eeuo pipefail

# Qualifies the deployed React/Vite runner through the web container, then enables
# the pinned runtime in every service that executes or validates project code.
readonly PROFILE_ID="node24-react-vite-v1"
readonly IMAGE_TAG="codebench-project-react:initial"
readonly RUNNER_ENV="/etc/codebench/project-runner.env"
readonly APP_ENV=".env.aiven.web"
readonly COMPOSE=(docker compose -f compose.dev.yaml -f compose.aiven.yaml)
readonly WORKER_COMPOSE=(docker compose -f compose.worker.yaml -f compose.worker.aiven.yaml)

for file in compose.dev.yaml compose.aiven.yaml compose.worker.yaml compose.worker.aiven.yaml compose.yaml package.json scripts/project-runtime-qualification.mjs "$APP_ENV"; do
  [[ -f "$file" ]] || { echo "STOP: run this from the active CodeBench repository root; missing $file" >&2; exit 2; }
done
sudo test -r "$RUNNER_ENV" || { echo "STOP: runner configuration is not readable at $RUNNER_ENV" >&2; exit 2; }
command -v docker >/dev/null || { echo "STOP: Docker CLI is unavailable." >&2; exit 2; }
command -v python3 >/dev/null || { echo "STOP: python3 is required for safe env-file updates." >&2; exit 2; }

if [[ "$(sudo systemctl is-active codebench-project-runner.service)" != "active" ]]; then
  echo "STOP: codebench-project-runner.service is not active." >&2
  exit 2
fi

RUNTIMES="$(sudo docker info --format '{{json .Runtimes}}')"
SECURITY="$(sudo docker info --format '{{json .SecurityOptions}}')"
CGROUP_DRIVER="$(sudo docker info --format '{{.CgroupDriver}}')"
CGROUP_VERSION="$(sudo docker info --format '{{.CgroupVersion}}')"
python3 - "$RUNTIMES" "$SECURITY" "$CGROUP_DRIVER" "$CGROUP_VERSION" <<'PY'
import json, sys
try:
    runtimes, security = json.loads(sys.argv[1]), json.loads(sys.argv[2])
except Exception:
    raise SystemExit("STOP: system Docker returned invalid runtime/security information.")
if "runsc" not in runtimes:
    raise SystemExit("STOP: system Docker does not list the gVisor runsc runtime.")
if sys.argv[3] != "systemd" or sys.argv[4] != "2":
    raise SystemExit("STOP: expected system Docker with systemd cgroups and cgroup v2.")
if any(isinstance(item, str) and item.lower() == "name=rootless" for item in security):
    raise SystemExit("STOP: runner must use the verified system Docker daemon, not rootless Docker.")
PY

IMAGE_ID="$(sudo docker image inspect "$IMAGE_TAG" --format '{{.Id}}')"
[[ "$IMAGE_ID" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "STOP: could not read the exact runner image ID." >&2; exit 2; }

# Require the runner service's pin and the system Docker image ID to match exactly.
sudo python3 - "$RUNNER_ENV" "$PROFILE_ID" "$IMAGE_TAG" "$IMAGE_ID" <<'PY'
import json, pathlib, shlex, sys
path, profile, tag, image_id = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
values = []
for line in path.read_text(encoding="utf-8").splitlines():
    if line.startswith("PROJECT_RUNNER_PROFILE_IMAGES="):
        raw = line.split("=", 1)[1].strip()
        if len(raw) >= 2 and raw[0] == raw[-1] and raw[0] in "\"'":
            parsed = shlex.split(raw)
            if len(parsed) != 1: raise SystemExit("STOP: runner profile configuration is malformed.")
            raw = parsed[0]
        try: values.append(json.loads(raw))
        except Exception: raise SystemExit("STOP: runner profile image mapping is not valid JSON.")
if len(values) != 1: raise SystemExit("STOP: expected exactly one PROJECT_RUNNER_PROFILE_IMAGES setting.")
entry = values[0].get(profile) if isinstance(values[0], dict) else None
if not isinstance(entry, dict) or entry.get("imageMode") != "local-id" or entry.get("image") != tag or entry.get("imageDigest") != image_id:
    raise SystemExit("STOP: runner profile mapping, local image tag, and system Docker image ID do not match exactly.")
print("PASS runner service pin matches the system Docker image ID")
PY

# Confirm the running web container has credentials without displaying them.
"${COMPOSE[@]}" exec -T web node -e 'if(!process.env.PROJECT_RUNNER_URL || (process.env.PROJECT_RUNNER_TOKEN||"").length < 32) process.exit(1); console.log("PASS CodeBench web has runner endpoint and token configured")'

echo "Running synthetic grading and PTY qualification against $PROFILE_ID ..."
"${COMPOSE[@]}" exec -T -e "PROJECT_RUNTIME_IMAGE_DIGEST=$IMAGE_ID" web node scripts/project-runtime-qualification.mjs

# Back up the secret-bearing app env only in a private temporary file. Roll back
# the exact prior file if restart or health verification fails.
BACKUP="$(mktemp "${APP_ENV}.runtime-backup.XXXXXX")"
chmod 600 "$BACKUP"
cp --preserve=mode "$APP_ENV" "$BACKUP"
CHANGED=0
SUCCESS=0
rollback() {
  status=$?
  if [[ "$SUCCESS" != "1" && "$CHANGED" == "1" && -f "$BACKUP" ]]; then
    echo "Activation did not complete; restoring the previous app environment." >&2
    cp --preserve=mode "$BACKUP" "$APP_ENV"
    "${COMPOSE[@]}" up -d --force-recreate web >/dev/null 2>&1 || true
    "${WORKER_COMPOSE[@]}" up -d --force-recreate validation-worker grading-worker >/dev/null 2>&1 || true
  fi
  rm -f "$BACKUP"
  exit "$status"
}
trap rollback EXIT

CHANGED=1
python3 - "$APP_ENV" "$PROFILE_ID" "$IMAGE_ID" <<'PY'
import json, os, pathlib, stat, sys, tempfile
path, profile, image_id = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
lines = path.read_text(encoding="utf-8").splitlines()
keys = ("PROJECT_RUNTIME_IMAGE_DIGESTS", "PROJECT_RUNTIME_VERIFIED_PROFILES")
found = {key: [] for key in keys}
for index, line in enumerate(lines):
    stripped = line.strip()
    if stripped and not stripped.startswith("#") and "=" in stripped:
        key = stripped.split("=", 1)[0].strip()
        if key in found: found[key].append(index)
if any(len(found[key]) > 1 for key in keys):
    raise SystemExit("STOP: duplicate project-runtime settings in .env.aiven.web; resolve duplicates manually.")

def current_value(key):
    if not found[key]: return ""
    raw = lines[found[key][0]].strip().split("=", 1)[1].strip()
    if len(raw) >= 2 and raw[0] == raw[-1] and raw[0] in "\"'":
        raw = raw[1:-1]
    return raw

raw_images = current_value(keys[0])
try: images = json.loads(raw_images) if raw_images else {}
except Exception: raise SystemExit("STOP: existing PROJECT_RUNTIME_IMAGE_DIGESTS is invalid JSON; no file changed.")
if not isinstance(images, dict): raise SystemExit("STOP: PROJECT_RUNTIME_IMAGE_DIGESTS must be a JSON object.")
images[profile] = image_id
raw_profiles = current_value(keys[1])
profiles = [item.strip() for item in raw_profiles.split(",") if item.strip()]
if profile not in profiles: profiles.append(profile)
updates = {
    keys[0]: f"{keys[0]}={json.dumps(images, separators=(',', ':'))}",
    keys[1]: f"{keys[1]}={','.join(profiles)}",
}
for key in keys:
    if found[key]: lines[found[key][0]] = updates[key]
    else: lines.append(updates[key])
new_text = "\n".join(lines) + "\n"
mode = stat.S_IMODE(path.stat().st_mode)
fd, temp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=str(path.parent))
try:
    os.fchmod(fd, mode)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
        stream.write(new_text)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temp_name, path)
except Exception:
    try: os.unlink(temp_name)
    except FileNotFoundError: pass
    raise
print("App env updated atomically; existing profile entries preserved.")
PY

"${COMPOSE[@]}" up -d --force-recreate web
"${WORKER_COMPOSE[@]}" up -d --force-recreate validation-worker grading-worker
"${COMPOSE[@]}" exec -T web node -e 'const id="node24-react-vite-v1", digest=JSON.parse(process.env.PROJECT_RUNTIME_IMAGE_DIGESTS||"{}")[id], enabled=(process.env.PROJECT_RUNTIME_VERIFIED_PROFILES||"").split(",").map(s=>s.trim()).includes(id); if(!enabled || !/^sha256:[a-f0-9]{64}$/.test(digest||"")) process.exit(1); console.log("PASS React/Vite profile activation settings loaded by web")'
for service in validation-worker grading-worker; do
  echo "Checking runtime settings in $service ..."
  "${WORKER_COMPOSE[@]}" exec -T "$service" node -e 'const id="node24-react-vite-v1", digest=JSON.parse(process.env.PROJECT_RUNTIME_IMAGE_DIGESTS||"{}")[id], enabled=(process.env.PROJECT_RUNTIME_VERIFIED_PROFILES||"").split(",").map(s=>s.trim()).includes(id); if(!enabled || !/^sha256:[a-f0-9]{64}$/.test(digest||"")) process.exit(1); console.log("PASS project runtime settings loaded by worker")'
done

healthy=0
for _ in $(seq 1 30); do
  if "${COMPOSE[@]}" exec -T web node -e 'fetch("http://127.0.0.1:3000/").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' >/dev/null 2>&1; then healthy=1; break; fi
  sleep 2
done
[[ "$healthy" == "1" ]] || { echo "STOP: web did not become healthy; deployment will roll back the env change." >&2; exit 1; }

SUCCESS=1
echo "RUNTIME_PROFILE_ENABLED=$PROFILE_ID"
echo "The deployment gate is enabled in web, validation-worker, and grading-worker. Run recruiter validation and publish, then test candidate assignment, multi-file editing, terminal, submission, and recruiter results in the product UI."
