# RecruitLab — database foundation, step 2

## Scope
Adds only the PostgreSQL identity foundation, migration tooling and a shared Prisma
client. It does NOT implement registration/login, authorization middleware, admin
bootstrap, dashboards, assessment authoring, AI or background evaluation yet.
No seed account or default password is created. Models do not enforce business
permissions by themselves: authorization services are the next step.

The existing Monaco workspace, its anonymous demo cookie, JSON draft/history
storage, Judge0 adapter, .env.local, compose.dev.yaml, next.config.ts and package
versions are unchanged. The existing workspace has NOT moved to PostgreSQL yet.

This replaces the unused prototype Prisma schema (ProblemVersion/DemoSession/etc.)
with User, AuthSession, Organization, Membership and AuditLog. Those old models
were not connected to demo runtime storage. No .data files are imported or deleted.
The SQL migration creates new objects only. Preflight refuses unmanaged/unrelated
public tables rather than resetting, deleting or automatically baselining them.
If you previously applied the old schema, STOP and request a separate migration.

## Before copying
In Windows PowerShell, in C:\Users\ASUS\Desktop\recruitlab:

    Copy-Item .\prisma\schema.prisma .\prisma\schema.prisma.before-foundation

If that backup file already exists, preserve it under a different name first.
Then copy the ZIP contents into the project root, preserving the relative folders.
Do not replace the whole project or delete existing folders. Only schema.prisma is
an intentional replacement; the other patch paths are new for the audited source.
Do not upload environment files. Both .env.local and .env.migrations must exist.

## Validate and authenticate (no schema changes)

    docker compose -f compose.migrations.yaml config --quiet
    docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check

This checks the actual recruitlab_migrator identity in recruitlab and
recruitlab_shadow, basic privilege limits, and existing public tables. It never
prints credentials. If it fails, STOP and share the sanitized output only.
Do not use --remove-orphans: the web container belongs to the same Compose project.

## Apply after preflight succeeds
For an existing database with important data, take and test a native PostgreSQL
backup first. This first setup expects an empty app database, not candidate data.

    docker compose -f compose.dev.yaml stop web
    docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply

The apply command uses `prisma migrate deploy` (not reset, push or migrate dev),
restricts runtime access to migration metadata and audit UPDATE/DELETE, and
regenerates the shared Linux Prisma client. On any error, STOP; do not issue reset
or manually edit migration history. It can be rerun after a reviewed fix; deploy
does not intentionally apply a successfully recorded migration twice.

    docker compose -f compose.dev.yaml up -d web
    docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs

Expected final line starts PASS. The check reads all five models and verifies
runtime account/schema/audit restrictions; no users are created or listed.

## Optional local tests and migration status

    docker compose -f compose.dev.yaml exec web npm test
    docker compose -f compose.dev.yaml exec web npm run typecheck
    docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs status

## Credentials and privileges
- Web: .env.local DATABASE_URL must be recruitlab_app / recruitlab.
- Maintenance: .env.migrations DATABASE_URL must be recruitlab_migrator / recruitlab.
- .env.migrations SHADOW_DATABASE_URL must be recruitlab_migrator / recruitlab_shadow.
- This initial committed `migrate deploy` does not alter/use the shadow database;
  check verifies its login readiness for future migration authoring.
- Do not add maintenance variables to the web container's env_file.
- Current development whole-project bind mount allows containers/Docker admins to
  read local files including environment files. Separate env_file is operational
  separation, NOT a secret-isolation security boundary. Production will mount only
  required source/artifacts and use narrowly scoped secrets.
- Credentials previously uploaded or pasted must be rotated before shared use.
- No service ports or firewall settings are changed by this patch.

## Design
User platformRole defaults to CANDIDATE; ADMIN is an explicit elevated role.
Recruiter privileges are organization-scoped Membership records with a grantor
and optional revocation time. AuthSession stores a SHA-256 token hash, not a raw
session cookie; token creation/validation/revocation code is not implemented here.
Password hashing and email verification logic arrive with the auth patch.
AuditLog accepts safe allowlisted summaries only. Runtime cannot update/delete
these rows after the maintenance permission step, but a database owner can: this
is not a tamper-proof audit service.
Timestamps use timestamptz; emails must be lowercase/trimmed; session expiries and
hash shape have SQL checks. Application validation is still required.

## Verification performed in agent workspace
- Prisma schema validation and client generation passed (Prisma 6.12.0).
- TypeScript check passed against the merged audited source.
- 13 unit tests passed: 7 existing grading tests + 6 new foundation safety tests.
- Compose maintenance YAML and script syntax validated.
- SQL generated from the schema with Prisma migrate diff, plus reviewed checks.
- NO live PostgreSQL migration or Docker run was possible in the agent workspace.
  The local preflight/apply/runtime checks above are required verification gates.

## Next milestone
Implement password hashing, candidate registration, database-backed opaque sessions,
login/logout, authorized admin bootstrap, organization/recruiter grants, CSRF/origin
protection, login throttling and permission tests. Preserve the existing practice
workspace until the authenticated candidate assessment interface is introduced.
