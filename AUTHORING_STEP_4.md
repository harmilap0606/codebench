# RecruitLab — Step 4: manual assessment drafts (Phase 2A)

## Prerequisites and deployment
Install over the existing working RecruitLab project after both identity and authentication migrations have passed. This is an incremental source patch, not a replacement project.

Deployment remains unchanged:
- Next.js web application in Docker Desktop, Windows browser at http://127.0.0.1:3001.
- Application PostgreSQL 17 installed natively on Windows; container connects through host.docker.internal:5432 using recruitlab_app.
- Migration container uses recruitlab_migrator and the separate .env.migrations file.
- Judge0 stays in its existing Ubuntu VirtualBox VM, with its own internal database and Redis. Nothing in this patch changes or enables its container connectivity.
- No new database server, public port, AI service, or email provider is introduced.

## Included
Recruiter-owned drafts, structured assessment settings, MCQs, stdin/stdout coding questions, sample/hidden cases, per-language starter/reference code, explicit save/resume, optimistic revision conflicts, editing/removal, and a candidate-safe preview. Administrators can access all active-organization assessments; recruiters can access only their own, including when another recruiter belongs to the same organization.

Published/frozen enum values reserve the lifecycle, but publishing is deliberately unavailable. Coding fixtures are stored, NOT executed or validated by Judge0 in this milestone. The preview never reports publishable=true. Candidates cannot access these drafts.

Save buttons are required: this authoring milestone does not autosave. Question order is append order; reordering is not implemented. Removing a question unlinks it from the draft but retains its private historical records. No reusable question-bank interface is provided yet.

Job title, description, skills, experience and rules are stored on AssessmentVersion so a later publication can freeze the actual configuration. A separate reusable JobRequirement resource is not needed yet. Question, QuestionVersion, AssessmentItem, options, language configurations, topic weights and test cases use relational records, not an opaque test JSON blob. Money uses Decimal. Runtime requests enforce permissions, ownership, structure, and draft revision; candidate previews explicitly exclude answer keys, hidden cases and reference solutions.

## Merge safely
1. In PowerShell, enter C:\Users\ASUS\Desktop\recruitlab.
2. Make a source backup (this is NOT a PostgreSQL backup):

```powershell
Compress-Archive -Path .\app,.\components,.\lib,.\prisma,.\scripts,.\tests -DestinationPath (".\Before-Authoring-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
```

For valuable existing database records, also take a PostgreSQL backup using your normal pg_dump/pgAdmin procedure before applying migrations.

3. Extract this ZIP into a separate folder. Copy its app, components, lib, prisma, scripts and tests folders into the existing project, MERGING folders and replacing matching files. Do not delete destination folders.

Existing files replaced:
- prisma/schema.prisma
- scripts/db-safety.mjs
- scripts/db-check.mjs
- components/auth/portal.tsx
- app/recruiter/page.tsx

Other files are additions. Keep BOTH older migration folders. Do not overwrite .env.local, .env.migrations, Docker files, package files or next.config.ts. The existing Step 3 db-migrate.mjs already reads migrationNames dynamically; do not revert it to an older copy.

## Preflight — all three checks must print True
```powershell
Set-Location "C:\Users\ASUS\Desktop\recruitlab"
Test-Path ".\app\recruiter\assessments\page.tsx"
Select-String -Path ".\scripts\db-safety.mjs" -Pattern "20261016000300_assessment_drafts" -Quiet
Select-String -Path ".\prisma\schema.prisma" -Pattern "model AssessmentVersion" -Quiet
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check
```

If any check fails, stop and review the copied files. If Docker reports its engine pipe missing, open Docker Desktop and wait for the Linux engine; do not reinstall or reset it.

## Apply only after preflight succeeds
```powershell
docker compose -f compose.dev.yaml stop web
docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply
```

If apply fails, stop and share the error without credentials. Do not continue as if it succeeded. After success:
```powershell
docker compose -f compose.dev.yaml up -d web
docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs
```

Expected new migration: 20261016000300_assessment_drafts. This adds nine assessment-authoring tables. The migration script regenerates the shared Prisma Client and preserves runtime restrictions.

The maintenance Compose orphan warning about the web container is expected because the two files declare different services. Do NOT use --remove-orphans. Do NOT run prisma migrate reset, db push, or the Prisma major-version update suggested by its banner. Do not use the original default Compose file to start another PostgreSQL server.

## Manual acceptance checks
1. Use an account granted recruiter access by the administrator. Open /recruiter/assessments on the port-3001 site.
2. Create a draft with title, job title and description in your organization.
3. Set target marks 20, target MCQs 1 and coding questions 1; save settings.
4. Add a 10-mark MCQ with exactly one correct option; save.
5. Add a 10-mark coding question with input/output formats, constraints, a supported language/reference solution, at least one sample and one hidden case; save. This does not execute the reference solution yet.
6. Refresh or sign out/in. Verify saved settings and questions remain.
7. Preview the saved draft. No correct-option indicators, hidden cases or reference solutions should appear. Publishing remains disabled even when counts/marks match.
8. Open the same draft in two tabs. Save one, then save the stale other tab: expect a revision conflict instead of silently overwriting. Refresh the stale tab before editing again.
9. Another recruiter must not access this draft, even in the same organization; candidates must not access authoring routes.

## Optional local HTTP/database acceptance test
Only after migration and db-check pass:
```powershell
$qaAdminEmail = Read-Host "Existing admin email for local QA"
docker compose -f compose.dev.yaml exec web node scripts/authoring-smoke.mjs --admin-email "$qaAdminEmail"
Remove-Variable qaAdminEmail
```

This script creates isolated synthetic organizations and users through trusted local database test setup, grants synthetic recruiter memberships attributed to an existing active admin, and exercises real HTTP draft operations. It does NOT create/promote an administrator or use an admin password. It checks ownership isolation, save/resume, MCQ/coding records, totals, preview privacy, stale revisions, editing/removal and membership revocation. Cleanup archives/disables synthetic fixtures and revokes their sessions; historical QA/audit records remain. Real accounts and assessments are not modified. If cleanup fails, review the synthetic fixtures before shared use.

## Validation performed before delivery
- Prisma schema validation and client generation passed.
- 26 unit tests passed.
- TypeScript checks and Next.js production build passed.
- 17 local HTTP/UI checks passed, including responsive layouts and mocked save responses.
- No live PostgreSQL instance was available in the preparation environment. Migration execution and transactional persistence must be verified on your Windows database with the checks above. UI mock tests are not evidence of real database writes.

## Remaining aligned milestones
1. Establish private, tested app/worker-to-Judge0 connectivity; retain existing working adapter where appropriate.
2. Validate reference solutions/tests and scoring rules, then freeze/publish immutable versions. Running an AI-generated reference against its own tests will not by itself prove correctness.
3. Add real email invitations tied to a published version: provider credentials server-side, token hashing/expiry/revocation, verified recipient binding, retries/outbox and delivery state. Use a reachable HTTPS app URL for recipients; localhost links will not work on other laptops. Current email warning remains accurate.
4. Candidate attempts, server-enforced deadlines, autosave/history, asynchronous grading and deterministic scores.
5. Recruiter reports/leaderboard, load testing for 5–7 candidates and security/reliability checks.
6. Future AI draft generation and separate evidence-based code analysis, both using the same assessment/version/evaluation lifecycle. No AI implementation in this patch.

This development setup is not ready for public recruitment campaigns. Email verification/recovery, public HTTPS deployment, invitation delivery, durable grading orchestration and production hardening remain outstanding.
