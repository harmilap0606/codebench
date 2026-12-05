# Verification record — milestone 01

## Passed in this workspace
- `npm test`: 7 unit tests.
- `npm run typecheck`: passed.
- `npm run build`: production build passed (Next.js 16.4.1, Node 24).
- `npm audit`: zero reported vulnerabilities in the installed/locked dependency tree at handoff. This is not a security certification; recheck before release.
- `tests/browser-smoke.mjs`: 21 checks passed in local Chromium.
- `tests/ui-actions.mjs`: 3 further checks passed: actual Monaco typing/autosave, Run/poll UI, reset.
- Desktop 1440px and mobile 390px, light and dark, were rendered and visually inspected. Empty/error, history, pending, mock accepted/wrong/infrastructure failure, and expanded sample results were inspected. No horizontal page overflow in tested sizes.

The Monaco test editor was served from the application's own `/monaco/vs` files, not a CDN.

## Critical scope distinction
**No real Judge0 service was installed or exercised.** Configured-provider integration tests used `tests/judge-fixture.mjs`, an explicitly labelled loopback-only test double. It returns fixture verdicts without executing user code. Correct/wrong/timeout/provider-failure tests verify API wiring, comparison, state handling and redaction, NOT sandbox safety or actual language execution.

The production application does not automatically use this mock. With no provider configured it returns an explicit error and no fabricated result.

## Browser checks included
- Public problem loads and local Monaco renders.
- Unconfigured execution reports that code has not run.
- Unsupported language and oversized request rejected.
- Draft saved and restored to the same demo session.
- Python/JavaScript switch loads the appropriate starter.
- Desktop/mobile page overflow checks; no runtime page errors.
- Mock submission receipts, six-case aggregation and hidden input/output redaction.
- Cross-session evaluation lookup returns 404.
- Mock wrong answer is not accepted; infrastructure failure has no candidate score; timeout remains a program verdict.
- Cross-origin draft mutation returns 403.
- Visible-editor typing triggers autosave; Run polls to a mock result; reset restores starter code.

## Reproduce the mock integration tests (optional)
After `npm ci` and `npm run build`, use separate terminals:
1. `npm run start -- --port 3000` (leave execution environment unset)
2. `node tests/judge-fixture.mjs`
3. On a POSIX shell only:
   `JUDGE0_URL=http://127.0.0.1:2358 JUDGE0_PYTHON_ID=71 JUDGE0_JAVASCRIPT_ID=63 npm run start -- --port 3001`
   These IDs are dummy test configuration, NOT certified provider language IDs.
4. `node tests/browser-smoke.mjs` and then `node tests/ui-actions.mjs`.

Tests use system Chromium at `/usr/local/bin/chromium`; set `CHROMIUM_PATH` for your machine. They write screenshots to `qa/`. A real judge must be provisioned and reviewed separately; never point real users to the test double.

## Not verified / not implemented
- Actual Judge0 execution, deployment isolation, language profiles and resource-limit behavior.
- PostgreSQL connection, migrations or database-backed repositories (the schema is an unconnected starting design).
- Multi-tab concurrency, durable jobs, distributed quotas, production load, authentication, invitations, recruiter permissions, AI or reports.
- Public hosting, identity delivery, recovery, backups or real-candidate privacy policies.

This is a local development foundation. Do not use it for real hiring or expose it publicly yet.
