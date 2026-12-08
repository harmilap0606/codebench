# CodeBench teammate handover — Step 8 source, without Judge0

## What this add-on does

Separate local development configuration for teammates to edit **frontend AND backend**. PostgreSQL 17, Next/Node development server, the attempt worker and optional Gmail worker run in Docker. No native PostgreSQL installation, Judge0 VM, Tailscale or SSH tunnel is needed for this setup.

This add-on does not replace the author's working files or change their native database. Always use `-f compose.team.yaml`; its project/volumes are named `recruitlab-team`, separate from `recruitlab-development`. The browser address is **http://127.0.0.1:3003**. PostgreSQL has no published host port. Source is bind-mounted: application edits are used by the containers (restart a worker after editing its code).

This ZIP is an ADD-ON, not the whole project. The author must merge it into the current working Step 8 project, then export that actual source using the supplied export script. Do not distribute an old milestone ZIP as the current source.

## Scope without Judge0 — important

Available: registration/login, role-based admin/recruiter/candidate pages, authoring/editing drafts, API development, configured Gmail sending, invitation acceptance, timed attempts, saving/submitting answers, deadline finalization, and viewing previously stored results.

Unavailable without the execution services: reference validation/publication of new versions, public sample runs, and new final grading (including the current unified grading worker's MCQ processing). No validation worker or grading worker is started. Do not click execution actions expecting completion; queued work may remain pending. No fake pass or zero grade is supplied. Existing scores can be displayed but are not recomputed.

To exercise the complete invitation/attempt flow immediately, transfer a trusted development database backup containing an already-published assessment (with an open availability window), or connect Judge0 later. A fresh empty database has no users, organizations or published assessments; it cannot magically send a new assessment invitation before valid publication. UI/API development does not require Judge0.

The old anonymous Practice workspace also depends on Judge0 for execution. Editing its UI does not require execution.

## Part A — author prepares the handover

1. Keep your working project untouched. Extract this add-on ZIP elsewhere, then copy/merge its files into your current CodeBench project folder. They are new paths only: `compose.team.yaml`, `Dockerfile.team`, `handover/`, the two PowerShell scripts and this guide. Do not replace your old Compose/.env/package/migration files.
2. Review code/Compose/documentation for hardcoded credentials or personal data. The exporter excludes environment files by name but is not a comprehensive secret scanner.
3. In project PowerShell, review and unblock only the supplied script, then export:
```powershell
Set-Location "C:\path\to\codebench"
Unblock-File -LiteralPath ".\scripts\export-handover.ps1"
& .\scripts\export-handover.ps1
```
4. It writes `CodeBench-Team-Handover-<timestamp>.zip` to Desktop, from the actual current source. It excludes node_modules, .next, .git, .data, .env files, backups and the VM. Monaco vendor files are omitted and regenerated in Docker. Inspect the archive before sharing. A temporary staging folder remains for review; it is not needed by the running app.
5. Share the source ZIP via a restricted Drive/OneDrive link or private repository. If you choose to share the dedicated sender credentials, transfer `.env.mail` separately through a password manager/secure channel. Your normal Gmail password is NOT required. SMTP only needs the dedicated sender App Password.
6. If transferring a development database, obtain consent for any included personal data. Prefer synthetic data. Use a fresh trusted PostgreSQL custom-format backup and verify exit code 0. Do not share it publicly. It contains password hashes, account data and potentially encrypted bearer invitation payloads, so treat it as sensitive. Send the matching `MAIL_OUTBOX_KEY` privately (the easiest supported method is your existing `.env.local`, which teammates must keep private). They do not reuse its Windows database URL: the configuration script creates separate Docker DB credentials and preserves only the mail key from it.

Example backup from the author's Windows installation:
```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -d recruitlab -W -F c -f (Join-Path $env:USERPROFILE ("Desktop\recruitlab-team-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".dump"))
$LASTEXITCODE
```
Do not share your native postgres superuser password. Database roles/passwords are generated independently on each teammate's machine. Existing website account logins remain usable if the corresponding backup is restored; otherwise each teammate registers and bootstraps their own first admin.

## Part B — teammate prepares their machine (Windows instructions)

1. Install Docker Desktop and enable Linux containers. No host Node/npm/PostgreSQL is required for the documented Docker path. Unzip the source into a normal local folder, not inside an old installation. Each teammate keeps their own Docker database.
2. Verify `.gitignore` excludes `.env*`, node_modules, .next, .data, *.dump and *.zip before adding files to Git. All `.env.team.*` files are private. Do not commit them.
3. If supplied, put the authorized `.env.mail` in the project root privately. For a database restore, also supply the original `.env.local` or its matching MAIL_OUTBOX_KEY before configuration. Do not modify the copied secrets for display or paste them into chat.
4. In project PowerShell:
```powershell
Unblock-File -LiteralPath ".\scripts\configure-team.ps1"
& .\scripts\configure-team.ps1
docker compose -f compose.team.yaml config --quiet
```
These are trusted-developer containers: the whole project is bind-mounted, so a developer/container administrator can read private files in that folder. This is not production secret isolation.

The script generates strong independent database passwords in `.env.team.db`, runtime credentials/mail key in `.env.team.runtime`, and maintenance credentials in `.env.team.migrations`. It privately copies the supplied SMTP configuration to `.env.team.mail`, or creates an empty SMTP file if absent. It does not change existing environment files. Re-running against existing config is refused to avoid locking out the initialized database.

Never run `docker compose config` without `--quiet` when sharing output: resolved output can expose secrets.

5. Build once on this teammate's machine, then initialize the separate Docker database:
```powershell
docker compose -f compose.team.yaml build team-web
docker compose -f compose.team.yaml up -d team-db
docker compose -f compose.team.yaml ps
```
The first build downloads a Node image/dependencies and a PostgreSQL image; allow time and disk space. Images are shared across the services, not one full copy per worker. Initialization creates restricted app/migrator roles, the app/shadow databases and default grants. The runtime is not a superuser or database creator. The postgres initialization script runs only for a new volume. Do not change passwords afterward without a coordinated rotation procedure.

Choose exactly one path below.

### Path 1 — fresh development database

```powershell
docker compose -f compose.team.yaml --profile tools run --rm team-migrate node scripts/db-migrate.mjs check
docker compose -f compose.team.yaml --profile tools run --rm team-migrate node scripts/db-migrate.mjs apply
```
Expected: all seven existing migrations applied. Do not run `db push`, `migrate reset`, edit old migrations or grant broad permissions to bypass a failure.

### Path 2 — optional trusted Step 8 database transfer

Use ONLY a trusted PostgreSQL custom-format dump from this project and an empty `recruitlab-team` database. Never use arbitrary SQL/backups from an untrusted source. Keep web/mail/attempt workers stopped. Do NOT apply migrations before this restore: the backup already contains schema and migration history. The restore script refuses a nonempty team database; it does not erase or overwrite data.

Replace the backup path below with the private transferred file:
```powershell
docker compose -f compose.team.yaml cp "C:\path\to\recruitlab-team.dump" team-db:/tmp/team-handover.dump
docker compose -f compose.team.yaml cp .\handover\restore-team-db.sh team-db:/tmp/restore-team-db.sh
docker compose -f compose.team.yaml exec team-db sh /tmp/restore-team-db.sh --confirm-empty-team-database
docker compose -f compose.team.yaml --profile tools run --rm team-migrate node scripts/db-migrate.mjs check
docker compose -f compose.team.yaml --profile tools run --rm team-migrate node scripts/db-migrate.mjs apply
```
The restore runs atomically for schema/data with object ownership set to the local restricted migrator, skips recreating the already-initialized public schema, ignores old ACLs and reapplies the runtime table/audit/migration restrictions. On error STOP; do not issue reset/drop commands. Any post-restore grants failure leaves workers stopped until reviewed. The script removes the temporary dump from the container only after success; the original Windows backup is retained.

The final migration apply should report no pending migrations for an exact Step 8 backup, then generate the current Linux Prisma client. A newer/unrecognized database schema must not be forced into this older source.

Do not start SMTP processing blindly on a transferred database. It can contain queued messages to real people. Old origins, expired invitations and old assessment windows also need review. Restrict testing to consenting addresses. Check the private queue through the existing authorized application/maintenance review, and revoke unwanted pending invitations before starting the mail worker. Already-accepted assignments and final attempts remain historical data; do not rewrite them.

## Part C — start development and verify

After either database path succeeds:
```powershell
docker compose -f compose.team.yaml up -d team-web team-attempt-worker
docker compose -f compose.team.yaml exec team-web node scripts/db-check.mjs
```
Wait for the web container to start. Expected database output starts `PASS`. Open **http://127.0.0.1:3003**. Use the exact address, not localhost or port 3001: authentication Origin and invitation links must agree.

For a fresh database, register your account at `/register`, then explicitly bootstrap the first admin:
```powershell
$adminEmail = Read-Host "Enter your own registered development admin email"
docker compose -f compose.team.yaml --profile tools run --rm team-migrate node scripts/bootstrap-admin.mjs --email "$adminEmail"
Remove-Variable adminEmail
```
Sign in again. Use Admin to create an organization and grant recruiter access to an already-registered development account. Register a separate candidate account for candidate UI testing. Do not bypass role restrictions to make every page visible to one candidate account. A restored database already has its own admin; first-admin bootstrap will intentionally refuse to promote another user automatically.

The attempt worker enforces deadlines on active attempts in this COPY of the database. Restored old in-progress attempts may immediately expire. Nothing affects the author's separate native database.

## Part D — mailing, after private SMTP and queue review

The project root `.env.team.mail` must contain the dedicated sender's valid SMTP_USER and 16-character SMTP_APP_PASSWORD. Copying an authorized `.env.mail` is supported. Do not use a normal Google password. Configuration-file changes require recreating the mail worker.

First verify authentication without sending anything:
```powershell
docker compose -f compose.team.yaml --profile mail run --rm --no-deps team-mail-worker node --conditions=react-server --import tsx scripts/mail-check.ts verify
```
Then, only if an email to the dedicated sender is authorized:
```powershell
docker compose -f compose.team.yaml --profile mail run --rm --no-deps team-mail-worker node --conditions=react-server --import tsx scripts/mail-check.ts send-self
```
Check Inbox/Spam. After reviewing the queue and consenting recipients:
```powershell
docker compose -f compose.team.yaml --profile mail up -d team-mail-worker
```
Both web and mail use `http://127.0.0.1:3003`. A localhost invitation opens THIS teammate's machine only. It is not a remotely hosted service. Send an invitation only when the recipient will open that same local development installation. Sharing one sender across teammates also shares Gmail quotas and spam reputation; coordinate tests and do not send unsolicited mail.

## Daily development

- Frontend: edit app/ and components/. Backend: edit app/api/ and lib/server/. Node runs in Docker; source stays editable in the host IDE.
- Next dev normally refreshes application changes. Restart the appropriate worker after editing its script:
```powershell
docker compose -f compose.team.yaml restart team-attempt-worker
docker compose -f compose.team.yaml --profile mail restart team-mail-worker
```
- Recreate, rather than restart, when changing its environment file. Do not rerun configure-team against the existing database.
- After dependency/Prisma changes, stop application workers and use a reviewed rebuild/shared-volume refresh/migration procedure. A simple image rebuild does not replace an already-populated named node_modules volume. Never delete the database volume to update dependencies.
- Preserve historical migrations. Add reviewed migrations rather than rewriting the seven installed ones. Never run `db push` against shared data.
- Existing tests:
```powershell
docker compose -f compose.team.yaml exec team-web npm test
docker compose -f compose.team.yaml exec team-web npm run typecheck
```
- Judge0-dependent smoke tests will not pass here; do not run them as proof of this no-Judge0 environment. If real SMTP fails, keep mail off and share only sanitized errors, never env files.
- Stop without deleting data:
```powershell
docker compose -f compose.team.yaml --profile mail stop
```
Do not use `down -v`, Docker volume pruning or database reset. This local development server must not be forwarded publicly via Funnel/router ports.

## Testing status of this add-on

Docker Compose structure and shell syntax have been checked in the Linux workspace. All seven unmodified migrations were also applied as the restricted migrator in embedded PostgreSQL; runtime model reads, restricted schema/migration/audit privileges and all 16 enabled guards passed. The packaged project contains no Judge0 services or public database port. The application source and all seven migrations are preserved; this package does not change application business logic. PowerShell, Docker Desktop, actual container startup, restore from your real dump and Gmail must be verified on the receiving machine before describing the handover as accepted. Embedded PostgreSQL migration/privilege results, if supplied in the delivery message, do not substitute for those native checks.
