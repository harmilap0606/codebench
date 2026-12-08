# Password recovery

The login page links to `/forgot-password`. A password reset is self-service and
does not require administrator approval. Requests use the same response whether
or not the email belongs to an active account. Active accounts receive a
one-time `/reset-password` link through the encrypted email outbox. The token
is stored as a SHA-256 digest, carried in a one-time email link, and expires
after 30 minutes. The browser removes the token from the address bar as soon as
it reads the link. New passwords must be 12–128 characters.

On successful reset, all existing sessions and outstanding reset links are
revoked. The user must sign in again with the new password. Requests are limited
to three per email per 15 minutes and 60 globally per minute; token confirmation
is also rate-limited.

## Deployment

Apply migration `20261206000300_password_reset` using the guarded migration
workflow before deploying application code that uses the new Prisma models.
The website needs the existing `MAIL_OUTBOX_KEY`, `MAIL_PUBLIC_ORIGIN`, and
`APP_ORIGIN` configuration. The separate mail worker needs its SMTP settings and
must be running to deliver reset emails. Mail and database configuration errors
are logged without logging reset tokens or email contents.

Verify the migration preflight, then apply the reviewed migration with the
repository's documented `scripts/db-migrate.mjs` workflow. Do not use
`prisma db push` or reset commands against the shared database.
