CREATE TABLE "EmailVerification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailVerificationOutbox" (
    "id" UUID NOT NULL,
    "verificationId" UUID NOT NULL,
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

    CONSTRAINT "EmailVerificationOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmailVerification_tokenHash_key" ON "EmailVerification"("tokenHash");
CREATE INDEX "EmailVerification_userId_createdAt_idx" ON "EmailVerification"("userId", "createdAt");
CREATE INDEX "EmailVerification_expiresAt_idx" ON "EmailVerification"("expiresAt");
CREATE UNIQUE INDEX "EmailVerificationOutbox_verificationId_key" ON "EmailVerificationOutbox"("verificationId");
CREATE INDEX "EmailVerificationOutbox_state_nextAttemptAt_leaseUntil_idx" ON "EmailVerificationOutbox"("state", "nextAttemptAt", "leaseUntil");
CREATE INDEX "EmailVerificationOutbox_createdAt_idx" ON "EmailVerificationOutbox"("createdAt");

ALTER TABLE "EmailVerification"
    ADD CONSTRAINT "EmailVerification_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmailVerificationOutbox"
    ADD CONSTRAINT "EmailVerificationOutbox_verificationId_fkey"
    FOREIGN KEY ("verificationId") REFERENCES "EmailVerification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmailVerification"
    ADD CONSTRAINT "email_verification_token_hash" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "email_verification_expiry_after_creation" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "EmailVerificationOutbox"
    ADD CONSTRAINT "email_verification_attempts_bounded" CHECK ("attempts" >= 0 AND "attempts" <= 5);
