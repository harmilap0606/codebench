-- CreateEnum
CREATE TYPE "InvitationState" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "EmailDeliveryState" AS ENUM ('QUEUED', 'SENDING', 'RETRY', 'SENT', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "invitedById" UUID NOT NULL,
    "candidateId" UUID,
    "email" VARCHAR(254) NOT NULL,
    "state" "InvitationState" NOT NULL DEFAULT 'PENDING',
    "tokenHash" CHAR(64) NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailOutbox" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "generation" INTEGER NOT NULL,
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

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_candidateId_state_idx" ON "Invitation"("candidateId", "state");

-- CreateIndex
CREATE INDEX "Invitation_email_state_expiresAt_idx" ON "Invitation"("email", "state", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_assessmentVersionId_email_key" ON "Invitation"("assessmentVersionId", "email");

-- CreateIndex
CREATE INDEX "EmailOutbox_state_nextAttemptAt_leaseUntil_idx" ON "EmailOutbox"("state", "nextAttemptAt", "leaseUntil");

-- CreateIndex
CREATE INDEX "EmailOutbox_createdAt_idx" ON "EmailOutbox"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_invitationId_generation_key" ON "EmailOutbox"("invitationId", "generation");

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Invitation" ADD CONSTRAINT "invitation_normalized_email" CHECK (email = lower(btrim(email)));
ALTER TABLE "Invitation" ADD CONSTRAINT "invitation_generation_positive" CHECK (generation > 0);
ALTER TABLE "Invitation" ADD CONSTRAINT "invitation_token_hash" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "Invitation" ADD CONSTRAINT "accepted_invitation_has_candidate" CHECK (state <> 'ACCEPTED' OR ("candidateId" IS NOT NULL AND "acceptedAt" IS NOT NULL));
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "email_attempts_bounded" CHECK (attempts >= 0 AND attempts <= 5 AND generation > 0);
CREATE FUNCTION recruitlab_invitation_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "AssessmentVersion" WHERE id=NEW."assessmentVersionId" AND state='PUBLISHED') THEN RAISE EXCEPTION 'Invitation requires published version' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW."assessmentVersionId" IS DISTINCT FROM OLD."assessmentVersionId" OR NEW.email IS DISTINCT FROM OLD.email) THEN RAISE EXCEPTION 'Invitation recipient and version are fixed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_invitation_publication BEFORE INSERT OR UPDATE ON "Invitation" FOR EACH ROW EXECUTE FUNCTION recruitlab_invitation_publication();
