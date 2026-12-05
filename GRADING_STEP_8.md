# RecruitLab — Step 8: public sample runs and deterministic grading

Incremental patch for the completed Step 7 candidate-attempt baseline. This is not a replacement project. Back up before merging. Do not delete existing folders, reset a database, use `db push`, remove Docker volumes, remove orphan containers, upgrade Prisma, or edit old migrations.

## What this adds

- Candidate **Run saved code on samples**: pending answers save first; the immutable saved code revision runs through your existing private Judge0. Public output and compiler/runtime diagnostics are truncated to 8,000 characters each and rendered as plain text.
- Samples do not contribute to final marks. One sample job per saved code ID; maximum 50 distinct sample jobs per attempt, one active sample job per attempt. The same saved revision reuses its result. Unchanged starter code is saved as a first revision before running.
- Automatic final grading after manual submission or server expiry. Only final server-saved answers and their selected immutable code revisions are used. Closing the browser is irrelevant to grading.
- Correct MCQs earn their full marks. Incorrect MCQs incur the frozen per-question penalty only if negative marking is enabled. Unanswered MCQs and blank code earn zero.
- Coding marks use **hidden cases only**, proportional to passed positive weights. Round half-up to two decimal places once per question using integer hundredths. Samples have zero scoring weight. Add signed question scores, then floor the assessment total at zero.
- Normalization matches reference validation: CRLF becomes LF, trailing whitespace is ignored, leading whitespace is significant. This is not a special checker or independent proof that an authored problem/test is correct.
- Compilation/runtime/time-limit/wrong-output failures are candidate outcomes. Provider errors, malformed results, lost receipts and provider-result timeouts are infrastructure failures, not wrong answers. An incomplete grading job has **no final score**, not zero.
- Candidate result visibility follows the frozen setting: `RECRUITER_ONLY` never discloses marks; `AFTER_SUBMISSION` discloses completed grading after submission/expiry; `AFTER_CLOSE` waits until the configured closing time. Keys, private explanations, hidden inputs/expected outputs, reference code and hidden raw execution output are never returned by candidate result endpoints.
- A **View candidate results** link opens the version-specific recruiter/admin results page. It shows final scores, private final-source review and case verdict/weight/metrics. Existing ownership and organization permissions remain: same-organization peer recruiters do not inherit access to someone else's assessments. Admins have platform-wide access to active assessment workspaces but cannot rewrite completed scores or frozen answers.
- Completed grades and resolved case evidence are immutable. Retry is only for unavailable jobs, not a way to change a successful score.

The new worker discovers already SUBMITTED/EXPIRED attempts belonging to active users, accepted invitations and active/unarchived organizations/assessments. **Your earlier three-minute attempt can be graded automatically when this worker starts; no timer or attempt is restarted.** Archived/disabled QA fixtures are skipped. No new email invitation is necessary to view that result.

## Architecture / limits

No new npm dependency or Docker image is required for this patch. Reuse the existing `recruitlab-development-web:latest` image, bind-mounted source, shared dependency volume, native Windows PostgreSQL and private Judge0 VM/tunnel. A new `grading-worker` service uses `.env.local`, overrides only the container's Judge0 URL to `http://host.docker.internal:2358`, exposes no ports, and defaults to 512 MB / 0.5 CPU. Existing workers retain their roles. Never run candidate code in Next.js.

One grading-worker process performs provider operations sequentially and prioritizes an existing pending provider receipt before submitting another case. Between resolved cases it yields to older jobs for queue fairness. A provider outage/crash can leave an uncertain execution in transit, so this is not a provider-level global concurrency guarantee. Durable PostgreSQL jobs have 120-second leases and a 90-second provider-result timeout. Three automatic failure attempts use bounded backoff; explicit retries allow at most six cumulative failures. Resolved outcomes survive retries. An explicit retry discards unfinished provider receipts so a lost submission can be recreated. A crash between provider acceptance and receipt persistence can also cause duplicate provider execution: delivery is **at least once**, not exactly once; the authoritative final grade is still unique per attempt. Do not add worker replicas without reviewing VM capacity/concurrency.

The patch itself is small and reuses the image. New grading records, sample diagnostics and Judge0 submission history still consume disk as usage grows. Do not manually delete database/containerd/VM files to reclaim space. These are controlled-development limits, not an internet-scale load test.

No AI evaluation, custom-input runs, ranking, plagiarism/proctoring claims, rescore overrides, standalone email verification or password recovery are added. Gmail sender/settings and invitations are unchanged. Localhost invitation links still work only on this computer; reaching other laptops requires the separate controlled HTTPS/production hosting gate, not a public tunnel to this development server.

## Installation — do one stage at a time

### 1. Back up before merging

In Windows PowerShell:

```powershell
Set-Location "C:\Users\ASUS\Desktop\recruitlab"
Compress-Archive -Path .\app,.\components,.\lib,.\prisma,.\scripts,.\tests,.\package.json,.\package-lock.json -DestinationPath (".\Before-Grading-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -d recruitlab -W -F c -f (Join-Path $env:USERPROFILE ("Desktop\recruitlab-before-grading-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".dump"))
$LASTEXITCODE
```

Enter the PostgreSQL `postgres` password at its local prompt, not in chat. **Continue only if the last exit code is 0.** The ZIP is a source backup, not a database backup. Keep these backups; never overwrite the successful dump with a failed attempt.

### 2. Stop the four application services

```powershell
docker compose -f compose.dev.yaml stop web
docker compose -f compose.worker.yaml stop validation-worker
docker compose -f compose.mail.yaml stop mail-worker
docker compose -f compose.attempts.yaml stop attempt-worker
```

If a grading worker was already installed during a previous attempt, stop it as well. Leave native PostgreSQL running. Keep the Judge0 VM and SSH tunnel available for later acceptance checks.

### 3. Merge the patch

Extract the ZIP to a separate folder. Copy its `app`, `components`, `lib`, `prisma`, `scripts` and `tests` folders into the existing project, merging folders and replacing the matching files. Copy `compose.grading.yaml` and this guide into the project root. Do not delete existing project folders first. If you made custom changes to files listed in the manifest, review those against your backup before replacing them.

**Preserve:** all six existing migration folders; `.env.local`, `.env.mail`, `.env.migrations`; your existing compose files, Judge0 endpoint/language IDs/token; package files, Dockerfile, `.dockerignore` and `next.config.ts`. The patch intentionally does not contain replacements for those configuration files. It replaces `prisma/schema.prisma` and DB safety scripts and adds **only migration 007**.

### 4. Check the merged files and preflight — stop here for review

```powershell
Test-Path ".\compose.grading.yaml"
Test-Path ".\scripts\grading-worker.ts"
Test-Path ".\scripts\grading-smoke.ts"
Test-Path ".\prisma\migrations\20261016000700_candidate_grading\migration.sql"
Select-String -Path ".\scripts\db-safety.mjs" -Pattern "20261016000700_candidate_grading" -Quiet
docker compose -f compose.grading.yaml config --quiet
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check
```

Expect five `True` lines, quiet valid Compose configuration and successful preflight with no schema changes. Share that output before proceeding if following the guided installation. Orphan warnings are expected with separate Compose files sharing this project name; **never add `--remove-orphans`**.

### 5. After successful preflight/review: apply and check

All application workers must remain stopped while the shared Prisma client is regenerated.

```powershell
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply
docker compose -f compose.dev.yaml up -d --force-recreate web
docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs
```

Expect migration `20261016000700_candidate_grading`, seven migration folders recognized, and a PASS including grading-model reads and all 16 enabled guards. This migration adds `GradeJob`, `GradeQuestion`, `GradeCase` and three grading guards. It does not reset or rewrite attempts, source or old migration history. Stop if anything fails; do not try `db push`, reset or permission broadening. No `npm ci` or image build is required because dependencies did not change.

### 6. Start all workers

```powershell
docker compose -f compose.worker.yaml up -d --force-recreate validation-worker
docker compose -f compose.mail.yaml up -d --force-recreate mail-worker
docker compose -f compose.attempts.yaml up -d --force-recreate attempt-worker
docker compose -f compose.grading.yaml up -d --force-recreate grading-worker
docker compose -f compose.grading.yaml logs --tail 30 grading-worker
```

Verify the VM and the existing SSH tunnel are running. This is the existing tunnel command, in a separate PowerShell window; don't start another copy if it is already listening:

```powershell
ssh -N -L 127.0.0.1:2358:127.0.0.1:2358 -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -p 2222 harmilap@127.0.0.1
```

### 7. Native acceptance — isolated synthetic fixtures, no mail

```powershell
$qaAdminEmail = Read-Host "Enter your existing RecruitLab admin email"
docker compose -f compose.dev.yaml exec web node --conditions=react-server --import tsx scripts/grading-smoke.ts --admin-email "$qaAdminEmail"
Remove-Variable qaAdminEmail
```

Use your existing admin, not a database administrator. This script attributes synthetic fixtures to that admin; it does not create/promote an admin or change a real assessment. It creates a separate synthetic recruiter, organization, assessment and seven candidates, validates the reference code through the existing validation worker, tests a real candidate sample run, submits seven attempts, and checks final totals `3.00, 0.00, 20.00, 20.00, 20.00, 20.00, 20.00`. It checks deduplication, private DTOs, peer isolation, CSRF, revocation and immutable grades. Allow several minutes; do not interrupt with Ctrl+C. It archives/disables its own fixtures in `finally`, revokes their sessions/invitations, retains audit/history and sends no emails. An interrupted run may need fixture cleanup review; do not delete historical evidence yourself.

This is functional concurrency coverage, not a sustained seven-program performance/load test. If it reports infrastructure unavailability, inspect the VM, SSH tunnel and grading-worker logs first. Never turn provider outages into wrong-answer scores.

### 8. Your manual result

As admin/recruiter, open **Assessments → Junior Developer Assessment → published version 2 → View candidate results**. Your expired three-minute attempt should be graded without starting another attempt. With `RECRUITER_ONLY`, the admin/recruiter sees marks but the candidate sees only grading status. To change visibility, duration or questions for a future test, create/edit/validate/publish a **new version**, never rewrite the published version or old attempt.

For a new candidate sample-run demo, use a new eligible assignment/version, accept it with the invited email, explicitly start the timer, enter code, choose **Run saved code on samples**, then finally submit. Public sample success is not a guarantee of hidden-test marks.

## Verification performed before delivery

- 63 unit/regression tests pass, including integer scoring/rounding, negative MCQs, missing/infrastructure evidence, exact visibility boundary, normalization, bounded sample diagnostics and migration safety.
- TypeScript check and production build pass in an isolated verification copy.
- All seven migrations applied in an isolated embedded PostgreSQL engine. Sample/final workflow, weighted score + MCQ penalty, worker claim SQL, and 13 rejected invalid/immutable/private-evidence mutations passed. This does not replace native Windows PostgreSQL migration/role checks.
- 24 HTTP/UI checks passed across desktop and mobile, covering authentication/Origin rejection, save-before-run, saved-revision request, sample feedback, submission, withheld/revealed marks, private author review and no horizontal overflow. Lifecycle data was mocked; this is not evidence of live Judge0 grading.
- Native Windows PostgreSQL + your actual Judge0 VM acceptance remains to be run with `grading-smoke.ts` after installation. No claim is made that it has already passed on your computer.
