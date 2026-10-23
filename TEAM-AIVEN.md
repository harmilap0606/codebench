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
The current pool budget is 2 connections per web process and 1 per worker.
Coordinate the total against Aiven's connection limit.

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
Validation and grading require a reachable, authenticated Judge0 service.
The existing Judge0 VM and SSH tunnel are not included in this repository.
Database hosting does not keep the website or workers running.

The standalone email-verification feature adds migration
`20261019000100_standalone_email_verification`. A designated maintainer must
review and apply it before deploying the updated web app. Place the approved
`recruitlab_migrator` URLs for the `recruitlab` and `recruitlab_shadow`
databases in the ignored `.env.migrations` file; never use `recruitlab_app`.
Run the preflight, then apply only after it passes:

```sh
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.migrations.yaml run --rm migrate node scripts/db-migrate.mjs check
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.migrations.yaml run --rm migrate node scripts/db-migrate.mjs apply
```

Recruiter signup requests add migration `20261023000100_recruiter_access_requests`.
A designated maintainer must review and apply this migration before deploying
the signup and admin approval workflow. Admins should continue granting access
only to an active organization; selecting Recruiter at signup never grants
permissions by itself.

After the migration, start the mail worker using the coordinated SMTP setup:

```sh
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.mail.yaml -f compose.mail.aiven.yaml up -d mail-worker
```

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
