# Qualify and enable the React/Vite project runtime

## Single-command deployment

From the active Ubuntu CodeBench repository root (the directory containing `package.json`, `compose.dev.yaml`, and `services/`), run:

```sh
chmod +x scripts/deploy-project-runtime.sh
./scripts/deploy-project-runtime.sh
```

The script checks the runner systemd service, system Docker/gVisor/cgroup setup, exact pinned image ID, and runner configuration. It then runs the grading and PTY checks through the running CodeBench web container. **Only after both pass** does it atomically add the exact digest and React profile to `.env.aiven.web`, preserve existing profile entries, recreate `web`, `validation-worker`, and `grading-worker`, and verify that all three services loaded the setting. The workers must be recreated too: validation and candidate grading run in separate processes and otherwise keep stale runtime settings. If qualification fails, the profile is not enabled. If activation or health verification fails, it restores the previous env file and recreates those services with the previous settings. It does not change the database, runner service, credentials, other profiles, or Judge0.

This qualifies/enables the host runtime. Use CodeBench's existing recruiter assessment and candidate invitation workflow for the full product check below.

The saved project and assessment workflow is deliberately fail-closed. A healthy `/healthz` response proves only that HTTPS reaches the runner. It does not prove that the pinned image can grade code or provide a candidate terminal, and it does not enable the app profile.

This qualification command exercises the runner over the app-to-runner HTTPS path. It runs a synthetic React/Vite hidden-grader case and creates an isolated PTY session with three workspace files, sends a shell command, checks its output, and requests cleanup. It does not access the database or any real assessment.

## 1. Confirm the pinned Ubuntu image

Run on Ubuntu with the system Docker daemon that the runner service uses:

```sh
sudo docker image inspect codebench-project-react:initial --format '{{.Id}}'
```

The output must exactly match `imageDigest` under `node24-react-vite-v1` in `/etc/codebench/project-runner.env` (`PROJECT_RUNNER_PROFILE_IMAGES`). If it differs, stop; rebuild/reconfigure the runner first. Do not copy a digest from an earlier run.

## 2. Run qualification through CodeBench's web container

From the CodeBench repository root, set `IMAGE_DIGEST` to the exact output above and run:

```sh
IMAGE_DIGEST='sha256:<exact-output-from-step-1>'
docker compose -f compose.dev.yaml -f compose.aiven.yaml exec \
  -e PROJECT_RUNTIME_IMAGE_DIGEST="$IMAGE_DIGEST" \
  web node scripts/project-runtime-qualification.mjs
```

The `web` container must already have `PROJECT_RUNNER_URL` and `PROJECT_RUNNER_TOKEN` from `.env.aiven.web`. The script never prints either secret. It must report all three `PASS` lines and `QUALIFIED profile=node24-react-vite-v1 image=sha256:...`. Any failure means **do not enable the profile**; keep the exact error and inspect runner/Caddy logs before retrying.

## 3. Enable only the qualified profile

After qualification passes, add/update these two settings in `.env.aiven.web`, using the exact digest printed by the qualification:

```dotenv
PROJECT_RUNTIME_IMAGE_DIGESTS={"node24-react-vite-v1":"sha256:<exact-qualified-image-id>"}
PROJECT_RUNTIME_VERIFIED_PROFILES=node24-react-vite-v1
```

If `PROJECT_RUNTIME_IMAGE_DIGESTS` already contains other entries, preserve them and add this one; do not enable other profiles without independently qualifying them. These settings are deployment controls. Recruiters and candidates do not set them.

Recreate the web service and both execution workers so every process loads the new environment:

```sh
docker compose -f compose.dev.yaml -f compose.aiven.yaml up -d --force-recreate web
docker compose -f compose.yaml up -d --force-recreate validation-worker grading-worker
```

## 4. Exercise the real product flow

1. In recruiter authoring, use a project draft whose runtime profile is **Node.js 24 / React + Vite**. Save the current revision.
2. Run **Validate** and wait for the project reference case to finish `PASSED`. Structural validation alone is not execution evidence.
3. Publish that exact validated revision and assign/invite a test candidate using the existing assessment flow.
4. As that candidate, start the attempt, edit at least two candidate-role files, save, start the terminal, and run a command. Confirm output appears in the browser terminal.
5. Submit the attempt and confirm the hidden-grader result is visible in the recruiter results workflow.

The project profile is inherited from the published assessment. User/account authorization remains CodeBench's existing recruiter membership and candidate invitation/attempt checks. A recruiter or candidate should not have to manually qualify or select a host runtime.

## What this does not qualify

- It does not prove the app's assessment validation database worker, publish transaction, invitations, attempt creation, result persistence, or browser UI. Those require step 4.
- It does not qualify Node/Express, Python, Java, or other profiles.
- It does not add an interactive browser preview. The terminal uses a PTY-backed shell; browser preview is a separate isolated-proxy feature.
