# RecruitLab Step 7 — candidate attempts, persistence and final submission

## Scope: one consistent assessment lifecycle

Requires the installed Step 6 email/invitation patch. This is an incremental patch, not a replacement project.

Recruiter publishes an immutable assessment version → invitation email → matching candidate explicitly accepts → assignment page → explicit Start assessment → one server-timed attempt → question delivery and saved answers → manual final submission OR server deadline → immutable saved answer set → deterministic grading in the NEXT milestone.

Implemented here:
- Start/resume, one attempt per candidate and published version; repeated starts return the same attempt.
- Eligibility, ownership, availability and question/option/language checks on the backend.
- Database-clock start and deadline; deadline is min(start + duration, assessment closing time).
- MCQ choices, Monaco source editor with plain-text fallback, explicit Save now, change-only autosave every five seconds.
- Refresh recovery from server-saved answers, visible unsaved/error states, idempotent lost-ack retries, per-answer optimistic revisions and cross-tab conflict handling.
- Append-only changed-code revisions and an authoritative pointer to the selected last saved code.
- Idempotent final submission with whole-attempt revision checking; last saved answers lock on submission/timeout.
- A small deadline worker that finalizes due attempts without an open browser. Requests also reconcile expired attempts and always reject late saves.
- Candidate receipts with status/counts, not correctness marks. Expiry means finalized saved answers, not an automatic incorrect score.

Not implemented: candidate sample runs, candidate Judge0 grading, MCQ marking, result publication, recruiter attempt reports/leaderboards, extensions/retakes, public HTTPS deployment, AI. The independent practice editor and working reference-validation Judge0 adapter are unchanged. Do not use practice Run/Submit as an assessment grader: its submissions are not linked to assessment attempts.

## Deployment and disk space

Keep native Windows PostgreSQL 17, the existing application Docker image, and the existing Judge0 VM on the same computer. No new database, VM, image build or npm dependency is required for this development patch. Existing source bind mounts and shared node_modules volume are used; migration regenerates Prisma Client for all stopped/recreated processes.

The new attempt-worker uses the SAME existing image as the other workers, not another copy of Judge0 or another compiler installation. Its memory limit is 256 MB (not a disk allocation). Production image/deployment changes remain a later task; this no-rebuild procedure applies to your current bind-mounted development setup.

Storage controls: each saved source is at most 32 KiB UTF-8; up to 2,000 changed-code revisions per attempt across all coding questions. Identical retries/unchanged code do not append revisions. At that cap, raw source alone could reach about 62.5 MiB per attempt, before indexes, WAL and backups; this is an upper bound, not expected ordinary usage. Existing saved work remains submit-able if the revision cap is reached; keep a code copy and contact the recruiter rather than assuming further edits saved. No recording, video or local AI models are added. History is retained for audit/future review, not silently purged. A reviewed retention policy is still needed before real recruitment use.

## Data model and API map

- Attempt: candidate + accepted invitation + exact AssessmentVersion, fixed start/deadline, state, global revision, finalization timestamp. Unique invitation and unique candidate/version prevent resets through double-clicks or invitation resends.
- AttemptAnswer: unique attempt/item, revision, MCQ option OR selected CodeSubmission pointer. It freezes when the attempt closes.
- CodeSubmission: immutable source, language, item, attempt, revision and timestamp. These are saved code revisions, NOT execution verdicts. The final AttemptAnswer pointer identifies the selected code for future grading.
- Invitation state remains ACCEPTED; attempt state is separately IN_PROGRESS, SUBMITTED or EXPIRED. Future evaluation will have its own status rather than misusing invitation states.
- Published version, ordered items, marks/penalties, keys, hidden tests and reference solutions retain existing immutability. Final answers stay associated with those original rules and test cases for later reproducible scoring.

| Method/path | Body / response | Authorization and state |
|---|---|---|
| GET /api/candidate/assignments/:id/attempt | {attempt:null or receipt} | Matching accepted candidate only. Does not start a timer; may reconcile an already-due attempt. |
| POST same path | strict {} → {attempt:receipt} | Explicit start/resume. Published, accepted, available and active organization/user. |
| GET /api/candidate/attempts/:id | {attempt,assessment,questions} | Owner only, eligibility rechecked. Questions only while IN_PROGRESS; query-level sample/public-field allowlist. |
| PUT /api/candidate/attempts/:id/answers/:itemId | {kind:"MCQ",revision,optionId:UUID or null} OR {kind:"CODING",revision,language,sourceCode} | Own, open, before database deadline, item belongs to version, option/language valid. Revision conflict → 409; late/closed → 409 with receipt. |
| POST /api/candidate/attempts/:id/submit | {revision} → {attempt:receipt} | Own eligible attempt; revision must match saved state. Already final returns same receipt; deadline wins over a late manual request. |

Receipt fields: id, state, revision, startedAt, deadlineAt, finalizedAt, serverNow, answeredCount, totalQuestions. No correctness verdict/score is implied by answeredCount. API writes retain existing session/Origin checks. Unknown/foreign attempts return 404. Body fields cannot assign candidate, time, score or permissions. Responses are no-store.

Three additional database triggers protect attempt identity/timing/final state, question/option/code linkage and closed answer writes, and append-only code revisions. Runtime check expects 13 protection triggers in total. Candidate code is stored as text, never executed in Next.js. Raw source, answers, secrets and full request bodies are not audit-log payloads.

## Timing, outages and recovery rules

- The PostgreSQL clock sampled after locks is authoritative. A browser countdown is only a display. A request sent before the deadline is not guaranteed accepted if it reaches the serialized database write after the deadline.
- Changing the browser clock, refreshing, closing tabs or stopping a worker does not extend deadlineAt. Keep the service computer's time accurate.
- The deadline worker normally checks every two seconds, with bounded batches/row locks. EXPIRED.finalizedAt is the logical deadline; processing may occur later, recorded in the audit event timestamp. If the worker/database is down, overdue state is reconciled when it returns or on an authorized request. Late answers remain rejected even before the worker processes the row.
- Final submission freezes saved rows only. The UI first flushes pending saves and submits the acknowledged attempt revision. Conflicting tabs do not silently overwrite each other; writes pause and request copying/reloading saved work. Use one tab per attempt.
- During a network failure, unsaved edits remain ONLY in the open tab's memory. The UI retries, warns on navigation where supported, and offers a code download. Refresh recovers server-saved work, NOT unacknowledged offline edits; closing/crashing the tab can lose those edits. No promise of full offline recovery. Downloads contain your code and should be kept private.
- On session expiry, sign in in a new tab, return and retry before deadline. Browser/server outages do not automatically grant extra time; extensions are not implemented in this prototype.
- Language switching requires saving pending work and confirmation; switching loads that language's starter code. Previously saved code remains in history. The UI does not maintain independent unsaved per-language branches.
- At timeout, only accepted server saves are final. Incomplete/unanswered questions remain unanswered; grading policy is not calculated in this milestone.
- Revocation, account/organization disabling or assessment archival blocks further candidate access. Existing evidence is retained. Revoked in-progress attempts remain inaccessible and are finalized when due; no automatic retake.

## Install A — backup, stop and merge

Use Windows PowerShell from the project root. No new mail settings or passwords are needed.

```powershell
Set-Location "C:\Users\ASUS\Desktop\recruitlab"
Compress-Archive -Path .\app,.\components,.\lib,.\prisma,.\scripts,.\tests,.\package.json,.\package-lock.json -DestinationPath (".\Before-Attempts-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -d recruitlab -W -F c -f (Join-Path $env:USERPROFILE ("Desktop\recruitlab-before-attempts-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".dump"))
$LASTEXITCODE
```

Database backup must exit 0. Source ZIP is not a database backup. Keep dumps private; they include application records.

```powershell
docker compose -f compose.dev.yaml stop web
docker compose -f compose.worker.yaml stop validation-worker
docker compose -f compose.mail.yaml stop mail-worker
```

If already installed from a previous attempt, also stop attempt-worker using its Compose file before migration. Do not interrupt active real candidate attempts to deploy a patch.

Extract this patch into a separate folder, then copy its contents into the existing project, merging folders and replacing matching files. Add compose.attempts.yaml at the project root. Do not delete project directories first.

Preserve .env.local, .env.mail, .env.migrations, existing Compose files, Dockerfile.dev, next.config.ts, .dockerignore/.gitignore, package.json/package-lock.json and all FIVE existing migration folders. The patch adds only the sixth migration folder. Do not rerun configure-mail.ps1, change Gmail credentials or republish your real assessment.

```powershell
Test-Path ".\compose.attempts.yaml"
Test-Path ".\components\attempts\attempt-workspace.tsx"
Test-Path ".\scripts\attempt-smoke.ts"
Test-Path ".\prisma\migrations\20261016000600_candidate_attempts\migration.sql"
Select-String -Path ".\scripts\db-safety.mjs" -Pattern "20261016000600_candidate_attempts" -Quiet
```

All five should return True. Stop and share results before migration if uncertain.

## Install B — preflight, apply, recreate

```powershell
docker compose -f compose.attempts.yaml config --quiet
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check
```

Check must pass and makes no schema changes. Orphan warnings for sibling services are expected. Never use --remove-orphans.

Only after successful backup/preflight:

```powershell
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply
docker compose -f compose.dev.yaml up -d --force-recreate web
docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs
```

Expected: migration 20261016000600_candidate_attempts applied, Prisma Client regenerated, database check PASS including attempt models/protections. If any step fails, stop; do not reset/push/drop the database. Retain pinned Prisma version despite optional upgrade banner. No npm ci/image build is needed for this patch on your current Step 6 bind-mounted setup.

Then recreate existing workers (all share regenerated Prisma Client) and start the new one:

```powershell
docker compose -f compose.worker.yaml up -d --force-recreate validation-worker
docker compose -f compose.mail.yaml up -d --force-recreate mail-worker
docker compose -f compose.attempts.yaml up -d --force-recreate attempt-worker
docker compose -f compose.attempts.yaml logs --tail 30 attempt-worker
```

Expected startup: `Attempt worker started; server deadlines finalize saved answers. No grading is performed.` Wait for health if initially starting. Keep PostgreSQL/Docker Desktop available. Judge0 VM/tunnel and validation worker are needed for reference validation, not for saving candidate answers. Mail worker is needed for queued emails, not for resuming an already accepted attempt.

## Install C — live seven-candidate acceptance test

Requires the existing active admin email for fixture attribution, application, validation/attempt workers and working Judge0 VM/tunnel. This test creates seven synthetic candidate accounts/accepted assignments directly as trusted local fixtures; it does NOT bypass the production candidate APIs for starting/saving/final submission. Email acceptance was covered in Step 6. It sends NO EMAILS and creates/promotes no administrator. It creates its own assessments and validates references through the existing publication workflow; no real account/assessment is edited.

```powershell
$qaAdminEmail = Read-Host "Enter your existing RecruitLab admin email"
docker compose -f compose.dev.yaml exec web node --conditions=react-server --import tsx scripts/attempt-smoke.ts --admin-email "$qaAdminEmail"
Remove-Variable qaAdminEmail
```

Allow several minutes. It prints progress, including an intentional wait of up to 90 seconds for a closing-window deadline. Do not press Ctrl+C while healthy. It checks seven concurrent starts/saves, duplicate starts, question/recipient isolation, MCQ/code persistence, refresh reads, revision conflicts, lost-ack retry, code history, immutable duplicate finalization, availability, revocation, late-write denial and deadline-worker expiry without browser requests. This is a small functional concurrency test, not a full performance/capacity benchmark or candidate-grading load test.

On completion, synthetic accounts/organizations are disabled, assignments revoked and assessment archived; audit, published questions, attempts and source history remain. Any still-open synthetic attempts become inaccessible and are finalized at their original deadline by the worker. Interrupted cleanup is not guaranteed: share safe errors before rerunning. Never send environment files, session cookies or invitation tokens.

## Install D — manual candidate test

1. On THIS Windows computer, sign in with the candidate account that already accepted your real invitation. Use a separate profile from the recruiter.
2. Open the accepted assignment; it now shows Start assessment (or Resume/receipt if already started).
3. Start only when ready. The one permitted attempt begins immediately after confirmation; no reset/extension UI exists. Use a separate disposable assessment/candidate if you need repeated demonstrations.
4. Select an MCQ choice, wait for saved status or click Save now. Open the coding question, enter code, and save.
5. Refresh after a confirmed save: choices/code and original deadline must return. Switch questions without losing pending edits; use one tab for the attempt.
6. To demonstrate connection recovery, disconnect briefly while editing, keep the tab open, reconnect and save BEFORE deadline. Do not expect closed-tab offline edits to survive.
7. Final submit should flush saves, return SUBMITTED and lock editing. Reload/repeated submission must keep the same attempt/receipt. A timeout should instead show EXPIRED with saved answers retained.
8. No score or code Run button should be claimed yet. Those arrive with grading in the next milestone.

Localhost email/application links still work only on the service computer. Remote HTTPS, production-mode hosting and access/security testing remain a separate prerequisite before inviting people on other devices. Never expose native PostgreSQL or Judge0 publicly.

## Verification report and limits

Passed in the agent workspace: 53 automated tests; TypeScript checking; production build after removing temporary QA routes; 24 schema/trigger checks using an isolated embedded PostgreSQL engine across all six migrations; 22 local HTTP/browser checks including desktop/mobile Monaco, saved refresh, network retry, conflicts, submission flush, expiry display and explicit-only start.

The embedded engine checks validate SQL/guard behavior but are not your native PostgreSQL/Prisma deployment or a concurrency benchmark. Browser lifecycle API responses were mocked. Your Windows database, Docker services, real seven-candidate HTTP test and VM were not available in this workspace. Run the supplied live acceptance script and manual checks before calling the milestone complete. No new dependencies, private environment files, temporary QA routes, node_modules, build outputs or prior migrations are shipped.

Next milestone: add durable candidate execution/evaluation jobs, public sample runs, validated hidden-case grading, MCQ correctness, deterministic marks and reproducible results. Infrastructure failures must remain unscored/retryable, not incorrect. Future AI consumes the same immutable question version, saved final source/history and execution evidence; it does not replace authoritative correctness scoring or invent reasoning evidence.
