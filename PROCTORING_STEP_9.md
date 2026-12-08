# CodeBench proctoring

Proctoring has two controls. `PROCTORING_ENABLED=true` turns the feature on for the server; each published assessment version separately selects `OFF`, `BASIC`, `CAMERA`, or `CAMERA_SCREEN`. With the server flag absent or false, existing flows stay unproctored. The `20261206000300_assessment_proctor_mode` migration gives existing assessment versions `CAMERA` to preserve the previous behavior when the server flag is enabled. New drafts default to `CAMERA`; recruiters can choose `OFF` before publishing. Published policy is frozen with the assessment version.

## Candidate flow

Candidates see the policy notice and must acknowledge it before starting. For `CAMERA` and `CAMERA_SCREEN`, the candidate grants camera permission and sees a live preview before the server creates the attempt, so the timer has not started during the device check. Camera access is mandatory in those modes. If it stops during an attempt, questions are blocked until camera access is restored; the timer and autosave continue.

For `CAMERA_SCREEN`, the candidate also chooses the entire screen in the browser's screen picker before the timed attempt. The local share continues into the exam; only start/stop events are recorded. CodeBench does not upload or store screen frames or audio. Browser support is required. If screen sharing stops, the question area is blocked until the candidate resumes it.

`BASIC` records browser activity and saved code revisions without requesting camera or screen access. The consent record stores the accepted notice version and timestamp. Notice version is `codebench-proctor-v1`; bump it when the notice wording changes materially.

## Data, access, and review

Proctor evidence consists of event types, question IDs, durations, paste character counts, a SHA-256 hash of the browser user-agent, and small JPEG camera snapshots (320×240, at most 60 KiB each). Pasted or copied contents, audio, screen frames, face identity, IP addresses, and code text in proctor events are not recorded. Saved code revisions are existing assessment data, shown separately for recruiter review.

Snapshots are currently stored as PostgreSQL `BYTEA` rows alongside their metadata. Protect the database and its backups as sensitive personal data, restrict runtime and operator credentials, and use encrypted storage at the database/provider layer. This release does not yet use an encrypted Docker volume or S3 adapter.

Recruiters see an advisory summary and reasons, the consent notice version/time, event timeline with question context, and lazy-loaded snapshots. Opening an image uses the authenticated organization-scoped route, `no-store` caching, and an audit entry. These signals can have innocent causes and must not automatically fail, submit, or accuse a candidate.

For an accommodation or a candidate without supported equipment, keep camera mandatory for camera modes and arrange an alternative assessment: create a separate assessment/version with `OFF`, publish it, and invite that candidate to it. This avoids silently exempting one attempt from its published policy. The current app does not yet have a per-candidate exemption button.

## Retention and deletion requests

`npm run proctor:cleanup` deletes snapshots and events for attempts finalized more than `PROCTOR_RETENTION_DAYS` days ago. The default is 90 days; the configured value must be from 1 through 3650. Cleanup is intentionally not scheduled automatically. Set an operator schedule appropriate to the organization.

To process an approved request to erase proctoring evidence for one attempt, run:

```bash
npm run proctor:cleanup -- --attempt-id <attempt-uuid>
```

This command removes only that attempt's proctor events and camera snapshots and writes an audit entry recording the deletion request and row counts. It keeps the attempt, answers, grading, and consent timestamp/version. Use the private runtime database configuration and verify the attempt UUID before running it.

## Deployment

Apply all pending migrations with the guarded migration process before starting the updated app. In particular, this release adds `20261206000300_assessment_proctor_mode` and `20261206000400_proctor_consent_version` after `20261206000200_proctoring`.

```bash
node --env-file=.env.migrations scripts/db-migrate.mjs check
node --env-file=.env.migrations scripts/db-migrate.mjs apply
```

Run `apply` only after `check` succeeds and confirms the intended database. It applies all pending migrations in the configured inventory. Do not use `prisma db push` or reset commands. Regenerate Prisma Client as part of the app install/build, deploy, then set `PROCTORING_ENABLED=true` only after the migration is applied.

## Limits

- Browser activity and risk labels are advisory evidence, not proof of misconduct.
- User-agent values can be spoofed; a second device, virtual machine, or looped camera cannot be reliably detected.
- iPhone/iPad browsers may not support fullscreen; the app records this as unavailable and does not gate on fullscreen there.
- Camera and display capture require a secure context (HTTPS or localhost). Browser permission denial prevents a camera-mode attempt from starting.
- The application does not include face counting, typing-speed scoring, continuous video recording, or automated misconduct decisions.

## Manual verification

1. With `PROCTORING_ENABLED` unset, verify no consent UI, camera/screen prompt, or proctoring requests appear.
2. With the flag enabled, publish one assessment each with `OFF`, `BASIC`, `CAMERA`, and `CAMERA_SCREEN`; verify each candidate sees the correct notice and required checks.
3. For camera modes, deny permission and confirm the attempt stays unstarted; grant it and confirm the preview appears before the timer begins.
4. For `CAMERA_SCREEN`, choose a window and confirm the app rejects it; choose Entire Screen and verify sharing continues after navigation, with only share start/stop events recorded.
5. During an attempt, switch tabs, exit fullscreen where supported, paste, go offline/online, switch questions, stop the camera/share, and open another attempt tab. Verify the timeline and camera gate.
6. Open recruiter integrity review. Confirm consent version/time, mode, signal reasons, timeline context, and authenticated snapshots appear. Confirm all signals are described as advisory.
7. Submit an attempt and confirm event/snapshot writes are rejected after finalization. Run the request-specific cleanup command against a disposable attempt and verify only proctor evidence is removed and an audit entry is written.
