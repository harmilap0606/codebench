-- CreateEnum
CREATE TYPE "QuestionOrigin" AS ENUM ('MANUAL', 'AI', 'AI_EDITED');

-- CreateEnum
CREATE TYPE "AiGenerationJobState" AS ENUM ('QUEUED', 'RUNNING', 'NEEDS_REVIEW', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "AiGeneratedItemState" AS ENUM ('PENDING', 'VERIFYING', 'VERIFIED', 'NEEDS_REVIEW', 'FAILED');

-- CreateEnum
CREATE TYPE "AiProposalState" AS ENUM ('PENDING', 'APPLIED', 'REJECTED');

-- AlterTable
ALTER TABLE "QuestionVersion"
    ADD COLUMN "origin" "QuestionOrigin" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN "aiMeta" JSONB;

-- CreateTable
CREATE TABLE "AiGenerationJob" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "status" "AiGenerationJobState" NOT NULL DEFAULT 'QUEUED',
    "brief" JSONB NOT NULL,
    "blueprint" JSONB,
    "revision" INTEGER NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "promptVersion" VARCHAR(80) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lockedAt" TIMESTAMPTZ(3),
    "lockedBy" VARCHAR(80),
    "error" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AiGenerationJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiGenerationJob_attempts_nonnegative" CHECK ("attempts" >= 0),
    CONSTRAINT "AiGenerationJob_progress_bounded" CHECK ("progress" BETWEEN 0 AND 100),
    CONSTRAINT "AiGenerationJob_revision_positive" CHECK ("revision" > 0)
);

-- CreateTable
CREATE TABLE "AiGeneratedItem" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "slotIndex" INTEGER NOT NULL,
    "type" "QuestionKind" NOT NULL,
    "status" "AiGeneratedItemState" NOT NULL DEFAULT 'PENDING',
    "questionVersionId" UUID,
    "originalJson" JSONB NOT NULL,
    "verification" JSONB,
    "repairCount" INTEGER NOT NULL DEFAULT 0,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AiGeneratedItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiGeneratedItem_slot_nonnegative" CHECK ("slotIndex" >= 0),
    CONSTRAINT "AiGeneratedItem_repair_count_bounded" CHECK ("repairCount" BETWEEN 0 AND 2),
    CONSTRAINT "AiGeneratedItem_review_pair" CHECK (("reviewedAt" IS NULL) = ("reviewedById" IS NULL))
);

-- CreateTable
CREATE TABLE "AiProposal" (
    "id" UUID NOT NULL,
    "assessmentVersionId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "toolCalls" JSONB NOT NULL,
    "patch" JSONB NOT NULL,
    "summary" VARCHAR(2000) NOT NULL,
    "status" "AiProposalState" NOT NULL DEFAULT 'PENDING',
    "appliedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AiProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiUsage_counts_nonnegative" CHECK ("calls" >= 0 AND "tokensIn" >= 0 AND "tokensOut" >= 0)
);

-- CreateIndex
CREATE INDEX "AiGenerationJob_organizationId_createdAt_idx" ON "AiGenerationJob"("organizationId", "createdAt");
CREATE INDEX "AiGenerationJob_assessmentVersionId_createdAt_idx" ON "AiGenerationJob"("assessmentVersionId", "createdAt");
CREATE INDEX "AiGenerationJob_status_lockedAt_createdAt_idx" ON "AiGenerationJob"("status", "lockedAt", "createdAt");
CREATE UNIQUE INDEX "AiGeneratedItem_jobId_slotIndex_key" ON "AiGeneratedItem"("jobId", "slotIndex");
CREATE INDEX "AiGeneratedItem_status_createdAt_idx" ON "AiGeneratedItem"("status", "createdAt");
CREATE INDEX "AiGeneratedItem_questionVersionId_idx" ON "AiGeneratedItem"("questionVersionId");
CREATE INDEX "AiProposal_assessmentVersionId_status_createdAt_idx" ON "AiProposal"("assessmentVersionId", "status", "createdAt");
CREATE UNIQUE INDEX "AiUsage_organizationId_day_key" ON "AiUsage"("organizationId", "day");
CREATE INDEX "AiUsage_day_idx" ON "AiUsage"("day");

-- AddForeignKey
ALTER TABLE "AiGenerationJob" ADD CONSTRAINT "AiGenerationJob_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiGenerationJob" ADD CONSTRAINT "AiGenerationJob_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiGenerationJob" ADD CONSTRAINT "AiGenerationJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiGeneratedItem" ADD CONSTRAINT "AiGeneratedItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "AiGenerationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiGeneratedItem" ADD CONSTRAINT "AiGeneratedItem_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiGeneratedItem" ADD CONSTRAINT "AiGeneratedItem_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiProposal" ADD CONSTRAINT "AiProposal_assessmentVersionId_fkey" FOREIGN KEY ("assessmentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiProposal" ADD CONSTRAINT "AiProposal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
