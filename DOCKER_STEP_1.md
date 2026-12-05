# RecruitLab: Docker development bootstrap

This overlay adds three configuration files. It does not change application source,
package scripts, existing compose.yaml, environment files, PostgreSQL or Judge0.
It is NOT the completed recruitment backend and is NOT production configuration.

## Prerequisites
- Docker Desktop running Linux containers.
- Existing project package.json, package-lock.json, scripts, app and other source files.
- Existing private .env.local. Never upload or commit it.
- Internet access for the first image build.

## Run in Windows PowerShell

    Set-Location "C:\Users\ASUS\Desktop\recruitlab"
    docker compose -f compose.dev.yaml config --quiet
    docker compose -f compose.dev.yaml up --build -d
    docker compose -f compose.dev.yaml logs --tail 60 web

Visit http://127.0.0.1:3001 (not localhost and not port 3000).
The existing host application can continue on port 3000.

Check status:

    docker compose -f compose.dev.yaml ps

Stop this application only:

    docker compose -f compose.dev.yaml down

Do not add -v: it deletes this development project's dependency/build volumes.
Do not run the default compose.yaml: that starts a PostgreSQL container.

## Explicit limitations
- Judge0 is deliberately disabled ONLY in the new web container, by a Compose
  environment override. It is not disabled on the Windows host or inside the VM.
  This prevents the container from using an incorrect loopback address.
- PostgreSQL is not connected yet. Existing drafts still use the original JSON store.
- No authentication, roles, assessment authoring or background worker is added here.
- Healthcheck tests HTTP availability only, not DB/Judge0 readiness.
- Container port is reachable only on the local Windows computer, not the LAN.
- Uploaded private .env.local is excluded from image context by .dockerignore.
  The development bind mount and env_file still make it available to this local
  development container; Docker administrators can access container secrets.
- Named node_modules volume is Linux-only. After changing package-lock.json,
  update it using `docker compose -f compose.dev.yaml run --rm web npm ci`
  and rebuild the image before restarting web.
- Development runs as the image default user. Production needs a separate,
  non-root, optimized build and appropriate secret management.

## Next connection gates
1. Test native host PostgreSQL from the container using host.docker.internal.
   Authentication and firewall access must be scoped to the necessary clients.
2. Establish a private path from this container to Judge0. The current SSH tunnel
   bound to host 127.0.0.1 is not assumed reachable. Never fix that by exposing
   unauthenticated services or binding a tunnel to every network interface.
3. Add the approved migration schema, Prisma access, authentication and roles.
4. Add durable worker jobs later; do not launch a nonexistent worker today.

## Verification performed before delivery
Compose YAML parsed, required files and scope checked, original package lockfile
checked against package.json. Docker image build was NOT run in the agent workspace
because no Docker engine is available there. First build must be verified locally.
