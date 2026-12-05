# CodeBench project map

Reviewed against the repository on 2026-10-28. The repository has 229 tracked
files. This is a practical orientation guide, not a claim that every CSS rule
and every line of every file was read or memorized; the detailed trace focused
on the runtime, authoring, validation, attempts, scoring, workers, schema and
AI integration seams. Reopen the current implementation before changing it.
Secret values, ignored environment files, certificates, dependencies, build
output and vendored Monaco assets were not inspected.

## What this project is

CodeBench is a Next.js web application for recruiter-authored technical
assessments. Its core path is:

1. An administrator creates an organization and explicitly grants recruiter
   membership.
2. A recruiter creates a draft assessment and authors MCQ/coding questions.
3. The versioned draft is structurally checked and its reference solutions run
   against configured test cases by the validation worker and Judge0. New
   function-mode coding questions keep the candidate's solution function
   separate from a private per-language stdin/parser/call/print harness; legacy
   questions continue to run as complete stdin/stdout programs. Assessment
   languages are cataloged separately from the Python/JavaScript practice
   subset; TypeScript, C, C++, C#, Java, Go, Rust, Kotlin, PHP and Swift use
   SCRIPT mode, while SQL is a separate SQLite fixture/query mode.
4. A recruiter reviews and publishes the exact validated revision. Published
   versions and question versions are frozen.
5. Candidates receive email invitations, accept them while signed in with the
   invited email, and complete one timed attempt with server-saved answers.
6. A separate grading worker runs final saved code against hidden cases and
   computes deterministic scores. A separate bounded parser records advisory
   Python/JavaScript syntax metrics; these do not affect scores or ranks.
   Recruiters see answer/code evidence; candidate score visibility follows the
   published assessment rule.

There is also a separate signed-in practice editor and an older curated-problem
practice API. Practice activity does not affect hiring-assessment scores.

AI currently supports recruiter-facing brief extraction and complete assessment
generation into an empty draft. Complete assessment generation uses local
Ollama and a separate queue worker, stores AI provenance, requires an explicit
recruiter review action, and still relies on the existing validation/publication
path. Project brief extraction and full project-bundle generation also use local
Ollama; full bundles are held for recruiter review before acceptance. Gemini
remains available for assessment brief extraction. Automatic verification/repair,
proposals, full conversational voice agents, and AI scoring agents are not
implemented. The brief form supports browser-provided speech-to-text dictation.
The project presentation lists additional agents, plagiarism/proctoring, and
analytics as roadmap concepts. The landing-page team roster naming an "AI & ML
Developer" is not evidence of an implemented AI runtime.

## Runtime shape and boundaries

- **Web:** Next.js App Router, React and TypeScript. `app/` owns pages and API
  route handlers; `components/` owns client and shared UI.
- **Domain/backend:** `lib/` contains schemas, deterministic domain rules, and
  server-only services. Prisma/PostgreSQL are the source of truth for accounts,
  assessments, attempts, invitation/email queues and grading records.
- **Execution:** User/reference code is sent to an independently configured
  Judge0 service through `lib/server/judge.ts`. It is not executed in the web
  process. Request-side limits do not by themselves prove the Judge0 host is
  securely isolated.
- **Workers:** `scripts/ai-generation-worker.ts`, `validation-worker.ts`,
  `grading-worker.ts`, `analysis-worker.ts`, `attempt-worker.ts` and
  `mail-worker.ts` are separate Node processes. Slow work is persisted in
  PostgreSQL, claimed with expiring leases/row locks, and updated by workers;
  worker calls should not be replaced by long synchronous HTTP requests.
- **Practice persistence:** the separate practice/editor path uses private JSON
  files under `.data/`, not the assessment schema. This storage is not suitable
  for ephemeral or multi-replica deployment.
- **Current shared development setup:** README and `TEAM-AIVEN.md` describe
  Aiven PostgreSQL, browser URL `http://127.0.0.1:3001`, and separately started
  workers/Judge0. `Start-Project.ps1` is the current default startup path.
  Compose files are multiple historical/alternative overlays; do not infer the
  active environment by choosing a `compose*.yaml` file at random.

## Request and data conventions

### API route handlers

`app/api/**/route.ts` is normally a thin HTTP adapter:

1. Check same-origin on mutations with `mutationGuard`.
2. Resolve a signed-in user with `requireApiUser` (or the specific admin
   requirement).
3. Validate path IDs and parse strict Zod request schemas.
4. Call a `lib/server/*` domain/service function.
5. Return JSON with an explicit status/cache policy; route failures go through
   `failure` and `ApiError`.

Relevant shared helpers are in `lib/server/http.ts` and
`lib/server/authoring-http.ts`. Avoid adding business rules solely in a route or
client component. New server-only provider code should follow the existing
`import "server-only"` pattern.

### Authorization and persistence

- A new account is a candidate. Recruiter rights are organization membership,
  not a user-selected role. Admin powers are separate.
- Domain reads/writes re-check scope. Assessment authoring uses owner plus
  organization membership (admins can inspect/edit existing drafts but cannot
  create/publish as recruiters).
- Mutations that must stay consistent use Prisma transactions, optimistic
  revision checks, database row locks, and audit events.
- Audit details are intended to be allowlisted summaries; do not put raw prompts,
  candidate source, credentials, bearer tokens, or whole request bodies there.
- Hidden tests, answer keys and reference solutions are private data. Candidate
  DTOs use query-level allowlists; preserve that property in any AI-related API.

### Assessment revisions and code

- `AssessmentVersion.revision` is incremented by draft edits. Validation captures
  a snapshot, digest, policy version and execution profile.
- Publish is allowed only after the **exact current revision/content/policy/
  execution profile** passed validation. A change makes previous validation
  stale.
- Published versions are immutable. Changes start from a cloned next draft.
- Candidate answers use per-answer revision checks and immutable code submission
  revisions. The server/database clock controls attempt deadlines.
- Function-mode submissions contain only candidate function code. Validation
  and grading append the versioned private test harness; the candidate API
  returns only the starter function and execution mode, never the harness or
  reference solution. Existing `SCRIPT` questions retain their complete-program
  execution behavior.
- `lib/assessment-languages.ts` is the assessment catalog for labels, Monaco
  IDs, default modes and per-instance Judge0 environment variable names. At
  most five languages can be enabled per assessment. SQL must be the sole
  language on its question and runs with a per-test fixture in a fresh SQLite
  database. Practice remains Python/JavaScript-only; syntax metrics remain
  parser-backed only for those same two languages.
- Existing scoring is deterministic: MCQ rules plus weighted hidden-test
  execution, integer hundredths and defined rounding. Infrastructure errors
  remain unscored/retryable; they must not be presented as candidate failure or
  a zero score.

## Directory and file map

### `app/`

- `page.tsx`, `landing.module.css`, `globals.css`, `layout.tsx`: public/product
  landing page, global shell and presentation. The landing page includes
  marketing/roster content; it is not the application service layer.
- `login/`, `register/`, `verify-email/`, `invitations/accept/`: account and
  invite entry pages.
- `admin/`, `dashboard/`, `settings/`: administration, role-aware portal
  routing, and account settings.
- `recruiter/`: assessment list/create/edit/preview/validate/publish/invite and
  results pages.
- `candidate/`: assignment list/detail and timed attempt/result pages.
- `practice/`: informational practice page and separate code-editor page.
- `api/`: route files grouped by `auth`, `admin`, `settings`, `assessments`,
  `assessment-versions`, `invitations`, `candidate`, `practice`, `evaluations`,
  `draft`, `workspace`, and `ai`. AI assessment generation has authenticated
  enqueue, status, and review routes and delegates to server-side job services.
  Practice/workspace routes are distinct from the assessment workflows.

### `components/`

- `auth/`: shared portal/navigation, authentication forms, verification,
  profile/password settings, admin controls and appearance/theme.
- `authoring/`: draft editor, question/settings forms and validation/publish
  controls. `draft-editor.tsx` is the likely UI seam for recruiter-authoring
  assistance; keep generation explicitly user-triggered and the output editable.
- `invitations/`: recruiter invitation management and candidate acceptance.
- `attempts/`: attempt start and autosaving timed attempt editor, including
  conflict/closed-attempt handling.
- `grading/`: public sample runner, candidate result view and recruiter result
  evidence. The results UI explicitly documents that there is no AI scoring.
- `practice/`: the standalone Monaco practice editor.
- `landing/`: hero visual, interactive sandbox and typewriter effect.
- `workspace.tsx`: older curated-problem workspace.
- The `.module.css` files alongside these components are their local styling;
  global styles are in `app/globals.css`.

### `lib/`

- `auth/contracts.ts`, `auth/crypto.ts`: account validation/types, opaque
  database-backed session support, password hashing and token digests.
- `authoring/contracts.ts`, `authoring/types.ts`: strict assessment/question
  input schemas, authoring permission rules, draft DTOs and candidate-safe
  preview construction.
- `attempts/core.ts`: attempt/answer input contracts, deadline and answer
  revision domain rules.
- `grading/core.ts`: scoring policy, exact decimal/cents arithmetic and public
  result types.
- `validation/core.ts`: structural assessment checks, canonical digest,
  validation tasks/outcomes, execution profile and publish eligibility.
- `invitations/core.ts`: token/email payload schemas, encryption, expiry and
  retry rules.
- `contracts.ts`, `practice-policy.ts`: shared practice/editor schemas/types
  and retention policy.
- `server/http.ts`: `ApiError`, mutation origin/body helpers and safe API
  failure response.
- `server/db.ts`: shared Prisma client.
- `server/auth.ts`, `admin.ts`: session authentication, registration/login,
  password changes, audit events, organization and recruiter membership
  management.
- `server/authoring-http.ts`, `authoring.ts`, `publication.ts`: bounded
  authoring request parsing, scoped draft reads/writes, question handling,
  validation queueing, publication and cloning.
- `server/attempts.ts`, `attempt-grading.ts`, `grading.ts`: timed attempt
  lifecycle, autosave, sample/final job records, result visibility and
  deterministic grading coordination.
- `server/invitations.ts`, `email-verification.ts`, `mailer.ts`: invite and
  verification lifecycle, encrypted outbox payloads and SMTP message creation.
- `server/judge.ts`: bounded Judge0 HTTP adapter; keep expected outputs on the
  trusted application side.
- `server/free-practice.ts`, `evaluations.ts`, `problem.ts`, `storage.ts`,
  `practice-access.ts`, `profile-picture.ts`: separate practice flows, local
  JSON persistence/concurrency, demo problem fixtures and private picture
  storage.

### `prisma/`

- `schema.prisma`: relational application model. Main groups are identity and
  organization (`User`, `AuthSession`, `Organization`, `Membership`, `AuditLog`,
  `AuthRateLimit`); assessment/question versioning and tests; validation jobs
  and cases; invitations/email outboxes; attempts/immutable code submissions;
  and grade jobs/questions/cases.
- `migrations/20261016000100_identity_foundation` through
  `20261016000700_candidate_grading`: additive identity, auth limits, drafts,
  validation/publication, invitations/email, attempts and grading foundations.
- `migrations/20261019000100_standalone_email_verification`: verification
  lifecycle/outbox.
- `migrations/20261103000200_function_based_coding`: adds function-only
  submissions and private test harnesses while defaulting existing questions
  to the unchanged complete-program mode.
- `migration_lock.toml`: Prisma provider lock.
- Apply reviewed migrations using the repository's migration workflow. Do not
  reset shared data, edit already-applied migrations, or use `db push` against
  shared Aiven.

### `scripts/`, root scripts and `handover/`

- Runtime workers: `validation-worker.ts`, `grading-worker.ts`, `attempt-worker.ts`,
  `mail-worker.ts`.
- Local smoke/acceptance drivers: `auth-smoke.mjs`, `authoring-smoke.mjs`,
  `publication-smoke.mjs`, `invitation-smoke.ts`, `attempt-smoke.ts`,
  `grading-smoke.ts`.
- Operations: `db-migrate.mjs`, `db-check.mjs`, `db-safety.mjs`,
  `bootstrap-admin.mjs`, Aiven/Judge0/mail/worker queue checks, configuration,
  and handover export scripts.
- `vendor-monaco.mjs`: copies the installed Monaco assets to the locally served
  `public/monaco` directory.
- Root `Start-Project.ps1` is the current local startup/health-check workflow;
  `Test-Aiven-Migrations.ps1` checks migration readiness. `Read-Queues.mjs`
  inspects queue counts without publishing payloads.
- `handover/init-team-db.sh` and `restore-team-db.sh` belong to an alternative
  team DB handover, not the current Aiven default.

### `tests/`

- `auth.test.ts`, `db-foundation.test.ts`, `profile-picture.test.ts`:
  authentication, migration safety and profile picture rules.
- `authoring.test.ts`, `assessment-archive.test.ts`, `validation.test.ts`:
  authoring contracts, safe previews, archive behavior and exact-revision
  validation/publish eligibility.
- `invitations.test.ts`: invite/token/email lifecycle rules.
- `attempts.test.ts`: timed attempt, answer contract and candidate-safe data rules.
- `grading.test.ts`, `candidate-grading.test.ts`, `reference-adapter.test.ts`:
  grading arithmetic, result visibility, execution outcomes, retries and hidden
  data handling.
- `practice.test.ts`, `free-practice.test.ts`: older curated and standalone
  practice flows.
- `browser-smoke.mjs`, `ui-actions.mjs`, `judge-fixture.mjs`: browser/UI checks
  and a loopback test double; the fixture does not execute real user code.
- Run `npm test`, `npm run typecheck`, `npm run build` for project-level
  verification. A green test suite does not certify external DB, SMTP, Judge0,
  deployment or security configuration.

### Root configuration and operational docs

- `package.json`, `package-lock.json`: Next 16 / React 19 / TypeScript / Prisma
  dependencies and test/build scripts.
- `tsconfig.json`, `next.config.ts`, `next-env.d.ts`: typechecking, aliases,
  security response headers and Next config.
- `Dockerfile.dev`, `Dockerfile.team`, `compose*.yaml`, `.dockerignore`,
  `.gitignore`, `.gitattributes`, `tailscale/nginx-funnel.conf`: local/team
  containers and optional gateway/deployment overlays. Treat Compose files as
  separate alternatives/overrides and follow the matching handover guide.
- `README.md`, `TEAM-AIVEN.md`: primary current operating/product guidance.
- `TEAM-HANDOVER.md`, `DOCKER_STEP_1.md`, `FOUNDATION_STEP_2.md`,
  `AUTH_STEP_3.md`, `AUTHORING_STEP_4.md`,
  `VALIDATION_PUBLICATION_STEP_5.md`, `INVITATIONS_EMAIL_STEP_6.md`,
  `CANDIDATE_ATTEMPTS_STEP_7.md`, `GRADING_STEP_8.md`,
  `PATCH_MANIFEST_STEP8.md`: milestone/installation handovers; read as
  historical context unless confirmed against the current source.
- `QA.md`: a milestone verification record, not a live health check. It says
  database-backed workflows and AI are unverified/unimplemented, which conflicts
  with newer README/Aiven documentation and current source/schema. Confirm
  external services and deployment state rather than treating this older record
  as current operational truth.
- `AGENTS.md` has the repository-specific Next.js rule: before changing Next.js
  code, read the matching guide under `node_modules/next/dist/docs/`; this
  installed Next version differs from conventional assumptions.
- `.env*`, `.certs/`, `.data/` and credentials are private/ignored and are
  deliberately not mapped by secret value.

## AI/agent integration: safe seams and non-negotiable constraints

No AI feature should be wired into the browser as a direct provider call. When
extending complete assessment generation:

1. Put provider/model access in a server-only service with explicit timeouts,
   bounded input/output/token limits, provider error handling and no credential
   exposure. Validate model output with strict Zod schemas before use.
2. Start with recruiter-authorized, opt-in draft assistance. Build on
   `DraftEditor`, the authoring API/service and the revision-based draft model.
   Persist generated content only as a **draft** after a user action; require
   human review and the existing validation worker before publication. Never
   let an agent publish or invite automatically.
3. Preserve tenant/owner checks and authorization on every read and write.
   Treat job descriptions, candidate code, question text and model output as
   untrusted data; defend against prompt injection and tool/action abuse.
4. Minimize data sent to third-party providers. Do not send candidate
   personally-identifying information, answer keys, reference solutions or
   hidden tests unless a separately approved product/privacy requirement demands
   it. Keep private assessment material out of candidate-facing model context.
5. Keep AI assistance separate from the deterministic score. The current grade
   policy is auditable and versioned; any future AI-derived signal must be
   separate, explainable, evidence-linked, labeled as advisory and never silently
   overwrite deterministic marks or make hiring decisions.
6. For work taking more than a short bounded request, follow the existing
   durable-job/worker pattern (persisted state, lease, retry policy and audit
   event). Add a reviewed Prisma migration if durable agent runs or provenance
   are needed; do not store state only in process memory or `.data/`.
7. Test not only happy-path model output but malformed/partial output, timeout,
   provider outage, prompt injection, cross-tenant access, concurrent draft
   revision changes, duplicate retries and redaction. Include a deterministic
   mock provider that cannot accidentally be used as production.

Potential starting surfaces include recruiter question drafting and a
question/test-case critique agent. Higher-complexity agents should be scoped
separately after the product requirements, data policy, model/provider and
human-approval workflow are agreed. This map intentionally does not choose the
final three or four agent roles.

## Working assumptions for future changes

- Before implementation, reopen the exact files and read the matching
  `node_modules/next/dist/docs/` guide for any Next API being changed.
- Keep the shared-Aiven startup and migration workflows distinct from the
  alternative team/local DB Compose guides.
- Never infer "AI exists" from the roadmap, presentation, or team roster.
- Never infer that a code-execution provider is safe because request limits are
  set or a mock integration test passed.
- Never include secrets, raw model prompts, candidate code, private tests or
  credentials in logs, audit details, errors, or saved examples.
