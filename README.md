# Current default: Aiven-only local browser on port 3001

Use `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Start-Project.ps1`. First initialization requires `-Initialize -MaintenanceConfirmed`. Start the existing Judge0 VM and SSH tunnel separately. No application PostgreSQL container is started. The older local-DB workflows below are historical; `compose.team.yaml` has been disabled. Tailscale is optional and commented in the startup script.

---

# CodeBench

CodeBench is a Next.js hiring-assessment workspace with candidate and recruiter portals, assessment authoring, invitations, timed attempts, and a separate coding-practice area.

## Product screens

| Audience | Screen | What it covers |
| --- | --- | --- |
| Everyone | `/` | Product overview and entry points |
| Everyone | `/login`, `/register` | Account sign-in and candidate registration |
| Everyone | `/verify-email` | Confirm a one-time email link or sign in to request another |
| Everyone | `/invitations/accept` | Review and accept an invitation |
| Candidate | `/candidate` | Accepted assignments |
| Candidate | `/candidate/assignments/[id]` | Assignment details and attempt start |
| Candidate | `/candidate/attempts/[id]` | Timed MCQ/coding attempt, answer saving, sample runs, final submission, and results |
| Recruiter | `/recruiter/assessments` | Create, author, validate, and publish assessments. Administrators may review and edit existing drafts but cannot create or publish assessments. |
| Recruiter | `/recruiter/assessments/new` | Create an assessment draft |
| Recruiter | `/recruiter/assessments/[id]` | Question authoring, settings, candidate-safe preview, validation, publication, and invitations |
| Recruiter | `/recruiter/assessments/[id]/results` | Candidate results |
| Administrator | `/admin` | Organizations and recruiter access |
| Everyone | `/practice` | Standalone Python/JavaScript coding workspace |

The interfaces call the existing authenticated API routes; they do not simulate successful saves, grading, execution, or publication. New accounts receive a one-time email verification link, and signed-in users can request a replacement from the portal notice. Verification email delivery is queued for the separate mail worker. A single backend API or worker does not necessarily have its own separate screen: polling, mail delivery, validation, and grading are surfaced in the workflow that uses them.

## Run the UI

Requirements: Node 22+.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The product overview and practice editor can be opened without a database. Database-backed account and assessment workflows need a configured `APP_ORIGIN`, PostgreSQL, and the appropriate workers/providers. Registration and verification email require `MAIL_OUTBOX_KEY` and `MAIL_PUBLIC_ORIGIN` in the web environment; actual delivery additionally requires the mail worker with its SMTP configuration.

For a local PostgreSQL-backed team setup, follow [TEAM-HANDOVER.md](TEAM-HANDOVER.md). For the shared Aiven configuration, follow [TEAM-AIVEN.md](TEAM-AIVEN.md); its documented web address is http://127.0.0.1:3001. Keep private environment files and certificates out of source control.

## Coding practice and isolated execution

The signed-in `/practice` page is a static notice for the planned subscription-based interview practice feature. Candidates can open the separate blank code editor at `/practice/workspace` to write Python or JavaScript, provide standard input, and run arbitrary code. The editor uses locally served Monaco and stores per-language drafts in `.data/`. Candidate code is sent to the server-side Judge0 adapter and is never run on the application host. Without a configured Judge0 service, the editor and saving remain available while execution is disabled with an explicit unavailable-provider message.

The older curated-problem practice API remains separate from this editor. Neither kind of practice run changes hiring assessment scores.

## Account settings

The signed-in Settings page lets users update their display name, upload a compressed profile picture, change their password, and keep their light/dark theme preference. Password changes require the current password and sign out other active sessions. Profile pictures are stored as private files in `.data/`; this local storage is not suitable for ephemeral or multi-replica deployments.

Provision and review an isolated Judge0 service separately. Configure `JUDGE0_URL`, `JUDGE0_PYTHON_ID`, `JUDGE0_JAVASCRIPT_ID`, and, if required, `JUDGE0_AUTH_TOKEN`. The adapter requests network-off and time, memory, output-file, and process limits; these request fields do not certify sandbox isolation. Restrict network, privileges, and storage on the execution host, and test real success, wrong-answer, syntax-error, timeout, memory, and provider-failure outcomes.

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
