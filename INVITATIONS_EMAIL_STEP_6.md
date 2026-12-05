# RecruitLab Step 6A — Gmail invitations and candidate assignments

## Scope and deployment rules

This is an incremental patch for the already working Step 5 validation/publication project. Merge it into the existing project; it is not a standalone project.

The consistent lifecycle is now: authorized recruiter → published, immutable assessment version → recipient-bound invitation → durable email queue → Gmail → signed-in recipient explicitly accepts → candidate assignment. Opening an email/page does not accept an invitation or start a test.

Unchanged deployment: application PostgreSQL 17 remains a native Windows service; Next.js remains in Docker Desktop; Judge0 remains isolated in its existing VM on the same computer. The existing validation worker stays in use. This patch adds a separate mail worker using the shared application image and PostgreSQL-backed email queue. It does not add another database or require application PostgreSQL to move into Docker or a VM.

Not included: timed attempts, question delivery to candidates, answer autosave, candidate grading, reports, AI, standalone verification emails, password recovery, or public production deployment. Accepted assignment pages expose assessment metadata, not questions, answer keys, hidden tests, or reference solutions.

## What changes

- New migration `20261016000500_invitations_email`: Invitation and EmailOutbox, indexes/constraints, and an invitation publication guard. Existing published assessment content is unchanged.
- Recruiter invitation panel on published assessments: queue emails, view safe delivery status, resend a new link, revoke access.
- Recipient review/accept page and candidate assignment list/detail.
- Gmail STARTTLS worker, encrypted queued message payloads, bounded retries and safe status codes.
- One new runtime dependency: nodemailer 10.1.2; one development type dependency: @types/nodemailer 8.0.2. Other dependency versions/scripts are retained. **Replace package.json AND package-lock.json from this patch together.**

## Security and semantics

- Authorization uses the existing fresh database-backed session, organization membership, and recruiter ownership rules. Same-organization peer recruiters do not gain access to each other's private assessments.
- Invitation records store SHA-256 token hashes. Outbox payloads containing the email link use AES-256-GCM with a private 32-byte key. Database backups alone do not contain plaintext queued links, but anyone with both database and key can decrypt them.
- The URL token is in a fragment. The accept screen reads it into memory and removes it from the address bar; it is not written to browser local/session storage. Refreshing that screen loses the token: reopen the email link.
- Review and acceptance require a signed-in account whose email matches the recipient. Acceptance is an explicit authorized POST, associates that exact published version with the candidate, and verifies the matching account's email address. It grants no recruiter/admin role.
- Default invitation lifetime is 72 hours; configurable 1–168 hours, capped by assessment closing time. An expired token cannot be used for acceptance. Existing accepted assignments are not removed just because the original acceptance link expires. Revocation removes assignment access.
- Batch limit: 20 unique recipients. Up to 100 invitations per assessment version. Queue budget: 100 messages per organization in a rolling 24 hours, including resends. These are application safeguards, not a promise about Gmail provider quotas.
- Duplicate recipient creation does not send another message. Explicit resend rotates the token/generation and invalidates the old link, with a one-minute throttle. Accepted invitations cannot be resent.
- SENT means the SMTP provider accepted the message, not that it reached an inbox. Bounce/delivery webhooks are not implemented. Confirm inbox/spam delivery separately.
- Transient mail failures retry with bounded backoff, at most five send attempts. Permanent failures are marked failed. SMTP acceptance followed by a worker crash/database failure can cause a duplicate email on retry; stable Message-ID is not an exactly-once guarantee. Exhausted interrupted delivery is marked unconfirmed, not falsely sent.
- A message already in transit cannot be recalled by revocation; its link no longer grants access. The worker clears encrypted payloads on terminal messages after invitation acceptance, revocation, or expiry; delivery/audit metadata remains.
- .env.local and .env.mail are private, unencrypted local files. Ignore rules exclude them from Git/image builds, but the current development bind mount is not a secrets-isolation boundary. Restrict project-folder access. Never share either file or copy credentials into chat. Preserve MAIL_OUTBOX_KEY while messages are queued; key rotation needs a reviewed procedure.

## Stage A — Back up and merge (no migration yet)

Use Windows PowerShell. Open Docker Desktop first. Keep PostgreSQL running and keep the working Judge0 VM/tunnel available.

```powershell
Set-Location "C:\Users\ASUS\Desktop\recruitlab"
Compress-Archive -Path .\app,.\components,.\lib,.\prisma,.\scripts,.\tests,.\package.json,.\package-lock.json -DestinationPath (".\Before-Invitations-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -d recruitlab -W -F c -f (Join-Path $env:USERPROFILE ("Desktop\recruitlab-before-invitations-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".dump"))
$LASTEXITCODE
```

The PostgreSQL backup must exit 0. Source ZIPs are not database backups. Keep backups private and outside source control; protect them because they contain user information.

Stop processes before replacing shared code/dependencies:

```powershell
docker compose -f compose.dev.yaml stop web
docker compose -f compose.worker.yaml stop validation-worker
```

If a previous attempt already installed/runs a mail worker, also stop it using `docker compose -f compose.mail.yaml stop mail-worker` before continuing. On a first installation that file/environment may not exist yet.

Extract the patch ZIP into a separate folder. Copy its contents into the existing project, merging folders and replacing matching files. Copy compose.mail.yaml into the project root. Replace package.json and package-lock.json intentionally: Gmail needs the new dependency.

Preserve your working compose.dev.yaml, compose.worker.yaml, compose.migrations.yaml, Dockerfile.dev, next.config.ts, .env.local, .env.migrations, .dockerignore and .gitignore. Keep all FOUR existing migration folders; add the fifth from this patch. Do not delete project folders before merging. No need to create accounts again or republish the existing assessment.

```powershell
Test-Path ".\compose.mail.yaml"
Test-Path ".\scripts\configure-mail.ps1"
Test-Path ".\scripts\mail-worker.ts"
Test-Path ".\prisma\migrations\20261016000500_invitations_email\migration.sql"
Select-String -Path ".\scripts\db-safety.mjs" -Pattern "20261016000500_invitations_email" -Quiet
```

All five should return True. Stop if files are missing.

## Stage B — Save private local mail configuration

This stage is for the local development origin http://127.0.0.1:3001. It is NOT a remote invitation configuration.

```powershell
& .\scripts\configure-mail.ps1
```

Enter your dedicated Gmail sender at its local prompt, then the Google App Password at the hidden local prompt. Do not enter the normal Google account password. Spaces in the App Password are removed locally. Do not paste the password or resulting files into chat.

The script adds MAIL_OUTBOX_KEY and MAIL_PUBLIC_ORIGIN to .env.local, writes SMTP_USER and SMTP_APP_PASSWORD to .env.mail, and appends missing secret/build exclusions to .gitignore and .dockerignore without replacing existing rules. An existing valid mail key is preserved. It prints no credentials.

If Windows blocks the script, stop and share only the error text; do not disable execution policy/security globally. Do not rerun this local-only configuration script against a future production deployment without review.

```powershell
docker compose -f compose.dev.yaml config --quiet
docker compose -f compose.worker.yaml config --quiet
docker compose -f compose.mail.yaml config --quiet
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check
```

compose.mail.yaml requires .env.mail, so validate it only after configuration. Successful `config --quiet` prints nothing. Preflight must pass and makes no schema changes. Orphan warnings for sibling services are expected because these files share one Compose project. **Never add --remove-orphans.**

## Stage C — Update the image AND shared dependency volume

Keep web, validation worker and any mail worker stopped throughout dependency replacement. Rebuilding the image alone does not update the already populated shared node_modules volume.

```powershell
docker compose -f compose.dev.yaml build web
docker compose -f compose.dev.yaml run --rm --no-deps web npm ci
```

Do not continue if either fails. This refreshes the existing shared dependency volume; do not delete volumes. Your working Dockerfile remains unchanged. The build should not connect to the application database or include environment files.

## Stage D — Apply the additive migration and check runtime permissions

```powershell
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply
docker compose -f compose.dev.yaml up -d --force-recreate web
docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs
```

Expected: fifth migration applied, Prisma Client regenerated, runtime database check PASS including invitation/email models and ten protection triggers. If migration or check fails, stop and share the non-secret error. Do not reset/drop the database or use db push.

Environment changes require recreation; a simple restart does not reload container environment variables. Ignore Prisma's optional major-upgrade banner; retain the tested version.

## Stage E — Verify Gmail FROM DOCKER before starting delivery

```powershell
docker compose -f compose.worker.yaml up -d --force-recreate validation-worker
docker compose -f compose.mail.yaml run --rm --no-deps mail-worker node --conditions=react-server --import tsx scripts/mail-check.ts verify
```

This checks Docker-to-Gmail connection/authentication without sending a message. The earlier Windows SMTP self-test did not verify Docker access.

When verify passes, this optional command intentionally sends ONE test message to the configured sender inbox:

```powershell
docker compose -f compose.mail.yaml run --rm --no-deps mail-worker node --conditions=react-server --import tsx scripts/mail-check.ts send-self
```

Check inbox/spam separately. Then start the durable worker:

```powershell
docker compose -f compose.mail.yaml up -d --force-recreate mail-worker
docker compose -f compose.mail.yaml ps
docker compose -f compose.mail.yaml logs --tail 30 mail-worker
```

Expected startup: `Mail worker started; Gmail STARTTLS enabled. No credentials or invitation links will be logged.` Health may initially say starting. Safe failure codes can be shared; do not share environment files or secret email links.

## Stage F — Consented live acceptance test

The following test intentionally queues one invitation email to a randomized Gmail plus alias belonging to YOUR OWN inbox. Automatic retries have the delivery ambiguity described above. It creates synthetic QA fixtures, not admin accounts, and archives/disables those fixtures at the end. Real accounts/assessments are not modified. Audit/history records remain. The test link is revoked/expired by cleanup and is not for later manual testing.

```powershell
$qaAdminEmail = Read-Host "Enter your existing RecruitLab admin email"
$qaInbox = Read-Host "Enter your own Gmail inbox for the consented QA invitation"
docker compose -f compose.dev.yaml exec web node --conditions=react-server --import tsx scripts/invitation-smoke.ts --admin-email "$qaAdminEmail" --recipient-base "$qaInbox" --allow-test-email
Remove-Variable qaAdminEmail, qaInbox
```

Use the existing active admin email (no admin password requested). Both workers must be running. Allow several minutes; do not interrupt a healthy test while validation/mail are pending. Expected PASS covers version binding, real SMTP acceptance, duplicate suppression, private tokens, recipient binding, email verification, idempotent acceptance, safe assignment metadata, revocation and expiry. Confirm received email separately.

If interrupted or failing, do not assume fixture cleanup completed; share the safe error before repeated testing.

## Stage G — Manual browser workflow on this Windows computer

1. Sign in as your authorized recruiter and open the already published assessment.
2. In Candidate email invitations, enter an address you own/control and consent to use. A fresh Gmail plus alias is useful for a separate candidate account. Queue the email.
3. Observe QUEUED → SENDING → SENT or a safe failure status. SENT is SMTP acceptance, not inbox delivery.
4. On THIS Windows computer, use a separate browser profile/incognito session for the candidate. Register/sign in using exactly the invited address, including any plus alias, with a unique application password.
5. Open the received invitation link in that candidate browser session. Review invitation, then explicitly Accept assignment. If sign-in is needed, use the screen's new-tab links and return to the original invitation tab; keep that tab open because it holds the token only in memory.
6. If the wrong account is already logged in, switch accounts through Dashboard in a new tab, then return to the invitation tab. Do not overwrite the recruiter session by switching roles in the same browser profile.
7. The Candidate page should list the accepted assignment. Opening it shows the original published version's metadata. It does not start an attempt or reveal test questions yet.
8. Revoking the invitation as recruiter removes candidate access. Resending a pending invitation invalidates its old link. Create a fresh manual invitation rather than trying the revoked smoke-test email link.

## Remote/LAN candidates — next deployment gate

Localhost links refer to the device opening them. A phone or another laptop cannot use this patch's 127.0.0.1 link to reach your service computer. Do not send remote invitations yet.

Next, prepare a controlled HTTPS deployment using a production-mode app and one reachable origin for web requests and email links. Configure APP_ORIGIN, MAIL_PUBLIC_ORIGIN, worker origins, secure cookies/access controls and proxy settings consistently, and recreate services. A changing temporary tunnel hostname invalidates the origin in already queued links and requires reviewed configuration/resending. Do not expose the current Next.js development server as a public recruitment service. Keep PostgreSQL, Judge0, their credentials and internal ports private. This deployment step can serve both same-network and remote consenting demo users.

After local invitations and controlled networking pass, implement server-authoritative timed attempts, answer persistence, Judge0 candidate grading and deterministic scoring before dashboards/rankings. Future AI remains a separate extension of the same lifecycle, not a second assessment system.

## Verification performed before release

Passed in the agent workspace: Prisma generation/schema checks, 45 automated tests, TypeScript checking, production build, and 33 local HTTP/UI checks. UI invitation lifecycle responses were mocked; these are not live database/SMTP integration tests. Temporary UI QA routes are not shipped.

Not available here: your live PostgreSQL database, Docker Desktop runtime, Gmail credentials or Windows PowerShell execution. The PowerShell configuration script was statically reviewed, not executed here. Therefore the additive migration, live database locking/queue behavior, Windows script, Docker SMTP and consented acceptance test must pass on your computer before calling this milestone complete. Your earlier Windows SMTP inbox test confirms only that earlier path.

Never use --remove-orphans, down -v, migrate reset, db push, or an unreviewed Prisma major upgrade to resolve installation errors.
