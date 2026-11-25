# Shared Aiven development setup

## Team workflow
- Use this repository for the shared frontend and backend.
- Create feature branches and merge reviewed changes into main.
- Aiven is the shared development database.
- Local databases are independent; they do not automatically synchronize.
- Commit database migration files with related code changes.
- One designated maintainer applies reviewed migrations to Aiven.
- Never reset the shared database or edit already-applied migrations.

## Private setup
Obtain role-appropriate development configuration privately from the maintainer.
Never commit environment files, passwords, tokens, certificates or database dumps.

Required web configuration:
- .env.local (required by the base development Compose file)
- .env.aiven (shared database runtime configuration)
- .env.aiven.web (web-only DATABASE_URL override)
- .certs/aiven-ca.pem

Use recruitlab_app for the running application, not avnadmin or the migrator.
The current pool budget is 5 connections per web process and 2 per worker.
Coordinate the total against Aiven's connection limit (currently 100).

Each teammate's current public IP must be allowed in Aiven.
Keep certificate verification enabled.

## Start the website
With Docker Desktop running in Linux-container mode:

docker compose -f compose.dev.yaml -f compose.aiven.yaml up -d --build web

Open http://127.0.0.1:3001

Do not start the default database Compose configuration for shared-Aiven work.

## Workers
Coordinate worker ownership rather than starting every worker on every laptop.
Mail requires approved SMTP configuration and the matching mail encryption key.
Validation and grading require a reachable, authenticated Judge0 service with
an instance-specific ID configured for every selected language. Python and
JavaScript remain required; other Judge0 IDs are listed in `.env.example`.
Run the check inside the configured web container:

```sh
docker compose -f compose.dev.yaml -f compose.aiven.yaml exec web node scripts/check-aiven-judge.mjs
```

It verifies configured IDs against that instance's `/languages` response. AI
assessment generation requires the separately coordinated AI worker and an
Ollama instance reachable from Docker Desktop. The worker uses the same
`AI_ENABLED`, `AI_PROVIDER`, `AI_MODEL`, and `OLLAMA_BASE_URL` settings as the
web app; keep the local Ollama port private.
The existing Judge0 VM and SSH tunnel are not included in this repository.
Database hosting does not keep the website or workers running.

The standalone email-verification feature adds migration
`20261019000100_standalone_email_verification`; the AI foundation adds
`20261029000100_ai_agent_foundation`; advisory static code metrics add
`20261116000100_static_code_metrics`; multilingual assessment support adds
`20261117000100_multilingual_assessments`; validation policy storage adds
`20261126000100_validation_policy_version_length`. A designated maintainer must review the
pending migrations and apply them before deploying the updated web app. Place the approved
`recruitlab_migrator` URLs for the `recruitlab` and `recruitlab_shadow`
databases in the ignored `.env.migrations` file; never use `recruitlab_app`.
Run the preflight, then apply only after it passes:

```sh
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.migrations.yaml run --rm migrate node scripts/db-migrate.mjs check
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.migrations.yaml run --rm migrate node scripts/db-migrate.mjs apply
```

After the AI foundation migration is approved and applied, configure Ollama in
the private `.env.local` file and start the AI worker alongside the web app:

```powershell
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.ai-generation.yaml -f compose.ai-generation.aiven.yaml up -d --build web ai-generation-worker
```

After the migration, start the mail worker using the coordinated SMTP setup:

```sh
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.mail.yaml -f compose.mail.aiven.yaml up -d mail-worker
```

The standard `Start-Project.ps1` startup starts the static-analysis worker after
the migration is applied. It processes only completed final Python/JavaScript
submissions; its metrics are advisory and do not change leaderboard scoring.
Assessment execution adds TypeScript, C, C++, C#, Java, Go, Rust, Kotlin, PHP,
Swift (SCRIPT mode) and a separate SQL/SQLite question mode. Each selected
assessment language needs its Judge0 ID configured before validation.

The web app queues encrypted verification mail; only the worker has SMTP
credentials. Keep `MAIL_PUBLIC_ORIGIN` aligned with `APP_ORIGIN`.

## Current verification
- Aiven restore and restricted runtime access checked.
- Website access and real invitation email delivery tested.
- Attempt worker reported healthy.
- Judge0 authentication and configured language IDs checked.
- Latest transaction timing fix still requires a final page/performance retest.
- Fresh end-to-end validation and final grading should be verified before release.

TEAM-HANDOVER.md describes an alternative local-database setup, not the shared
Aiven workflow above.
