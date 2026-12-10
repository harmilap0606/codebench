# Multi-file project authoring API

All responses are JSON and use Cache-Control: no-store. Errors use CodeBench's existing failure helper.

## Create draft

POST /api/assessment-versions/{assessmentVersionId}/project-drafts

Request:
{
  "title": "Complete the notes service",
  "description": "Implement the missing behavior across the project files.",
  "difficulty": "INTERMEDIATE",
  "durationMinutes": 45,
  "runtimeProfileId": "node20-express5-v1",
  "commands": {
    "install": "npm ci",
    "build": null,
    "run": "npm start",
    "test": "npm test"
  },
  "previewEnabled": false,
  "previewPort": null
}

Returns 201 with { "draft": ... }. Requires an active recruiter with access to the assessment organization and a DRAFT assessment version. The runtime profile is selected from the server-side allowlist; all current profiles are AUTHORING_ONLY.

## Read/update metadata

GET /api/project-drafts/{projectDraftId}

PATCH /api/project-drafts/{projectDraftId}

PATCH includes the current revision and at least one editable field. A stale revision returns 409; edits require both the project draft and parent assessment version to remain DRAFT. Metadata edits increment revision and write an allowlisted audit summary.

## Replace file set

PUT /api/project-drafts/{projectDraftId}/files

Request:
{
  "revision": 1,
  "files": [
    {"path":"README.md","role":"CANDIDATE","content":"Task instructions","editable":false},
    {"path":"src/app.js","role":"CANDIDATE","content":"// TODO","editable":true},
    {"path":"tests/visible.test.js","role":"VISIBLE_TEST","content":"...","editable":false},
    {"path":"grader/private.test.js","role":"PRIVATE_GRADER","content":"...","editable":false},
    {"path":"reference/solution.js","role":"REFERENCE","content":"...","editable":false}
  ]
}

The request replaces the full file set atomically. Limits: 100 files, 1 MiB per file, 10 MiB total UTF-8 content. Paths are relative, forward-slash only, traversal-free and unique. Environment/secret files and platform-reserved roots are rejected. Returns the updated revision, content hash, and files available to the authorized recruiter. Candidate attempts receive only CANDIDATE and VISIBLE_TEST files through their separate, authenticated APIs.

## Revision behavior

Every metadata or file update requires the current revision and increments it once. Concurrent or stale requests receive 409. Content hash is SHA-256 over the canonical sorted path/role/content tuple list. Runtime commands are stored for author review and are not executed by these endpoints.

## Load a reviewed starter template

GET /api/project-drafts/{projectDraftId}/template returns the recruiter-visible template catalog. It currently includes React front-end, Python data-cleaning, and Java 21 order-analytics starter projects.

POST /api/project-drafts/{projectDraftId}/template

Request: `{ "templateId": "python-data-cleaning-v1", "revision": 1 }` (or another ID returned by the catalog endpoint).
This recruiter-only operation atomically replaces the current file set using optimistic revision checking. It adds candidate starter files, visible tests, and server-held private grader/reference files with explicit roles. The private files are excluded from candidate preview and are not shipped in a client-side template bundle.

## Import an existing project

POST /api/project-drafts/{projectDraftId}/import accepts multipart form data with `revision` and `archive` fields. ZIP archives are limited to 12 MiB, 100 files, 1 MiB per file, and 10 MiB total extracted UTF-8 content. Unsafe paths, encrypted or unsupported ZIP features, binary files, duplicate paths, and CRC mismatches are rejected. The importer assigns suggested file roles from paths and names; recruiters must review roles and editability before publication.

## Generate a project from a brief

POST /api/project-drafts/{projectDraftId}/generation accepts `{ "revision": 1, "prompt": "..." }` and returns 202 with a `job` ID. Jobs use the separate `project-generation-worker` and the configured Groq model. Set `AI_ENABLED=true`, `AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-20b`, `AI_TIMEOUT_MS=60000`, and `GROQ_API_KEY` in the private `.env.groq` file. Compose loads the Groq credential only into the web service and the two AI-generation workers. The generated bundle is schema-validated and held for recruiter review; the draft is unchanged until acceptance.

GET /api/project-generation-jobs/{jobId} returns status and, at `NEEDS_REVIEW`, the generated project bundle to its authorized recruiter.

POST /api/project-generation-jobs/{jobId} accepts `{ "action": "ACCEPT", "revision": 1 }` or `{ "action": "DISCARD", "revision": 1 }`. Accept atomically replaces the draft metadata and files using revision checks; discard leaves the draft unchanged. Both actions are audited.

## Validate and preview

POST /api/project-drafts/{projectDraftId}/validate checks the exact saved revision and content hash for required non-empty candidate files, editable source, README, visible tests, private grader JSON specifications, and reference solution. Private graders use `schemaVersion: 1` with a fixed adapter (`python-function`, `node-function`, `java-method`, `node-http`, or `react-browser`) and declarative cases. Arbitrary private grader source is rejected; candidate/recruiter install, build, run, and test commands remain metadata and are never executed.

GET /api/project-drafts/{projectDraftId}/preview?revision={revision}&contentHash={sha256} returns only CANDIDATE and VISIBLE_TEST files for that exact revision. PRIVATE_GRADER, REFERENCE, and RUNTIME files stay server-side.

GET /api/project-drafts/{projectDraftId}/manifest exports the recruiter-authored full manifest, including files of every role. It is not a candidate endpoint.

## Candidate project terminal

All terminal routes require the signed-in candidate to own the attempt and project item. Sessions are allowed only for an active attempt and a pinned, enabled runtime profile.

POST /api/candidate/attempts/{attemptId}/projects/{projectItemId}/terminal accepts `{ "revision": 2 }` and returns 201 with a `sessionId`. The revision must be saved on the server; the workspace saves pending editor changes before calling this endpoint.

GET /api/candidate/attempts/{attemptId}/projects/{projectItemId}/terminal/{sessionId}/events streams server-sent terminal events (stdout, stderr, notices, and exit status). POST to the corresponding `/input` endpoint with `{ "text": "npm test\\n" }` forwards bounded input to the shell. DELETE the session route to stop the sandbox.

The server sends only candidate and visible-test files to the runner. PRIVATE_GRADER, REFERENCE, and RUNTIME files are excluded. The PTY-backed shell runs inside the runner's system-Docker + gVisor sandbox with no network or host mounts. Session time is limited to 10 minutes, output to 2 MiB, and total concurrent sessions to four. These routes return a service-unavailable response while the selected runtime is authoring-only or the runner is not deployed. The PTY is fixed at 80x24; browser preview and Internet package installation are unavailable.


