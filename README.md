# Current default: Aiven-only local browser on port 3001

Use `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Start-Project.ps1`. First initialization requires `-Initialize -MaintenanceConfirmed`. Start the existing Judge0 VM and SSH tunnel separately. No application PostgreSQL container is started. The older local-DB workflows below are historical; `compose.team.yaml` has been disabled. Tailscale is optional and commented in the startup script.

---

# CodeBench

CodeBench is a Next.js hiring-assessment workspace with candidate and recruiter portals, assessment authoring, invitations, timed attempts, and a separate coding-practice area.

For the architecture, source-tree map, AI integration constraints, and current implementation boundaries, see [PROJECT_MAP.md](PROJECT_MAP.md).

## Product screens

| Audience | Screen | What it covers |
| --- | --- | --- |
| Everyone | `/` | Product overview and entry points |
| Everyone | `/login`, `/register` | Account sign-in and candidate registration |
| Everyone | `/verify-email` | Confirm a one-time email link or sign in to request another |
| Everyone | `/invitations/accept` | Review and accept an invitation |
| Candidate | `/candidate` | Accepted assignments |
| Candidate | `/candidate/assignments/[id]` | Assignment details and attempt start |
| Candidate | `/candidate/attempts/[id]` | Timed MCQ/coding/multi-file attempt, answer saving, sample runs, isolated project shell, final submission, and results |
| Recruiter | `/recruiter/assessments` | Create, author, validate, and publish assessments. Administrators may review and edit existing drafts but cannot create or publish assessments. |
| Recruiter | `/recruiter/assessments/new` | Create an assessment draft |
| Recruiter | `/recruiter/assessments/[id]` | Question authoring, settings, candidate-safe preview, validation, publication, and invitations |
| Recruiter | `/recruiter/assessments/[id]/results` | Candidate results |
| Recruiter | `/recruiter/assessments/[id]/leaderboard` | Version-scoped, deterministic candidate ranking and audited score review |
| Administrator | `/admin` | Organizations and recruiter access |
| Everyone | `/practice` | Standalone Python/JavaScript coding workspace |

The interfaces call the existing authenticated API routes; they do not simulate successful saves, grading, execution, or publication. New accounts receive a one-time email verification link, and signed-in users can request a replacement from the portal notice. Forgot-password requests are self-service and do not require administrator approval; reset emails are queued for the separate mail worker. See [PASSWORD_RESET.md](PASSWORD_RESET.md). A single backend API or worker does not necessarily have its own separate screen: polling, mail delivery, validation, and grading are surfaced in the workflow that uses them.

## Multilingual coding questions

Assessment questions support Python, JavaScript, TypeScript, C, C++, C#, Java,
Go, Rust, Kotlin, PHP, Swift, and SQL. Select up to five languages in an
assessment to keep validation and grading fan-out bounded. Python and
JavaScript retain **Function only** mode: the runner appends a private,
per-language harness that parses test input and invokes the candidate function.
The other programming languages use complete stdin/stdout programs (**SCRIPT**
mode) in this first release. Existing Python/JavaScript function and complete
program questions keep their saved execution modes.

SQL is a separate **SQL question mode**, not a translation alongside
programming languages on the same question. Each test case supplies fixture
SQL; Judge0's SQLite runner receives the fixture followed by the candidate's
query, using a fresh database for that execution. Expected output must match
the SQLite runner's row output. SQL needs a configured SQL language ID from the
same Judge0 instance.

Language IDs vary by Judge0 version. Configure the per-language variables in
[.env.example](.env.example) by matching them to that instance's `/languages`
endpoint, then run `node scripts/check-aiven-judge.mjs` inside the configured
web container to verify configured IDs. Python and JavaScript IDs remain required for the existing practice and
assessment paths; other language IDs may be configured as those runtimes are
available. Practice and static metrics remain Python/JavaScript-only.

The harness is kept out of candidate assessment data. Existing questions are
preserved by additive migrations. A designated database maintainer must review
and apply `20261103000200_function_based_coding` and
`20261117000100_multilingual_assessments` before deploying these execution
modes. Do not apply migrations to Aiven without maintainer approval.

## Recruiter leaderboard

The recruiter leaderboard is scoped to a published assessment version so
candidates are compared against the same questions and grading policy. It uses
completed final grades only: correctness is the earned-mark percentage, while
runtime compares the sum of Judge0 times for coding questions whose hidden
cases all passed. The initial rubric is 80% correctness and 20% runtime.
Missing runtime contributes zero when accepted timing comparisons exist; if no
accepted timing exists for the version, correctness is rescaled to 100%.
Scores within two points of a group's highest score share its rank. The board
remains provisional while any attempt lacks a usable completed final grade.

Recruiters can create immutable rubric versions and audited per-candidate score
overrides. Candidate emails and source code are not included in the leaderboard
response. A separate worker parses completed final Python/JavaScript submissions
locally (up to 48 KiB) and stores only a source digest, analyzer version, and
syntax metrics. It never executes or sends candidate source to an AI provider.
Metrics include source/code lines, function counts and size, control-flow
nesting, repeated statements, single-character identifiers, and parse errors.
They are advisory evidence only: they do not enter the scoring rubric, ranking
digest, or CSV export.

Similarity/plagiarism review and AI evidence review remain future phases. Before
deployment, the designated database maintainer must review and apply the additive
`20261116000100_static_code_metrics` migration using the documented migration
process; do not use `prisma db push` against the shared database.

## Run the UI

Requirements: Node 22+.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The product overview and practice editor can be opened without a database. Database-backed account and assessment workflows need a configured `APP_ORIGIN`, PostgreSQL, and the appropriate workers/providers. Registration and verification email require `MAIL_OUTBOX_KEY` and `MAIL_PUBLIC_ORIGIN` in the web environment; actual delivery additionally requires the mail worker with its SMTP configuration. Mail-worker diagnostics log fixed invitation-payload failure reasons and numeric SMTP response codes only; raw provider replies, addresses, tokens, and secrets are not logged.

For a local PostgreSQL-backed team setup, follow [TEAM-HANDOVER.md](TEAM-HANDOVER.md). For the shared Aiven configuration, follow [TEAM-AIVEN.md](TEAM-AIVEN.md); its documented web address is http://127.0.0.1:3001. Keep private environment files and certificates out of source control.

For production deployment to the Azure VM and GitHub Actions CI/CD setup, see [DEPLOY-AZURE.md](DEPLOY-AZURE.md).

## Public access with Tailscale Funnel

The configured public link is <https://rahul-victus.tail931157.ts.net>. Funnel makes this app reachable from the public internet; it is not limited to devices in your tailnet. Invitation and verification emails must use this HTTPS origin, never a localhost URL. Keep authentication enabled and share the link only as intended.

Public mode uses the production web overlay (`compose.funnel.yaml`), the loopback-only gateway (`compose.funnel-gateway.yaml`), and the matching mail origin (`compose.mail.funnel.yaml`). Do not point Funnel directly at the local development port 3001. Route it to the gateway with:

```sh
tailscale funnel --bg --https=443 http://127.0.0.1:3002
tailscale funnel status
```

`Start-Project.ps1` is for local-only development and may stop the public gateway; do not use it to start public mode.

## Multi-file project assessments

Recruiters can start with a blank file tree, load the React / Python / Java
template catalog, import a bounded ZIP archive and review inferred file roles,
or generate a full project from a natural-language brief. Generated output is
stored separately until the recruiter accepts it; accepting replaces metadata
and files atomically with a revision check. Candidate preview exposes only
candidate files and visible tests. Private grader and reference files remain
server-side.

Project generation uses the separate `project-generation-worker` service and
the configured Groq model. Set `AI_ENABLED=true`, `AI_PROVIDER=groq`,
`AI_MODEL=openai/gpt-oss-20b`, `AI_TIMEOUT_MS=60000`, and `GROQ_API_KEY` in the
ignored `.env.groq` file. Compose loads this key only into the web service and
AI-generation workers. The project worker regenerates Prisma Client before
polling jobs. Runtime profile and install/build/run/test commands are
authoring metadata only.
Multi-file candidate workspaces, saved submissions, grading, and result review
are implemented; actual project execution remains disabled until an isolated
runner image and matching verified runtime profile are deployed. This
authoring phase does not execute uploaded or generated code.

The project editor also offers Groq project-brief extraction. It uses the same
server-side key and settings as full project generation. Extraction returns
reviewable title, candidate instructions, difficulty, duration, and
runtime-profile suggestions. It does not create files, tests, grader cases, or
solutions, and does not change the saved draft. The recruiter must apply the
suggestions and save project details. “Generate project” uses the same Groq
model, validates the full bundle, and holds it for recruiter review before
acceptance.

After the project-generation migration is reviewed, check and apply migrations
from the nested repository root:

```powershell
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.migrations.yaml run --rm migrate node scripts/db-migrate.mjs check
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.migrations.yaml run --rm migrate node scripts/db-migrate.mjs apply
```

Then start the web service and its validation, grading, and AI workers:

```powershell
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.ai-generation.yaml -f compose.ai-generation.aiven.yaml -f compose.worker.yaml -f compose.worker.aiven.yaml up -d --build --force-recreate web validation-worker grading-worker ai-generation-worker project-generation-worker
```

Start the Judge0 stack from `compose.judge0.yaml` first. The web, validation,
and grading services use its external `judge0-v1131_default` network and the
shared `http://server:2358` endpoint so queued jobs keep the same execution
profile across services.

## AI assessment generation

Recruiters can generate a complete assessment—settings, MCQs, coding questions,
reference solutions, sample tests, and hidden tests—from a statement in an
empty draft. Generation is queued for the separate AI worker. The worker checks
the whole output and saves settings and questions in one transaction only if
the draft revision and empty-question state are unchanged. Generated content
is marked as AI-originated, must be reviewed and explicitly marked reviewed,
and still requires the existing structural and Judge0 validation before
publication. It is never published automatically. Drafts that already contain
questions are not eligible for complete-assessment generation. Recruiters can
also use the existing brief extractor without modifying the draft.

Complete assessment generation, project-brief extraction, and full project
generation all support Groq. Configure `.env.groq` with the rotated
`GROQ_API_KEY`, `AI_ENABLED=true`, `AI_PROVIDER=groq`,
`AI_MODEL=openai/gpt-oss-20b`, and `AI_TIMEOUT_MS=60000`. Do not reuse the key
previously pasted into chat. Gemini remains available for assessment brief
extraction only. Groq is called from the server and worker containers; its key
is never exposed to candidate browsers.

The local Ollama provider remains an optional alternative. To use it, edit
`.env.groq` to set `AI_PROVIDER=ollama`, `AI_MODEL` to the exact local model
name, and `AI_TIMEOUT_MS=500000` (up to `600000` is supported). The existing
`OLLAMA_BASE_URL` in `.env.local` points to the host gateway. On native Linux
Docker, the AI Compose file maps `host.docker.internal` to the host gateway.
Ollama must listen on that gateway, not only on `127.0.0.1`. Add a systemd
drop-in for the Docker bridge gateway, then restart Ollama:

```sh
gateway=$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')
sudo install -d /etc/systemd/system/ollama.service.d
printf '[Service]\nEnvironment="OLLAMA_HOST=%s:11434"\n' "$gateway" | sudo tee /etc/systemd/system/ollama.service.d/docker-host.conf
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

Bind to the Docker gateway rather than `0.0.0.0` to avoid exposing the
unauthenticated Ollama API on other interfaces. Verify it with
`curl http://<gateway>:11434/api/tags`.
If a job remains running after its worker lease expires, reopen the brief to
restart it with the saved prompt. Progress and restart both require the database
to be reachable; restore database connectivity first if the progress service is
unavailable.
Groq requests use structured JSON output and a bounded output-token limit.
Assessment generation is schema-validated before it can modify a draft.

The brief form supports browser speech-to-text in Chrome or Edge on localhost
or HTTPS, with microphone permission and an available browser speech service.
Choose a voice language; recognition reconnects after normal pauses and reports
permission, microphone, and network errors in the form. Speech is handled by
the browser's recognition service, not the configured AI provider; the browser may send audio to
that provider. The transcript is sent to the app only after the recruiter
submits it. A browser speech `network` error can occur even when general internet
works, for example when a VPN, proxy, or privacy blocker prevents access to the
speech provider. See [.env.example](.env.example) for non-secret configuration
names. Up to three AI jobs per organization may be active at once; no daily
token quota is enforced.

### Optional local Ollama on Windows with Docker Desktop

Pull and check a small model from PowerShell:

```powershell
ollama pull qwen3:4b
ollama list
```

For model files on `D:`, set the Windows user environment variable
`OLLAMA_MODELS` to a folder such as `D:\Ollama\models` before pulling the model.
Ollama must be restarted after changing its environment variables.

The app container needs to reach Ollama on the Windows host. Set the Windows
user environment variable `OLLAMA_HOST` to `0.0.0.0:11434`, then quit Ollama
from its tray icon and relaunch it from Start. Ollama's local API does not
authenticate clients: do not expose port 11434 to the public internet, and
restrict access with the Windows firewall on untrusted networks.

To switch from Groq to local Ollama, edit the private `.env.groq` file:

```dotenv
AI_ENABLED=true
AI_PROVIDER=ollama
AI_MODEL=qwen3:4b
AI_TIMEOUT_MS=500000
OLLAMA_BASE_URL=http://host.docker.internal:11434
```

Then build/start the website and AI worker from the repository directory:

```powershell
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.ai-generation.yaml -f compose.ai-generation.aiven.yaml up -d --build web ai-generation-worker
```

Check Ollama from the web container, then open an empty recruiter draft's
**AI brief** panel and choose **Generate complete assessment**:

```powershell
docker compose -f compose.dev.yaml -f compose.aiven.yaml exec web node -e "fetch('http://host.docker.internal:11434/api/tags').then(async r => { console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1) }).catch(e => { console.error(e.message); process.exit(1) })"
```

The model files are stored by Ollama on the Windows host; neither the web nor
worker container downloads or contains the model. Running the app directly on
Windows instead of Docker uses `OLLAMA_BASE_URL=http://localhost:11434`. To
check worker health and logs. The original brief is cleared from the job record
when generation reaches a terminal state:

```powershell
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.ai-generation.yaml -f compose.ai-generation.aiven.yaml ps ai-generation-worker
docker compose -f compose.dev.yaml -f compose.aiven.yaml -f compose.ai-generation.yaml -f compose.ai-generation.aiven.yaml logs --tail 100 ai-generation-worker
```

## Coding practice and isolated execution

The signed-in `/practice` page is a static notice for the planned subscription-based interview practice feature. Candidates can open the separate blank code editor at `/practice/workspace` to write Python or JavaScript, provide standard input, and run arbitrary code. The editor uses locally served Monaco and stores per-language drafts in `.data/`. Candidate code is sent to the server-side Judge0 adapter and is never run on the application host. Without a configured Judge0 service, the editor and saving remain available while execution is disabled with an explicit unavailable-provider message.

The older curated-problem practice API remains separate from this editor. Neither kind of practice run changes hiring assessment scores.

## Account settings

The signed-in Settings page lets users update their display name, upload a compressed profile picture, change their password, and keep their light/dark theme preference. Password changes require the current password and sign out other active sessions. Profile pictures are stored as private files in `.data/`; this local storage is not suitable for ephemeral or multi-replica deployments.

Provision and review an isolated Judge0 service separately. Configure `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN` when enabled, the required Python/JavaScript IDs, and an ID for every additional language used by an assessment. See [.env.example](.env.example); IDs are installation-specific and must be checked against `/languages`. The adapter requests network-off and time, memory, output-file, and process limits; these request fields do not certify sandbox isolation. Restrict network, privileges, and storage on the execution host, and test real success, wrong-answer, syntax-error, timeout, memory, and provider-failure outcomes.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

Tests cover domain and backend rules; they do not certify a live database, mail provider, Judge0 installation, production availability, or deployment security.

## Persistence and deployment limits

The standalone practice demo stores private JSON files in `.data/`; this is unsuitable for serverless, ephemeral, or multi-replica deployments. The authenticated assessment workflows use PostgreSQL and Prisma migrations. Use the reviewed migration workflow in the handover documentation; `db:push` is for local prototyping only.

Deleting an assessment from the library archives it rather than hard-deleting it. Archived assessments are hidden from candidates and the active library, while their invitations, attempts, and audit history remain available for record retention.

This is a development application, not a public recruitment service. Review authorization, operational limits, execution isolation, dependencies, and privacy requirements before any production use. Never use real candidate data in an unreviewed deployment.

## License

This project does not currently choose a distribution license. Review dependency licenses, including the separately deployed execution service, before release.
