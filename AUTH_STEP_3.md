# RecruitLab — authentication and role foundation (step 3)

## What is implemented
- /register, /login, /dashboard, /candidate, /recruiter, /admin.
- Candidate-only registration; strict schemas reject extra role/organization fields.
- scrypt password hashing (unique salts, fixed bounded parameters, constant-time
  digest comparison). Password length is 12–128 characters for registration.
- Opaque random sessions; SHA-256 token hashes stored in PostgreSQL; 8-hour expiry,
  HttpOnly/SameSite=Strict cookies, Secure on HTTPS, version/revocation checks.
- Server-side protected pages and API guards; fresh user/membership status read.
- Admin creation of organizations; grant/revoke organization recruiter membership.
- Explicit first-admin CLI bootstrap for an existing registered account. No default
  credentials, first-user auto-admin, or public privilege-elevation endpoint.
- Shared PostgreSQL auth limits before expensive credential work: 60 combined
  login/register attempts per minute globally; 8 per normalized email per 15-minute
  fixed window. Four concurrent hashes per Node process. These are prototype limits
  to tune after testing, not a complete anti-abuse solution.
- New additive AuthRateLimit table. Existing identity migration is NOT replaced.
- Successful identity/admin actions audit logged without passwords/tokens.

## Not implemented / not safe to claim complete
- Assessment authoring, invites, candidate tests, durable grading jobs, reports, AI.
- Email verification, recovery emails, password-change/recovery workflow or MFA.
- Additional admin account grant/removal, user disable UI, all-user management.
- Production load testing, scheduled session/rate-limit cleanup, retention automation.
- Original anonymous practice workspace is still public locally and JSON-backed.
  Its Run/Submit inside Docker stays disabled until private Judge0 connectivity is
  implemented. It is not the authenticated assessment interface.
- This is for the controlled local prototype, not a public recruitment deployment.

## Requirements and unchanged configuration
Existing successful foundation step 2; Docker web service; native Windows PostgreSQL;
.env.local runtime DATABASE_URL and .env.migrations maintenance/shadow URLs.
APP_ORIGIN must be http://127.0.0.1:3001 for the existing Docker demo.
No new npm dependencies or secret keys are needed. Do not upgrade Prisma in response
  to its update banner. Prisma stays at the audited 6.12.0 in this patch.
Environment files, next.config.ts, compose.dev.yaml, Dockerfile.dev, package files,
  existing migration SQL, coding workspace and Judge0 source are NOT included or
  overwritten by this overlay.

## 1. Backup source BEFORE copying
PowerShell in C:\Users\ASUS\Desktop\recruitlab:

    Compress-Archive -Path .\app,.\components,.\lib,.\prisma,.\scripts,.\tests -DestinationPath (".\Before-Auth-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")

Copy overlay contents into project root, merging directories. Intentional replacements:
- prisma/schema.prisma (adds AuthRateLimit; retains identity models)
- scripts/db-safety.mjs, scripts/db-migrate.mjs, scripts/db-check.mjs (recognize step 3)
Other paths are new for the audited source. Do not delete old folders or migrations.

## 2. Validate, stop web, apply one new migration, restart
Run each command only if the previous command succeeded:

    docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs check
    docker compose -f compose.dev.yaml stop web
    docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/db-migrate.mjs apply
    docker compose -f compose.dev.yaml up -d web
    docker compose -f compose.dev.yaml exec web node scripts/db-check.mjs

The new migration is 20261016000200_auth_rate_limits; the earlier identity migration
should remain recorded/applied once. No reset, db push, volume removal or image rebuild
is required. Ignore the known web-service orphan warning; do not remove orphans.
If any error occurs, STOP and share only its sanitized message/code.

## 3. Local database-backed authentication smoke test
After the server is ready:

    docker compose -f compose.dev.yaml exec web node scripts/auth-smoke.mjs

This makes real HTTP and database requests in YOUR environment. It creates one
synthetic candidate with a random private password, tests candidate defaults,
registration/login/logout/session expiry via revocation, CSRF and admin API denials,
and disables the synthetic account at the end. It never creates an administrator,
sends an email, or displays a password/token. Synthetic account/session/audit rows
are retained; this is documented test data, not a real candidate. A failure can
leave test records; inspect cleanup status. Run before inviting real candidates.
Tests share the actual auth limits; do not repeat rapidly if you see HTTP 429.

## 4. Register YOUR own account
Visit http://127.0.0.1:3001/register. Use your own email and a unique 12+ character
application password, not your DB password. Registration signs you into /candidate.
There are no email messages/verification in this controlled milestone.
Check /api/auth/me in your own browser to see safe identity fields only; don't post
personal details or cookies in chat. New account platformRole must be CANDIDATE.

## 5. Explicitly bootstrap the first admin
Only the authorized project operator should run this. In Windows PowerShell:

    $adminEmail = Read-Host "Email of your own registered application account"
    docker compose -f compose.migrations.yaml run --rm --no-deps migrate node scripts/bootstrap-admin.mjs --email "$adminEmail"
    Remove-Variable adminEmail

No password is accepted by this command. It requires local migration credentials,
refuses another first-admin promotion if an admin exists, and records an audit event.
It revokes the promoted user's sessions. Sign in again at /login using the website
password. /dashboard should send you to /admin.
Do not promote the synthetic QA candidate or someone else's account by mistake.
A database owner remains a trusted operator; these controls cannot prevent that
owner from modifying data outside the application.

## 6. Verify recruiter grant/revocation
- In admin page create your organization.
- In a separate private browser window, have the intended recruiter register a
  separate account. Never guess their email/password.
- In admin page choose organization and that registered email; grant access.
- Recruiter opens /dashboard -> /recruiter. They see only their active memberships.
- Revoke membership as admin. Recruiter's next protected page load must no longer
  grant recruiter access. All business API authorization is server-side, not menus.
- Candidate /admin should redirect; candidate calls to admin APIs should be 403.
- Anonymous requests to protected APIs should be 401.
This role workflow still needs acceptance testing on your real database.

## Tests verified before delivery
- Prisma schema validate and generate passed.
- 19 unit tests passed (existing 13 plus 6 authentication/security tests).
- TypeScript check and optimized Next.js production build passed.
- 15 actual HTTP/browser checks passed without a database: protected-page redirects,
  unauthenticated API denial, CSRF denial, overposting rejection, malformed JSON,
  logout with no session, and responsive login/register rendering.
- Desktop and mobile screenshots inspected; no overflow or page JavaScript errors.
- Did NOT run live PostgreSQL auth transactions, migration, admin grants or the supplied
  DB-backed smoke test in the agent workspace. Local steps above are required.

## Security/operational notes
- HTTPS required for non-loopback auth origins; no wildcard origin/CORS exemptions.
- Password and provider errors are not echoed. Login errors don't distinguish unknown
  email from wrong password. Registration conflict message may reveal availability;
  a verified-email registration flow is a later public-deployment requirement.
- Unknown users still incur dummy scrypt verification work. Invalid hash formats do
  not permit callers to select arbitrarily large scrypt parameters.
- Backend uses recruitlab_app; maintenance stays in its dedicated Compose service.
  Local whole-project bind mounts are NOT a secret isolation boundary.
- Database connectivity loss fails auth closed; don't disable auth or TLS to fix it.
- Membership grants are fresh-read on each protected request. Already displayed page
  content can remain visible until navigation/refresh, but future protected operations
  must reauthorize; later assessment endpoints will apply the same ownership rules.
- AuthRateLimit.expiresAt is indexed but expiry does not delete rows automatically.
  Add scheduled cleanup and retention rules before longer/shared deployments.
- Login locks are fixed-window global/account limits, not per-IP tracking, CAPTCHA,
  distributed DDoS protection or production-ready abuse prevention.
- Role pages are initial shells and administration controls, not completed dashboards.
