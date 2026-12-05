# RecruitLab Step 5 — durable reference validation and immutable publishing

This incremental patch follows the successful Step 4 authoring migration and smoke test. It is not a replacement project, does not add AI/email/attempts, and does not change the working web networking configuration.

## Deployment remains aligned
- Native Windows PostgreSQL 17 stores application records.
- Existing Next.js web container remains at http://127.0.0.1:3001.
- New validation-worker container uses the same application image, source bind mount and application database. It has NO published ports and executes no submitted/reference code locally.
- Existing Ubuntu VirtualBox Judge0 service remains separate, including its own PostgreSQL/Redis.
- Web and worker reach Judge0 using http://host.docker.internal:2358 through your already-tested Windows SSH tunnel. Keep that tunnel open.
- Keep your current compose.dev.yaml, .env.local, .env.migrations, package files, Dockerfile.dev and next.config.ts unchanged. No new npm dependencies.
- The worker uses the existing recruitlab_app account in this controlled prototype. Web/worker are both trusted application processes; this is not isolation against a compromised app, host or Docker administrator. Dedicated narrower worker privileges and production secret/mount isolation are later hardening work.

## Implemented lifecycle
1. Save assessment settings/questions. Every save increments the draft revision and invalidates earlier validation for that version.
2. Click Validate saved assessment. The authenticated backend checks ownership and queues one durable run for that exact version/revision. Duplicate requests return the same run.
3. PostgreSQL stores an immutable private evidence snapshot, content digest, execution profile, validation policy, requestor, job state and individual language/test execution records. Existing question/test storage stays relational; the snapshot is historical validation evidence, not the editable assessment source of truth.
4. A separate worker claims jobs using PostgreSQL row locks and a 120-second renewable lease. It processes one reference execution at a time. Browsers do not drive execution or keep jobs alive.
5. Each configured reference language executes against EVERY sample and hidden case using the saved CPU, wall and memory limits. Outputs are compared using the existing CRLF normalization / trimEnd policy. Leading whitespace is significant. Expected outputs are not sent to Judge0. Source and stdin use base64 to preserve Unicode/multiline content. Candidate/reference code runs only inside Judge0, with networking disabled and existing process/file limits.
6. Output mismatch, reference compilation/runtime errors and Judge0 time-limit results cause FAILED. Judge0 internal/configuration errors, unreachable service, malformed responses and provider polling timeout cause UNAVAILABLE, not an incorrect reference verdict. Judge0 may report memory exhaustion as a runtime failure; this patch does not claim to reliably distinguish every memory-limit failure.
7. A passed exact-revision/digest/policy/execution-profile run enables Publish reviewed version. Recruiter review remains necessary: executing a supplied reference against supplied expected outputs does not independently establish correctness or test coverage.
8. Publish rechecks eligibility in a transaction, freezes linked question versions, sets the assessment version PUBLISHED, records publication/validation evidence in the audit log, and prevents edits. Database triggers also protect published settings/items/topic targets, frozen statements/options/tests/languages and published validation evidence.
9. Create editable next version deep-copies the published content into new draft question identities/versions. It never silently changes the published version. Concurrent/repeated clone requests reuse the existing next draft.

## Validation rules
- Targets: 1–20 questions, matching MCQ/coding counts, exact Decimal-based marks, one attempt, coherent date/result visibility settings, valid MCQ answer structure and negative-marking rules.
- Topic targets, if supplied, must match actual marks by topic; they are not another score multiplier.
- Coding: existing bounded limits, allowed languages, nonempty references, samples, positive-weight hidden cases and zero-weight samples.
- Policy identifier records output comparison and the planned weighted-hidden grading convention. This milestone does NOT award candidate scores. Candidate grading will use maximum marks × passed hidden weight / total hidden weight, with a defined rounding policy before that feature ships. MCQ penalties and test weights are frozen now.
- No custom checker or floating-point tolerance is implemented. Later coding modes preserve Python/JavaScript function harnesses, add complete-program SCRIPT execution for other languages, and run SQL queries against a fresh SQLite database populated by each test's fixture SQL.
- The execution fingerprint covers endpoint and language IDs; policy changes invalidate eligibility. After changing the Judge0 installation/runtime version, save and revalidate affected drafts rather than reusing old evidence. Automatic remote image/version attestation is not implemented.

## Durability, retries and bounds
- State: QUEUED → RUNNING → PASSED / FAILED / UNAVAILABLE; edits/revocation can make evidence STALE.
- Closing the browser does not cancel work. Restarted workers reclaim expired leases; allow up to 120 seconds. Stored Judge0 tokens are reused after a normal worker restart.
- If the process crashes after Judge0 accepts a submission but before its token is persisted, a reference execution may be duplicated. This is at-least-once recovery, not an exactly-once promise. Candidates are not involved in these validation jobs.
- Provider polling window: 90 seconds per execution, separate from code CPU/wall limits. Slow/unavailable infrastructure produces UNAVAILABLE.
- Retry validation requeues unavailable work and preserves already completed case outcomes. Failed/stale content needs a saved new revision before another independent run. Configuration changes likewise require a new revision when retrying incompatible evidence.
- The local worker processes sequentially to protect the VM. Up to 10 active validation runs per organization are allowed by the service check; this is a prototype backlog guard, not a global/perfect distributed quota. Larger deployment needs dedicated fairness, quotas and load tests.
- Source/hidden inputs and raw execution tokens are not returned by the status API. Private authors see case position/language, verdict and available time/memory. Raw compiler/stderr diagnostics are not stored in this patch.
- Final run evidence and final tokens are retained. Earlier unavailable attempt tokens can be replaced on an explicit retry; full per-retry execution-attempt history is future observability work.
- Worker container has a 512 MB / 0.5 CPU limit. Health checks monitor its heartbeat. Docker health status alone does not restart a hung process; process failures restart via unless-stopped. DB outages keep durable jobs queued/recoverable without assigning reference failures.

## Files and migration
New migration: 20261016000400_validation_publication, adding AssessmentValidation and ValidationCase plus immutability functions/triggers. Earlier migrations are unchanged and must remain present. New worker config: compose.worker.yaml (standalone, same Compose project name).

New APIs (authorized owning recruiter/admin only, mutations require matching Origin):
- GET /api/assessment-versions/:id/validation — safe progress and outcomes.
- POST same route — {revision}; returns accepted durable validation ID (202).
- POST /api/assessment-versions/:id/publish — {revision}; freezes eligible version (200); repeated publication of the same revision is idempotent.
- POST /api/assessment-versions/:id/new-draft — {revision}; copies published content to next draft (200).
Existing authoring writes remain draft-only and invalidate prior validation.

## Installation — start with backup and preflight
In Windows PowerShell:
```powershell
Set-Location "C:\Users\ASUS\Desktop\recruitlab"
Compress-Archive -Path .\app,.\components,.\lib,.\prisma,.\scripts,.\tests -DestinationPath (".\Before-Publishing-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
```
This is a source backup only. Back up the application database as well before applying the migration (native PostgreSQL 17 path):
```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -d recruitlab -W -F c -f (Join-Path $env:USERPROFILE ("Desktop\recruitlab-before-publishing-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".dump"))
if ($LASTEXITCODE -ne 0) { throw "Database backup failed. Stop before applying the migration." }
```
Enter the native PostgreSQL postgres password at its hidden prompt, not in chat. A successful backup normally produces no console output. The dump contains private application data; keep it private and do not include it in source uploads. It is outside the bind-mounted project folder. Keep backups outside public/shareable folders.

Extract the patch into a separate folder, then MERGE its app/components/lib/prisma/scripts/tests folders into the existing project, replacing matching files. Copy compose.worker.yaml into the project root. Do not delete the existing folders, change secrets, replace compose.dev.yaml or remove previous migrations.

Verify all four print True:
```powershell
Test-Path ".\compose.worker.yaml"
Test-Path ".\scripts\validation-worker.ts"
Select-String -Path ".\scripts\db-safety.mjs" -Pattern "20261016000400_validation_publication" -Quiet
Select-String -Path ".\prisma\schema.prisma" -Pattern "model AssessmentValidation" -Quiet
```
Validate both configurations and run the non-modifying database preflight:
```powershell
docker compose -f compose.dev.yaml config --quiet
docker compose -f compose.worker.yaml config --quiet
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check
```
STOP if any check fails. Send sanitized output, never .env contents or API/database credentials.

## Apply — only after preflight succeeds
Ensure Docker Desktop is running. Stop application processes that use the shared Prisma Client before generating the new one:
```powershell
docker compose -f compose.dev.yaml stop web
docker compose -f compose.worker.yaml stop validation-worker
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply
```
If migration fails, STOP. Do not run reset, db push, upgrade Prisma, remove old migrations or manually mark it successful. Preserve output for review. The orphan-container warning from standalone maintenance/worker configs is expected; do not use --remove-orphans.

After successful migration/client generation:
```powershell
docker compose -f compose.dev.yaml up -d web
docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs
```
The database check must pass and verify all nine immutability triggers are enabled.

## Start worker
Keep Ubuntu/Judge0 and the Windows SSH tunnel running. Existing .env.local must contain the already verified JUDGE0_AUTH_TOKEN, JUDGE0_PYTHON_ID=71, JUDGE0_JAVASCRIPT_ID=63 and app DATABASE_URL. Configure additional language IDs from that Judge0 instance's `/languages` endpoint when those languages are selected; IDs vary by installation. Do not copy migration credentials into runtime settings.
```powershell
docker compose -f compose.worker.yaml up -d validation-worker
docker compose -f compose.worker.yaml ps
docker compose -f compose.worker.yaml logs --tail 30 validation-worker
```
Expected startup: Validation worker started; bounded sequential reference execution enabled.
No image rebuild or dependency upgrade should be needed: the existing development image already includes Prisma/tsx and the new code is bind-mounted. If the image is missing, review the existing image/build setup instead of starting a new PostgreSQL container.

## Real-service acceptance test
Do this before publishing your real assessment:
```powershell
$qaAdminEmail = Read-Host "Existing RecruitLab admin email for local QA"
docker compose -f compose.dev.yaml exec web node scripts/publication-smoke.mjs --admin-email "$qaAdminEmail"
Remove-Variable qaAdminEmail
```
Uses an EXISTING active admin for fixture attribution, never creates/promotes an admin or requests an admin password. Creates synthetic organizations/recruiters/assessment, executes actual reference code on your Judge0, tests deliberately wrong/corrected solutions, duplicate request IDs, stale evidence, publication guards through HTTP and direct DB writes, preview privacy and independent draft cloning. Allow several minutes. Run with the worker active, not against production/shared live hiring data.

Cleanup archives/disables synthetic fixtures and revokes sessions. Published synthetic evidence stays immutable and audit history is retained; test rows are not erased. Real accounts/assessments are not modified. If a queued test is interrupted, fixture cleanup disables its users/orgs; the worker will mark remaining ineligible work stale. Review cleanup warnings before shared use.

## Manual acceptance
Open your saved assessment in the recruiter dashboard:
1. Click Validate saved assessment; it should show QUEUED/RUNNING and eventual PASSED or meaningful failure/unavailability.
2. For UNAVAILABLE, inspect worker/tunnel/VM, restore service and retry. Never manually change validation rows to PASSED.
3. Save a question/settings change after a passed run: Publish must become unavailable until the new revision passes.
4. Preview and review all private author content before publishing. Click Publish reviewed version and confirm review.
5. Published version must reject edits/removal. Create editable next version, edit/save it and verify the published original is unchanged.
6. In a synthetic test only, stop the worker during a long validation, restart it and allow the lease window to expire; work should resume without needing the browser open.
7. In a synthetic test only, interrupt the tunnel during validation. Confirm unavailable infrastructure is not labeled an incorrect reference solution, then restore and retry.

Do not simulate outages during someone else's test. Keep the current development service private.

## What was tested before delivery
- Prisma schema validation/client generation.
- 38 unit/integration tests, including a local mock Judge0 HTTP server testing auth, base64 Unicode, limits, isolated execution payload and safe provider errors.
- TypeScript checks and Next.js production build.
- 20 local HTTP/UI checks: anonymous/CSRF rejection and responsive validation/publish/frozen-version controls. UI lifecycle responses were mocked.
- No live PostgreSQL/Judge0/Docker engine was available in preparation. The migration/trigger execution, actual worker leases/restarts and live publication transactions are NOT yet verified on your machine. Use the real-service acceptance test and manual checks above; passing mock tests does not establish those behaviors.

## Next — real email invitations and candidate attempts
Publishing does not send emails or let candidates start tests. The next milestone will add invitation/outbox records, an email provider, token expiry/revocation/recipient binding and a reachable HTTPS app URL. Localhost URLs cannot serve remote candidates. Candidate autosave/deadlines, durable grading, scores and reports follow the same immutable-version lifecycle. AI generation and analysis remain future modules; they will reuse normal validated drafts/versions, not a separate assessment system.
