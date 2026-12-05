# Step 8 incremental patch manifest

Merge into the completed Step 7 baseline. Replace matching files only after backup; never delete project folders. Six existing migration SQL files were byte-checked unchanged. Protected configuration and credentials are not included.

| Operation | Relative file | Previous baseline SHA-256 (if replacing) |
|---|---|---|
| Add | `GRADING_STEP_8.md` | — |
| Add | `app/api/assessment-versions/[id]/results/route.ts` | — |
| Add | `app/api/candidate/attempts/[id]/result/route.ts` | — |
| Add | `app/api/candidate/attempts/[id]/samples/[jobId]/route.ts` | — |
| Add | `app/api/candidate/attempts/[id]/samples/route.ts` | — |
| Replace | `app/candidate/page.tsx` | `28288a758b08c032e215749e0aa1cf05e3975566261e6d999b71ac91226d470b` |
| Replace | `app/recruiter/assessments/[id]/page.tsx` | `d5c4131fc654c95d5e69e19bcb5736c14100b183efe6185da2f2aeb1da73652c` |
| Add | `app/recruiter/assessments/[id]/results/page.tsx` | — |
| Replace | `app/recruiter/page.tsx` | `4d0cae0167156c5597e9a542ae8a76c05f0463ebb25c336ce81af4907fb357d6` |
| Replace | `components/attempts/attempt-workspace.tsx` | `98cae6361e3fdd3d50c80c4554856ac4a297d2354c63c3c732c7f6664e2d02dc` |
| Replace | `components/attempts/start-attempt.tsx` | `3709f5f6e93f816fe515e019c818c04bb949a89e2230a6d13150b518705c3b65` |
| Replace | `components/authoring/draft-editor.tsx` | `7aa619603348b5a101b17bf384fd3ee86a0e97bf00b04d6963a681bab8ae84de` |
| Replace | `components/authoring/settings-form.tsx` | `838ca12380b007bf2a256563f313e9f2094be552eaa35b13b5023eae61420ddd` |
| Replace | `components/authoring/validation-panel.tsx` | `da3e83c42a1a3f6c87f74fe4d86aea3a92a186f8053f66f84ebb0d55237a89ab` |
| Add | `components/grading/author-results.tsx` | — |
| Add | `components/grading/candidate-result.tsx` | — |
| Add | `components/grading/sample-runner.tsx` | — |
| Replace | `components/workspace.tsx` | `1fba90ff4ec1554132179b946c771d9af4110fcda948cc2914ee528e144f325e` |
| Add | `compose.grading.yaml` | — |
| Add | `lib/grading/core.ts` | — |
| Add | `lib/server/attempt-grading.ts` | — |
| Replace | `lib/server/attempts.ts` | `33f34d58a5b91708da99fb30165a4d3e3e0a9fa490f2d9807f7af0047e12221c` |
| Replace | `lib/server/judge.ts` | `12a2f39a9e818ebe4ab27bba14959f7c4041d64e540b874fcb8784af4fe5aea0` |
| Add | `prisma/migrations/20261016000700_candidate_grading/migration.sql` | — |
| Replace | `prisma/schema.prisma` | `27b140b9c1d4f8bf8def659f37e196e279d4c67b87021189cdd28d0a157ed337` |
| Replace | `scripts/db-check.mjs` | `e29110676d40c718d694beb935ce2767bb5feb7357d4cf5c52b0b3451c12c64f` |
| Replace | `scripts/db-safety.mjs` | `f98f6e89eb378f7a5cda5140a879913bee4a525381204d2add953c9e27d216df` |
| Add | `scripts/grading-smoke.ts` | — |
| Add | `scripts/grading-worker.ts` | — |
| Add | `tests/candidate-grading.test.ts` | — |
| Add | `verification/STEP8_VERIFICATION.md` | — |
| Add | `verification/grading-database-guards.mjs` | — |
