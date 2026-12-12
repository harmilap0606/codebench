# Isolated project runner

This service is the execution boundary for candidate terminal sessions, multi-file project grading, and recruiter reference validation. It is separate from the Next.js web process. Grading accepts the versioned JSON request in `lib/project-assessments/runner-contract.ts`; interactive terminal sessions use a separate bounded request and event protocol in `src/terminal.mjs`. Test code is never executed beside candidate code. Grading payloads are AES-256-GCM encrypted at rest, idempotent by the assessment worker's request UUID, and deleted from storage when a terminal result is written.

## Execution model

1. The existing CodeBench validation/grading worker loads the immutable project revision or candidate submission and sends candidate/reference files and private grader files over the internal runner API.
2. The runner validates file paths, individual and aggregate sizes, SHA-256 file hashes, canonical bundle digests, profile identity, and a JSON grader schema. It stores the payload encrypted and returns a stable receipt.
3. One runner worker processes one job at a time. Each private case starts a fresh container from an exact image digest. Candidate code receives one case's inputs only. Expected values and other cases remain in the trusted runner process. The case output is compared outside the container.
4. Sandboxes use the Ubuntu system Docker daemon plus gVisor (`runsc`), no network, read-only root and source mounts, a non-root UID, dropped capabilities, no-new-privileges, PID/memory/CPU/file limits, a short wall timeout, and no Docker socket inside the sandbox. The runner service is the only application component allowed to access the Docker socket. Do not add candidate-controlled install/build/run/test commands to grading.
5. The result API reveals only per-grader-file pass/fail, elapsed time, and a bounded error code. Existing CodeBench workers persist scores and validation outcomes into the existing project-result/validation tables.

The JSON adapters support fixed function calls for Python and Node, Java method calls, single-process Node HTTP request cases, and a fixed Playwright browser interaction/assertion DSL for React. HTTP expected responses are withheld from the sandbox. Browser assertions run in the trusted evaluator process and only the interaction is applied to the candidate page. Do not accept arbitrary grader scripts or shell commands.

## Candidate live terminal

The candidate terminal is a separate, short-lived shell session. CodeBench creates it only for the authenticated owner of an active attempt and a saved project revision. The request contains only candidate and visible-test files; private grader, reference, recruiter runtime, environment, and database files are never selected or sent. The runner starts `/bin/sh` under util-linux `script`, which gives the shell a real pseudo-terminal (PTY); xterm renders its ANSI output and forwards keyboard input through authenticated server-side endpoints. The current PTY size is fixed at 80 columns by 24 rows; terminal resize negotiation is not implemented. Candidate input is bounded; the shell session expires after 10 minutes, output is capped at 2 MiB, and at most four terminal containers run at once.

Each session uses the configured immutable profile image with the Ubuntu system Docker daemon and gVisor, no network, a read-only container root, a writable temporary workspace, a non-root UID, dropped capabilities, no-new-privileges, and CPU/memory/process/file limits. The React/Vite image includes the pinned Vitest and Testing Library dependencies used by candidate `vite.config.js` and tests. The workspace is removed when the shell exits or is stopped. Browser clients never receive the runner bearer token or connect directly to the runner. The terminal must be reachable only through the authenticated CodeBench API and the runner's private HTTPS endpoint.

The terminal is a shell inside the sandbox, not a shell on the Ubuntu host. It supports interactive TTY programs, but does not expose a web preview port or resize the PTY when the browser terminal is resized. Candidate dependency installation that requires Internet access is unavailable; profile images must contain approved dependencies needed for the assessment. Keep the runtime profile disabled until the host smoke checks below prove that the deployed image digest, runsc runtime, network isolation, resource limits, PTY behavior, and cleanup work together.

## Build pinned runtime images

Build on the Ubuntu host that runs the system Docker daemon; the React image installs Chromium dependencies and is large. Use one image per profile, inspect the final image digest, and deploy using `repository@sha256:...` (never a mutable tag). Review image build output and refresh the configured digest only after a controlled runtime verification.

```sh
cd services/project-runner
docker build -f Dockerfile.node-http -t codebench-runner-node-http:1 .
docker build -f Dockerfile.node-function -t codebench-runner-node-function:1 .
docker build -f Dockerfile.react -t codebench-runner-react:1 .
docker build -f Dockerfile.python -t codebench-runner-python:1 .
docker build -f Dockerfile.java -t codebench-runner-java:1 .
docker image inspect --format '{{index .RepoDigests 0}}' codebench-runner-node-http:1
```

The local image's repository digest is the value to pin, for example `registry.example/codebench-runner-python@sha256:<digest>`. Push it to a private registry accessible to the runner host and pull it before running the service. The runner uses `--pull=never` so execution does not perform registry/network access.

Configure `PROJECT_RUNNER_PROFILE_IMAGES` as JSON, with the profile ID matching an image plus its exact digest:

```json
{
  "node20-express5-v1": {"image":"registry.example/runner-node-http@sha256:<64-hex>","imageDigest":"sha256:<64-hex>","imageMode":"registry-digest"},
  "node20-function-v1": {"image":"registry.example/runner-node-function@sha256:<64-hex>","imageDigest":"sha256:<64-hex>","imageMode":"registry-digest"},
  "node24-react-vite-v1": {"image":"registry.example/runner-react@sha256:<64-hex>","imageDigest":"sha256:<64-hex>","imageMode":"registry-digest"},
  "python312-package-v1": {"image":"registry.example/runner-python@sha256:<64-hex>","imageDigest":"sha256:<64-hex>","imageMode":"registry-digest"},
  "java21-maven-v1": {"image":"registry.example/runner-java@sha256:<64-hex>","imageDigest":"sha256:<64-hex>","imageMode":"registry-digest"}
}
```

Registry references must contain the same manifest digest after `@` and in `imageDigest`. A local image pin uses a stable local tag plus its full image ID; the runner checks that tag still resolves to that exact ID before every execution. Configure the matching digest and verified profile ID in CodeBench's server environment (`PROJECT_RUNTIME_IMAGE_DIGESTS`, `PROJECT_RUNTIME_VERIFIED_PROFILES`) only after each runtime has been tested on the deployment host. Keep profiles authoring-only until then.

### Single-host image pinning (no registry required)

For this one-Ubuntu-host deployment, build the first runtime image locally with system Docker and pin its immutable image ID alongside a local tag. Docker image IDs are content-addressable and differ from registry manifest digests; the runner resolves the tag, verifies its image ID, and always executes with `--pull=never`. If that tag ever points to a different image, execution fails closed. This avoids needing a registry while keeping the runner pinned to the exact image it tested. For a multi-host runner pool, publish to a private registry and use the repository manifest digest instead.

Start with the React/Vite profile because it matches the front-end candidate workflow:

```sh
cd /opt/codebench-project-runner
sudo docker build -f Dockerfile.react -t codebench-project-react:initial .
sudo docker image inspect codebench-project-react:initial --format '{{.Id}}'
```

Use the returned `sha256:<64-hex>` value as `imageDigest` in `PROJECT_RUNNER_PROFILE_IMAGES`, with `imageMode` set to `local-id` and `image` set to `codebench-project-react:initial`. Use the same ID as the value for `node24-react-vite-v1` in CodeBench's `PROJECT_RUNTIME_IMAGE_DIGESTS`. Do not add the profile to `PROJECT_RUNTIME_VERIFIED_PROFILES` until the candidate terminal, browser grading cases, timeout, and cleanup all pass on this host. See [Docker image IDs](https://docs.docker.com/reference/api/engine/version/v1.57/schemas/ImageInspect/) and [registry image digests](https://docs.docker.com/engine/containers/run/#image-digests).

## Linux host prerequisites and service install

- Ubuntu host running CodeBench and Judge0, with Aiven PostgreSQL remote; a private Node.js 24.x runtime for this service; system Docker using the `systemd` cgroup driver and cgroup v2; gVisor `runsc` installed and registered as a Docker runtime; private HTTPS connectivity from CodeBench to this API.
- This deployment deliberately uses the system Docker daemon because gVisor failed to set up resource cgroups through rootless Docker on the current Ubuntu host. Keep the existing rootless daemon installed if other tasks need it, but never point this runner at its socket.
- The runner runs as the dedicated `codebench-runner` service account with the `docker` supplementary group. Access to `/var/run/docker.sock` is effectively host-administrator access; do not add CodeBench web, Judge0, or candidate processes to that group. Keep the runner API private and apply host updates and monitoring.
- The unit pins `DOCKER_HOST=unix:///var/run/docker.sock` and `DOCKER_CONTEXT=default`; it does not inherit a rootless Docker context. The code checks for system Docker, cgroup v2, and the `runsc` runtime before grading or starting a candidate terminal, and fails closed if the wrong daemon is selected.
- The runner package requires Node.js 24.x. Install it privately at `/opt/codebench-node24-v24.23.0`; the systemd unit invokes that exact binary so the existing system Node.js used by CodeBench or Judge0 is not changed. Do not replace `/usr/bin/node`, update the system-wide Node.js alternative, or rely on an interactive shell's NVM installation. Install the official Node.js 24.23.0 Linux x64 archive and verify its published SHA-256 before extraction:

  ```sh
  cd /tmp
  curl -fLO https://nodejs.org/dist/v24.23.0/node-v24.23.0-linux-x64.tar.xz
  echo '2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369  node-v24.23.0-linux-x64.tar.xz' | sha256sum -c -
  sudo install -d -o root -g root -m 0755 /opt/codebench-node24-v24.23.0
  sudo tar -xJf node-v24.23.0-linux-x64.tar.xz -C /opt/codebench-node24-v24.23.0 --strip-components=1
  /opt/codebench-node24-v24.23.0/bin/node --version
  ```

  The final command must print `v24.23.0`. The service unit uses this private path. The archive and checksum are published by the [official Node.js v24.23.0 release](https://nodejs.org/en/blog/release/v24.23.0).
- Follow gVisor's [Docker quick start](https://gvisor.dev/docs/user_guide/quick_start/docker/) and review its [production guide](https://gvisor.dev/docs/user_guide/production/) before enabling execution. The system Docker daemon and runner service must use the same installed `runsc` runtime and exact image digests.
- The production service binds to the verified Docker host-gateway address (`172.17.0.1:8080`) so only containers can reach it. The private HTTPS proxy is attached to the CodeBench `app-backend` network and allows only that network; it has no published host port. Keep port 8080 unpublished and do not attach Judge0 or candidate sandbox containers to a runner-client network. The production proxy presents a private CA certificate, and Node clients must use `NODE_EXTRA_CA_CERTS` for that CA; mounting the PEM without configuring Node trust is insufficient.
- Install this directory at `/opt/codebench-project-runner`, create `/etc/codebench/project-runner.env` with mode `0600`, make `/var/lib/codebench-project-runner` owned by `codebench-runner` mode `0700`, and install the systemd unit. Access to the Docker socket is host-administrator access; only this trusted service receives it.
- Create separate credentials on the host: `openssl rand -hex 32` for `PROJECT_RUNNER_TOKEN`, and another independent `openssl rand -hex 32` for `PROJECT_RUNNER_ENCRYPTION_KEY`. Keep the environment file outside the repository and readable only by root/systemd.
- Install and start the unit with `sudo install -D -m 0644 deploy/codebench-project-runner.service /etc/systemd/system/codebench-project-runner.service`, then `sudo systemctl daemon-reload` and `sudo systemctl enable --now codebench-project-runner`. Put the app-network CIDR and internal TLS certificate in the proxy config before exposing the HTTPS endpoint.
- Start with one worker instance because the SQLite queue is intentionally single-writer and local to the host. For horizontal scale, migrate this queue to a transactional Postgres/Redis-backed broker and coordinate per-case capacity before running multiple workers.
- Configure CodeBench `PROJECT_RUNNER_URL=https://<private-runner-name>` and a matching internal bearer token. Do not reuse the mail, Judge0, database, or AI credentials.

The Azure deployment uses separate Key Vault secrets for the runner service environment, client environment, private CA, proxy certificate, and proxy key. The client environment must be readable by the web and validation-worker processes, and the CA PEM must be mounted and trusted by Node. Keep the profile digest and verified profile list empty until the synthetic qualification completes successfully.

## Host verification before enabling a profile

Run this checklist on the Ubuntu host using the system Docker daemon and the same `codebench-runner` systemd service account that production will use. Do not copy digest examples from this document into production configuration.

1. Confirm `/opt/codebench-node24-v24.23.0/bin/node --version` prints `v24.23.0`; confirm `sudo docker info --format '{{json .Runtimes}}'` lists `runsc`, `sudo docker info --format '{{.CgroupDriver}}'` prints `systemd`, `sudo docker info --format '{{.CgroupVersion}}'` prints `2`, and `sudo docker info --format '{{json .SecurityOptions}}'` does not contain `name=rootless`. Run `sudo docker run --pull=missing --rm --runtime=runsc --network=none --memory=128m --cpus=0.5 --pids-limit=64 hello-world`; never retry with the default runtime as a fallback. The runner performs the same rootful-daemon, systemd-cgroup, cgroup-v2, and gVisor preflight before grading or starting a terminal.
2. Build each image on the host, inspect its content digest, push it to the private registry, pull the digest-pinned reference, and run the runner with only those exact references configured.
3. Through the CodeBench candidate UI, verify each profile can start a terminal, run a command, render ANSI colors, accept Ctrl+C, and stop. Confirm terminal containers disappear after stop, exit, timeout, and runner restart. Verify the web server cannot reach the Docker socket and candidates cannot reach the runner API directly.
4. Verify `/healthz` through the private HTTPS proxy from the CodeBench application network. From an unrelated network, confirm the runner endpoint and port 8080 are unreachable. Verify the reverse proxy rejects clients outside the application CIDR.
5. Run a controlled grading assessment for each profile, including timeout and resource-limit cases. Confirm candidate-visible output contains no private grader/reference content and the submitted results appear in the existing CodeBench attempt/results workflow.
6. Only after each profile passes, set that exact immutable digest in `PROJECT_RUNTIME_IMAGE_DIGESTS` and its profile ID in `PROJECT_RUNTIME_VERIFIED_PROFILES`. Restart the application and confirm the recruiter publish validation recognizes only the verified profiles. Revoke the profile if the runner image or host runtime changes.

For the Azure single-VM rollout, `install` installs the service and proxy and runs `scripts/project-runtime-qualification.mjs` in a one-off app container. It does not restart web or workers. If infrastructure changes are needed after an install, `qualify` updates only the private proxy and reruns the synthetic checks without restarting the runner service or app workers. After qualification, populate the client Key Vault secret with the verified profile and invoke `enable`; it waits for active assessment validations to drain and recreates only `web` and `validation-worker`. The candidate `grading-worker` is intentionally not configured or restarted by this validation-only rollout.

The PTY currently uses a fixed 80x24 size. Browser preview is a separate feature and remains unavailable; do not make sandbox containers network-accessible to add it without a separately reviewed proxy and per-session isolation design.

## Important current boundary

The API, grading implementation, and candidate terminal code are present, but runtime profiles remain disabled by CodeBench until immutable image digests and runtime verification are configured. This is intentional: a grading or terminal profile must not be called working while its sandbox image/platform is absent or unverified. Never enable it by setting only a profile ID.
