CREATE TABLE "PasswordReset" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PasswordResetOutbox" (
    "id" UUID NOT NULL,
    "passwordResetId" UUID NOT NULL,
    "encryptedPayload" TEXT NOT NULL,
    "state" "EmailDeliveryState" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseOwner" VARCHAR(80),
    "leaseUntil" TIMESTAMPTZ(3),
    "lastErrorCode" VARCHAR(100),
    "messageId" VARCHAR(200),
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PasswordResetOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");
CREATE INDEX "PasswordReset_userId_createdAt_idx" ON "PasswordReset"("userId", "createdAt");
CREATE INDEX "PasswordReset_expiresAt_idx" ON "PasswordReset"("expiresAt");
CREATE UNIQUE INDEX "PasswordResetOutbox_passwordResetId_key" ON "PasswordResetOutbox"("passwordResetId");
CREATE INDEX "PasswordResetOutbox_state_nextAttemptAt_leaseUntil_idx" ON "PasswordResetOutbox"("state", "nextAttemptAt", "leaseUntil");
CREATE INDEX "PasswordResetOutbox_createdAt_idx" ON "PasswordResetOutbox"("createdAt");

ALTER TABLE "PasswordReset"
    ADD CONSTRAINT "PasswordReset_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PasswordResetOutbox"
    ADD CONSTRAINT "PasswordResetOutbox_passwordResetId_fkey"
    FOREIGN KEY ("passwordResetId") REFERENCES "PasswordReset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PasswordReset"
    ADD CONSTRAINT "password_reset_token_hash" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "password_reset_expiry_after_creation" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "PasswordResetOutbox"
    ADD CONSTRAINT "password_reset_attempts_bounded" CHECK ("attempts" >= 0 AND "attempts" <= 5);
